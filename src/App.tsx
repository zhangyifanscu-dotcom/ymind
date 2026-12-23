import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Braces,
  ChevronsDownUp,
  ChevronsUpDown,
  ClipboardPaste,
  Copy,
  Crosshair,
  Focus,
  GitBranchPlus,
  History,
  Maximize,
  Mic,
  Paperclip,
  Pencil,
  Plus,
  Presentation,
  Redo2,
  Scissors,
  Shapes,
  Sigma,
  Sparkles,
  Spline,
  SquareDashed,
  Sticker,
  StickyNote,
  Tag,
  Trash2,
  Undo2,
  X
} from 'lucide-react'
import type MindMap from 'simple-mind-map'
import type { MapNode } from 'simple-mind-map'
import { MindMapCanvas } from './components/MindMapCanvas'
import { ContextMenu, type ContextMenuEntry, type ContextMenuState } from './components/ContextMenu'
import { Toolbar, type View, type Insert } from './components/Toolbar'
import { OutlinePanel, SearchBar } from './components/OutlinePanel'
import { InspectorPanel, type Settings } from './components/InspectorPanel'
import { SheetBar } from './components/SheetBar'
import { PresentationOverlay } from './components/PresentationOverlay'
import { TemplateGalleryModal, type GalleryTemplate } from './components/TemplateGalleryModal'
import { OnboardingModal } from './components/OnboardingModal'
import { ConfirmModal, type ConfirmMode, type Decision } from './components/ConfirmModal'
import { AboutModal } from './components/AboutModal'
import { UpdateBanner, UpdateModal, type AvailableUpdate } from './components/UpdateModal'
import { AiPanel, type AiNodeAction, type AiPanelRequest } from './components/AiPanel'
import {
  newSheet,
  duplicate,
  uid,
  walk,
  type Workbook,
  type Topic,
  type TopicData,
  type FloatingTopic
} from './model'
import {
  baseName,
  openDesktopFile,
  openDocument,
  openRecentDocument,
  writeDocument,
  type Format,
  type OpenedDocument
} from './utils/files'
import {
  clearRecovery,
  parseRecovery,
  readRecovery,
  recoveryTime,
  serializeRecovery,
  writeRecovery,
  type RecoverySnapshot
} from './utils/recovery'
import {
  addCustomTemplate,
  createCustomTemplate,
  deleteCustomTemplate,
  loadCustomTemplates,
  persistCustomTemplates,
  type CustomTemplate
} from './utils/customTemplates'
import { instantiateTemplate } from './utils/templates'
import { getOnboardingSeen, setOnboardingSeen } from './utils/onboarding'
import { setFullScreen as setNativeFullScreen } from './utils/fullscreen'
import { printMap } from './utils/print'
import type { MenuCommand, OpenedFile, RecentFile } from '../electron/api'

const AUTOSAVE_DELAY = 2500
const FLOATING_DEFAULT_TEXT = '自由主题'
const floatingColorPresets: {
  id: string
  label: string
  swatch: string
  fillColor?: string
  color?: string
}[] = [
  { id: 'default', label: '默认', swatch: '#ffffff', fillColor: undefined, color: undefined },
  { id: 'blue', label: '蓝', swatch: '#e3eeff', fillColor: '#e3eeff', color: '#1d4ed8' },
  { id: 'green', label: '绿', swatch: '#dcf5e8', fillColor: '#dcf5e8', color: '#12694b' },
  { id: 'orange', label: '橙', swatch: '#ffedd5', fillColor: '#ffedd5', color: '#a8530b' },
  { id: 'purple', label: '紫', swatch: '#eee4ff', fillColor: '#eee4ff', color: '#6b3bc4' }
]
const recoveryLabel = (snapshot: RecoverySnapshot) =>
  snapshot.filePath ? snapshot.filePath.split(/[\\/]/).pop() || snapshot.filePath : snapshot.name || '未命名导图'

export function App() {
  const [book, setBook] = useState<Workbook>(() => ({ sheets: [newSheet(1)] }))
  const [index, setIndex] = useState(0)
  const [revision, reload] = useState(0)
  const [file, setFile] = useState('')
  const [name, setName] = useState('未命名导图')
  const [dirty, setDirty] = useState(false)
  const changes = useRef(0)
  const [map, setMap] = useState<MindMap>()
  const [selection, select] = useState<MapNode[]>([])
  const [floatingSelectedUid, setFloatingSelectedUid] = useState<string | null>(null)
  const [floatingEditingUid, setFloatingEditingUid] = useState<string | null>(null)
  const [history, setHistory] = useState<[boolean, boolean]>([false, false])
  const [scale, zoom] = useState(100)
  const [views, setViews] = useState({ outline: false, search: false, inspector: true, mini: false })
  const [tab, setTab] = useState<'canvas' | 'node'>('canvas')
  const [message, setMessage] = useState('')
  const [backedUpAt, setBackedUpAt] = useState<number>()
  const [recovery, setRecovery] = useState<RecoverySnapshot | null>(null)
  const [recentFiles, setRecentFiles] = useState<RecentFile[]>([])
  const [backupTick, setBackupTick] = useState(0)
  const [zen, setZen] = useState(false)
  const [presenting, setPresenting] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const [galleryOpen, setGalleryOpen] = useState(false)
  const [onboardingOpen, setOnboardingOpen] = useState(false)
  const [aboutOpen, setAboutOpen] = useState(false)
  const [update, setUpdate] = useState<AvailableUpdate | null>(null)
  const [updateOpen, setUpdateOpen] = useState(false)
  const [checking, setChecking] = useState(false)
  const [updateStatus, setUpdateStatus] = useState('')
  const manualRequested = useRef(false)

  useEffect(() => {
    const api = window.electronAPI
    if (!api || onboardingOpen || manualRequested.current) return
    let active = true
    const timer = window.setTimeout(async () => {
      if (manualRequested.current) return
      const result = await api.checkForUpdates({ manual: false }).catch(() => null)
      if (active && !manualRequested.current && result?.status === 'update-available') setUpdate(result)
    }, 5000)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [onboardingOpen])

  function dismissUpdate() {
    setUpdateOpen(false)
    setUpdate(null)
  }

  async function checkUpdates() {
    const api = window.electronAPI
    if (!api || checking) return
    manualRequested.current = true
    setChecking(true)
    setUpdateStatus('')
    if (!aboutOpen) notify('正在检查更新…')
    const result = await api.checkForUpdates({ manual: true }).catch(() => null)
    setChecking(false)
    if (result?.status === 'update-available') {
      setAboutOpen(false)
      setUpdate(result)
      setUpdateOpen(true)
      return
    }
    const message = result?.status === 'up-to-date'
      ? '当前已是最新版本 v' + result.currentVersion
      : result?.status === 'error' ? result.message : '检查更新失败，请稍后重试'
    setUpdateStatus(message)
    if (!aboutOpen) notify(message)
  }
  const [myTemplates, setMyTemplates] = useState<CustomTemplate[]>([])
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null)
  const [aiOpen, setAiOpen] = useState(false)
  const [aiRequest, setAiRequest] = useState<AiPanelRequest | null>(null)
  const fullscreenRequest = useRef(0)
  const backupEpoch = useRef(0)
  const timer = useRef<number>()
  const busy = useRef(false)
  const filePicker = useRef<HTMLInputElement>(null)
  const imagePicker = useRef<HTMLInputElement>(null)
  const mapSheetId = useRef('')
  const aiBridge = useRef({
    readRoot: (_sheetId: string): Topic | undefined => undefined,
    applyRoot: (_sheetId: string, _root: Topic) => {},
    replaceMap: async (_root: Topic) => false,
    appendCanvas: (_root: Topic) => {}
  })
  const histories = useRef(new Map<string, { history: string[]; activeHistoryIndex: number }>())
  const sheet = book.sheets[index]
  const count = useMemo(() => {
    let n = 0
    walk(sheet.root, () => n++)
    return n
  }, [sheet.root])
  const title = file ? baseName(file) : name
  const aiSelection = selection.find((node) => !node.isGeneralization) ?? selection[0]
  const aiSelectedUid = aiSelection?.getData().uid ?? null

  function notify(text: string) {
    clearTimeout(timer.current)
    setMessage(text)
    timer.current = window.setTimeout(() => setMessage(''), 3200)
  }
  function mark() {
    changes.current++
    setDirty(true)
    // Editing the current document is an implicit "ignore" for a pending recovery offer.
    setRecovery((pending) => (pending ? null : pending))
  }
  /** Capture whether a node, a sheet name or the search box is being edited. */
  function editingText() {
    if (map?.renderer.textEdit.isShowTextEdit()) return true
    const el = document.activeElement as HTMLElement | null
    return !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))
  }
  async function applyFullscreen(flag: boolean) {
    const request = ++fullscreenRequest.current
    const actual = await setNativeFullScreen(flag)
    if (request === fullscreenRequest.current) setFullscreen(actual)
  }
  function stopEditing() {
    // Hiding the edit box commits the text, just like clicking onto the canvas.
    map?.renderer.textEdit.hideEditTextBox()
  }
  function enterZen() {
    if (presenting) return
    stopEditing()
    setContextMenu(null)
    setZen(true)
    void applyFullscreen(true)
  }
  function exitZen() {
    setZen(false)
    void applyFullscreen(false)
  }
  function enterPresentation() {
    stopEditing()
    setContextMenu(null)
    setZen(false)
    setPresenting(true)
    void applyFullscreen(true)
  }
  function exitPresentation() {
    setPresenting(false)
    void applyFullscreen(false)
  }
  function toggleFullscreen() {
    void applyFullscreen(!fullscreen)
  }
  function patch(value: Settings | { root: Topic }) {
    mark()
    setBook((b) => ({ sheets: b.sheets.map((s, i) => (i === index ? { ...s, ...value } : s)) }))
  }
  function toggle(id: View) {
    setViews((v) => ({ ...v, [id]: !v[id] }))
    if (id === 'inspector' && !views.inspector) {
      setAiOpen(false)
      setAiRequest(null)
    }
  }
  function resetView(i: number) {
    setContextMenu(null)
    select([])
    setFloatingSelectedUid(null)
    setFloatingEditingUid(null)
    setIndex(i)
    setTab('canvas')
    zoom(100)
    setHistory([false, false])
    setViews((v) => ({ ...v, search: false }))
  }
  /** simple-mind-map's live map-layer matrix, used to convert pointer to canvas coordinates. */
  function viewportTransform() {
    const tr = map?.view.getTransformData().transform
    const scale = tr?.scaleX ?? tr?.a ?? 1
    return {
      scale: Number.isFinite(scale) && scale > 0 ? scale : 1,
      x: tr?.translateX ?? tr?.e ?? 0,
      y: tr?.translateY ?? tr?.f ?? 0
    }
  }
  function clientToCanvas(clientX: number, clientY: number) {
    if (!map) return null
    const rect = map.el.getBoundingClientRect()
    const t = viewportTransform()
    return {
      x: (clientX - rect.left - t.x) / t.scale,
      y: (clientY - rect.top - t.y) / t.scale
    }
  }
  function clearMapSelection() {
    if (map?.renderer.activeNodeList.length) map.execCommand('CLEAR_ACTIVE_NODE')
  }
  function createFloatingAt(x: number, y: number) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return
    const next: FloatingTopic = {
      uid: uid(),
      text: FLOATING_DEFAULT_TEXT,
      x: Math.round(x),
      y: Math.round(y)
    }
    mark()
    setBook((b) => ({
      sheets: b.sheets.map((s, i) =>
        i === index ? { ...s, floatingTopics: [...(s.floatingTopics ?? []), next] } : s
      )
    }))
    clearMapSelection()
    setFloatingSelectedUid(next.uid)
    setFloatingEditingUid(next.uid)
    setContextMenu(null)
  }
  function addFloatingAtCenter() {
    if (!map) return
    const rect = map.el.getBoundingClientRect()
    const t = viewportTransform()
    const count = sheet.floatingTopics?.length ?? 0
    const offset = (count % 5) * 28
    createFloatingAt(
      (rect.width / 2 - t.x) / t.scale - 48 + offset,
      (rect.height / 2 - t.y) / t.scale + 62 + offset
    )
  }
  function selectFloating(id: string | null) {
    if (id === floatingSelectedUid) {
      if (id) clearMapSelection()
      return
    }
    if (floatingEditingUid) {
      const active = document.activeElement as HTMLElement | null
      if (active && active.tagName === 'INPUT' && active.closest('.floating-topic')) active.blur()
      setFloatingEditingUid(null)
    }
    setFloatingSelectedUid(id)
    if (id) clearMapSelection()
  }
  function editFloating(id: string | null) {
    if (!id) {
      setFloatingEditingUid(null)
      return
    }
    if (!sheet.floatingTopics?.some((f) => f.uid === id)) return
    clearMapSelection()
    setFloatingSelectedUid(id)
    setFloatingEditingUid(id)
    setContextMenu(null)
  }
  function updateFloating(id: string, patch: Partial<FloatingTopic>) {
    if (!sheet.floatingTopics?.some((f) => f.uid === id)) return
    mark()
    setBook((b) => ({
      sheets: b.sheets.map((s, i) => {
        if (i !== index) return s
        return {
          ...s,
          floatingTopics: (s.floatingTopics ?? []).map((f) => {
            if (f.uid !== id) return f
            const next: FloatingTopic = { ...f, ...patch }
            if (next.fillColor == null) delete next.fillColor
            if (next.color == null) delete next.color
            return next
          })
        }
      })
    }))
  }
  function deleteFloating(id: string) {
    if (!sheet.floatingTopics?.some((f) => f.uid === id)) return
    mark()
    setBook((b) => ({
      sheets: b.sheets.map((s, i) => {
        if (i !== index) return s
        const remaining = (s.floatingTopics ?? []).filter((f) => f.uid !== id)
        const next = { ...s }
        if (remaining.length) next.floatingTopics = remaining
        else delete next.floatingTopics
        return next
      })
    }))
    if (floatingSelectedUid === id) setFloatingSelectedUid(null)
    if (floatingEditingUid === id) setFloatingEditingUid(null)
    if (contextMenu?.kind === 'floating' && contextMenu.uid === id) setContextMenu(null)
  }
  function duplicateFloating(id: string) {
    const source = sheet.floatingTopics?.find((f) => f.uid === id)
    if (!source) return
    const copy: FloatingTopic = { ...source, uid: uid(), x: source.x + 28, y: source.y + 28 }
    mark()
    setBook((b) => ({
      sheets: b.sheets.map((s, i) =>
        i === index ? { ...s, floatingTopics: [...(s.floatingTopics ?? []), copy] } : s
      )
    }))
    clearMapSelection()
    setFloatingEditingUid(null)
    setFloatingSelectedUid(copy.uid)
    setContextMenu(null)
  }
  function ready(instance: MindMap) {
    setMap(instance)
    mapSheetId.current = sheet.id
    const state = histories.current.get(sheet.id)
    if (state) {
      Object.assign(instance.command, state)
      setHistory([state.activeHistoryIndex > 0, state.activeHistoryIndex + 1 < state.history.length])
    }
  }
  function snapshot(): Workbook {
    if (!map) return book
    map.renderer.textEdit.hideEditTextBox()
    map.command.originAddHistory()
    const { history, activeHistoryIndex } = map.command
    histories.current.set(sheet.id, { history, activeHistoryIndex })
    const sheets = book.sheets.slice()
    sheets[index] = { ...sheet, root: map.getData() }
    return { sheets }
  }
  /** Side-effect-free capture of every sheet for the autosave snapshot. */
  function backupSnapshot(): Workbook {
    if (!map) return book
    const sheets = book.sheets.slice()
    sheets[index] = { ...sheet, root: map.getData() }
    return { sheets }
  }
  /** Forget the pending backup: a save, a new document or an explicit ignore. */
  function discardRecovery() {
    backupEpoch.current++
    setBackedUpAt(undefined)
    setRecovery(null)
    // Re-arm the autosave effect: a save can clear the old snapshot while newer edits remain dirty.
    setBackupTick((tick) => tick + 1)
    return clearRecovery().catch(() => {})
  }
  const pendingConfirm = useRef(false)
  const [confirmation, setConfirmation] = useState<{
    mode: ConfirmMode
    name: string
    onDecision: (choice: Decision) => void
  } | null>(null)

  function ask(mode: ConfirmMode, name: string): Promise<Decision> {
    if (pendingConfirm.current) return Promise.resolve('cancel')
    pendingConfirm.current = true
    return new Promise((resolve) => {
      setConfirmation({
        mode,
        name,
        onDecision(choice) {
          pendingConfirm.current = false
          setConfirmation(null)
          resolve(choice)
        }
      })
    })
  }

  async function confirmDiscard(mode: 'discard' | 'close' = 'discard') {
    if (busy.current || pendingConfirm.current) return false
    if (!dirty && !map?.renderer.textEdit.isShowTextEdit()) return true
    const choice = await ask(mode, title)
    if (choice === 'save') return save()
    if (choice !== 'discard') return false
    if (mode === 'close') {
      setDirty(false)
      await discardRecovery()
    }
    return true
  }

  // File pickers and IPC may complete after a newer edit has rendered.
  const latestDiscard = useRef(confirmDiscard)
  latestDiscard.current = confirmDiscard
  useEffect(() => {
    const api = window.electronAPI
    return api?.onCloseRequest(async () => {
      if (await latestDiscard.current('close')) api.confirmCloseWindow()
    })
  }, [])

  function replace(next: Workbook, options: { path?: string; name?: string; dirty?: boolean } = {}) {
    histories.current.clear()
    setBook(next)
    setFile(options.path ?? '')
    setName(options.name ?? '未命名导图')
    setDirty(!!options.dirty)
    changes.current++
    reload((n) => n + 1)
    resetView(0)
    discardRecovery()
  }
  async function create() {
    if (await confirmDiscard()) replace({ sheets: [newSheet(1)] })
  }
  function openTemplates() {
    stopEditing()
    setContextMenu(null)
    setGalleryOpen(true)
  }
  /** Open the Quick-Start Tutorial at step 1 from the File menu or About modal. */
  function openOnboarding() {
    stopEditing()
    setContextMenu(null)
    setAboutOpen(false)
    setOnboardingOpen(true)
  }
  /** Every dismissal path (skip, finish, Esc, X, backdrop) remembers the tutorial. */
  function closeOnboarding() {
    setOnboardingOpen(false)
    void setOnboardingSeen(true).catch(() => {})
  }
  function openAbout() {
    setUpdateStatus('')
    stopEditing()
    setContextMenu(null)
    setOnboardingOpen(false)
    setAboutOpen(true)
  }
  /** Template card 「新建使用」: replace the workbook with a clean templated sheet. */
  async function useTemplate(template: GalleryTemplate) {
    if (!(await confirmDiscard())) return false
    const next = instantiateTemplate(template)
    replace({ sheets: [next] }, { name: template.name, dirty: false })
    setGalleryOpen(false)
    notify('已从模板新建 · ' + template.name)
    return true
  }
  /** Template card 「插入画布」: append a fresh sheet and switch to it. */
  function insertTemplate(template: GalleryTemplate) {
    if (busy.current) return
    const next = snapshot()
    const created = instantiateTemplate(template)
    const taken = new Set(next.sheets.map((item) => item.title))
    let title = template.name
    for (let n = 2; taken.has(title); n++) title = template.name + ' (' + n + ')'
    created.title = title
    next.sheets = [...next.sheets, created]
    mark()
    setBook(next)
    resetView(next.sheets.length - 1)
    setGalleryOpen(false)
    notify('已插入画布 · ' + title)
  }
  async function saveCurrentAsTemplate(name: string, description: string) {
    try {
      if (busy.current) return { ok: false, error: '正在处理其他操作，请稍后再试' }
      const current = snapshot()
      const template = createCustomTemplate(current.sheets[index] ?? sheet, name, description)
      const next = addCustomTemplate(myTemplates, template)
      await persistCustomTemplates(next)
      setMyTemplates(next)
      return { ok: true }
    } catch (e) {
      return { ok: false, error: (e as Error).message || '保存失败，请重试' }
    }
  }
  async function removeCustomTemplate(id: string) {
    try {
      const next = deleteCustomTemplate(myTemplates, id)
      await persistCustomTemplates(next)
      setMyTemplates(next)
      return { ok: true }
    } catch (e) {
      return { ok: false, error: (e as Error).message || '删除失败，请重试' }
    }
  }
  function rememberRecent(path: string) {
    const api = window.electronAPI
    if (!api) return
    void api.addRecentFile(path).then(setRecentFiles).catch(() => {})
  }
  function adopt(result: OpenedDocument) {
    if (result.markdown) {
      // Markdown is an import, not a save target: keep `file` empty so Ctrl+S asks for `.xmind`.
      replace(result.book, { name: baseName(result.path) || 'Markdown', dirty: true })
      notify('已导入 Markdown · ' + (result.path.split(/[\\/]/).pop() || result.path))
    } else {
      replace(result.book, { path: result.path })
      rememberRecent(result.path)
    }
  }
  async function open(dropped?: File) {
    if (busy.current) return
    if (!window.electronAPI && !dropped) return filePicker.current?.click()
    busy.current = true
    try {
      const result = await openDocument(dropped)
      busy.current = false
      if (result && await latestDiscard.current()) adopt(result)
    } catch (e) {
      notify('打开失败 · ' + (e as Error).message)
    } finally {
      busy.current = false
    }
  }
  async function openRecent(path: string) {
    const api = window.electronAPI
    if (!api || !(await confirmDiscard())) return
    busy.current = true
    try {
      adopt(await openRecentDocument(await api.openRecentFile(path)))
    } catch (e) {
      notify('打开失败 · ' + (e as Error).message)
      void api.getRecentFiles().then(setRecentFiles).catch(() => {})
    } finally {
      busy.current = false
    }
  }
  /**
   * Files handed over by the main process: the cold command-line argument,
   * a second instance, or macOS open-file. The latest render's callback lives
   * in a ref so the mount-time IPC listener always sees the current document.
   */
  const incomingFile = useRef<(file: OpenedFile) => void>(() => {})
  incomingFile.current = async (opened: OpenedFile) => {
    if (busy.current || pendingConfirm.current) {
      // A save/open is still in flight; retry with the freshest state shortly.
      window.setTimeout(() => incomingFile.current(opened), 80)
      return
    }
    if (!(await confirmDiscard())) return
    busy.current = true
    void (async () => {
      try {
        const result = await openDesktopFile(opened)
        adopt(result)
        if (!result.markdown) notify('已打开 · ' + (result.path.split(/[\\/]/).pop() || result.path))
      } catch (e) {
        notify('打开失败 · ' + (e as Error).message)
      } finally {
        busy.current = false
      }
    })()
  }
  /** Native macOS File-menu commands reuse the same guarded handlers as the toolbar. */
  const menuCommand = useRef<(command: MenuCommand) => void>(() => {})
  menuCommand.current = (command) => {
    // Mirror the keyboard handler: modal overlays own the shortcuts while open.
    if (pendingConfirm.current || presenting || galleryOpen || onboardingOpen || aboutOpen || updateOpen) return
    if (command === 'check-updates') return void checkUpdates()
    if (command === 'new') create()
    else if (command === 'open') void open()
    else if (command === 'save') void save()
    else if (command === 'save-as') void save(undefined, true)
    else if (command === 'print') void printCurrentSheet()
    else if (command === 'about') openAbout()
  }
  function clearRecent() {
    const api = window.electronAPI
    if (!api) return
    void api
      .clearRecentFiles()
      .then(() => setRecentFiles([]))
      .catch(() => notify('清空最近记录失败'))
  }
  function restoreRecovery(snapshot: RecoverySnapshot) {
    histories.current.clear()
    changes.current++
    setBook(snapshot.book)
    setFile(snapshot.filePath)
    setName(snapshot.name || '未命名导图')
    setDirty(true)
    reload((n) => n + 1)
    resetView(snapshot.index)
    setRecovery(null)
    setBackedUpAt(snapshot.savedAt)
  }
  async function save(format?: Format, as = false) {
    if (!map || busy.current) return false
    busy.current = true
    try {
      const output = format ?? (/\.json$/i.test(file) ? 'json' : 'xmind')
      const current = snapshot()
      const serial = changes.current
      const path = await writeDocument(current, map, output, title, format || as ? undefined : file)
      if (!path) return false
      if (!format || as) {
        setFile(path)
        if (serial === changes.current) setDirty(false)
        await discardRecovery()
      }
      if (output === 'xmind' || output === 'json') rememberRecent(path)
      notify(
        (window.electronAPI ? (format && !as ? '已导出' : '已保存') : '已下载') +
          ' · ' +
          path.split(/[\\/]/).pop()
      )
      return serial === changes.current
    } catch (e) {
      notify('保存失败 · ' + (e as Error).message)
      return false
    } finally {
      busy.current = false
    }
  }
  async function printCurrentSheet() {
    if (!map || busy.current) return
    busy.current = true
    try {
      stopEditing()
      const dataUrl = await map.export('png', false, 'Mind Map')
      if (!dataUrl?.startsWith('data:image/png;base64,')) throw new Error('无法生成打印图片')
      await printMap(dataUrl, title)
    } catch (e) {
      notify('打印失败 · ' + ((e as Error).message || String(e)))
    } finally {
      busy.current = false
    }
  }
  function switchSheet(i: number) {
    if (index === i) return
    setBook(snapshot())
    resetView(i)
  }
  async function manage(action: 'add' | 'delete' | 'copy' | 'rename', value?: string) {
    const next = snapshot()
    let target = index
    if (action === 'delete') {
      if (next.sheets.length < 2 || (await ask('delete', sheet.title)) !== 'delete') return
      next.sheets.splice(index, 1)
      histories.current.delete(sheet.id)
      target = Math.min(index, next.sheets.length - 1)
    } else if (action === 'rename') next.sheets[index].title = value!
    else {
      let n = 1
      while (next.sheets.some((s) => s.title === '画布 ' + n)) n++
      target = next.sheets.push(action === 'add' ? newSheet(n) : duplicate(next.sheets[index])) - 1
    }
    mark()
    setBook(next)
    if (action !== 'rename') resetView(target)
  }
  function command(key: string) {
    if (!map) return
    map.execCommand(key)
  }
  function edit(data: Partial<TopicData>) {
    if (!map) return
    for (const n of selection) n.setStyles(data)
    select([...selection])
  }
  function inspect(id: string) {
    setAiOpen(false)
    setAiRequest(null)
    setTab('node')
    setViews((v) => ({ ...v, inspector: true }))
    requestAnimationFrame(() => {
      const section = document.getElementById(id)
      section?.scrollIntoView({ block: 'center' })
      section?.querySelector<HTMLElement>('input,textarea')?.focus({ preventScroll: true })
    })
  }
  function insert(id: Insert) {
    if (!map) return
    if (id === 'floating') {
      addFloatingAtCenter()
      return
    }
    const nodes = map.renderer.activeNodeList
    if (id === 'child' || id === 'sibling') {
      if (!nodes.length) map.renderer.root.active()
      command(id === 'child' || nodes[0]?.isRoot ? 'INSERT_CHILD_NODE' : 'INSERT_NODE')
      return
    }
    if (!nodes.length) return notify('请先选择一个主题')
    if (['summary', 'frame'].includes(id) && nodes.every((n) => n.isRoot || n.isGeneralization))
      return notify('请选择非中心的分支主题')
    switch (id) {
      case 'summary':
        command('ADD_GENERALIZATION')
        break
      case 'frame':
        map.outerFrame.addOuterFrame()
        break
      case 'relation':
        map.associativeLine.createLineFromActiveNode()
        notify('请点击目标主题，按 Esc 取消')
        break
      case 'image':
        imagePicker.current?.click()
        break
      default:
        inspect(id)
    }
  }
  function openContextMenu(
    event: { clientX: number; clientY: number },
    node?: MapNode,
    floatingUid?: string
  ) {
    if (!map || presenting) return
    if (floatingUid) {
      selectFloating(floatingUid)
      setContextMenu({ kind: 'floating', uid: floatingUid, x: event.clientX, y: event.clientY })
    } else if (node) {
      // simple-mind-map activates the right-clicked node before emitting
      // node_contextmenu; keep this guard for programmatic callers.
      if (!map.renderer.activeNodeList.includes(node)) node.active()
      setContextMenu({ kind: 'node', uid: node.getData().uid, x: event.clientX, y: event.clientY })
    } else {
      setContextMenu({ kind: 'canvas', x: event.clientX, y: event.clientY })
    }
  }
  function contextNode(): MapNode | undefined {
    if (!contextMenu || contextMenu.kind !== 'node') return undefined
    return (
      map?.renderer.activeNodeList.find((node) => node.getData().uid === contextMenu.uid) ??
      selection.find((node) => node.getData().uid === contextMenu.uid)
    )
  }
  function contextFloating(): FloatingTopic | undefined {
    if (!contextMenu || contextMenu.kind !== 'floating') return undefined
    return sheet.floatingTopics?.find((f) => f.uid === contextMenu.uid)
  }
  function contextEntries(): ContextMenuEntry[] {
    if (!contextMenu || !map) return []
    if (contextMenu.kind === 'canvas') {
      return [
        {
          kind: 'item',
          id: 'add-floating',
          label: '添加自由主题',
          icon: Shapes,
          onSelect: () => {
            const point = clientToCanvas(contextMenu.x, contextMenu.y)
            if (point) createFloatingAt(point.x, point.y)
          }
        },
        { kind: 'divider', id: 'canvas-d0' },
        { kind: 'item', id: 'center', label: '居中显示', icon: Crosshair, onSelect: () => map.renderer.setRootNodeCenter() },
        { kind: 'item', id: 'fit', label: '适应画布', icon: Maximize, onSelect: () => map.view.fit() },
        { kind: 'item', id: 'expand-all', label: '展开全部', icon: ChevronsUpDown, onSelect: () => command('EXPAND_ALL') },
        { kind: 'item', id: 'collapse-all', label: '收起全部', icon: ChevronsDownUp, onSelect: () => command('UNEXPAND_ALL') },
        { kind: 'divider', id: 'canvas-d1' },
        { kind: 'item', id: 'undo', label: '撤销', icon: Undo2, shortcut: 'Ctrl+Z', disabled: !history[0], onSelect: () => command('BACK') },
        { kind: 'item', id: 'redo', label: '重做', icon: Redo2, shortcut: 'Ctrl+Y', disabled: !history[1], onSelect: () => command('FORWARD') },
        { kind: 'divider', id: 'canvas-d2' },
        { kind: 'item', id: 'zen', label: '专注模式', icon: Focus, shortcut: 'F11', onSelect: enterZen },
        { kind: 'item', id: 'present', label: '演说模式', icon: Presentation, shortcut: 'F5', onSelect: enterPresentation }
      ]
    }
    if (contextMenu.kind === 'floating') {
      const floating = contextFloating()
      if (!floating) return []
      const colorItems: ContextMenuEntry[] = floatingColorPresets.map((preset) => ({
        kind: 'item',
        id: 'floating-color-' + preset.id,
        label: preset.label,
        swatch: preset.swatch,
        onSelect: () =>
          updateFloating(floating.uid, { fillColor: preset.fillColor, color: preset.color })
      }))
      return [
        { kind: 'item', id: 'floating-edit', label: '编辑文字', icon: Pencil, shortcut: 'Enter', onSelect: () => editFloating(floating.uid) },
        { kind: 'item', id: 'floating-copy', label: '复制自由主题', icon: Copy, onSelect: () => duplicateFloating(floating.uid) },
        { kind: 'divider', id: 'floating-d1' },
        { kind: 'heading', id: 'floating-colors', label: '颜色' },
        ...colorItems,
        { kind: 'divider', id: 'floating-d2' },
        { kind: 'item', id: 'floating-delete', label: '删除', icon: Trash2, shortcut: 'Delete', danger: true, onSelect: () => deleteFloating(floating.uid) }
      ]
    }
    const node = contextNode()
    if (!node) return []
    const data = node.getData()
    const locked = node.isRoot || node.isGeneralization
    // Folded branches render no MapNode children, but their raw data keeps them.
    const hasChildren = (node.nodeData?.children?.length ?? node.children?.length ?? 0) > 0
    const collapsed = data.expand === false
    const insertItems: ContextMenuEntry[] = [
      { kind: 'item', id: 'insert-child', label: '插入子主题', icon: GitBranchPlus, shortcut: 'Tab', disabled: node.isGeneralization, onSelect: () => command('INSERT_CHILD_NODE') },
      { kind: 'item', id: 'insert-sibling', label: '插入同级主题', icon: Plus, shortcut: 'Enter', disabled: locked, onSelect: () => command('INSERT_NODE') },
      { kind: 'divider', id: 'node-d1' },
      { kind: 'item', id: 'copy', label: '复制', icon: Copy, shortcut: 'Ctrl+C', onSelect: () => map.renderer.copy() },
      { kind: 'item', id: 'cut', label: '剪切', icon: Scissors, shortcut: 'Ctrl+X', disabled: node.isRoot, onSelect: () => map.renderer.cut() },
      { kind: 'item', id: 'paste', label: '粘贴', icon: ClipboardPaste, shortcut: 'Ctrl+V', onSelect: () => map.renderer.paste() },
      { kind: 'item', id: 'delete', label: '删除', icon: Trash2, shortcut: 'Delete', disabled: node.isRoot, danger: true, onSelect: () => command('REMOVE_NODE') },
      { kind: 'divider', id: 'node-d2' }
    ]
    if (hasChildren) {
      insertItems.push({
        kind: 'item',
        id: 'toggle-branch',
        label: collapsed ? '展开分支' : '收起分支',
        icon: collapsed ? ChevronsUpDown : ChevronsDownUp,
        onSelect: () => map.execCommand('SET_NODE_EXPAND', node, collapsed)
      })
    }
    insertItems.push(
      { kind: 'item', id: 'summary', label: '添加概要', icon: Braces, disabled: locked, onSelect: () => command('ADD_GENERALIZATION') },
      { kind: 'item', id: 'frame', label: '添加外框', icon: SquareDashed, disabled: locked, onSelect: () => map.outerFrame.addOuterFrame() },
      {
        kind: 'item',
        id: 'relation',
        label: '添加关联线',
        icon: Spline,
        onSelect: () => {
          map.associativeLine.createLineFromActiveNode()
          notify('请点击目标主题，按 Esc 取消')
        }
      },
      { kind: 'divider', id: 'node-d3' },
      { kind: 'item', id: 'note', label: '编辑备注', icon: StickyNote, onSelect: () => inspect('note') },
      { kind: 'item', id: 'tag', label: '标签', icon: Tag, onSelect: () => inspect('tag') },
      { kind: 'item', id: 'sticker', label: '贴纸插画', icon: Sticker, onSelect: () => inspect('sticker') },
      { kind: 'item', id: 'formula', label: '数学公式', icon: Sigma, onSelect: () => inspect('formula') },
      { kind: 'item', id: 'audio', label: '语音备注', icon: Mic, onSelect: () => inspect('audio') },
      { kind: 'item', id: 'attachment', label: '文件附件', icon: Paperclip, onSelect: () => inspect('attachment') },
      { kind: 'divider', id: 'node-ai' },
      {
        kind: 'item',
        id: 'ai-expand',
        label: 'AI 扩展子节点',
        icon: Sparkles,
        disabled: node.isGeneralization,
        onSelect: () => aiQuickAction('expand', data.uid)
      },
      {
        kind: 'item',
        id: 'ai-summarize',
        label: 'AI 归纳为概要',
        icon: Sparkles,
        disabled: node.isGeneralization,
        onSelect: () => aiQuickAction('summarize', data.uid)
      },
      {
        kind: 'item',
        id: 'ai-explain',
        label: 'AI 补充备注解释',
        icon: Sparkles,
        disabled: node.isGeneralization,
        onSelect: () => aiQuickAction('explain', data.uid)
      }
    )
    return insertItems
  }
  async function upload(f: File) {
    if (!/^image\/(png|jpeg|gif|webp)$/.test(f.type) || f.size > 12 * 1024 ** 2)
      return notify('请选择 12 MB 以内的 PNG、JPG、GIF 或 WebP 图片')
    try {
      const img = new Image()
      img.src = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result))
        reader.onerror = reject
        reader.readAsDataURL(f)
      })
      await img.decode()
      edit({ image: img.src, imageSize: { width: img.naturalWidth, height: img.naturalHeight } })
    } catch {
      notify('无法读取图片')
    }
  }
  /* ------------------------------- AI 助手 ------------------------------- */
  /** Latest-tree readers/writers reached through a ref, so a slow AI request
   *  always applies to the freshest book state even while the user keeps editing. */
  function aiReadRoot(sheetId: string): Topic | undefined {
    if (sheetId === sheet.id && map && mapSheetId.current === sheetId) return map.getData()
    return book.sheets.find((s) => s.id === sheetId)?.root
  }
  function aiApplyRoot(sheetId: string, nextRoot: Topic) {
    if (sheetId === sheet.id && map && mapSheetId.current === sheetId) {
      // updateData re-renders in place (keeping selection), adds an undo step and
      // emits data_change, which syncs the book through the normal onChange path.
      map.updateData(nextRoot)
      return
    }
    // The user switched sheets while the request was in flight: edit that sheet
    // in the book directly and invalidate its stored undo stack.
    histories.current.delete(sheetId)
    mark()
    setBook((b) => ({
      sheets: b.sheets.map((s) => (s.id === sheetId ? { ...s, root: nextRoot } : s))
    }))
  }
  async function aiReplaceMap(root: Topic) {
    if (!(await confirmDiscard())) return false
    const rootTitle = (root.data.text || 'AI 导图').replace(/\s+/g, ' ').trim().slice(0, 30) || 'AI 导图'
    const created = newSheet(1)
    created.title = rootTitle
    created.root = root
    replace({ sheets: [created] }, { name: rootTitle, dirty: true })
    return true
  }
  function aiAppendCanvas(root: Topic) {
    if (busy.current) return
    const next = snapshot()
    const base = (root.data.text || 'AI 导图').replace(/\s+/g, ' ').trim().slice(0, 30) || 'AI 导图'
    const taken = new Set(next.sheets.map((item) => item.title))
    let sheetTitle = base
    for (let n = 2; taken.has(sheetTitle); n++) sheetTitle = base + ' (' + n + ')'
    const created = newSheet(next.sheets.length + 1)
    created.title = sheetTitle
    created.root = root
    next.sheets = [...next.sheets, created]
    mark()
    setBook(next)
    resetView(next.sheets.length - 1)
  }
  function aiQuickAction(action: AiNodeAction, uid: string) {
    setAiRequest({ action, uid, token: Date.now() + Math.random() })
    setAiOpen(true)
    setContextMenu(null)
  }
  aiBridge.current = {
    readRoot: aiReadRoot,
    applyRoot: aiApplyRoot,
    replaceMap: aiReplaceMap,
    appendCanvas: aiAppendCanvas
  }
  useEffect(() => {
    const api = window.electronAPI
    let alive = true
    // Subscribe before consuming so a handoff that races the cold argument is
    // either delivered through the listener or queued for consumeLaunchFile.
    let stopListening: (() => void) | undefined
    let stopMenuCommands: (() => void) | undefined
    if (api) {
      stopListening = api.onOpenFile((opened) => {
        if (alive) incomingFile.current(opened)
      })
      stopMenuCommands = api.onMenuCommand((command) => {
        if (alive) menuCommand.current(command)
      })
    }
    const launch = api ? api.consumeLaunchFile() : Promise.resolve(null)
    void launch
      .then((opened) => {
        if (!alive) return
        if (opened) {
          incomingFile.current(opened)
          return
        }
        // Fresh first launch: offer the tutorial only when no document was
        // handed over by the command line / file association.
        void getOnboardingSeen()
          .then((seen) => {
            if (alive && !seen) setOnboardingOpen(true)
          })
          .catch(() => {})
      })
      .catch((e) => {
        if (alive) notify('打开失败 · ' + ((e as Error).message || String(e)))
      })
    return () => {
      alive = false
      stopListening?.()
      stopMenuCommands?.()
    }
    // IPC is exposed once by the preload; the ref keeps the callback current.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    let alive = true
    void loadCustomTemplates()
      .then((list) => {
        if (alive) setMyTemplates(list)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])
  useEffect(() => {
    let alive = true
    void readRecovery().then((raw) => {
      if (!raw) return
      const snapshot = parseRecovery(raw)
      if (snapshot) {
        if (alive) setRecovery(snapshot)
      } else void clearRecovery().catch(() => {})
    })
    const api = window.electronAPI
    if (api)
      void api
        .getRecentFiles()
        .then((list) => {
          if (alive) setRecentFiles(list)
        })
        .catch(() => {})
    return () => {
      alive = false
    }
  }, [])
  useEffect(() => {
    const sync = () => setFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [])
  useEffect(() => {
    if (!dirty || !map) return
    const epoch = backupEpoch.current
    let cancelled = false
    const timer = window.setTimeout(() => {
      if (cancelled || epoch !== backupEpoch.current) return
      const savedAt = Date.now()
      const json = serializeRecovery({ savedAt, filePath: file, name, index, book: backupSnapshot() })
      // Payloads over 16 MB (and quota errors) are skipped silently.
      if (!json || epoch !== backupEpoch.current) return
      void writeRecovery(json)
        .then(() => {
          if (!cancelled && epoch === backupEpoch.current) setBackedUpAt(savedAt)
        })
        .catch(() => {})
    }, AUTOSAVE_DELAY)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [book, index, dirty, file, name, map, backupTick])
  useEffect(() => {
    const full = (dirty ? '* ' : '') + (file ? file.split(/[\\/]/).pop() : name) + ' - Ymind'
    document.title = full
    window.electronAPI?.setWindowTitle(full)
  }, [file, dirty, name])
  useEffect(() => {
    function before(e: BeforeUnloadEvent) {
      if (dirty || map?.renderer.textEdit.isShowTextEdit()) {
        e.preventDefault()
        e.returnValue = true
      }
    }
    function key(e: KeyboardEvent) {
      if (e.isComposing) return
      // The presentation overlay owns the keyboard while it is on screen.
      if (presenting) return
      // Modal overlays own their Esc / Tab keys and block editing shortcuts.
      if (pendingConfirm.current || galleryOpen || onboardingOpen || aboutOpen || updateOpen) return
      // A selected floating topic owns Delete/Backspace/Enter/F2 (not while its input is active).
      if (floatingSelectedUid && !floatingEditingUid) {
        if (e.key === 'Delete' || e.key === 'Backspace') {
          if (!editingText()) {
            e.preventDefault()
            e.stopPropagation()
            deleteFloating(floatingSelectedUid)
            return
          }
        } else if (e.key === 'Enter' || e.key === 'F2') {
          if (!editingText()) {
            e.preventDefault()
            e.stopPropagation()
            editFloating(floatingSelectedUid)
            return
          }
        }
      }
      if (e.key === 'F11') {
        e.preventDefault()
        if (zen) exitZen()
        else enterZen()
        return
      }
      if (e.key === 'F5') {
        e.preventDefault()
        if (!editingText()) enterPresentation()
        return
      }
      if (e.key === 'Escape') {
        if (map?.associativeLine.isCreatingLine) map.associativeLine.cancelCreateLine()
        else if (zen && !editingText()) {
          e.preventDefault()
          exitZen()
          return
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        if (zen) exitZen()
        else enterZen()
        return
      }
      if (!e.ctrlKey && !e.metaKey) return
      switch (e.key.toLowerCase()) {
        case 's':
          e.preventDefault()
          void save(undefined, e.shiftKey)
          break
        case 'o':
          e.preventDefault()
          void open()
          break
        case 'n':
          e.preventDefault()
          create()
          break
        case 'f':
          e.preventDefault()
          toggle('search')
          break
        case 'p':
          e.preventDefault()
          void printCurrentSheet()
          break
      }
    }
    window.addEventListener('keydown', key, true)
    if (!window.electronAPI) window.addEventListener('beforeunload', before)
    return () => {
      window.removeEventListener('keydown', key, true)
      if (!window.electronAPI) window.removeEventListener('beforeunload', before)
    }
  })
  return (
    <div
      className={'app' + (zen ? ' zen' : '')}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        if (!pendingConfirm.current && !presenting && e.dataTransfer.files[0]) void open(e.dataTransfer.files[0])
      }}
      onMouseDown={(e) => {
        if ((e.target as Element).closest('button')) {
          e.preventDefault()
          if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
        }
      }}
    >
      <input
        hidden
        type="file"
        ref={filePicker}
        accept=".xmind,.json,.md,.markdown"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void open(f)
          e.target.value = ''
        }}
      />
      <input
        hidden
        type="file"
        ref={imagePicker}
        accept="image/png,image/jpeg,image/webp,image/gif"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void upload(f)
          e.target.value = ''
        }}
      />
      {!zen && (
        <Toolbar
          {...{ title, dirty, sheet, views, toggle, history, command, insert, save, create }}
          open={() => void open()}
          onPrint={() => void printCurrentSheet()}
          settings={patch}
          recent={recentFiles}
          openRecent={(path) => void openRecent(path)}
          clearRecent={clearRecent}
          onZen={enterZen}
          onPresent={enterPresentation}
          onTemplates={openTemplates}
          onOnboarding={openOnboarding}
          onAbout={openAbout}
          onCheckUpdates={checkUpdates}
          aiOpen={aiOpen}
          onAi={() => {
            if (aiOpen) {
              setAiOpen(false)
              setAiRequest(null)
            } else setAiOpen(true)
          }}
        />
      )}
      {!zen && recovery && (
        <div className="recovery" role="status">
          <History size={16} />
          <span className="recovery-text">
            检测到上次未保存的自动备份（{recoveryTime(recovery.savedAt)} · {recoveryLabel(recovery)}），是否恢复？
          </span>
          <button className="recovery-restore" onClick={() => restoreRecovery(recovery)}>
            恢复备份
          </button>
          <button onClick={discardRecovery}>忽略</button>
        </div>
      )}
      <main>
        {!zen && views.outline && (
          <OutlinePanel
            root={sheet.root}
            active={selection[0]?.getData().uid}
            select={(id) => map?.execCommand('GO_TARGET_NODE', id)}
            close={() => toggle('outline')}
          />
        )}
        <div className="workspace">
          <MindMapCanvas
            key={revision + ':' + sheet.id}
            sheet={sheet}
            mini={views.mini && !zen}
            onReady={ready}
            onHistory={(a, b) => setHistory([a, b])}
            onZoom={zoom}
            onSelection={select}
            onChange={(root) => patch({ root })}
            onNote={() => inspect('note')}
            onContextMenu={openContextMenu}
            floatingSelectedUid={floatingSelectedUid}
            floatingEditingUid={floatingEditingUid}
            onFloatingSelect={selectFloating}
            onFloatingEdit={editFloating}
            onFloatingCreate={createFloatingAt}
            onFloatingUpdate={updateFloating}
          />
          {!zen && views.search && map && <SearchBar map={map} close={() => toggle('search')} />}
          {!zen && message && (
            <div className="toast" role="status">
              {message}
            </div>
          )}
          {zen && (
            <div className="zen-pill" role="toolbar" aria-label="专注模式控制">
              <button type="button" title="适应画布" onClick={() => map?.view.fit()}>
                <Maximize size={14} aria-hidden />
                适应画布
              </button>
              <i className="divider" aria-hidden />
              <button type="button" title="居中" onClick={() => map?.renderer.setRootNodeCenter()}>
                <Crosshair size={14} aria-hidden />
                居中
              </button>
              <i className="divider" aria-hidden />
              <button type="button" title="退出专注 (Esc)" onClick={exitZen}>
                <X size={14} aria-hidden />
                退出专注 <kbd>Esc</kbd>
              </button>
            </div>
          )}
        </div>
        {!zen && aiOpen && (
          <AiPanel
            sheetId={sheet.id}
            root={sheet.root}
            selectedUid={aiSelectedUid}
            request={aiRequest}
            onRequestHandled={() => setAiRequest(null)}
            readRoot={(id) => aiBridge.current.readRoot(id)}
            onApplyRoot={(id, next) => aiBridge.current.applyRoot(id, next)}
            onReplaceMap={(next) => aiBridge.current.replaceMap(next)}
            onAppendCanvas={(next) => aiBridge.current.appendCanvas(next)}
            notify={notify}
            onClose={() => {
              setAiOpen(false)
              setAiRequest(null)
            }}
          />
        )}
        {!zen && views.inspector && !aiOpen && (
          <InspectorPanel
            {...{ sheet, tab, setTab, edit }}
            change={patch}
            nodes={selection}
            close={() => toggle('inspector')}
            upload={() => imagePicker.current?.click()}
            notify={notify}
          />
        )}
      </main>
      {!zen && (
        <SheetBar
          sheets={book.sheets}
          {...{ index, scale, count, map, manage, backedUpAt }}
          select={switchSheet}
        />
      )}
      {presenting && (
        <PresentationOverlay
          sheet={sheet}
          fullscreen={fullscreen}
          onToggleFullscreen={toggleFullscreen}
          onExit={exitPresentation}
        />
      )}
      {galleryOpen && (
        <TemplateGalleryModal
          sheet={sheet}
          customTemplates={myTemplates}
          onClose={() => setGalleryOpen(false)}
          onUseTemplate={useTemplate}
          onInsertTemplate={insertTemplate}
          onSaveCurrent={saveCurrentAsTemplate}
          onDeleteCustom={removeCustomTemplate}
        />
      )}
      {confirmation && <ConfirmModal {...confirmation} />}
      {onboardingOpen && <OnboardingModal onClose={closeOnboarding} />}
      {update && !onboardingOpen && !galleryOpen && !presenting && !aboutOpen && (
        updateOpen ? <UpdateModal update={update} onClose={dismissUpdate} /> :
          <UpdateBanner update={update} onClose={dismissUpdate} onDetails={() => setUpdateOpen(true)} />
      )}
      {aboutOpen && (
        <AboutModal
          onCheckUpdates={checkUpdates}
          checking={checking}
          updateStatus={updateStatus}
          onClose={() => setAboutOpen(false)}
          onOpenOnboarding={openOnboarding}
        />
      )}
      {contextMenu && map && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          entries={contextEntries()}
          label={
            contextMenu.kind === 'node'
              ? '主题菜单'
              : contextMenu.kind === 'floating'
                ? '自由主题菜单'
                : '画布菜单'
          }
          hint={
            contextMenu.kind === 'node'
              ? contextNode()?.getData().text || '主题'
              : contextMenu.kind === 'floating'
                ? contextFloating()?.text || '自由主题'
                : '空白处'
          }
          onClose={() => setContextMenu(null)}
        />
      )}
    </div>
  )
}
