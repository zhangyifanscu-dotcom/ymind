import type { Workbook } from '../model'
import type { OpenedFile } from '../../electron/api'
import { decodeJson, decodeXmind, encodeXmind } from './xmindCodec'
import { exportMarkdown } from './markdownExport'
import { importMarkdown } from './markdownImport'
import { pngDataUrlToPdf } from './pdf'
import { exportDocx } from './docx'
import { exportOpml } from './opml'
import { exportXlsx } from './xlsx'
import type MindMap from 'simple-mind-map'

export const formats = {
  xmind: 'Xmind 工作簿',
  json: 'JSON 工作簿',
  png: 'PNG 图片',
  svg: 'SVG 矢量图',
  md: 'Markdown 大纲',
  pdf: 'PDF 文档',
  docx: 'Word 文档',
  xlsx: 'Excel 表格',
  opml: 'OPML 大纲'
}
export type Format = keyof typeof formats
export const baseName = (path: string) =>
  path
    .split(/[\\/]/)
    .pop()!
    .replace(/\.(xmind|json|md|markdown|docx|xlsx|opml)$/i, '')
export const bytesFrom64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
export function base64(bytes: Uint8Array) {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768))
  return btoa(binary)
}
export interface OpenedDocument {
  book: Workbook
  path: string
  /** Markdown imports are unsaved workbooks: `path` is only the file name for display. */
  markdown: boolean
}
async function decode(input: Uint8Array, ext: string, fallbackTitle: string) {
  if (ext === 'md' || ext === 'markdown') return importMarkdown(new TextDecoder().decode(input), fallbackTitle)
  return ext === 'xmind' ? decodeXmind(input) : decodeJson(new TextDecoder().decode(input))
}
export async function openDocument(file?: File): Promise<OpenedDocument | null> {
  const api = window.electronAPI
  const result = api ? (file ? await api.readDroppedFile(file) : await api.openFileDialog()) : null
  if (!result && !file) return null
  const path = result?.filePath ?? file!.name
  const ext = path.split('.').pop()!.toLowerCase()
  const markdown = ext === 'md' || ext === 'markdown'
  if (!markdown && !['json', 'xmind'].includes(ext))
    throw new Error('请选择 .xmind、.json、.md 或 .markdown 文件')
  const input = result ? bytesFrom64(result.dataBase64) : new Uint8Array(await file!.arrayBuffer())
  const book = await decode(input, ext, baseName(path))
  return { book, path, markdown }
}
/** Decode a file handed back by the main process (launch argument, second instance or recent list). */
export async function openDesktopFile(result: OpenedFile): Promise<OpenedDocument> {
  const ext = (result.ext || result.filePath.split('.').pop() || '').toLowerCase()
  if (!['xmind', 'json', 'md', 'markdown'].includes(ext))
    throw new Error('请选择 .xmind、.json、.md 或 .markdown 文件')
  const markdown = ext === 'md' || ext === 'markdown'
  const book = await decode(bytesFrom64(result.dataBase64), ext, baseName(result.filePath))
  return { book, path: result.filePath, markdown }
}
/** Decode a file handed back by the main process for an entry in the recent list. */
export async function openRecentDocument(result: OpenedFile): Promise<OpenedDocument> {
  const ext = result.ext.toLowerCase()
  if (!['json', 'xmind'].includes(ext)) throw new Error('请选择 .xmind 或 .json 文件')
  return openDesktopFile(result)
}
export async function writeDocument(
  book: Workbook,
  map: MindMap,
  format: Format,
  title: string,
  target?: string
) {
  let bytes: Uint8Array
  if (format === 'xmind') bytes = await encodeXmind(book)
  else if (format === 'json' || format === 'md' || format === 'opml')
    bytes = new TextEncoder().encode(
      format === 'md' ? exportMarkdown(book) : format === 'opml' ? exportOpml(book) : JSON.stringify(book, null, 2)
    )
  else if (format === 'docx') bytes = await exportDocx(book)
  else if (format === 'xlsx') bytes = await exportXlsx(book)
  else if (format === 'pdf') {
    // The PNG export rasterises the map at >= 2x DPR, keeping CJK glyphs, icons and
    // theme styling exactly as rendered. The PDF simply wraps that bitmap on a
    // single page with the same aspect ratio.
    const url = await map.export('png', false, 'Mind Map')
    if (!url?.startsWith('data:image/png;base64,')) throw new Error('PDF 导出失败')
    bytes = await pngDataUrlToPdf(url)
  } else {
    const url = await map.export(format, false, 'Mind Map')
    if (!url?.includes('base64,')) throw new Error('图片导出失败')
    bytes = bytesFrom64(url.split('base64,')[1])
  }
  const name = (title.replace(/[\\/:*?"<>|]/g, '_') || '思维导图') + '.' + format
  const api = window.electronAPI
  if (api) {
    const data = base64(bytes)
    return target
      ? api.saveFile(target, data)
      : api.saveFileAs(name, data, [{ name: formats[format], extensions: [format] }])
  }
  const mime = {
    xmind: 'application/zip',
    json: 'application/json',
    md: 'text/markdown',
    svg: 'image/svg+xml',
    png: 'image/png',
    pdf: 'application/pdf',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    opml: 'text/x-opml'
  }
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: mime[format] }))
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
  return name
}
