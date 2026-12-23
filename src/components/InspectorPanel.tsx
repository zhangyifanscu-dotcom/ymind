import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AudioLines,
  Bold,
  Check,
  ChevronDown,
  Download,
  FileText,
  ImagePlus,
  Italic,
  Mic,
  MousePointer2,
  Paperclip,
  Square,
  Trash2,
  Upload,
  X
} from 'lucide-react'
import type { MapNode } from 'simple-mind-map'
import {
  layouts,
  themes,
  uid,
  type Layout,
  type SheetData,
  type TopicAttachment,
  type TopicAudio,
  type TopicData,
  type Theme,
  type Line
} from '../model'
import { markerGroups, markerSrc } from './MindMapCanvas'
import { stickersOf, stickerCategories, type Sticker, type StickerCategory } from '../utils/stickers'
import { formulaPresets, formulaToPng, renderFormulaHtml } from '../utils/formula'
import {
  ATTACHMENT_LIMIT,
  ATTACHMENT_MAX,
  AUDIO_EXTENSIONS,
  AUDIO_LIMIT,
  audioExtension,
  base64Bytes,
  fileExtension,
  formatBytes,
  formatDuration,
  normalizeAudioMime,
  probeAudioDuration,
  readBlobBase64,
  saveBinaryFile
} from '../utils/media'

export type Settings = Partial<Pick<SheetData, 'theme' | 'layout' | 'background' | 'line'>>
type Diagram = [string, number[][]]
const diagrams: Record<Layout, Diagram> = {
  mindMap: [
    'M22 15C13 15 17 5 7 5M22 15C13 15 17 25 7 25M30 15C39 15 35 5 45 5M30 15C39 15 35 25 45 25',
    [
      [26, 15],
      [7, 5],
      [7, 25],
      [45, 5],
      [45, 25]
    ]
  ],
  logicalStructure: [
    'M11 15H41M18 15C32 15 22 5 41 5M18 15C32 15 22 25 41 25',
    [
      [10, 15],
      [41, 5],
      [41, 15],
      [41, 25]
    ]
  ],
  logicalStructureLeft: [
    'M11 15H41M34 15C20 15 30 5 11 5M34 15C20 15 30 25 11 25',
    [
      [42, 15],
      [11, 5],
      [11, 15],
      [11, 25]
    ]
  ],
  organizationStructure: [
    'M26 5V25M7 25V15H45V25',
    [
      [26, 5],
      [7, 25],
      [26, 25],
      [45, 25]
    ]
  ],
  catalogOrganization: [
    'M8 6H42M8 6V25H21M8 16H21M32 6V25H45M32 16H45',
    [
      [8, 6],
      [36, 6],
      [21, 16],
      [21, 25],
      [45, 16],
      [45, 25]
    ]
  ],
  fishbone: [
    'M6 15H50M25 15L18 4M25 15L18 26M42 15L35 4M42 15L35 26',
    [
      [7, 15],
      [18, 4],
      [35, 4],
      [18, 26],
      [35, 26]
    ]
  ],
  timeline: [
    'M2 15H50M9 15V5M26 15V25M43 15V5',
    [
      [9, 5],
      [26, 25],
      [43, 5]
    ]
  ]
}
export function DiagramIcon({ id }: { id: Layout }) {
  const [path, nodes] = diagrams[id]
  return (
    <svg viewBox="0 0 52 30" width="48" height="29" aria-hidden>
      <path d={path} stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinejoin="round" />
      {nodes.map(([x, y], i) => (
        <rect
          key={i}
          x={x - (i ? 5 : 7)}
          y={y - (i ? 2.7 : 4)}
          width={i ? 10 : 14}
          height={i ? 5.4 : 8}
          rx={2}
          fill="currentColor"
          opacity={i ? 0.72 : 1}
        />
      ))}
    </svg>
  )
}
export function LayoutGrid({ sheet, change }: { sheet: SheetData; change: (value: Settings) => void }) {
  return (
    <div className="layouts">
      {(Object.keys(layouts) as Layout[]).map((id) => (
        <button
          key={id}
          className={sheet.layout === id ? 'chosen' : ''}
          onClick={() => change({ layout: id })}
        >
          <DiagramIcon id={id} />
          {layouts[id]}
        </button>
      ))}
    </div>
  )
}

function Color({
  label,
  value,
  onChange
}: {
  label: string
  value: string
  onChange: (color: string) => void
}) {
  const hex = /^#[a-f\d]{6}$/i.test(value) ? value : '#ffffff'
  return (
    <label className="row">
      {label}
      <span className="color">
        <i style={{ background: hex }} />
        {value === 'transparent' ? '透明' : hex.toUpperCase()}
        <ChevronDown size={14} />
        <input type="color" value={hex} aria-label={label} onChange={(e) => onChange(e.target.value)} />
      </span>
    </label>
  )
}
interface Props {
  sheet: SheetData
  change: (value: Settings) => void
  tab: 'canvas' | 'node'
  setTab: (tab: 'canvas' | 'node') => void
  nodes: MapNode[]
  edit: (data: Partial<TopicData>) => void
  upload: () => void
  notify: (message: string) => void
  close: () => void
}
function CanvasOptions({ sheet, change }: Props) {
  const preset = themes[sheet.theme]
  return (
    <>
      <section>
        <h3>布局结构</h3>
        <LayoutGrid sheet={sheet} change={change} />
      </section>
      <section>
        <h3>主题风格</h3>
        <div className="themes">
          {(Object.keys(themes) as Theme[]).map((id) => {
            const t = themes[id]
            return (
              <button
                key={id}
                className={sheet.theme === id ? 'chosen' : ''}
                onClick={() => change({ theme: id, background: undefined })}
              >
                <span className="palette" style={{ background: t.bg }}>
                  {[t.root, ...t.colors.slice(0, 3)].map((c, i) => (
                    <i key={i} style={{ background: c }} />
                  ))}
                </span>
                {t.name}
                {sheet.theme === id && <Check size={13} />}
              </button>
            )
          })}
        </div>
      </section>
      <section>
        <h3>画布样式</h3>
        <Color
          label="背景颜色"
          value={sheet.background || preset.bg}
          onChange={(background) => change({ background })}
        />
        <div className="row">
          连线样式
          <div className="segments">
            {(['curve', 'straight', 'direct'] as Line[]).map((id, i) => (
              <button
                title={['曲线', '折线', '直线'][i]}
                key={id}
                className={(sheet.line || 'curve') === id ? 'chosen' : ''}
                onClick={() => change({ line: id })}
              >
                <svg width="25" height="18" viewBox="0 0 25 18">
                  <path
                    d={['M2 15C16 15 9 3 23 3', 'M2 15H12V3H23', 'M2 15L23 3'][i]}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
            ))}
          </div>
        </div>
      </section>
    </>
  )
}
const shapes = {
  rectangle: '矩形',
  roundedRectangle: '胶囊形',
  ellipse: '椭圆形',
  diamond: '菱形',
  parallelogram: '平行四边形',
  octagonalRectangle: '八角矩形'
}

function StickerPicker({ onPick }: { onPick: (sticker: Sticker) => void }) {
  const [category, setCategory] = useState<StickerCategory>(stickerCategories[0])
  return (
    <>
      <div className="sticker-tabs" role="tablist" aria-label="贴纸分类">
        {stickerCategories.map((name) => (
          <button
            key={name}
            type="button"
            role="tab"
            aria-selected={category === name}
            className={category === name ? 'chosen' : ''}
            onClick={() => setCategory(name)}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="sticker-grid" role="group" aria-label={category + '贴纸'}>
        {stickersOf(category).map((sticker) => (
          <button
            key={sticker.id}
            type="button"
            className="sticker-cell"
            data-sticker={sticker.id}
            title={sticker.name}
            onClick={() => onPick(sticker)}
          >
            <img src={sticker.dataUrl} alt={sticker.name} width={52} height={52} draggable={false} />
            <span>{sticker.name}</span>
          </button>
        ))}
      </div>
    </>
  )
}

function FormulaSection({
  data,
  edit,
  notify
}: {
  data: TopicData
  edit: (data: Partial<TopicData>) => void
  notify: (message: string) => void
}) {
  const [latex, setLatex] = useState(data.formula || '')
  const [busy, setBusy] = useState(false)
  const applied = Boolean(data.formula)
  const preview = useMemo(() => renderFormulaHtml(latex), [latex])
  useEffect(() => {
    setLatex(data.formula || '')
  }, [data.formula])
  const apply = () => {
    if (preview.error) return notify(preview.error)
    edit({ formula: latex.trim() })
    notify('已应用数学公式')
  }
  const clear = () => {
    setLatex('')
    if (applied) {
      edit({ formula: undefined })
      notify('已清除数学公式')
    }
  }
  const insertImage = async () => {
    if (preview.error || busy) return
    setBusy(true)
    try {
      const image = await formulaToPng(latex)
      edit({
        formula: latex.trim(),
        image: image.dataUrl,
        imageSize: { width: image.width, height: image.height },
        imageTitle: '数学公式'
      })
      notify('已应用公式并插入为图片')
    } catch (error) {
      notify('公式图片生成失败：' + (error as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <section id="formula">
      <h3>
        数学公式
        {applied && <small className="field-tag">已应用</small>}
      </h3>
      <div className="formula-presets" aria-label="常用公式">
        {formulaPresets.map((preset) => (
          <button
            key={preset.latex}
            type="button"
            className="formula-preset"
            title={preset.label + '：' + preset.latex}
            onClick={() => setLatex(preset.latex)}
          >
            {preset.latex}
          </button>
        ))}
      </div>
      <textarea
        id="formula-input"
        className="formula-input"
        rows={3}
        spellCheck={false}
        autoComplete="off"
        placeholder="输入 LaTeX，例如 \frac{a}{b}"
        aria-label="LaTeX 公式"
        value={latex}
        onChange={(event) => setLatex(event.target.value)}
      />
      <div className={'formula-preview' + (preview.error ? ' is-error' : '')} aria-live="polite">
        {preview.error ? (
          <span className="formula-error">{preview.error}</span>
        ) : (
          <span className="formula-render" dangerouslySetInnerHTML={{ __html: preview.html }} />
        )}
      </div>
      <div className="inline formula-actions">
        <button type="button" className="secondary" disabled={Boolean(preview.error)} onClick={apply}>
          应用
        </button>
        <button type="button" className="secondary" disabled={!applied && !latex} onClick={clear}>
          清除
        </button>
      </div>
      <button
        type="button"
        className="secondary formula-image"
        disabled={Boolean(preview.error) || busy}
        title="把公式渲染成高清透明 PNG 并放到主题上，画布和导出文件里都能看到"
        onClick={() => void insertImage()}
      >
        {busy ? '正在生成…' : '插入为公式图片'}
      </button>
      <p className="field-hint">公式会随文档保存，并在演说模式中重新排版渲染。</p>
    </section>
  )
}

function AudioSection({
  audio,
  edit,
  notify
}: {
  audio?: TopicAudio
  edit: (data: Partial<TopicData>) => void
  notify: (message: string) => void
}) {
  const [recording, setRecording] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const recorder = useRef<MediaRecorder | null>(null)
  const stream = useRef<MediaStream | null>(null)
  const chunks = useRef<Blob[]>([])
  const ticker = useRef<number>()
  const alive = useRef(true)
  const fileInput = useRef<HTMLInputElement>(null)

  function clearTicker() {
    if (ticker.current !== undefined) {
      window.clearInterval(ticker.current)
      ticker.current = undefined
    }
  }
  function releaseStream() {
    stream.current?.getTracks().forEach((track) => track.stop())
    stream.current = null
  }
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      clearTicker()
      const active = recorder.current
      if (active && active.state !== 'inactive') {
        active.ondataavailable = null
        active.onstop = null
        try {
          active.stop()
        } catch {
          /* already stopped */
        }
      }
      recorder.current = null
      releaseStream()
    }
  }, [])

  async function startRecording() {
    if (recording) return
    let media: MediaStream | undefined
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined')
        throw new Error('当前环境不支持录音')
      media = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (!alive.current) {
        media.getTracks().forEach((track) => track.stop())
        return
      }
      const startedAt = Date.now()
      const active = new MediaRecorder(media)
      const mime = active.mimeType || 'audio/webm'
      stream.current = media
      recorder.current = active
      chunks.current = []
      active.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.current.push(event.data)
      }
      active.onstop = () => {
        clearTicker()
        releaseStream()
        recorder.current = null
        if (!alive.current) return
        setRecording(false)
        const seconds = Math.max(0.1, (Date.now() - startedAt) / 1000)
        const raw = new Blob(chunks.current, { type: mime })
        chunks.current = []
        if (!raw.size) return notify('没有录到声音，请再试一次')
        if (raw.size > AUDIO_LIMIT) return notify('录音超过 8 MB，请缩短录音后再试')
        void readBlobBase64(raw)
          .then((dataBase64) => {
            if (!alive.current) return
            const ext = audioExtension(mime, '')
            const stamp = new Date().toTimeString().slice(0, 8).replace(/:/g, '')
            const next: TopicAudio = {
              name: '语音备注-' + stamp + '.' + ext,
              mime: normalizeAudioMime(mime, ext),
              dataBase64,
              duration: Math.round(seconds * 10) / 10
            }
            edit({ audio: next })
            notify('已保存语音备注 · ' + formatDuration(seconds))
          })
          .catch(() => notify('无法保存录音'))
      }
      active.start()
      setElapsed(0)
      setRecording(true)
      ticker.current = window.setInterval(() => {
        if (alive.current) setElapsed((Date.now() - startedAt) / 1000)
      }, 200)
    } catch {
      media?.getTracks().forEach((track) => track.stop())
      releaseStream()
      recorder.current = null
      notify('无法访问麦克风，请检查权限或改为导入音频文件')
    }
  }
  function stopRecording() {
    const active = recorder.current
    if (active && active.state !== 'inactive') active.stop()
  }
  async function importAudio(file: File) {
    const ext = fileExtension(file.name)
    if (!AUDIO_EXTENSIONS.includes(ext)) return notify('仅支持 MP3、WAV、M4A、OGG 或 WebM 音频')
    if (file.size > AUDIO_LIMIT) return notify('音频文件不能超过 8 MB')
    if (file.size === 0) return notify('音频文件为空')
    try {
      const dataBase64 = await readBlobBase64(file)
      if (!alive.current) return
      if (base64Bytes(dataBase64) > AUDIO_LIMIT) return notify('音频文件不能超过 8 MB')
      const duration = await probeAudioDuration(file)
      if (!alive.current) return
      const next: TopicAudio = {
        name: file.name,
        mime: normalizeAudioMime(file.type, ext),
        dataBase64,
        ...(duration ? { duration } : {})
      }
      edit({ audio: next })
      notify('已导入音频 · ' + file.name)
    } catch {
      notify('无法读取音频文件')
    }
  }
  async function exportAudio() {
    if (!audio) return
    try {
      const saved = await saveBinaryFile(
        audio.name || '语音备注.' + audioExtension(audio.mime, audio.name),
        audio.dataBase64
      )
      if (saved) notify('已导出 · ' + saved.split(/[\\/]/).pop())
    } catch (error) {
      notify('导出失败：' + (error as Error).message)
    }
  }
  function removeAudio() {
    edit({ audio: undefined })
    notify('已删除语音备注')
  }
  const mime = audio ? normalizeAudioMime(audio.mime, audioExtension(audio.mime, audio.name)) : ''
  return (
    <section id="audio">
      <h3>语音备注</h3>
      <div className="inline audio-controls">
        {recording ? (
          <button type="button" className="secondary recording" onClick={stopRecording}>
            <Square size={12} fill="currentColor" />
            停止录音
            <b className="rec-time">{formatDuration(elapsed)}</b>
          </button>
        ) : (
          <button type="button" className="secondary" onClick={() => void startRecording()}>
            <Mic size={15} />
            开始录音
          </button>
        )}
        <button type="button" className="secondary" onClick={() => fileInput.current?.click()}>
          <Upload size={14} />
          导入音频
        </button>
        <input
          ref={fileInput}
          hidden
          type="file"
          data-role="audio-input"
          accept=".mp3,.wav,.m4a,.ogg,.webm,audio/mpeg,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a,audio/ogg,audio/webm"
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) void importAudio(file)
            event.target.value = ''
          }}
        />
      </div>
      {recording && (
        <p className="field-hint recording-hint" role="status">
          <i aria-hidden /> 正在录音 {formatDuration(elapsed)}，停止后自动保存
        </p>
      )}
      {audio ? (
        <div className="audio-card">
          <div className="audio-meta">
            <AudioLines size={16} aria-hidden />
            <span className="audio-name" title={audio.name}>
              {audio.name}
            </span>
            {audio.duration ? <em>{formatDuration(audio.duration)}</em> : null}
          </div>
          <audio controls preload="metadata" src={'data:' + mime + ';base64,' + audio.dataBase64} />
          <div className="inline audio-actions">
            <button type="button" className="secondary" onClick={() => void exportAudio()}>
              <Download size={14} />
              导出音频
            </button>
            <button type="button" onClick={removeAudio}>
              <Trash2 size={14} />
              删除
            </button>
          </div>
        </div>
      ) : (
        !recording && <p className="field-hint">可直接录音，或导入不超过 8 MB 的 MP3 / WAV / M4A / OGG / WebM 音频。</p>
      )}
    </section>
  )
}

function AttachmentSection({
  attachments,
  edit,
  notify
}: {
  attachments: TopicAttachment[]
  edit: (data: Partial<TopicData>) => void
  notify: (message: string) => void
}) {
  const fileInput = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)

  async function add(files: File[]) {
    if (!files.length || busy) return
    const room = ATTACHMENT_MAX - attachments.length
    if (room <= 0) return notify('每个主题最多添加 10 个附件')
    setBusy(true)
    const added: TopicAttachment[] = []
    let skipNotice = ''
    for (const file of files.slice(0, room)) {
      if (file.size > ATTACHMENT_LIMIT) {
        skipNotice = '「' + file.name + '」超过 10 MB，未添加'
        notify(skipNotice)
        continue
      }
      try {
        const dataBase64 = await readBlobBase64(file)
        const size = base64Bytes(dataBase64)
        if (!dataBase64 || size > ATTACHMENT_LIMIT) {
          skipNotice = '「' + file.name + '」超过 10 MB，未添加'
          notify(skipNotice)
          continue
        }
        added.push({
          id: uid(),
          name: file.name,
          mime: file.type || 'application/octet-stream',
          size: file.size || size,
          dataBase64
        })
      } catch {
        skipNotice = '无法读取「' + file.name + '」'
        notify(skipNotice)
      }
    }
    setBusy(false)
    if (files.length > room) notify('每个主题最多添加 10 个附件，仅添加前 ' + room + ' 个')
    else if (added.length && !skipNotice) notify('已添加 ' + added.length + ' 个附件')
    if (added.length) edit({ attachments: [...attachments, ...added] })
  }
  async function save(attachment: TopicAttachment) {
    try {
      const saved = await saveBinaryFile(attachment.name, attachment.dataBase64)
      if (saved) notify('已保存 · ' + saved.split(/[\\/]/).pop())
    } catch (error) {
      notify('保存失败：' + (error as Error).message)
    }
  }
  function remove(id: string) {
    edit({ attachments: attachments.filter((attachment) => attachment.id !== id) })
    notify('已删除附件')
  }
  return (
    <section id="attachment">
      <h3>
        文件附件
        <small className="field-tag">
          {attachments.length}/{ATTACHMENT_MAX}
        </small>
      </h3>
      <button
        type="button"
        className="secondary attachment-add"
        disabled={attachments.length >= ATTACHMENT_MAX || busy}
        onClick={() => fileInput.current?.click()}
      >
        <Paperclip size={15} />
        {busy ? '正在读取…' : '添加附件'}
      </button>
      <input
        ref={fileInput}
        hidden
        type="file"
        multiple
        data-role="attachment-input"
        onChange={(event) => {
          const files = Array.from(event.target.files || [])
          if (files.length) void add(files)
          event.target.value = ''
        }}
      />
      {attachments.length > 0 ? (
        <ul className="attachment-list">
          {attachments.map((attachment) => (
            <li key={attachment.id} className="attachment-row" data-attachment={attachment.name}>
              <FileText size={16} aria-hidden />
              <span className="attachment-info">
                <b title={attachment.name}>{attachment.name}</b>
                <small>{formatBytes(attachment.size)}</small>
              </span>
              <span className="attachment-actions">
                <button
                  type="button"
                  className="secondary"
                  title={'保存 ' + attachment.name}
                  onClick={() => void save(attachment)}
                >
                  <Download size={13} />
                  保存
                </button>
                <button
                  type="button"
                  title={'删除 ' + attachment.name}
                  onClick={() => remove(attachment.id)}
                >
                  <Trash2 size={13} />
                  删除
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="field-hint">可添加任意类型的本地文件，单个不超过 10 MB，每个主题最多 10 个。</p>
      )}
    </section>
  )
}

function NodeOptions({ nodes, edit, upload, notify }: Props) {
  const [tag, setTag] = useState('')
  const [open, setOpen] = useState(false)
  const n = nodes[0]
  if (!n)
    return (
      <div className="empty">
        <MousePointer2 size={30} />
        选择主题后即可编辑样式和内容
      </div>
    )
  const data = n.getData()
  const icons = data.icon || [],
    tags = data.tag || []
  const get = (key: keyof TopicData) => data[key] ?? n.getStyle(key)
  const add = () => {
    if (tag.trim() && !tags.includes(tag.trim())) edit({ tag: [...tags, tag.trim()] })
    setTag('')
  }
  const toggle = (icon: string) => {
    const group = icon.split('_')[0]
    edit({
      icon: icons.includes(icon)
        ? icons.filter((x) => x !== icon)
        : [...icons.filter((x) => x.split('_')[0] !== group), icon]
    })
  }
  return (
    <>
      <section>
        <h3>{nodes.length > 1 ? '已选 ' + nodes.length + ' 个主题' : '主题样式'}</h3>
        <label className="row">
          形状
          <select value={get('shape')} onChange={(e) => edit({ shape: e.target.value })}>
            {Object.entries(shapes).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <Color
          label="填充颜色"
          value={data.fillColor || n.shapeNode?.fill() || get('fillColor')}
          onChange={(fillColor) => edit({ fillColor })}
        />
        <Color label="文字颜色" value={get('color')} onChange={(color) => edit({ color })} />
        <div className="row">
          字号与字形
          <div className="inline">
            <select
              aria-label="字号"
              value={get('fontSize')}
              onChange={(e) => edit({ fontSize: +e.target.value })}
            >
              {[
                ...new Set([
                  10,
                  12,
                  14,
                  15,
                  16,
                  17,
                  18,
                  20,
                  22,
                  24,
                  26,
                  28,
                  32,
                  36,
                  42,
                  48,
                  56,
                  64,
                  get('fontSize')
                ])
              ]
                .sort((a, b) => a - b)
                .map((s) => (
                  <option key={s}>{s}</option>
                ))}
            </select>
            <button
              title="加粗"
              className={get('fontWeight') === 'bold' ? 'on' : ''}
              onClick={() => edit({ fontWeight: get('fontWeight') === 'bold' ? 'normal' : 'bold' })}
            >
              <Bold size={16} />
            </button>
            <button
              title="斜体"
              className={get('fontStyle') === 'italic' ? 'on' : ''}
              onClick={() => edit({ fontStyle: get('fontStyle') === 'italic' ? 'normal' : 'italic' })}
            >
              <Italic size={16} />
            </button>
          </div>
        </div>
        <Color
          label="边框颜色"
          value={get('borderColor')}
          onChange={(borderColor) => edit({ borderColor, borderWidth: get('borderWidth') || 1 })}
        />
        {(['borderWidth', 'borderRadius'] as const).map((k, i) => (
          <label key={k} className="row">
            {i ? '圆角' : '边框宽度'}
            <input
              type="range"
              min={0}
              max={i ? 40 : 10}
              value={get(k)}
              onChange={(e) => edit({ [k]: Number(e.target.value) })}
            />
            <output>{get(k)} px</output>
          </label>
        ))}
      </section>
      <section id="icon">
        <h3>
          图标
          {icons.length > 0 && (
            <button className="clear" onClick={() => edit({ icon: [] })}>
              清除
            </button>
          )}
        </h3>
        {markerGroups.map(([label, ...items]) => (
          <div className="markers" key={label}>
            <span>{label}</span>
            {items.map((id, i) => (
              <button
                key={id}
                className={icons.includes(id) ? 'on' : ''}
                onClick={() => toggle(id)}
                title={label + ' ' + (i + 1)}
              >
                <img width={18} height={18} src={markerSrc(id)} />
              </button>
            ))}
          </div>
        ))}
      </section>
      <section id="tag">
        <h3>标签</h3>
        <div className="tags">
          {tags.map((t, i) => (
            <button key={i} onClick={() => edit({ tag: tags.filter((_, j) => i !== j) })}>
              {t}
              <X size={12} />
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            add()
          }}
        >
          <input
            placeholder="输入标签，回车添加"
            value={tag}
            onChange={(e) => setTag(e.target.value)}
          />
          <button type="submit">添加</button>
        </form>
      </section>
      <section id="note">
        <h3>备注</h3>
        <textarea
          rows={4}
          placeholder="添加备注…"
          value={data.note || ''}
          onChange={(e) => edit({ note: e.target.value })}
        />
      </section>
      <section id="hyperlink">
        <h3>超链接</h3>
        <input
          placeholder="https://"
          value={data.hyperlink || ''}
          onChange={(e) => edit({ hyperlink: e.target.value })}
        />
        <input
          placeholder="链接标题"
          value={data.hyperlinkTitle || ''}
          onChange={(e) => edit({ hyperlinkTitle: e.target.value.replace(/[<>]/g, '') })}
        />
        {data.hyperlink && !/^https?:\/\//i.test(data.hyperlink) && (
          <small>仅支持打开 HTTP 和 HTTPS 链接</small>
        )}
      </section>
      <section id="image">
        <h3>图片</h3>
        {data.image && (
          <img
            src={data.image}
            className="thumb"
            onClick={() => setOpen(!open)}
              style={{ maxHeight: open ? 400 : 100 }}
          />
        )}
        <div className="inline">
          <button className="secondary" onClick={upload}>
            <ImagePlus size={16} />
            {data.image ? '替换图片' : '插入图片'}
          </button>
          {data.image && <button onClick={() => edit({ image: '', imageSize: undefined })}>移除</button>}
        </div>
      </section>
      <section id="sticker">
        <h3>贴纸插画</h3>
        <StickerPicker
          onPick={(sticker) => {
            edit({
              image: sticker.dataUrl,
              imageSize: { width: sticker.width, height: sticker.height },
              imageTitle: sticker.name
            })
            notify('已添加贴纸「' + sticker.name + '」')
          }}
        />
        <p className="field-hint">点击贴纸即可放到所选主题上，可随文档保存并参与图片和 PDF 导出。</p>
      </section>
      <FormulaSection data={data} edit={edit} notify={notify} />
      <AudioSection audio={data.audio} edit={edit} notify={notify} />
      <AttachmentSection attachments={data.attachments || []} edit={edit} notify={notify} />
    </>
  )
}
export function InspectorPanel(props: Props) {
  return (
    <aside className="inspector">
      <div className="tabs">
        <button className={props.tab === 'canvas' ? 'active' : ''} onClick={() => props.setTab('canvas')}>
          画布
        </button>
        <button className={props.tab === 'node' ? 'active' : ''} onClick={() => props.setTab('node')}>
          节点
        </button>
        <button title="关闭格式面板" onClick={props.close}>
          <X size={16} />
        </button>
      </div>
      <div className="scroll" key={props.tab}>
        {props.tab === 'canvas' ? (
          <CanvasOptions {...props} />
        ) : (
          <NodeOptions key={props.nodes[0]?.getData().uid} {...props} />
        )}
      </div>
    </aside>
  )
}
