/** Shared guards, formatting and export helpers for audio notes and file attachments. */

export const AUDIO_LIMIT = 8 * 1024 * 1024
export const ATTACHMENT_LIMIT = 10 * 1024 * 1024
export const ATTACHMENT_MAX = 10
export const AUDIO_EXTENSIONS = ['mp3', 'wav', 'm4a', 'ogg', 'webm']

const audioMimeByExt: Record<string, string> = {
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  ogg: 'audio/ogg',
  webm: 'audio/webm'
}
const audioExtByMime: Record<string, string> = {
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/wave': 'wav',
  'audio/vnd.wave': 'wav',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/m4a': 'm4a',
  'audio/ogg': 'ogg',
  'audio/webm': 'webm'
}

export function fileExtension(name: string): string {
  const m = /\.([a-z0-9]+)$/i.exec(name || '')
  return m ? m[1].toLowerCase() : ''
}
export function audioMime(ext: string): string {
  return audioMimeByExt[ext.toLowerCase()] || 'audio/webm'
}
/** Best-effort extension for an audio note (validated against the supported list). */
export function audioExtension(mime: string, name = ''): string {
  const byName = fileExtension(name)
  if (AUDIO_EXTENSIONS.includes(byName)) return byName
  return audioExtByMime[(mime || '').toLowerCase().split(';')[0].trim()] || 'webm'
}
export function normalizeAudioMime(mime: string, ext: string): string {
  const clean = (mime || '').toLowerCase().split(';')[0].trim()
  return clean.startsWith('audio/') ? clean : audioMime(ext)
}

const BASE64_RE = /^[A-Za-z0-9+/]*={0,2}$/
export function normalizeBase64(data: string): string {
  return (data || '').replace(/\s+/g, '')
}
export function isBase64(data: unknown): data is string {
  if (typeof data !== 'string') return false
  const s = normalizeBase64(data)
  return s.length > 0 && s.length % 4 === 0 && BASE64_RE.test(s)
}
/** Decoded byte length of a base64 payload, computed without allocating the buffer. */
export function base64Bytes(data: string): number {
  const s = normalizeBase64(data)
  if (!s) return 0
  const padding = s.endsWith('==') ? 2 : s.endsWith('=') ? 1 : 0
  return Math.max(0, Math.floor((s.length * 3) / 4) - padding)
}
export function bytesFromBase64(data: string): Uint8Array {
  const binary = atob(normalizeBase64(data))
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

export function formatBytes(size: number): string {
  const n = Number.isFinite(size) && size > 0 ? size : 0
  if (n < 1024) return n + ' B'
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB'
  return (n / 1024 / 1024).toFixed(1) + ' MB'
}
/** `00:04` style clock used both for the live recorder timer and saved durations. */
export function formatDuration(seconds?: number): string {
  const total = Math.max(0, Math.round(Number.isFinite(seconds) ? (seconds as number) : 0))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const mm = String(m).padStart(2, '0')
  const ss = String(s).padStart(2, '0')
  return h > 0 ? h + ':' + mm + ':' + ss : mm + ':' + ss
}

/** Keep only the leaf name and replace characters that are unsafe in ZIP entries / save dialogs. */
export function safeFileName(name: string, fallback = 'file'): string {
  const leaf = String(name || '')
    .split(/[\\/]/)
    .pop()!
  const cleaned = leaf
    .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '_')
    .replace(/^\.+/, '')
    .trim()
  if (!cleaned) return fallback
  if (cleaned.length <= 90) return cleaned
  const ext = fileExtension(cleaned)
  const suffix = ext && ext.length <= 12 ? '.' + ext : ''
  return cleaned.slice(0, 90 - suffix.length) + suffix
}

/** A clean, unique-ish id usable inside a ZIP entry name. */
export function safeAttachmentId(id: string): string {
  const clean = String(id || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40)
  return clean || Math.random().toString(36).slice(2, 12)
}

export function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('无法读取文件'))
    reader.readAsDataURL(blob)
  })
}
export async function readBlobBase64(blob: Blob): Promise<string> {
  const url = await readBlobAsDataUrl(blob)
  return url.slice(url.indexOf(',') + 1)
}

/** Read an audio element's metadata duration without playing it. Resolves undefined on failure. */
export function probeAudioDuration(blob: Blob): Promise<number | undefined> {
  return new Promise((resolve) => {
    if (typeof Audio === 'undefined' || typeof URL === 'undefined') return resolve(undefined)
    const url = URL.createObjectURL(blob)
    const audio = new Audio()
    let settled = false
    const finish = (value?: number) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      audio.onloadedmetadata = null
      audio.onerror = null
      audio.removeAttribute('src')
      URL.revokeObjectURL(url)
      resolve(value)
    }
    const timer = setTimeout(() => finish(undefined), 2500)
    audio.preload = 'metadata'
    audio.onloadedmetadata = () => {
      const d = audio.duration
      finish(Number.isFinite(d) && d > 0 ? Math.round(d * 10) / 10 : undefined)
    }
    audio.onerror = () => finish(undefined)
    audio.src = url
  })
}

/**
 * Save a binary attachment through the native dialog when running in Electron, or a
 * plain Blob download in the browser. Returns the saved file name, or null if cancelled.
 */
export async function saveBinaryFile(defaultName: string, dataBase64: string): Promise<string | null> {
  const name = safeFileName(defaultName, '附件')
  const api = typeof window === 'undefined' ? undefined : window.electronAPI
  if (api?.saveBinaryFile) return api.saveBinaryFile(name, dataBase64)
  const bytes = bytesFromBase64(dataBase64)
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
  const url = URL.createObjectURL(new Blob([buffer], { type: 'application/octet-stream' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
  return name
}
