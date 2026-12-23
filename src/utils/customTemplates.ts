import {
  layouts,
  themes,
  uid,
  walk,
  type FloatingTopic,
  type Layout,
  type SheetData,
  type Summary,
  type Theme,
  type Topic,
  type TopicData
} from '../model'
import type { CustomCategory } from './templates'

/**
 * "我的模板" — user templates captured from the current sheet.
 *
 * Persistence mirrors autosave recovery: Electron stores a JSON document under
 * userData, while the plain browser falls back to localStorage. Loading is
 * defensive — one malformed entry must never break the whole gallery.
 */

export const CUSTOM_TEMPLATES_KEY = 'ymind:custom-templates'
export const CUSTOM_TEMPLATE_LIMIT = 50
export const CUSTOM_TEMPLATES_MAX_BYTES = 16 * 1024 * 1024
export const CUSTOM_TEMPLATE_NAME_LIMIT = 60
export const CUSTOM_TEMPLATE_DESCRIPTION_LIMIT = 240

export interface CustomTemplate {
  id: string
  name: string
  description: string
  category: CustomCategory
  layout: Layout
  theme: Theme
  tags: string[]
  root: Topic
  floatingTopics?: FloatingTopic[]
  createdAt: number
}

/* ----------------------------- schema helpers ----------------------------- */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string')

const STRING_FIELDS: (keyof TopicData)[] = [
  'note',
  'hyperlink',
  'hyperlinkTitle',
  'image',
  'imageTitle',
  'formula',
  'fillColor',
  'color',
  'fontWeight',
  'fontStyle',
  'borderColor',
  'shape'
]
const NUMBER_FIELDS: (keyof TopicData)[] = ['fontSize', 'borderWidth', 'borderRadius']
const STRING_LIST_FIELDS: (keyof TopicData)[] = ['icon', 'tag']

function readSummary(raw: unknown): Summary | null {
  if (!isRecord(raw) || typeof raw.text !== 'string') return null
  const summary: Summary = { text: raw.text, uid: typeof raw.uid === 'string' && raw.uid ? raw.uid : uid() }
  if (
    Array.isArray(raw.range) &&
    raw.range.length === 2 &&
    raw.range.every((index) => typeof index === 'number' && Number.isInteger(index) && index >= 0)
  )
    summary.range = [raw.range[0] as number, raw.range[1] as number]
  else if (raw.range === null) summary.range = null
  return summary
}

/**
 * Validate and sanitise one topic tree. Binary voice notes and attachments are
 * intentionally dropped: templates describe reusable structure, not media.
 */
function readTopic(raw: unknown, depth: number, budget: { left: number }): Topic | null {
  if (!isRecord(raw) || depth > 80 || --budget.left < 0) return null
  const dataRaw = raw.data
  const childrenRaw = raw.children
  if (!isRecord(dataRaw) || !Array.isArray(childrenRaw)) return null
  if (typeof dataRaw.uid !== 'string' || typeof dataRaw.text !== 'string') return null

  const data: TopicData = { uid: dataRaw.uid, text: dataRaw.text }
  for (const field of STRING_FIELDS) {
    const value = dataRaw[field]
    if (typeof value === 'string') (data as unknown as Record<string, unknown>)[field] = value
  }
  for (const field of NUMBER_FIELDS) {
    const value = dataRaw[field]
    if (typeof value === 'number' && Number.isFinite(value)) (data as unknown as Record<string, unknown>)[field] = value
  }
  for (const field of STRING_LIST_FIELDS) {
    const value = dataRaw[field]
    if (isStringArray(value)) (data as unknown as Record<string, unknown>)[field] = value.slice(0, 60)
  }
  if (typeof dataRaw.expand === 'boolean') data.expand = dataRaw.expand
  if (dataRaw.dir === 'left' || dataRaw.dir === 'right') data.dir = dataRaw.dir

  const imageSize = dataRaw.imageSize
  if (isRecord(imageSize) && typeof imageSize.width === 'number' && typeof imageSize.height === 'number') {
    data.imageSize = { width: imageSize.width, height: imageSize.height }
    if (typeof imageSize.custom === 'boolean') data.imageSize.custom = imageSize.custom
  }
  const frame = dataRaw.outerFrame
  if (isRecord(frame) && typeof frame.groupId === 'string') {
    data.outerFrame = { groupId: frame.groupId }
    if (typeof frame.text === 'string') data.outerFrame.text = frame.text
  }
  if (isStringArray(dataRaw.associativeLineTargets))
    data.associativeLineTargets = dataRaw.associativeLineTargets.slice(0, 200)
  if (isRecord(dataRaw.associativeLineText) && data.associativeLineTargets) {
    const texts: Record<string, string> = {}
    for (const target of data.associativeLineTargets) {
      const label = dataRaw.associativeLineText[target]
      if (typeof label === 'string') texts[target] = label
    }
    data.associativeLineText = texts
  }

  const summariesRaw = Array.isArray(dataRaw.generalization)
    ? dataRaw.generalization
    : dataRaw.generalization
      ? [dataRaw.generalization]
      : []
  const summaries = summariesRaw.map(readSummary).filter((item): item is Summary => !!item)
  if (summaries.length) data.generalization = summaries

  const children: Topic[] = []
  for (const child of childrenRaw) {
    const parsed = readTopic(child, depth + 1, budget)
    if (!parsed) return null
    children.push(parsed)
  }
  return { data, children }
}

function readFloating(raw: unknown): FloatingTopic | null {
  if (!isRecord(raw)) return null
  if (typeof raw.uid !== 'string' || typeof raw.text !== 'string') return null
  if (typeof raw.x !== 'number' || !Number.isFinite(raw.x)) return null
  if (typeof raw.y !== 'number' || !Number.isFinite(raw.y)) return null
  const floating: FloatingTopic = { uid: raw.uid, text: raw.text, x: raw.x, y: raw.y }
  if (typeof raw.fillColor === 'string') floating.fillColor = raw.fillColor
  if (typeof raw.color === 'string') floating.color = raw.color
  return floating
}

/** Validate one stored custom template. Returns null when it is unusable. */
export function parseCustomTemplate(raw: unknown): CustomTemplate | null {
  if (!isRecord(raw)) return null
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, CUSTOM_TEMPLATE_NAME_LIMIT) : ''
  if (!name) return null
  if (typeof raw.layout !== 'string' || !Object.hasOwn(layouts, raw.layout)) return null
  if (typeof raw.theme !== 'string' || !Object.hasOwn(themes, raw.theme)) return null
  const root = readTopic(raw.root, 0, { left: 4000 })
  if (!root) return null
  const floatingTopics = Array.isArray(raw.floatingTopics)
    ? raw.floatingTopics
        .map(readFloating)
        .filter((item): item is FloatingTopic => !!item)
        .slice(0, 100)
    : undefined
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : 'custom-' + uid(),
    name,
    description:
      typeof raw.description === 'string'
        ? raw.description.trim().slice(0, CUSTOM_TEMPLATE_DESCRIPTION_LIMIT)
        : '',
    category: '我的模板',
    layout: raw.layout as Layout,
    theme: raw.theme as Theme,
    tags: isStringArray(raw.tags)
      ? [...new Set(raw.tags.map((tag) => tag.trim()).filter(Boolean))].slice(0, 8)
      : [],
    root,
    ...(floatingTopics?.length ? { floatingTopics } : {}),
    createdAt: typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt) ? raw.createdAt : 0
  }
}

/** Parse the stored document, dropping invalid or duplicate entries. */
export function parseCustomTemplates(raw: string | null | undefined): CustomTemplate[] {
  if (!raw) return []
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return []
  }
  let entries: unknown[]
  if (Array.isArray(value)) entries = value
  else if (isRecord(value) && Array.isArray(value.templates)) entries = value.templates
  else return []
  const result: CustomTemplate[] = []
  for (const entry of entries) {
    const template = parseCustomTemplate(entry)
    if (!template || result.some((item) => item.id === template.id)) continue
    result.push(template)
    if (result.length === CUSTOM_TEMPLATE_LIMIT) break
  }
  return result
}

export function serializeCustomTemplates(list: readonly CustomTemplate[]): string {
  return JSON.stringify({ version: 1, templates: list })
}

/* ------------------------------- mutations ------------------------------- */

/**
 * Capture one sheet as a reusable custom template. The sheet is cloned and
 * stripped of voice notes / file attachments; large canvases are rejected
 * before they can exceed the persistence limit.
 */
export function createCustomTemplate(
  sheet: SheetData,
  name: string,
  description = ''
): CustomTemplate {
  const cleanName = name.trim().slice(0, CUSTOM_TEMPLATE_NAME_LIMIT)
  if (!cleanName) throw new Error('请填写模板名称')
  const root = structuredClone(sheet.root)
  walk(root, (node) => {
    delete node.data.audio
    delete node.data.attachments
  })
  const floatingTopics = sheet.floatingTopics?.length
    ? structuredClone(sheet.floatingTopics)
    : undefined
  const template: CustomTemplate = {
    id: 'custom-' + uid(),
    name: cleanName,
    description: description.trim().slice(0, CUSTOM_TEMPLATE_DESCRIPTION_LIMIT),
    category: '我的模板',
    layout: sheet.layout,
    theme: sheet.theme,
    tags: ['自定义', layouts[sheet.layout]],
    root,
    ...(floatingTopics ? { floatingTopics } : {}),
    createdAt: Date.now()
  }
  if (serializedBytes([template]) > CUSTOM_TEMPLATES_MAX_BYTES)
    throw new Error('当前画布内容过大，无法存为模板（上限 16 MB）')
  return template
}

export function addCustomTemplate(
  list: readonly CustomTemplate[],
  template: CustomTemplate
): CustomTemplate[] {
  const rest = list.filter((item) => item.id !== template.id)
  if (rest.length >= CUSTOM_TEMPLATE_LIMIT)
    throw new Error('最多保存 ' + CUSTOM_TEMPLATE_LIMIT + ' 个自定义模板，请先删除不用的模板')
  return [template, ...rest]
}

export function deleteCustomTemplate(list: readonly CustomTemplate[], id: string): CustomTemplate[] {
  return list.filter((item) => item.id !== id)
}

/* ------------------------ storage (IPC + fallback) ------------------------ */

function serializedBytes(list: readonly CustomTemplate[]): number {
  return new TextEncoder().encode(serializeCustomTemplates(list)).byteLength
}

const electronApi = () => (typeof window !== 'undefined' ? window.electronAPI : undefined)

// Read-modify-write sequences from the UI are serialised here, and Electron
// serialises them again in the main process before the atomic rename.
let queue: Promise<unknown> = Promise.resolve()
function enqueue(task: () => Promise<void>): Promise<void> {
  const run = queue.then(task, task)
  queue = run.catch(() => undefined)
  return run
}

export async function readCustomTemplates(): Promise<string | null> {
  const api = electronApi()
  if (api) {
    try {
      return await api.readCustomTemplates()
    } catch {
      return null
    }
  }
  try {
    return typeof localStorage === 'undefined' ? null : localStorage.getItem(CUSTOM_TEMPLATES_KEY)
  } catch {
    return null
  }
}

export function writeCustomTemplates(json: string): Promise<void> {
  if (new TextEncoder().encode(json).byteLength > CUSTOM_TEMPLATES_MAX_BYTES)
    return Promise.reject(new Error('自定义模板数据超过 16 MB 上限'))
  const api = electronApi()
  return enqueue(async () => {
    if (api) await api.writeCustomTemplates(json)
    else {
      if (typeof localStorage === 'undefined') throw new Error('当前环境无法保存自定义模板')
      localStorage.setItem(CUSTOM_TEMPLATES_KEY, json)
    }
  })
}

export async function loadCustomTemplates(): Promise<CustomTemplate[]> {
  return parseCustomTemplates(await readCustomTemplates())
}

export async function persistCustomTemplates(list: readonly CustomTemplate[]): Promise<void> {
  await writeCustomTemplates(serializeCustomTemplates(list))
}
