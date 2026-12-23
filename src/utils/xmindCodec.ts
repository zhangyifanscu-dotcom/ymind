import JSZip from 'jszip'
import { XMLParser, XMLValidator } from 'fast-xml-parser'
import {
  layouts,
  themes,
  uid,
  walk,
  type Layout,
  type SheetData,
  type FloatingTopic,
  type Topic,
  type TopicAttachment,
  type TopicAudio,
  type TopicData,
  type Workbook,
  type Summary
} from '../model'
import {
  ATTACHMENT_LIMIT,
  ATTACHMENT_MAX,
  AUDIO_EXTENSIONS,
  AUDIO_LIMIT,
  audioExtension,
  base64Bytes,
  fileExtension,
  isBase64,
  normalizeAudioMime,
  normalizeBase64,
  safeAttachmentId,
  safeFileName
} from './media'

const structures: Record<Layout, string> = {
  mindMap: 'map.unbalanced',
  logicalStructure: 'logic.right',
  logicalStructureLeft: 'logic.left',
  organizationStructure: 'org-chart.down',
  catalogOrganization: 'tree.right',
  fishbone: 'fishbone.leftHeaded',
  timeline: 'timeline.horizontal'
}
function getLayout(value = ''): Layout {
  const key = value.replace(/^org\.xmind\.ui\./, '')
  return (
    (Object.keys(structures) as Layout[]).find((k) => structures[k] === key) ??
    (key.includes('fishbone')
      ? 'fishbone'
      : key.includes('timeline')
        ? 'timeline'
        : key.includes('org-chart')
          ? 'organizationStructure'
          : key.includes('tree.')
            ? 'catalogOrganization'
            : 'mindMap')
  )
}
const progress = ['start', 'oct', 'quarter', '3oct', 'half', '5oct', '3quar', '7oct', 'done']
function toMarker(icon: string) {
  if (icon.startsWith('progress_')) return 'task-' + progress[Number(icon.slice(9)) - 1]
  if (icon.startsWith('xmind:')) return icon.slice(6)
  return icon.replace('_', '-')
}
function fromMarker(id: string) {
  const i = id.startsWith('task-') ? progress.indexOf(id.slice(5)) : -1
  if (i >= 0) return 'progress_' + (i + 1)
  return /^(priority|star|flag|sign|expression)-/.test(id) ? id.replace('-', '_') : 'xmind:' + id
}
const custom = 'cn.ymind.editor'
// Previously saved workbooks keep their legacy provider; prefer the current one.
const legacyCustom = 'cn.zhitu.editor'
type Obj = Record<string, any>
const list = <T>(x?: T | T[]): T[] => (x == null ? [] : Array.isArray(x) ? x : [x])
const str = (s: unknown) => (typeof s === 'string' ? s : '')
const color = (s: unknown) => (/^#[0-9a-f]{6}$/i.test(str(s)) ? str(s) : undefined)
const imageRE = /^data:image\/(png|gif|jpeg|webp|svg\+xml);base64,([a-z0-9+/=]+)$/i
const MAX_FORMULA_LENGTH = 2000
/**
 * Validate an embedded image. SVG stickers are allowed, but anything that looks
 * executable (script tags, event handlers, foreignObject) is rejected — even
 * though `<image>` does not run scripts, an exported SVG must not carry them.
 */
function imageData(value: unknown): { mime: string; ext: string; data: string } | null {
  const m = imageRE.exec(str(value))
  if (!m) return null
  const mime = m[1].toLowerCase()
  if (mime === 'svg+xml') {
    let svg = ''
    try {
      svg = atob(m[2])
    } catch {
      return null
    }
    if (!/^\s*(<\?xml[^>]*>\s*)?<svg[\s>]/i.test(svg)) return null
    if (/<script|<foreignObject|\son[a-z]+\s*=|javascript:/i.test(svg)) return null
  }
  return { mime, ext: mime === 'svg+xml' ? 'svg' : mime === 'jpeg' ? 'jpg' : mime, data: m[2] }
}
function imageMime(ext: string) {
  const lower = ext.toLowerCase()
  return lower === 'svg' ? 'image/svg+xml' : 'image/' + lower.replace('jpg', 'jpeg')
}
/** Only plain resource paths are read straight from the archive (never written to disk). */
function resourcePath(value: unknown): string {
  const path = str(value)
  return /^resources\/[^/\\]+$/.test(path) && path !== 'resources/..' && !path.includes('\\') ? path : ''
}
// Never hand an executable URL to svg.js. The SVG exporter keeps anchor attributes.
function link(value: unknown) {
  const href = str(value).trim()
  return /^(javascript|vbscript|data):/i.test(href.replace(/[\u0000-\u0020]/g, '')) ? '' : href
}
function range(s: string): [number, number] | undefined {
  const match = /^\(\s*(\d+)\s*,\s*(\d+)\s*\)$/.exec(s)
  return match && +match[1] <= +match[2] ? [+match[1], +match[2]] : undefined
}
function style(d: Obj) {
  const result: Obj = {}
  for (const k of ['fillColor', 'color', 'borderColor']) if (color(d[k])) result[k] = d[k]
  for (const k of ['fontSize', 'borderWidth', 'borderRadius']) {
    if (Number.isFinite(d[k]) && d[k] >= 0 && d[k] <= 256) result[k] = d[k]
  }
  if (['bold', 'normal'].includes(d.fontWeight)) result.fontWeight = d.fontWeight
  if (['italic', 'normal'].includes(d.fontStyle)) result.fontStyle = d.fontStyle
  if (
    [
      'rectangle',
      'roundedRectangle',
      'ellipse',
      'diamond',
      'parallelogram',
      'circle',
      'octagonalRectangle'
    ].includes(d.shape)
  )
    result.shape = d.shape
  if (['left', 'right'].includes(d.dir)) result.dir = d.dir
  if (d.hyperlinkTitle) result.hyperlinkTitle = str(d.hyperlinkTitle).replace(/[<>]/g, '')
  return result
}

// Standard Xmind topic properties are independent of the app-specific extension.
// Other editors can render text and fill overrides even if they drop our extension.
function topicProperties(d: TopicData) {
  const props: Record<string, string> = {}
  if (d.fillColor) props['svg:fill'] = d.fillColor
  if (d.color) props['fo:color'] = d.color
  if (d.fontSize) props['fo:font-size'] = d.fontSize + 'pt'
  if (d.fontWeight) props['fo:font-weight'] = d.fontWeight
  if (d.fontStyle) props['fo:font-style'] = d.fontStyle
  if (d.borderColor) props['border-line-color'] = d.borderColor
  if (d.borderWidth != null) props['border-line-width'] = d.borderWidth + 'pt'
  return props
}
function readStyle(t: Obj) {
  const p = t.style?.properties || {}
  return style({
    fillColor: p['svg:fill'],
    color: p['fo:color'],
    fontSize: parseFloat(p['fo:font-size']),
    fontWeight: p['fo:font-weight'],
    fontStyle: p['fo:font-style'],
    borderColor: p['border-line-color'],
    borderWidth: parseFloat(p['border-line-width']),
    ...extension(t)
  })
}
/** A standard Xmind detached topic (rootTopic.children.detached). */
function detachedTopic(ft: FloatingTopic) {
  const t: Obj = {
    id: ft.uid || uid(),
    class: 'topic',
    title: ft.text,
    position: {
      x: Number.isFinite(ft.x) ? Math.round(ft.x) : 0,
      y: Number.isFinite(ft.y) ? Math.round(ft.y) : 0
    }
  }
  const properties: Record<string, string> = {}
  const fill = color(ft.fillColor)
  const textColor = color(ft.color)
  if (fill) properties['svg:fill'] = fill
  if (textColor) properties['fo:color'] = textColor
  if (Object.keys(properties).length) t.style = { id: uid(), properties }
  return t
}

function readFloating(t: Obj): FloatingTopic | null {
  if (!t || typeof t !== 'object' || Array.isArray(t)) return null
  const position = t.position && typeof t.position === 'object' ? t.position : {}
  const x = Number(position.x)
  const y = Number(position.y)
  const s = readStyle(t)
  const ft: FloatingTopic = {
    uid: str(t.id) || uid(),
    text: str(t.title),
    x: Number.isFinite(x) ? x : 0,
    y: Number.isFinite(y) ? y : 0
  }
  if (s.fillColor) ft.fillColor = s.fillColor
  if (s.color) ft.color = s.color
  return ft
}

function readFloatingJson(value: unknown): FloatingTopic | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const f = value as Obj
  if (typeof f.uid !== 'string' || typeof f.text !== 'string') return null
  const x = Number(f.x)
  const y = Number(f.y)
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null
  const ft: FloatingTopic = { uid: f.uid || uid(), text: f.text, x, y }
  const fill = color(f.fillColor)
  const textColor = color(f.color)
  if (fill) ft.fillColor = fill
  if (textColor) ft.color = textColor
  return ft
}

/** Drop unreadable entries and keep uids unique inside one sheet. */
function uniqueFloating(items: (FloatingTopic | null)[]): FloatingTopic[] {
  const seen = new Set<string>()
  const result: FloatingTopic[] = []
  for (const ft of items) {
    if (!ft) continue
    if (!ft.uid || seen.has(ft.uid)) ft.uid = uid()
    seen.add(ft.uid)
    result.push(ft)
  }
  return result
}

export async function encodeXmind(book: Workbook): Promise<Uint8Array> {
  if (!book.sheets.length) throw new Error('工作簿没有画布')
  const zip = new JSZip()
  const entries: Obj = { 'content.json': {}, 'metadata.json': {} }
  // Identical duplicated payloads share a resource; colliding ids get a numeric suffix.
  const written = new Map<string, string>()
  function writeResource(path: string, data: string) {
    if (written.get(path) === data) return path
    if (written.has(path)) {
      const dot = path.lastIndexOf('.')
      const stem = dot > 0 ? path.slice(0, dot) : path
      const suffix = dot > 0 ? path.slice(dot) : ''
      let n = 2
      while (written.has(stem + '-' + n + suffix) && written.get(stem + '-' + n + suffix) !== data) n++
      path = stem + '-' + n + suffix
      if (written.get(path) === data) return path
    }
    zip.file(path, data, { base64: true })
    entries[path] = {}
    written.set(path, data)
    return path
  }
  const content = book.sheets.map((sheet) => {
    const relationships: Obj[] = []
    function convert({ data: d, children }: Topic, root = false): Obj {
      const t: Obj = { id: d.uid || uid(), class: 'topic', title: d.text }
      if (root) t.structureClass = 'org.xmind.ui.' + structures[sheet.layout]
      if (d.expand === false) t.branch = 'folded'
      if (d.note) t.notes = { plain: { content: d.note } }
      if (d.tag?.length) t.labels = d.tag
      if (d.hyperlink) t.href = link(d.hyperlink)
      if (d.icon?.length) t.markers = d.icon.map((icon) => ({ markerId: toMarker(icon) }))
      const options = style(d)
      const extra: Obj = { ...options }
      if (d.imageTitle) extra.imageTitle = str(d.imageTitle).slice(0, 200)
      if (d.formula && typeof d.formula === 'string') {
        const formula = d.formula.trim()
        if (formula && formula.length <= MAX_FORMULA_LENGTH) extra.formula = formula
      }
      const img = imageData(d.image)
      if (img) {
        const file = writeResource('resources/' + uid() + '.' + img.ext, img.data)
        t.image = { src: 'xap:' + file, width: d.imageSize?.width, height: d.imageSize?.height }
      }
      const audio = d.audio
      if (audio && isBase64(audio.dataBase64)) {
        const payload = normalizeBase64(audio.dataBase64)
        const bytes = base64Bytes(payload)
        if (bytes > 0 && bytes <= AUDIO_LIMIT) {
          const ext = audioExtension(audio.mime, audio.name)
          const file = writeResource('resources/audio-' + (d.uid || uid()) + '.' + ext, payload)
          extra.audio = {
            name: safeFileName(audio.name || '语音备注.' + ext, '语音备注.' + ext),
            mime: normalizeAudioMime(audio.mime, ext),
            resource: file,
            ...(Number.isFinite(audio.duration) && (audio.duration as number) > 0
              ? { duration: Math.round((audio.duration as number) * 10) / 10 }
              : {})
          }
        }
      }
      if (d.attachments?.length) {
        const attachments: Obj[] = []
        for (const att of d.attachments.slice(0, ATTACHMENT_MAX)) {
          if (!att || !isBase64(att.dataBase64)) continue
          const payload = normalizeBase64(att.dataBase64)
          const bytes = base64Bytes(payload)
          if (bytes > ATTACHMENT_LIMIT) continue
          const id = safeAttachmentId(att.id || uid())
          const name = safeFileName(att.name, '附件')
          const file = writeResource('resources/att-' + id + '-' + name, payload)
          attachments.push({
            id: att.id || id,
            name,
            mime: str(att.mime) || 'application/octet-stream',
            size: bytes,
            resource: file
          })
        }
        if (attachments.length) extra.attachments = attachments
      }
      if (Object.keys(extra).length) {
        // Standard Xmind topic properties stay in the style block; app data lives in the extension.
        const properties = topicProperties(d)
        if (Object.keys(properties).length) t.style = { id: uid(), properties }
        t.extensions = [{ provider: custom, content: extra }]
      }
      if (children.length) t.children = { attached: children.map((n) => convert(n)) }
      const addSummary = (s: Summary, a: number, b: number) => {
        const id = s.uid || uid()
        ;(t.children ??= {}).summary ??= []
        t.children.summary.push({ id, class: 'topic', title: s.text })
        ;(t.summaries ??= []).push({ id: uid(), range: '(' + a + ',' + b + ')', topicId: id })
      }
      for (const s of list(d.generalization)) {
        if (s.range) addSummary(s, ...s.range)
        else if (root) addSummary(s, 0, Math.max(0, children.length - 1))
      }
      children.forEach(({ data }, i) => {
        for (const s of list(data.generalization)) if (!s.range) addSummary(s, i, i)
        const frame = data.outerFrame
        if (frame && children[i - 1]?.data.outerFrame?.groupId !== frame.groupId) {
          let end = i
          while (end + 1 < children.length && children[end + 1].data.outerFrame?.groupId === frame.groupId)
            end++
          ;(t.boundaries ??= []).push({
            id: uid(),
            title: frame.text ?? '',
            range: '(' + i + ',' + end + ')'
          })
        }
      })
      d.associativeLineTargets?.forEach((end2Id) =>
        relationships.push({
          id: uid(),
          end1Id: t.id,
          end2Id,
          title: d.associativeLineText?.[end2Id] || ''
        })
      )
      return t
    }
    const { theme, line, background } = sheet
    const rootTopic = convert(sheet.root, true)
    if (sheet.floatingTopics?.length) {
      // Native Xmind floating topics live next to the attached tree.
      ;(rootTopic.children ??= {}).detached = sheet.floatingTopics.map(detachedTopic)
    }
    return {
      id: sheet.id,
      class: 'sheet',
      title: sheet.title,
      rootTopic,
      relationships,
      theme: { id: uid(), title: themes[theme].name },
      extensions: [{ provider: custom, content: { theme, line, background } }]
    }
  })
  zip.file('content.json', JSON.stringify(content))
  zip.file(
    'metadata.json',
    JSON.stringify({
      creator: { name: 'Ymind', version: '1.0' },
      dataStructureVersion: '2',
      layoutEngineVersion: '3',
      activeSheetId: book.sheets[0].id
    })
  )
  zip.file('manifest.json', JSON.stringify({ 'file-entries': entries }))
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
}

function legacy(xml: string) {
  if (/<!DOCTYPE/i.test(xml) || XMLValidator.validate(xml) !== true) throw new Error('无效的 Xmind 8 XML')
  const parser = new XMLParser({
    ignoreAttributes: false,
    removeNSPrefix: true,
    parseTagValue: false,
    trimValues: false
  })
  const doc = parser.parse(xml)['xmap-content']
  function topic(t: Obj): Obj {
    const groups = list<Obj>(t.children?.topics)
    const attachedGroups = groups.filter((g) => !g['@_type'] || g['@_type'] === 'attached')
    const detachedGroups = groups.filter((g) => g['@_type'] === 'detached')
    return {
      id: t['@_id'],
      title: t.title,
      structureClass: t['@_structure-class'],
      href: t['@_href'],
      labels: list(t.labels?.label),
      notes: { plain: { content: t.notes?.plain } },
      markers: list<Obj>(t['marker-refs']?.['marker-ref']).map((m) => ({ markerId: m['@_marker-id'] })),
      // Xmind 8 stores a floating topic's canvas position as <position x=".." y=".."/>.
      ...(t.position && typeof t.position === 'object'
        ? { position: { x: t.position['@_x'], y: t.position['@_y'] } }
        : {}),
      children: {
        attached: attachedGroups.flatMap((g) => list<Obj>(g.topic).map(topic)),
        detached: detachedGroups.flatMap((g) => list<Obj>(g.topic).map(topic))
      }
    }
  }
  return list<Obj>(doc?.sheet)
    .filter((s) => s.topic)
    .map((s) => ({
      id: s['@_id'],
      title: s.title,
      rootTopic: topic(s.topic)
    }))
}

function extension(t: Obj): Obj {
  const extensions = list<Obj>(t.extensions)
  return (
    extensions.find((e) => e?.provider === custom)?.content ||
    extensions.find((e) => e?.provider === legacyCustom)?.content ||
    {}
  )
}
function readOptions(s: Obj): Pick<SheetData, 'theme' | 'background' | 'line'> {
  return {
    theme: Object.hasOwn(themes, s.theme) ? s.theme : 'classic',
    background: color(s.background),
    line: ['straight', 'direct', 'curve'].includes(s.line) ? s.line : undefined
  }
}
function validate(book: Workbook) {
  if (!book.sheets.length) throw new Error('未找到有效画布')
  const sheets = new Set<string>()
  for (const sheet of book.sheets) {
    if (sheets.has(sheet.id)) sheet.id = uid()
    sheets.add(sheet.id)
    const ids = new Set<string>()
    walk(sheet.root, ({ data: d }) => {
      if (!d.uid || ids.has(d.uid)) d.uid = uid()
      ids.add(d.uid)
    })
  }
  return book
}

export async function decodeXmind(input: Uint8Array | ArrayBuffer | Blob): Promise<Workbook> {
  const zip = await JSZip.loadAsync(input instanceof Blob ? await input.arrayBuffer() : input)
  const json = zip.file('content.json'),
    xml = zip.file('content.xml')
  if (!json && !xml) throw new Error('文件缺少 content.json 或 content.xml')
  // Check declared expansion before allocating buffers. Read only the chosen content
  // file and referenced raster assets, including on archives with large attachments.
  let remaining = 192 * 1024 * 1024
  function reserve(file: JSZip.JSZipObject) {
    const meta = file as JSZip.JSZipObject & { _data?: { uncompressedSize?: number } }
    remaining -= meta._data?.uncompressedSize ?? 0
    if (remaining < 0) throw new Error('解压后的画布或图片过大')
  }
  reserve((json ?? xml)!)
  const content = json
    ? JSON.parse((await json.async('string')).replace(/^\uFEFF/, ''))
    : legacy(await xml!.async('string'))
  if (!Array.isArray(content)) throw new Error('无法识别 Xmind 工作簿')
  const pictures = new Map<string, Promise<string>>()
  const resources = new Map<string, Promise<string | null>>()
  /** Read a referenced audio/attachment resource once, within the shared memory budget. */
  function loadResource(path: string): Promise<string | null> {
    const safe = resourcePath(path)
    if (!safe) return Promise.resolve(null)
    let pending = resources.get(safe)
    if (!pending) {
      pending = (async () => {
        const file = zip.file(safe)
        if (!file) return null
        reserve(file)
        const base64 = normalizeBase64(await file.async('base64'))
        return isBase64(base64) ? base64 : null
      })()
      resources.set(safe, pending)
    }
    return pending
  }
  async function readTopic(t: Obj): Promise<Topic> {
    if (!t || typeof t !== 'object') throw new Error('主题数据不完整')
    const data: TopicData = { uid: str(t.id) || uid(), text: str(t.title), ...readStyle(t) }
    if (t.branch === 'folded') data.expand = false
    if (t.notes?.plain?.content) data.note = str(t.notes.plain.content)
    if (t.labels?.length) data.tag = list(t.labels).map(str)
    if (t.href) data.hyperlink = link(t.href)
    if (t.markers?.length)
      data.icon = list<Obj>(t.markers)
        .map((m) => str(m.markerId))
        .filter(Boolean)
        .map(fromMarker)
    const path = str(t.image?.src).replace(/^xap:\/?/, '')
    const img = /^resources\/[^/]+\.(png|gif|jpe?g|webp|svg)$/i.exec(path)
    const file = img && zip.file(path)
    if (file) {
      reserve(file)
      if (!pictures.has(path)) pictures.set(path, file.async('base64').then(normalizeBase64))
      data.image = 'data:' + imageMime(img[1]) + ';base64,' + (await pictures.get(path)!)
      data.imageSize = { width: Number(t.image.width) || 160, height: Number(t.image.height) || 100 }
    }
    const ext = extension(t)
    if (typeof ext.formula === 'string' && ext.formula.trim())
      data.formula = ext.formula.trim().slice(0, MAX_FORMULA_LENGTH)
    if (typeof ext.imageTitle === 'string' && ext.imageTitle.trim())
      data.imageTitle = ext.imageTitle.slice(0, 200)
    if (ext.audio && typeof ext.audio === 'object') {
      const a = ext.audio as Obj
      const resource = resourcePath(a.resource)
      const base64 = resource ? await loadResource(resource) : null
      if (base64 && base64Bytes(base64) <= AUDIO_LIMIT) {
        const extName = AUDIO_EXTENSIONS.includes(fileExtension(resource))
          ? fileExtension(resource)
          : audioExtension(str(a.mime), str(a.name))
        const audio: TopicAudio = {
          name: safeFileName(str(a.name) || '语音备注.' + extName, '语音备注.' + extName),
          mime: normalizeAudioMime(str(a.mime), extName),
          dataBase64: base64
        }
        const duration = Number(a.duration)
        if (Number.isFinite(duration) && duration > 0) audio.duration = Math.round(duration * 10) / 10
        data.audio = audio
      }
    }
    if (Array.isArray(ext.attachments)) {
      const attachments: TopicAttachment[] = []
      for (const raw of ext.attachments.slice(0, ATTACHMENT_MAX)) {
        if (!raw || typeof raw !== 'object') continue
        const a = raw as Obj
        const resource = resourcePath(a.resource)
        if (!resource) continue
        const base64 = await loadResource(resource)
        if (!base64) continue
        const size = base64Bytes(base64)
        if (size > ATTACHMENT_LIMIT) continue
        attachments.push({
          id: str(a.id) || uid(),
          name: safeFileName(str(a.name) || resource.split('/').pop() || '附件', '附件'),
          mime: str(a.mime) || 'application/octet-stream',
          size,
          dataBase64: base64
        })
      }
      if (attachments.length) data.attachments = attachments
    }
    const children = await Promise.all(list<Obj>(t.children?.attached).map(readTopic))
    for (const s of list<Obj>(t.summaries)) {
      const ref = list<Obj>(t.children?.summary).find((r) => r.id === s.topicId)
      const bounds = range(s.range)
      const single = bounds && bounds[0] === bounds[1] && children[bounds[0]]
      const owner = single ? single.data : data
      const summary: Summary = {
        uid: str(s.topicId) || uid(),
        text: str(ref?.title ?? s.title ?? s.text),
        range: !single && bounds && bounds[1] < children.length ? bounds : null
      }
      owner.generalization = [...list(owner.generalization), summary]
    }
    for (const frame of list<Obj>(t.boundaries)) {
      const bounds = range(frame.range)
      if (!bounds) continue
      const groupId = str(frame.id) || uid()
      children
        .slice(bounds[0], bounds[1] + 1)
        .forEach((n) => (n.data.outerFrame = { groupId, text: str(frame.title) }))
    }
    return { data, children }
  }
  const sheets = await Promise.all(
    content.map(async (s: Obj, i: number) => {
      const root = await readTopic(s.rootTopic)
      const nodes = new Map<string, TopicData>()
      walk(root, ({ data }) => nodes.set(data.uid, data))
      for (const r of list<Obj>(s.relationships)) {
        const from = nodes.get(r.end1Id)
        if (!from || !nodes.has(r.end2Id) || r.end1Id === r.end2Id) continue
        ;(from.associativeLineTargets ??= []).push(r.end2Id)
        from.associativeLineText = { ...from.associativeLineText, [r.end2Id]: str(r.title) }
      }
      const hint = String(s.theme?.title || s.theme || '')
      const theme =
        Object.keys(themes).find((key) => themes[key as keyof typeof themes].name === hint) ??
        (/dark|黑/i.test(hint) ? 'dark' : hint)
      const floatingTopics = uniqueFloating(
        list<Obj>(s.rootTopic.children?.detached).map((t) => readFloating(t))
      )
      return {
        id: str(s.id) || uid(),
        title: str(s.title) || '画布 ' + (i + 1),
        root,
        layout: getLayout(str(s.rootTopic.structureClass || s.structureClass)),
        ...readOptions({ theme, ...extension(s) }),
        ...(floatingTopics.length ? { floatingTopics } : {})
      }
    })
  )
  return validate({ sheets })
}

// Accept our JSON workbooks, simple-mind-map full data, or a single bare tree.
// Only pass plain node data to the editor, never imported rich HTML or executable options.
export function decodeJson(text: string): Workbook {
  const raw = JSON.parse(text.replace(/^\uFEFF/, ''))
  function parseNode(t: Obj): Topic {
    const d = t?.data
    if (typeof d?.text !== 'string') throw new Error('无法识别 JSON 主题')
    const data: TopicData = { uid: str(d.uid) || uid(), text: d.text, ...style(d) }
    if (d.note) data.note = str(d.note)
    if (d.hyperlink) data.hyperlink = link(d.hyperlink)
    if (d.expand === false) data.expand = false
    if (d.icon) data.icon = list(d.icon).map(str)
    if (d.tag) data.tag = list<Obj | string>(d.tag).map((x) => (typeof x === 'string' ? x : str(x.text)))
    if (imageRE.test(str(d.image))) {
      const img = imageData(d.image)
      if (img) {
        data.image = 'data:image/' + img.mime + ';base64,' + img.data
        data.imageSize = { width: +d.imageSize?.width || 160, height: +d.imageSize?.height || 100 }
      }
    }
    if (typeof d.imageTitle === 'string' && d.imageTitle.trim())
      data.imageTitle = d.imageTitle.slice(0, 200)
    if (typeof d.formula === 'string' && d.formula.trim())
      data.formula = d.formula.trim().slice(0, MAX_FORMULA_LENGTH)
    if (d.audio && typeof d.audio === 'object' && isBase64(d.audio.dataBase64)) {
      const payload = normalizeBase64(d.audio.dataBase64)
      const bytes = base64Bytes(payload)
      if (bytes > 0 && bytes <= AUDIO_LIMIT) {
        const ext = audioExtension(str(d.audio.mime), str(d.audio.name))
        const audio: TopicAudio = {
          name: safeFileName(str(d.audio.name) || '语音备注.' + ext, '语音备注.' + ext),
          mime: normalizeAudioMime(str(d.audio.mime), ext),
          dataBase64: payload
        }
        const duration = Number(d.audio.duration)
        if (Number.isFinite(duration) && duration > 0) audio.duration = Math.round(duration * 10) / 10
        data.audio = audio
      }
    }
    if (Array.isArray(d.attachments)) {
      const attachments: TopicAttachment[] = []
      for (const raw of d.attachments.slice(0, ATTACHMENT_MAX)) {
        if (!raw || typeof raw !== 'object' || !isBase64(raw.dataBase64)) continue
        const payload = normalizeBase64(raw.dataBase64)
        const size = base64Bytes(payload)
        if (size > ATTACHMENT_LIMIT) continue
        attachments.push({
          id: str(raw.id) || uid(),
          name: safeFileName(str(raw.name), '附件'),
          mime: str(raw.mime) || 'application/octet-stream',
          size,
          dataBase64: payload
        })
      }
      if (attachments.length) data.attachments = attachments
    }
    if (d.generalization)
      data.generalization = list<Obj>(d.generalization).map((s) => ({
        text: str(s.text),
        uid: str(s.uid) || uid(),
        range: range('(' + s.range + ')') ?? null
      }))
    if (d.outerFrame)
      data.outerFrame = { groupId: str(d.outerFrame.groupId) || uid(), text: str(d.outerFrame.text) }
    if (d.associativeLineTargets) {
      data.associativeLineTargets = list(d.associativeLineTargets).map(str)
      data.associativeLineText = Object.fromEntries(
        data.associativeLineTargets.map((id) => [id, str(d.associativeLineText?.[id])])
      )
    }
    return { data, children: list<Obj>(t.children).map(parseNode) }
  }
  return validate({
    sheets: list<Obj>(raw?.sheets ?? raw).map((s, i) => {
      const floatingTopics = Array.isArray(s.floatingTopics)
        ? uniqueFloating(s.floatingTopics.map((f: unknown) => readFloatingJson(f)))
        : []
      return {
        id: str(s.id) || uid(),
        title: str(s.title) || '画布 ' + (i + 1),
        layout: Object.hasOwn(layouts, s.layout) ? s.layout : 'mindMap',
        ...readOptions(s),
        ...(floatingTopics.length ? { floatingTopics } : {}),
        root: parseNode(s.root ?? s)
      }
    })
  })
}
