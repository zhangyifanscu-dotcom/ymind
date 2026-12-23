import { layouts, themes, type Workbook } from '../model'

export const RECOVERY_KEY = 'ymind:autosave-recovery'
export const RECOVERY_MAX_BYTES = 16 * 1024 * 1024

export interface RecoverySnapshot {
  savedAt: number
  filePath: string
  name: string
  index: number
  book: Workbook
}

function isFloatingTopic(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false
  const f = value as Record<string, unknown>
  if (typeof f.uid !== 'string' || typeof f.text !== 'string') return false
  if (typeof f.x !== 'number' || !Number.isFinite(f.x)) return false
  if (typeof f.y !== 'number' || !Number.isFinite(f.y)) return false
  for (const key of ['fillColor', 'color'] as const) {
    if (f[key] !== undefined && typeof f[key] !== 'string') return false
  }
  return true
}

function isWorkbook(value: unknown): value is Workbook {
  if (!value || typeof value !== 'object') return false
  const sheets = (value as { sheets?: unknown }).sheets
  if (!Array.isArray(sheets) || !sheets.length) return false
  for (const sheet of sheets) {
    if (!sheet || typeof sheet !== 'object') return false
    const s = sheet as Record<string, unknown>
    if (typeof s.id !== 'string' || typeof s.title !== 'string') return false
    if (typeof s.layout !== 'string' || !Object.hasOwn(layouts, s.layout)) return false
    if (typeof s.theme !== 'string' || !Object.hasOwn(themes, s.theme)) return false
    if (s.floatingTopics !== undefined) {
      if (!Array.isArray(s.floatingTopics) || !s.floatingTopics.every(isFloatingTopic)) return false
    }
    const stack: unknown[] = [s.root]
    while (stack.length) {
      const node = stack.pop()
      if (!node || typeof node !== 'object') return false
      const t = node as { data?: unknown; children?: unknown }
      if (!t.data || typeof t.data !== 'object' || !Array.isArray(t.children)) return false
      const d = t.data as { uid?: unknown; text?: unknown }
      if (typeof d.uid !== 'string' || typeof d.text !== 'string') return false
      stack.push(...t.children)
    }
  }
  return true
}

/** Validate a stored payload before offering it for recovery. */
export function parseRecovery(raw: string | null | undefined): RecoverySnapshot | null {
  if (!raw) return null
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return null
  }
  if (!value || typeof value !== 'object') return null
  const v = value as Record<string, unknown>
  if (typeof v.savedAt !== 'number' || !Number.isFinite(v.savedAt)) return null
  if (typeof v.name !== 'string') return null
  if (v.filePath != null && typeof v.filePath !== 'string') return null
  if (!Number.isInteger(v.index) || (v.index as number) < 0) return null
  if (!isWorkbook(v.book)) return null
  return {
    savedAt: v.savedAt,
    filePath: typeof v.filePath === 'string' ? v.filePath : '',
    name: v.name,
    index: Math.min(v.index as number, v.book.sheets.length - 1),
    book: v.book
  }
}

/** Serialize a snapshot, or return null when it exceeds the 16 MB recovery limit. */
export function serializeRecovery(snapshot: RecoverySnapshot): string | null {
  let json: string
  try {
    json = JSON.stringify(snapshot)
  } catch {
    return null
  }
  if (new TextEncoder().encode(json).byteLength > RECOVERY_MAX_BYTES) return null
  return json
}

export async function readRecovery(): Promise<string | null> {
  const api = window.electronAPI
  if (api) {
    try {
      return await api.readRecovery()
    } catch {
      return null
    }
  }
  try {
    return localStorage.getItem(RECOVERY_KEY)
  } catch {
    return null
  }
}

// Writes and clears go through one queue so a clear issued after an in-flight
// backup write can never be overtaken by that write.
let queue: Promise<unknown> = Promise.resolve()
function enqueue(task: () => Promise<void>): Promise<void> {
  const run = queue.then(task, task)
  queue = run.catch(() => undefined)
  return run
}
export function writeRecovery(json: string): Promise<void> {
  const api = window.electronAPI
  return enqueue(async () => {
    if (api) await api.writeRecovery(json)
    else localStorage.setItem(RECOVERY_KEY, json)
  })
}
export function clearRecovery(): Promise<void> {
  const api = window.electronAPI
  return enqueue(async () => {
    if (api) await api.clearRecovery()
    else localStorage.removeItem(RECOVERY_KEY)
  })
}

const pad = (value: number) => String(value).padStart(2, '0')
/** Local `HH:mm` shown next to the autosave indicator. */
export function backupTime(savedAt: number) {
  const date = new Date(savedAt)
  return pad(date.getHours()) + ':' + pad(date.getMinutes())
}
/** Local `YYYY-MM-DD HH:mm` shown in the recovery banner. */
export function recoveryTime(savedAt: number) {
  const date = new Date(savedAt)
  return (
    date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) + ' ' + backupTime(savedAt)
  )
}
