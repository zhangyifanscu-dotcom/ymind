import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  shell,
  type MenuItemConstructorOptions
} from 'electron'
import { mkdir, readFile, writeFile, rename, unlink, stat } from 'node:fs/promises'
import { join, extname, basename, dirname, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { Filter, MenuCommand, OpenedFile, RecentFile } from './api'
import { extractLaunchFile } from './launch'
import { buildPrintHtml, isPrintPngDataUrl } from './print'
import { registerAiIpc } from './ai'
import { registerUpdateIpc } from './updater'
import { documentPathFor, isValidLocalPath } from './paths'

app.setName('Ymind')

const writable = new Set<string>()
const extensions = new Set(['xmind', 'json', 'svg', 'png', 'md', 'pdf', 'docx', 'xlsx', 'opml'])
const RECOVERY_LIMIT = 16 * 1024 * 1024
const CUSTOM_TEMPLATES_LIMIT = 16 * 1024 * 1024
const CUSTOM_TEMPLATE_COUNT = 50
const RECENT_LIMIT = 10
const ext = (path: string) => extname(path).slice(1).toLowerCase()
const BINARY_LIMIT = 32 * 1024 * 1024
// Executable / script extensions are never written from an embedded attachment,
// even if the native save dialog returns such a name. Everything else is allowed.
const executableExtensions = new Set([
  'exe', 'com', 'bat', 'cmd', 'ps1', 'psm1', 'vbs', 'vbe', 'js', 'jse', 'wsf', 'wsh', 'hta',
  'msi', 'msp', 'scr', 'pif', 'cpl', 'lnk', 'reg', 'dll', 'sys', 'drv', 'jar', 'app', 'apk',
  'deb', 'rpm', 'dmg', 'pkg', 'sh', 'bash', 'zsh', 'command', 'workflow', 'action', 'scpt',
  'gadget', 'inf', 'url', 'website', 'settingcontent-ms'
])
/** A safe leaf name for the save dialog; strip folders and illegal filename characters. */
function binaryName(name: unknown): string {
  const leaf = basename(String(name || '').replace(/\\/g, '/'))
    .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '_')
    .replace(/^\.+/, '')
    .trim()
  return leaf.slice(0, 120) || '附件'
}
function safeAttachmentExtension(path: string) {
  const extension = ext(path)
  if (!/^[a-z0-9]{1,12}$/i.test(extension) || executableExtensions.has(extension))
    throw new Error('出于安全考虑，不支持导出该类型的文件')
  return extension
}
let win: BrowserWindow
// A second instance must never create a window. Acquire the lock synchronously
// before any window / whenReady handler is registered.
const hasInstanceLock = app.requestSingleInstanceLock()
if (!hasInstanceLock) app.quit()
let pendingLaunchPath: string | null = hasInstanceLock
  ? extractLaunchFile(process.argv, app.isPackaged)
  : null
let rendererReady = false
/** Accept POSIX absolute paths on macOS/Linux and drive-letter paths on Windows. */
function documentPath(path: string) {
  return documentPathFor(path)
}
async function read(path: string) {
  const filePath = documentPath(path)
  const info = await stat(filePath)
  if (!info.isFile() || info.size > 128 * 1024 ** 2) throw new Error('请选择 128 MB 以内的文件')
  const dataBase64 = (await readFile(filePath)).toString('base64')
  return { filePath, ext: ext(path), dataBase64 }
}
async function atomicWrite(path: string, data: string | Buffer) {
  const tmp = path + '.' + randomUUID() + '.tmp'
  try {
    await mkdir(dirname(path), { recursive: true })
    await writeFile(tmp, data, { flag: 'wx', flush: true })
    await rename(tmp, path)
  } catch (err) {
    await unlink(tmp).catch(() => {})
    throw err
  }
}
async function write(path: string, bytes: string) {
  if (typeof bytes !== 'string' || !extensions.has(ext(path))) throw new Error('不支持的格式')
  await atomicWrite(path, Buffer.from(bytes, 'base64'))
  writable.add(path)
  return path
}
function isMissing(err: unknown) {
  const code = (err as NodeJS.ErrnoException).code
  return code === 'ENOENT' || code === 'ENOTDIR'
}
// Keep mutating operations on a file serialized so a slow write can never
// overtake the clear/remove that follows it.
let recoveryQueue: Promise<unknown> = Promise.resolve()
function serialRecovery<T>(task: () => Promise<T>): Promise<T> {
  const result = recoveryQueue.then(task, task)
  recoveryQueue = result.catch(() => undefined)
  return result
}
let recentQueue: Promise<unknown> = Promise.resolve()
function serialRecent<T>(task: () => Promise<T>): Promise<T> {
  const result = recentQueue.then(task, task)
  recentQueue = result.catch(() => undefined)
  return result
}
let customTemplatesQueue: Promise<unknown> = Promise.resolve()
function serialCustomTemplates<T>(task: () => Promise<T>): Promise<T> {
  const result = customTemplatesQueue.then(task, task)
  customTemplatesQueue = result.catch(() => undefined)
  return result
}
let onboardingQueue: Promise<unknown> = Promise.resolve()
function serialOnboarding<T>(task: () => Promise<T>): Promise<T> {
  const result = onboardingQueue.then(task, task)
  onboardingQueue = result.catch(() => undefined)
  return result
}
const recoveryFile = () => join(app.getPath('userData'), 'autosave-recovery.json')
const recentFile = () => join(app.getPath('userData'), 'recent-files.json')
const customTemplatesFile = () => join(app.getPath('userData'), 'custom-templates.json')
const onboardingFile = () => join(app.getPath('userData'), 'onboarding.json')
function recentPathOf(path: unknown): string | null {
  if (typeof path !== 'string' || !isValidLocalPath(path)) return null
  const extension = ext(path)
  if (extension !== 'xmind' && extension !== 'json') return null
  return resolve(path)
}
const samePath = (a: string, b: string) =>
  process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b
/** The renderer has mounted and registered its file:opened listener. */
function launchReady() {
  return (
    hasInstanceLock &&
    !!win &&
    !win.isDestroyed() &&
    rendererReady &&
    !win.webContents.isLoading()
  )
}
/** Read a document named on the command line; .xmind/.json become save targets. */
async function readLaunchFile(filePath: string): Promise<OpenedFile> {
  const opened = await read(filePath)
  if (opened.ext === 'xmind' || opened.ext === 'json') writable.add(opened.filePath)
  return opened
}
/**
 * Hand a file from a second instance / macOS open-file to the renderer. Before
 * the renderer mounts, queue it like a cold launch so the event cannot be lost
 * before onOpenFile is registered.
 */
async function deliverLaunchFile(filePath: string) {
  if (!launchReady()) {
    pendingLaunchPath = filePath
    return
  }
  try {
    const opened = await readLaunchFile(filePath)
    if (!launchReady()) {
      pendingLaunchPath = filePath
      return
    }
    win.webContents.send('file:opened', opened)
  } catch (err) {
    if (!launchReady()) {
      pendingLaunchPath = filePath
      return
    }
    dialog.showErrorBox(
      '无法打开文件',
      '无法打开 ' + basename(filePath) + '：' + ((err as Error).message || String(err))
    )
  }
}
async function readRecent(): Promise<RecentFile[]> {
  let raw: unknown
  try {
    raw = JSON.parse(await readFile(recentFile(), 'utf8'))
  } catch {
    return []
  }
  if (!Array.isArray(raw)) return []
  const list: RecentFile[] = []
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue
    const path = recentPathOf((entry as { path?: unknown }).path)
    if (!path || list.some((item) => samePath(item.path, path))) continue
    const openedAt = (entry as { openedAt?: unknown }).openedAt
    list.push({
      path,
      name: basename(path),
      openedAt: typeof openedAt === 'number' && Number.isFinite(openedAt) ? openedAt : 0
    })
    if (list.length === RECENT_LIMIT) break
  }
  return list
}
const writeRecent = (list: RecentFile[]) => atomicWrite(recentFile(), JSON.stringify(list, null, 2))
const PRINT_TIMEOUT = 5 * 60 * 1000
/**
 * Print a PNG in a hidden, sandboxed BrowserWindow. A temp self-contained HTML
 * file avoids data-URL length limits for high-DPI maps; success is resolved only
 * after Chromium reports the print dialog finished.
 */
async function printPng(dataUrl: unknown, title: unknown): Promise<boolean> {
  if (!isPrintPngDataUrl(dataUrl)) throw new Error('打印需要有效的 PNG 图片')
  const safeTitle = typeof title === 'string' && title.trim() ? title : '思维导图'
  const html = buildPrintHtml(dataUrl, safeTitle)
  const tempFile = join(app.getPath('temp'), 'ymind-print-' + randomUUID() + '.html')
  let printWin: BrowserWindow | undefined
  try {
    await writeFile(tempFile, html, { encoding: 'utf8', flag: 'wx', mode: 0o600 })
    printWin = new BrowserWindow({
      width: 900,
      height: 700,
      show: false,
      skipTaskbar: true,
      title: safeTitle,
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }
    })
    if (process.platform !== 'darwin') printWin.setMenu(null)
    printWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    printWin.webContents.on('will-navigate', (event) => event.preventDefault())
    await printWin.loadFile(tempFile)
    if (printWin.isDestroyed()) throw new Error('打印窗口已关闭')
    const decoded = await printWin.webContents.executeJavaScript(
      "(async () => { const img = document.images[0]; if (!img) return false; try { await img.decode(); return true } catch { return !!img.complete && img.naturalWidth > 0 } })()",
      true
    )
    if (!decoded) throw new Error('打印图片加载失败')
    if (printWin.isDestroyed()) throw new Error('打印窗口已关闭')
    const printWindow = printWin
    return await new Promise<boolean>((resolve, reject) => {
      let settled = false
      const timer = setTimeout(() => {
        if (settled) return
        settled = true
        reject(new Error('打印超时'))
      }, PRINT_TIMEOUT)
      printWindow.webContents.print({ silent: false, printBackground: true }, (success, failureReason) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        if (!success && failureReason && !/cancel/i.test(failureReason))
          console.warn('打印未完成：' + failureReason)
        resolve(success)
      })
    })
  } finally {
    if (printWin && !printWin.isDestroyed()) printWin.destroy()
    await unlink(tempFile).catch(() => {})
  }
}
function bindIPC() {
  registerAiIpc()
  registerUpdateIpc(atomicWrite)
  ipcMain.handle('file:consumeLaunch', async () => {
    rendererReady = true
    const filePath = pendingLaunchPath
    pendingLaunchPath = null
    return filePath ? readLaunchFile(filePath) : null
  })
  ipcMain.handle('onboarding:get', () =>
    serialOnboarding(async () => {
      try {
        const info = await stat(onboardingFile())
        if (!info.isFile() || info.size > 1024) return false
        const stored: unknown = JSON.parse(await readFile(onboardingFile(), 'utf8'))
        return (
          !!stored &&
          typeof stored === 'object' &&
          (stored as { seen?: unknown }).seen === true
        )
      } catch {
        // Missing or malformed state means the first-run tutorial is still due.
        return false
      }
    })
  )
  ipcMain.handle('onboarding:set', (_, seen: unknown) =>
    serialOnboarding(async () => {
      if (typeof seen !== 'boolean') throw new Error('教程状态无效')
      await atomicWrite(onboardingFile(), JSON.stringify({ seen }, null, 2))
    })
  )
  ipcMain.handle('file:open', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      title: '打开思维导图',
      properties: ['openFile'],
      filters: [{ name: '思维导图或 Markdown', extensions: ['xmind', 'json', 'md', 'markdown'] }]
    })
    if (canceled) return null
    const result = await read(filePaths[0])
    writable.add(result.filePath)
    return result
  })
  ipcMain.handle('file:dropped', (_, path) => read(path))
  ipcMain.handle('file:read', async (_, path) => {
    const file = documentPath(path)
    if (!writable.has(file)) {
      const { response } = await dialog.showMessageBox(win, {
        title: 'Ymind',
        message: '允许读取此文件？',
        detail: file,
        buttons: ['取消', '打开'],
        cancelId: 0
      })
      if (response !== 1) throw new Error('已取消打开文件')
    }
    return read(file)
  })
  ipcMain.handle('file:save', async (_, path, data) => {
    const file = documentPath(path)
    if (!writable.has(file)) {
      const { response } = await dialog.showMessageBox(win, {
        title: 'Ymind',
        message: '允许覆盖此文件？',
        detail: file,
        buttons: ['取消', '保存'],
        cancelId: 0
      })
      if (response !== 1) return null
    }
    return write(file, data)
  })
  ipcMain.handle('file:saveAs', async (_, name: string, bytes, filters: Filter[]) => {
    const format = ext(name)
    if (
      !extensions.has(format) ||
      !Array.isArray(filters) ||
      !filters.every((f) => Array.isArray(f.extensions) && f.extensions.every((e) => e === format))
    ) {
      throw new Error('文件格式不正确')
    }
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: '保存文件',
      defaultPath: basename(name),
      filters
    })
    if (canceled || !filePath) return null
    if (ext(filePath) !== format) throw new Error('请使用 .' + format + ' 扩展名')
    return write(filePath, bytes)
  })
  ipcMain.handle('file:saveBinary', async (_, name: unknown, data: unknown) => {
    if (typeof data !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(data) || data.length % 4 !== 0)
      throw new Error('导出内容无效')
    if (data.length > Math.ceil((BINARY_LIMIT * 4) / 3) + 4) throw new Error('文件超过 32 MB 上限')
    const suggested = binaryName(name)
    const extension = safeAttachmentExtension(suggested)
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: '保存附件',
      defaultPath: suggested,
      filters: [{ name: '附件', extensions: [extension] }]
    })
    if (canceled || !filePath) return null
    // The user may type another extension in the native dialog; it still must be safe.
    safeAttachmentExtension(filePath)
    const bytes = Buffer.from(data, 'base64')
    if (bytes.length > BINARY_LIMIT) throw new Error('文件超过 32 MB 上限')
    await atomicWrite(filePath, bytes)
    return filePath
  })
  ipcMain.handle('recovery:read', () =>
    serialRecovery(async () => {
      try {
        const info = await stat(recoveryFile())
        if (!info.isFile() || info.size > RECOVERY_LIMIT) return null
        return await readFile(recoveryFile(), 'utf8')
      } catch (err) {
        if (isMissing(err)) return null
        throw err
      }
    })
  )
  ipcMain.handle('recovery:write', (_, json: unknown) =>
    serialRecovery(async () => {
      if (typeof json !== 'string' || !json) throw new Error('自动备份内容无效')
      if (Buffer.byteLength(json, 'utf8') > RECOVERY_LIMIT) throw new Error('自动备份超过 16 MB 上限')
      await atomicWrite(recoveryFile(), json)
    })
  )
  ipcMain.handle('recovery:clear', () =>
    serialRecovery(async () => {
      try {
        await unlink(recoveryFile())
      } catch (err) {
        if (!isMissing(err)) throw err
      }
    })
  )
  ipcMain.handle('templates:read', () =>
    serialCustomTemplates(async () => {
      try {
        const info = await stat(customTemplatesFile())
        if (!info.isFile() || info.size > CUSTOM_TEMPLATES_LIMIT) return null
        return await readFile(customTemplatesFile(), 'utf8')
      } catch (err) {
        if (isMissing(err)) return null
        throw err
      }
    })
  )
  ipcMain.handle('templates:write', (_, json: unknown) =>
    serialCustomTemplates(async () => {
      if (typeof json !== 'string' || !json) throw new Error('自定义模板内容无效')
      if (Buffer.byteLength(json, 'utf8') > CUSTOM_TEMPLATES_LIMIT)
        throw new Error('自定义模板超过 16 MB 上限')
      let parsed: unknown
      try {
        parsed = JSON.parse(json)
      } catch {
        throw new Error('自定义模板内容无效')
      }
      if (!parsed || typeof parsed !== 'object') throw new Error('自定义模板内容无效')
      const list = Array.isArray(parsed) ? parsed : (parsed as { templates?: unknown }).templates
      if (Array.isArray(list) && list.length > CUSTOM_TEMPLATE_COUNT)
        throw new Error('自定义模板最多保存 ' + CUSTOM_TEMPLATE_COUNT + ' 个')
      await atomicWrite(customTemplatesFile(), json)
    })
  )
  ipcMain.handle('recent:get', () => serialRecent(() => readRecent()))
  ipcMain.handle('recent:add', (_, path: unknown) =>
    serialRecent(async () => {
      const list = await readRecent()
      const file = recentPathOf(path)
      if (!file) return list
      const next = [
        { path: file, name: basename(file), openedAt: Date.now() },
        ...list.filter((item) => !samePath(item.path, file))
      ].slice(0, RECENT_LIMIT)
      await writeRecent(next)
      return next
    })
  )
  ipcMain.handle('recent:remove', (_, path: unknown) =>
    serialRecent(async () => {
      const list = await readRecent()
      const file = recentPathOf(path)
      if (!file) return list
      const next = list.filter((item) => !samePath(item.path, file))
      if (next.length !== list.length) await writeRecent(next)
      return next
    })
  )
  ipcMain.handle('recent:clear', () =>
    serialRecent(async () => {
      try {
        await unlink(recentFile())
      } catch (err) {
        if (!isMissing(err)) throw err
      }
    })
  )
  ipcMain.handle('recent:open', (_, path: unknown) =>
    serialRecent(async () => {
      const list = await readRecent()
      const file = recentPathOf(path)
      const entry = file ? list.find((item) => samePath(item.path, file)) : undefined
      if (!entry) throw new Error('该文件不在最近打开列表中')
      try {
        const result = await read(entry.path)
        writable.add(result.filePath)
        return result
      } catch (err) {
        if (isMissing(err)) {
          await writeRecent(list.filter((item) => !samePath(item.path, entry.path)))
          throw new Error('文件不存在，已从最近列表移除')
        }
        throw err
      }
    })
  )
  ipcMain.on('window:title', (_, title) => win.setTitle(String(title)))
  ipcMain.handle('window:fullscreen', (_, flag: unknown) => {
    win.setFullScreen(Boolean(flag))
    return win.isFullScreen()
  })
  ipcMain.handle('window:print', (_, dataUrl: unknown, title: unknown) => printPng(dataUrl, title))
  ipcMain.on('window:link', (_, url) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) void shell.openExternal(url)
  })
}
/** Send a native-menu action to the renderer, where the toolbar handlers live. */
function sendMenuCommand(command: MenuCommand) {
  if (!win || win.isDestroyed()) return
  if (win.isMinimized()) win.restore()
  win.webContents.send('menu:command', command)
}
/**
 * macOS needs a real application menu: standard editing shortcuts (⌘C, ⌘V,
 * ⌘Z, …) in inputs and textareas are dispatched through native menu roles.
 * Windows/Linux keep the frameless in-app UI and remove the menu entirely.
 */
function installMacMenu() {
  if (process.platform !== 'darwin') return
  const template: MenuItemConstructorOptions[] = [
    {
      label: 'Ymind',
      submenu: [
        { label: '关于 Ymind', click: () => sendMenuCommand('about') },
        { label: '检查更新...', click: () => sendMenuCommand('check-updates') },
        { type: 'separator' },
        { role: 'services', label: '服务' },
        { type: 'separator' },
        { role: 'hide', label: '隐藏 Ymind' },
        { role: 'hideOthers', label: '隐藏其他' },
        { role: 'unhide', label: '全部显示' },
        { type: 'separator' },
        { role: 'quit', label: '退出 Ymind' }
      ]
    },
    {
      label: '文件',
      submenu: [
        { label: '新建', accelerator: 'Cmd+N', click: () => sendMenuCommand('new') },
        { label: '打开…', accelerator: 'Cmd+O', click: () => sendMenuCommand('open') },
        { type: 'separator' },
        { label: '保存', accelerator: 'Cmd+S', click: () => sendMenuCommand('save') },
        { label: '另存为…', accelerator: 'Shift+Cmd+S', click: () => sendMenuCommand('save-as') },
        { type: 'separator' },
        { label: '打印…', accelerator: 'Cmd+P', click: () => sendMenuCommand('print') },
        { type: 'separator' },
        { label: '关闭窗口', role: 'close' }
      ]
    },
    {
      label: '编辑',
      submenu: [
        { role: 'undo', label: '撤销' },
        { role: 'redo', label: '重做' },
        { type: 'separator' },
        { role: 'cut', label: '剪切' },
        { role: 'copy', label: '复制' },
        { role: 'paste', label: '粘贴' },
        { role: 'selectAll', label: '全选' }
      ]
    },
    {
      label: '窗口',
      submenu: [
        { role: 'minimize', label: '最小化' },
        { role: 'zoom', label: '缩放' },
        { type: 'separator' },
        { role: 'front', label: '前置全部窗口' }
      ]
    }
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}
/** The window icon differs per platform; macOS uses the PNG that also feeds icns. */
function appIcon() {
  return join(
    __dirname,
    app.isPackaged ? '../dist' : '../public',
    process.platform === 'darwin' ? 'ymind.png' : 'ymind.ico'
  )
}
function createWindow() {
  writable.clear()
  rendererReady = false
  win = new BrowserWindow({
    width: 1440,
    height: 935,
    minWidth: 960,
    minHeight: 660,
    show: false,
    backgroundColor: '#ffffff',
    title: 'Ymind',
    icon: appIcon(),
    webPreferences: {
      preload: join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    }
  })
  if (process.platform !== 'darwin') win.setMenu(null)
  win.webContents.on('did-start-navigation', (details) => {
    if (details.isMainFrame && !details.isSameDocument) rendererReady = false
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  let forceClose = false
  const contents = win.webContents
  contents.on('render-process-gone', () => { rendererReady = false })
  contents.on('did-fail-load', (_, _code, _description, _url, mainFrame) => {
    if (mainFrame) rendererReady = false
  })
  win.on('close', (event) => {
    if (forceClose || !rendererReady || contents.isDestroyed() || contents.isCrashed()) return
    event.preventDefault()
    contents.send('window:close-request')
  })
  const confirmClose = (event: Electron.IpcMainEvent) => {
    if (event.sender !== contents || win.isDestroyed()) return
    forceClose = true
    win.close()
  }
  ipcMain.on('window:close-confirm', confirmClose)
  win.once('closed', () => ipcMain.removeListener('window:close-confirm', confirmClose))
  win.once('ready-to-show', () => {
    if (app.isPackaged || !process.argv.includes('--smoke-test')) win.show()
  })
  if (!app.isPackaged && process.argv.includes('--dev')) void win.loadURL('http://127.0.0.1:5173')
  else void win.loadFile(join(__dirname, '../dist/index.html'))
}
if (hasInstanceLock) {
  app.on('second-instance', (_event, commandLine) => {
    if (win && !win.isDestroyed()) {
      if (win.isMinimized()) win.restore()
      win.focus()
    }
    const filePath = extractLaunchFile(commandLine, app.isPackaged)
    if (filePath) void deliverLaunchFile(filePath)
  })
  app.on('open-file', (event, filePath) => {
    event.preventDefault()
    if (!app.isReady()) {
      pendingLaunchPath = filePath
      return
    }
    if (!win || win.isDestroyed()) {
      // The last window was closed while the app stayed in the Dock. Recreate
      // it and leave the file in pendingLaunchPath for the fresh renderer's
      // consumeLaunchFile() call.
      pendingLaunchPath = filePath
      createWindow()
      return
    }
    if (win.isMinimized()) win.restore()
    win.focus()
    void deliverLaunchFile(filePath)
  })
  app.whenReady().then(() => {
    installMacMenu()
    if (process.platform === 'darwin' && !app.isPackaged) {
      // Development builds otherwise show the default Electron Dock icon.
      app.dock?.setIcon(appIcon())
    }
    bindIPC()
    // open-file may already have created the window between "ready" and here.
    if (!win) createWindow()
    app.on('activate', () => {
      if (!BrowserWindow.getAllWindows().length) createWindow()
    })
  })
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
