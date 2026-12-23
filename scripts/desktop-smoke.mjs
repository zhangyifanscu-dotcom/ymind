import { _electron as electron } from 'playwright-core'
import executablePath from 'electron'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join, dirname, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import JSZip from 'jszip'
import { runAiAssistantSmoke } from './ai-smoke-flow.mjs'
import { startMockAiServer } from './mock-ai-server.mjs'
import { loadExampleWorkbook } from './example-fixture.mjs'

const folder = await mkdtemp(join(tmpdir(), 'ymind-test-'))
const mockAi = await startMockAiServer()
let releaseMode = 'redirect'
const releases = createServer((req, res) => {
  const notes = '<div class="markdown-body"><p>新增云端更新检查测试</p></div>'
  if (req.url === '/releases/latest' && req.headers['user-agent'] === 'Ymind/1.0.2') {
    if (releaseMode === 'redirect') {
      return res.writeHead(302, { Location: '/releases/tag/v1.1.0' }).end()
    }
    if (releaseMode === 'html') return res.end('<a href="/releases/tag/v1.0.2">Latest</a>')
    if (releaseMode === 'empty') {
      return res.writeHead(302, { Location: '/releases' }).end()
    }
  }
  if (req.url === '/releases') {
    return res.end('<html><body><h1>There aren’t any releases here</h1></body></html>')
  }
  if (req.url === '/releases/tag/v1.1.0') return res.end(notes)
  res.writeHead(404).end()
})
releases.listen(0, '127.0.0.1')
await once(releases, 'listening')
const updateBase = 'http://127.0.0.1:' + releases.address().port
process.env.YMIND_UPDATE_BASE_URL = updateBase
const file = join(folder, '测试导图.xmind')
const exported = join(folder, '笔记导出.xmind')
const pdfFile = join(folder, '测试导出.pdf')
const docxFile = join(folder, '测试导出.docx')
const xlsxFile = join(folder, '测试导出.xlsx')
const opmlFile = join(folder, '测试导出.opml')
const mdFile = join(folder, '笔记.md')
const dropMd = join(folder, 'drop.md')
const floatingFile = join(folder, '测试自由主题.xmind')
const markdown = ['# 导入', '', '- 根主题 #标签', '  - 子主题 [官网](https://example.org)', '    > 备注', ''].join('\n')
await writeFile(mdFile, markdown)
await writeFile(dropMd, ['# 拖入', '', '- 拖入根', '  - 拖入子', ''].join('\n'))
// The app boots into a blank canvas; the rich demo workbook lives in
// src/model.ts as a fixture and is opened through the regular JSON path.
const exampleFile = join(folder, '产品发布计划.json')
await writeFile(exampleFile, JSON.stringify(await loadExampleWorkbook()))
/** A tiny but valid 8 kHz mono WAV used as the voice note fixture. */
function wav(seconds = 0.25, rate = 8000) {
  const samples = Math.floor(seconds * rate)
  const dataSize = samples * 2
  const buf = Buffer.alloc(44 + dataSize)
  buf.write('RIFF', 0)
  buf.writeUInt32LE(36 + dataSize, 4)
  buf.write('WAVE', 8)
  buf.write('fmt ', 12)
  buf.writeUInt32LE(16, 16)
  buf.writeUInt16LE(1, 20)
  buf.writeUInt16LE(1, 22)
  buf.writeUInt32LE(rate, 24)
  buf.writeUInt32LE(rate * 2, 28)
  buf.writeUInt16LE(2, 32)
  buf.writeUInt16LE(16, 34)
  buf.write('data', 36)
  buf.writeUInt32LE(dataSize, 40)
  for (let i = 0; i < samples; i++)
    buf.writeInt16LE(Math.round(Math.sin((i / rate) * 2 * Math.PI * 440) * 3000), 44 + i * 2)
  return buf
}
let app
let launched
try {
  app = await electron.launch({
    executablePath,
    args: ['.', '--smoke-test', '--user-data-dir=' + folder],
    timeout: 30000
  })
  // Keep all file operations inside a disposable profile. Only the native pickers are stubbed.
  await app.evaluate(({ dialog }, paths) => {
    globalThis.__openFile = paths.file
    globalThis.__saveFile = paths.file
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: globalThis.__saveFile })
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [globalThis.__openFile] })
  }, { file })
  // The disposable --user-data-dir also isolates the single-instance lock from
  // a user's running copy of the app.
  assert.equal(
    resolve(await app.evaluate(({ app }) => app.getPath('userData'))).toLowerCase(),
    resolve(folder).toLowerCase()
  )
  assert.equal(await app.evaluate(({ app }) => app.getName()), 'Ymind')
  const page = await app.firstWindow()
  const requestClose = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close())
  const choose = (name) => page.getByRole('alertdialog').getByRole('button', { name, exact: true }).click()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(8000)
  await page.waitForFunction(() => document.querySelectorAll('.smm-node').length === 1)
  assert.equal((await page.locator('.smm-node').textContent()).trim(), '中心主题')
  await page.waitForFunction(() => document.title === '未命名导图 - Ymind')
  assert.equal(await page.evaluate(() => typeof window.require), 'undefined')
  assert.equal(await page.evaluate(() => typeof window.electronAPI.openFileDialog), 'function')
  assert.equal(await page.evaluate(() => typeof window.electronAPI.saveBinaryFile), 'function')
  assert.equal(await page.evaluate(() => typeof window.electronAPI.getOnboardingSeen), 'function')
  assert.equal(await page.evaluate(() => typeof window.electronAPI.setOnboardingSeen), 'function')

  // Show the disposable window so the real clipboard is available for the About modal.
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows()[0]
    win.show()
    win.focus()
  })

  // ---- First-run Quick-Start Tutorial & About Ymind -----------------------
  const onboarding = page.locator('.ob-overlay')
  const about = page.locator('.about-overlay')
  const openFileMenu = async () => {
    await page.locator('.top .title').click()
    await page.locator('.file-menu').waitFor()
  }
  await onboarding.waitFor()
  assert.equal(
    (await onboarding.locator('.ob-title').textContent()).trim(),
    '欢迎使用 Ymind · 3 秒上手核心操作'
  )
  assert.equal((await onboarding.locator('.ob-counter').textContent()).trim(), '1 / 4')
  assert.equal(await onboarding.locator('.ob-dot').count(), 4)
  assert.equal(await onboarding.getByRole('button', { name: '上一步', exact: true }).isDisabled(), true)
  const firstKeys = await onboarding.locator('.ob-key').allTextContents()
  for (const key of ['Tab', 'Enter', 'Ctrl+Z', 'Ctrl+Y'])
    assert.ok(firstKeys.includes(key), 'step 1 keycap ' + key + ' missing: ' + firstKeys.join(','))
  for (const title of [
    '多布局、18 套热门模板与富媒体',
    '专注全屏、演说模式与 AI 助手',
    '多格式导出、打印与自动备份'
  ]) {
    await onboarding.getByRole('button', { name: '下一步', exact: true }).click()
    assert.equal((await onboarding.locator('.ob-title').textContent()).trim(), title)
  }
  assert.equal((await onboarding.locator('.ob-counter').textContent()).trim(), '4 / 4')
  await onboarding.getByRole('button', { name: '开始使用 Ymind', exact: true }).click()
  await onboarding.waitFor({ state: 'detached' })
  await page.waitForFunction(() => window.electronAPI.getOnboardingSeen().then((seen) => seen === true))
  assert.equal(
    JSON.parse(await readFile(join(folder, 'onboarding.json'), 'utf8')).seen,
    true
  )

  // Reload: the Electron-persisted flag prevents the tutorial from reappearing.
  await page.reload()
  await page.waitForFunction(() => document.querySelectorAll('.smm-node').length === 1)
  await page.waitForTimeout(350)
  assert.equal(await onboarding.count(), 0)
  assert.equal(await page.evaluate(() => window.electronAPI.getOnboardingSeen()), true)

  // Reopen from the File menu; Esc dismisses it.
  await openFileMenu()
  assert.equal(await page.locator('.file-menu button', { hasText: '快速上手教程' }).count(), 1)
  assert.equal(await page.locator('.file-menu button', { hasText: '关于软件' }).count(), 1)
  await page.locator('.file-menu button', { hasText: '快速上手教程' }).click()
  await onboarding.waitFor()
  assert.equal((await onboarding.locator('.ob-counter').textContent()).trim(), '1 / 4')
  await page.keyboard.press('Escape')
  await onboarding.waitFor({ state: 'detached' })

  const updateBanner = page.locator('.update-banner')
  const update = page.locator('.update-modal')
  const prefs = async () => JSON.parse(await readFile(join(folder, 'update-prefs.json'), 'utf8'))
  await updateBanner.waitFor({ timeout: 12000 })
  assert.match(await updateBanner.innerText(), /发现新版本 Ymind v1\.1\.0/)
  await updateBanner.getByText('查看详情').click()
  await update.getByText('稍后提醒').click()
  assert.ok((await prefs()).lastCheckedAt > 0)
  assert.equal(await page.evaluate(async () => (await window.electronAPI.checkForUpdates()).status), 'skipped')
  await openFileMenu()
  await page.locator('.file-menu button', { hasText: '检查更新' }).click()
  await update.waitFor()
  assert.match(await update.innerText(), /当前版本 v1\.0\.2 → 最新版本 v1\.1\.0/)
  assert.equal(await update.locator('.update-notes').innerText(), '新增云端更新检查测试')
  if (process.platform === 'win32') {
    assert.equal(await update.getByText('下载安装包').getAttribute('title'),
      updateBase + '/releases/download/v1.1.0/Ymind-1.1.0-setup.exe')
  }
  await update.getByText('忽略此版本').click()
  await update.waitFor({ state: 'detached' })
  assert.equal((await prefs()).ignoredVersion, '1.1.0')
  await page.evaluate(() => window.electronAPI.setUpdatePrefs({ lastCheckedAt: 0 }))
  const ignored = await page.evaluate(() => window.electronAPI.checkForUpdates())
  assert.equal(ignored.status, 'skipped')
  assert.equal(ignored.latestVersion, '1.1.0')
  await openFileMenu()
  await page.locator('.file-menu button', { hasText: '关于软件' }).click()
  const autoCheck = about.getByLabel('启动时自动检查更新')
  await page.waitForFunction(() => document.querySelector('.update-settings input')?.checked)
  await autoCheck.click()
  await page.waitForFunction(() => !document.querySelector('.update-settings input').disabled)
  assert.equal((await prefs()).autoCheck, false)
  await about.getByText('检查更新', { exact: true }).click()
  await update.getByText('稍后提醒').click()
  releaseMode = 'html'
  assert.equal(await page.evaluate(async () =>
    (await window.electronAPI.checkForUpdates({ manual: true })).status), 'up-to-date')
  // A repository with no published releases redirects /releases/latest to
  // /releases (200 OK, no tags): that is up-to-date, not a connection error.
  releaseMode = 'empty'
  await page.evaluate(() => window.electronAPI.setUpdatePrefs({ lastCheckedAt: 0 }))
  const emptyRelease = await page.evaluate(async () =>
    window.electronAPI.checkForUpdates({ manual: true }))
  assert.equal(emptyRelease.status, 'up-to-date')
  assert.equal(emptyRelease.currentVersion, '1.0.2')
  assert.equal(emptyRelease.releaseUrl, updateBase + '/releases')
  assert.equal('latestVersion' in emptyRelease, false)
  assert.equal((await prefs()).lastCheckedAt, emptyRelease.checkedAt)
  assert.ok(emptyRelease.checkedAt > 0)
  releaseMode = '404'
  assert.equal(await page.evaluate(async () =>
    (await window.electronAPI.checkForUpdates({ manual: true })).status), 'error')
  releaseMode = 'redirect'
  console.log('Startup banner, manual updates, preferences, HTML fallback, empty releases and 404 passed.')

  // About modal: brand, version, authors, real clipboard copy + toast.
  await openFileMenu()
  await page.locator('.file-menu button', { hasText: '关于软件' }).click()
  await about.waitFor()
  await page.waitForFunction(() => !document.querySelector('.update-settings input')?.disabled)
  assert.equal(await autoCheck.isChecked(), false)
  const aboutText = (await about.locator('.about-modal').textContent()).replace(/\s+/g, ' ')
  for (const needle of [
    'Ymind',
    'v1.0.2',
    '跨平台多画布思维导图桌面软件',
    'Yifan Zhang',
    'Gemini Neon',
    '微信号：zhangyifan5045'
  ])
    assert.ok(aboutText.includes(needle), 'About modal missing ' + needle + ': ' + aboutText)
  await about.getByRole('button', { name: '复制微信号', exact: true }).click()
  await about.locator('.about-toast').waitFor()
  assert.equal(
    (await about.locator('.about-toast').textContent()).trim(),
    '已复制微信号：zhangyifan5045'
  )
  assert.equal(await app.evaluate(({ clipboard }) => clipboard.readText()), 'zhangyifan5045')
  await about.getByRole('button', { name: '关闭', exact: true }).click()
  await about.waitFor({ state: 'detached' })

  // About → Quick-Start switches modals cleanly, then 跳过教程 dismisses it.
  await openFileMenu()
  await page.locator('.file-menu button', { hasText: '关于软件' }).click()
  await about.waitFor()
  await about.getByRole('button', { name: '快速上手教程', exact: true }).click()
  await onboarding.waitFor()
  assert.equal(await about.count(), 0)
  await onboarding.getByRole('button', { name: '跳过教程', exact: true }).click()
  await onboarding.waitFor({ state: 'detached' })

  // ---- Blank initial canvas: one clean sheet, never the demo workbook ------
  await page.waitForFunction(() => document.querySelectorAll('.smm-node').length === 1)
  assert.equal((await page.locator('.smm-node').textContent()).trim(), '中心主题')
  assert.equal((await page.locator('.sheet .sheet-name').first().innerText()).trim(), '画布 1')
  await page.waitForFunction(() => document.title === '未命名导图 - Ymind')
  // The blank canvas is editable straight away: add a child through the keyboard.
  await page.locator('.smm-node').first().click()
  await page.keyboard.press('Tab')
  await page.locator('[contenteditable=true]:visible').waitFor()
  await page.keyboard.insertText('草稿分支')
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => document.querySelectorAll('.smm-node').length === 2)
  await page.locator('.smm-node').filter({ hasText: '草稿分支' }).first().waitFor()
  // Reload discards the unsaved draft and proves the app still boots blank.
  await page.reload()
  await page.waitForFunction(() => document.querySelectorAll('.smm-node').length === 1)
  await page.waitForFunction(() => document.title === '未命名导图 - Ymind')

  // Open the demo workbook fixture (src/model.ts example()) through Ctrl+O and
  // save it as the Xmind file the rest of this flow edits and reopens.
  await app.evaluate((_, p) => {
    globalThis.__openFile = p
  }, exampleFile)
  await page.keyboard.press('Control+o')
  await page.waitForFunction(() => document.querySelectorAll('.smm-node').length === 25)
  await app.evaluate((_, p) => {
    globalThis.__saveFile = p
    globalThis.__openFile = p
  }, file)
  await page.locator('.top .title').click()
  await page.locator('.file-menu button', { hasText: '另存为 Xmind' }).click()
  await page.waitForFunction(() => document.title === '测试导图.xmind - Ymind')
  assert.ok(!(await page.title()).startsWith('*'))

  // ---- Zen / focus mode (native fullscreen through the preload bridge) ----
  const isFullScreen = () =>
    app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFullScreen())
  // Native fullscreen needs a real window to verify; the disposable window
  // stays shown until this run closes it.
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].show())
  assert.equal(await page.evaluate(() => typeof window.electronAPI.setFullScreen), 'function')
  await page.getByRole('button', { name: '专注', exact: true }).click()
  const zenPill = page.locator('.zen-pill')
  await zenPill.waitFor()
  await page.waitForFunction(() => !document.querySelector('header, footer, aside, .recovery'))
  await page.waitForFunction(() => {
    const r = document.querySelector('.canvas').getBoundingClientRect()
    return (
      Math.abs(r.x) < 1 &&
      Math.abs(r.y) < 1 &&
      Math.abs(r.width - innerWidth) < 2 &&
      Math.abs(r.height - innerHeight) < 2
    )
  })
  assert.equal(await isFullScreen(), true)
  await zenPill.locator('button[title="居中"]').click()
  await page.keyboard.press('Escape')
  await zenPill.waitFor({ state: 'detached' })
  await page.locator('header').waitFor()
  await page.locator('footer').waitFor()
  await page.locator('aside').waitFor()
  await page.waitForFunction(() => document.querySelectorAll('.smm-node').length === 25)
  assert.equal(await isFullScreen(), false)

  // ---- Presentation / pitch mode ------------------------------------------
  await page.getByRole('button', { name: '演说', exact: true }).click()
  const presentation = page.locator('.presentation')
  await presentation.waitFor()
  await presentation.locator('.pres-slide-cover').waitFor()
  await presentation.locator('button[aria-label="退出全屏"]').waitFor()
  const presCounter = presentation.locator('.pres-counter')
  const counterText = async () => (await presCounter.textContent()).replace(/\s+/g, ' ').trim()
  const waitCounter = (want) =>
    page.waitForFunction(
      (text) => document.querySelector('.pres-counter')?.textContent.replace(/\s+/g, ' ').trim() === text,
      want
    )
  // The untouched example sheet has a cover plus six branch slides.
  assert.equal(await counterText(), '1 / 7')
  assert.equal(await presentation.locator('.pres-overview-chip').count(), 6)
  assert.ok(await presentation.evaluate((el) => el.classList.contains('is-light')))
  assert.equal(await isFullScreen(), true)
  await page.keyboard.press('ArrowRight')
  await waitCounter('2 / 7')
  assert.equal((await presentation.locator('.pres-title').textContent()).trim(), '产品设计')
  await page.keyboard.press('ArrowLeft')
  await waitCounter('1 / 7')
  await page.keyboard.press('End')
  await waitCounter('7 / 7')
  await page.keyboard.press('Home')
  await waitCounter('1 / 7')
  // Control-bar buttons, presenter theme and the native fullscreen toggle.
  await presentation.locator('button[aria-label="下一页"]').click()
  await waitCounter('2 / 7')
  await presentation.locator('button[aria-label="上一页"]').click()
  await waitCounter('1 / 7')
  await presentation.locator('button[aria-label="切换为深色演说"]').click()
  await page.waitForFunction(() => document.querySelector('.presentation')?.classList.contains('is-dark'))
  await presentation.locator('button[aria-label="切换为浅色演说"]').click()
  await page.waitForFunction(() => document.querySelector('.presentation')?.classList.contains('is-light'))
  await presentation.locator('button[aria-label="退出全屏"]').click()
  await presentation.locator('button[aria-label="进入全屏"]').waitFor()
  assert.equal(await isFullScreen(), false)
  await presentation.locator('button[aria-label="进入全屏"]').click()
  await presentation.locator('button[aria-label="退出全屏"]').waitFor()
  assert.equal(await isFullScreen(), true)
  // G opens the clickable overview grid; Escape closes the grid, not the mode.
  await page.keyboard.press('g')
  await presentation.locator('.pres-overview').waitFor()
  assert.equal(await presentation.locator('.pres-thumb').count(), 7)
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('.pres-overview'))
  assert.equal(await presentation.count(), 1)
  await presentation.locator('button[aria-label="幻灯片概览"]').click()
  await presentation.locator('.pres-overview').waitFor()
  await presentation.locator('.pres-thumb').nth(1).click()
  await page.waitForFunction(() => !document.querySelector('.pres-overview'))
  await waitCounter('2 / 7')
  assert.equal((await presentation.locator('.pres-title').textContent()).trim(), '产品设计')
  // Escape exits Presentation mode and releases native fullscreen.
  await page.keyboard.press('Escape')
  await presentation.waitFor({ state: 'detached' })
  await page.locator('header').waitFor()
  await page.locator('footer').waitFor()
  assert.equal(await page.locator('.zen-pill').count(), 0)
  assert.equal(await isFullScreen(), false)
  await page.waitForFunction(() => document.querySelectorAll('.smm-node').length === 25)
  // F5 enters the deck directly from the editor.
  await page.keyboard.press('F5')
  await presentation.waitFor()
  await presentation.locator('.pres-slide-cover').waitFor()
  assert.equal(await counterText(), '1 / 7')
  await page.keyboard.press('Escape')
  await presentation.waitFor({ state: 'detached' })
  await page.waitForFunction(() => document.querySelectorAll('.smm-node').length === 25)

  // ===== Xmind parity: context menus, stickers, formulas, voice notes, attachments =====
  const dTopic = (name) => page.locator('.smm-node').filter({ hasText: name }).first()
  const dButton = (title) => page.locator('button[title^="' + title + '"]').first()
  const dCount = (n) =>
    page.waitForFunction((expected) => document.querySelectorAll('.smm-node').length === expected, n)
  const dMenu = page.locator('.context-menu')
  const dSize = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }))

  // Right-click activates an inactive node, then shows its menu clamped in the viewport.
  await dTopic('市场推广').click({ button: 'right' })
  await dMenu.waitFor()
  assert.equal(await dMenu.getAttribute('data-context-menu'), '主题菜单')
  assert.equal(await page.locator('.smm-node.active').filter({ hasText: '市场推广' }).count(), 1)
  for (const id of [
    'insert-child', 'insert-sibling', 'copy', 'cut', 'paste', 'delete', 'toggle-branch', 'summary',
    'frame', 'relation', 'note', 'tag', 'sticker', 'formula', 'audio', 'attachment'
  ])
    assert.equal(await dMenu.locator('[data-action="' + id + '"]').count(), 1, id)
  await page.waitForTimeout(350)
  const dBox = await dMenu.boundingBox()
  assert.ok(
    dBox.x >= 0 && dBox.y >= 0 && dBox.x + dBox.width <= dSize.w + 0.5 && dBox.y + dBox.height <= dSize.h + 0.5
  )
  await page.keyboard.press('Escape')
  await dMenu.waitFor({ state: 'detached' })

  // Root topic disables sibling insert, cut, delete, summary and frame.
  await dTopic('产品发布计划').click({ button: 'right' })
  await dMenu.waitFor()
  for (const id of ['insert-sibling', 'cut', 'delete', 'summary', 'frame'])
    assert.equal(await dMenu.locator('[data-action="' + id + '"]').isDisabled(), true, id)
  await page.keyboard.press('Escape')
  await dMenu.waitFor({ state: 'detached' })

  // Node menu action: collapse, then expand again (the folded node keeps the menu item).
  await dTopic('产品设计').click({ button: 'right' })
  await dMenu.waitFor()
  await dMenu.locator('[data-action="toggle-branch"]').click()
  await dCount(22)
  await dTopic('产品设计').click({ button: 'right' })
  await dMenu.waitFor()
  assert.match(await dMenu.locator('[data-action="toggle-branch"]').textContent(), /展开分支/)
  await dMenu.locator('[data-action="toggle-branch"]').click()
  await dCount(25)

  // Canvas menu: open near the bottom-right, clamped, collapse-all / expand-all, wheel dismiss.
  const dStage = await page.locator('.stage').boundingBox()
  const dBlank = [Math.round(dStage.x + 28), Math.round(dStage.y + dStage.height - 28)]
  await page.mouse.click(
    Math.round(dStage.x + dStage.width - 12),
    Math.round(dStage.y + dStage.height - 12),
    { button: 'right' }
  )
  await page.locator('.context-menu[data-context-menu="画布菜单"]').waitFor()
  for (const id of ['center', 'fit', 'expand-all', 'collapse-all', 'undo', 'redo', 'zen', 'present'])
    assert.equal(await dMenu.locator('[data-action="' + id + '"]').count(), 1, id)
  await page.waitForTimeout(350)
  const dClamped = await dMenu.boundingBox()
  assert.ok(
    dClamped.x >= 0 &&
      dClamped.y >= 0 &&
      dClamped.x + dClamped.width <= dSize.w + 0.5 &&
      dClamped.y + dClamped.height <= dSize.h + 0.5,
    'canvas context menu stays inside the window'
  )
  await dMenu.locator('[data-action="collapse-all"]').click()
  await dCount(7)
  await page.mouse.click(dBlank[0], dBlank[1], { button: 'right' })
  await dMenu.waitFor()
  await dMenu.locator('[data-action="expand-all"]').click()
  await dCount(25)
  await page.mouse.click(dBlank[0], dBlank[1], { button: 'right' })
  await dMenu.waitFor()
  await page.mouse.wheel(0, 12)
  await dMenu.waitFor({ state: 'detached' })
  await dButton('适应画布').click()

  // Sticker library -> native topic image.
  await dTopic('产品设计').click()
  await dButton('贴纸').click()
  await page.locator('#sticker').waitFor()
  await page.getByRole('tab', { name: '协作创意' }).click()
  assert.equal(await page.locator('.sticker-cell').count(), 8)
  await page.locator('.sticker-cell[data-sticker="brain"]').click()
  await page.locator('.toast', { hasText: '已添加贴纸「大脑创意」' }).waitFor()
  await page.locator('.smm-node image').first().waitFor()

  // LaTeX formula: friendly error, live preview, apply + high-resolution formula image.
  await dTopic('市场推广').click()
  await dButton('公式').click()
  await page.locator('#formula').waitFor()
  await page.locator('#formula-input').fill('\\frac{a')
  await page.locator('.formula-error').waitFor()
  await page.locator('.formula-preset').nth(3).click()
  await page.locator('.formula-preview .katex').waitFor()
  await page.locator('#formula').getByRole('button', { name: '应用', exact: true }).click()
  await page.locator('.ymind-node-badge[data-badge="formula"]').waitFor()
  await page.locator('.formula-image').click()
  await page.locator('.toast', { hasText: '已应用公式并插入为图片' }).waitFor({ timeout: 15000 })
  await page.waitForFunction(() => document.querySelectorAll('.smm-node image').length === 2)

  // Voice note import + native binary export through the real IPC save dialog stub.
  const wavBytes = wav()
  await dButton('语音').click()
  await page.locator('#audio').waitFor()
  await page.locator('#audio input[data-role="audio-input"]').setInputFiles({
    name: 'voice-note.wav',
    mimeType: 'audio/wav',
    buffer: wavBytes
  })
  await page.locator('.audio-card audio').waitFor()
  assert.equal(await page.locator('.audio-name').textContent(), 'voice-note.wav')
  await app.evaluate((_, p) => {
    globalThis.__saveFile = p
  }, join(folder, 'voice-note.wav'))
  await page.locator('.audio-card').getByRole('button', { name: '导出音频' }).click()
  await page.locator('.toast', { hasText: '已导出 · voice-note.wav' }).waitFor()
  assert.deepEqual(await readFile(join(folder, 'voice-note.wav')), wavBytes)

  // Attachments: add, native save of the raw bytes, and refuse an executable extension.
  await dButton('附件').click()
  await page.locator('#attachment').waitFor()
  const dAttachment = Buffer.from('Attachment round-trip payload.\n')
  await page.locator('#attachment input[data-role="attachment-input"]').setInputFiles({
    name: '季度计划.txt',
    mimeType: 'text/plain',
    buffer: dAttachment
  })
  await page.locator('.attachment-row').waitFor()
  assert.match(await page.locator('.attachment-row').textContent(), /季度计划\.txt/)
  await app.evaluate((_, p) => {
    globalThis.__saveFile = p
  }, join(folder, '季度计划.txt'))
  await page.locator('.attachment-row').getByRole('button', { name: '保存' }).click()
  await page.locator('.toast', { hasText: '已保存 · 季度计划.txt' }).waitFor()
  assert.deepEqual(await readFile(join(folder, '季度计划.txt')), dAttachment)
  const dUnsafe = await page.evaluate(async () => {
    try {
      await window.electronAPI.saveBinaryFile('工具.exe', 'aGVsbG8=')
      return ''
    } catch (e) {
      return e.message
    }
  })
  assert.match(dUnsafe, /安全/)

  // Save and inspect the archive: binary resources + manifest + extension references.
  await app.evaluate((_, p) => {
    globalThis.__saveFile = p
  }, file)
  await page.keyboard.press('Control+s')
  await page.waitForFunction(() => document.title === '测试导图.xmind - Ymind')
  const dZip = await JSZip.loadAsync(await readFile(file))
  const dEntries = JSON.parse(await dZip.file('manifest.json').async('text'))['file-entries']
  assert.ok(Object.keys(dEntries).some((p) => /^resources\/audio-[a-z0-9]+\.wav$/.test(p)))
  assert.ok(Object.keys(dEntries).some((p) => /^resources\/att-[a-z0-9]+-季度计划\.txt$/.test(p)))
  const dSheet = JSON.parse(await dZip.file('content.json').async('text'))[0]
  const dRootTopics = dSheet.rootTopic.children.attached
  assert.match(dRootTopics[0].image.src, /^xap:resources\/.*\.svg$/)
  assert.equal(dRootTopics[3].extensions[0].content.formula, '\\int_0^\\infty e^{-x}dx')
  assert.match(dRootTopics[3].extensions[0].content.audio.resource, /^resources\/audio-/)
  assert.equal(dRootTopics[3].extensions[0].content.attachments[0].name, '季度计划.txt')

  // New document, then reopen the saved file: every feature must be restored.
  await page.keyboard.press('Control+n')
  await page.waitForFunction(() => document.querySelectorAll('.smm-node').length === 1)
  await page.keyboard.press('Control+o')
  await page.waitForFunction(() => document.title === '测试导图.xmind - Ymind')
  await dCount(25)
  await page.locator('.ymind-node-badge[data-badge="formula"]').waitFor()
  await page.locator('.ymind-node-badge[data-badge="audio"]').waitFor()
  await page.locator('.ymind-node-badge[data-badge="attachment"]').waitFor()
  await page.waitForFunction(() => document.querySelectorAll('.smm-node image').length === 2)
  await dTopic('市场推广').click()
  await dButton('公式').click()
  assert.equal(await page.locator('#formula-input').inputValue(), '\\int_0^\\infty e^{-x}dx')
  await page.locator('.audio-card audio').waitFor()
  assert.equal(await page.locator('.audio-name').textContent(), 'voice-note.wav')
  await dButton('附件').click()
  assert.equal(await page.locator('.attachment-row').count(), 1)

  await page.locator('button[title="添加画布"]').click()
  await page.waitForFunction(() => document.title.startsWith('*'))
  await page.keyboard.press('Control+s')
  await page.waitForFunction(() => document.title === '测试导图.xmind - Ymind')
  assert.equal(
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getTitle()),
    '测试导图.xmind - Ymind'
  )
  // Export the populated first sheet as a PDF through the real Electron save path.
  await page.getByRole('button', { name: '画布 1', exact: true }).click()
  await page.waitForFunction(() => document.querySelectorAll('.smm-node').length === 25)
  await app.evaluate((_, p) => {
    globalThis.__saveFile = p
  }, pdfFile)
  await page.getByRole('button', { name: '导出', exact: true }).click()
  await page.locator('.menu button:has-text(".pdf")').click()
  await page.locator('.toast', { hasText: '已导出 · 测试导出.pdf' }).waitFor({ timeout: 20000 })
  const pdf = await readFile(pdfFile)
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-')
  assert.ok(pdf.length > 5000)
  assert.ok(pdf.includes(Buffer.from('/Subtype /Image')))
  // Office / outline exports go through the same native save path.
  for (const [ext, path] of [
    ['docx', docxFile],
    ['xlsx', xlsxFile],
    ['opml', opmlFile]
  ]) {
    await app.evaluate((_, p) => {
      globalThis.__saveFile = p
    }, path)
    await page.getByRole('button', { name: '导出', exact: true }).click()
    await page.locator('.menu button:has-text(".' + ext + '")').click()
    await page.locator('.toast', { hasText: '已导出 · 测试导出.' + ext }).waitFor({ timeout: 20000 })
    const out = await readFile(path)
    assert.ok(out.length > 80)
    if (ext === 'opml') {
      const xml = out.toString('utf8')
      assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?>/)
      assert.match(xml, /<opml version="2.0">/)
      assert.match(xml, /<outline text="画布 1">/)
      assert.match(xml, /<outline text="画布 2">/)
      assert.match(xml, /_note="公式：\\int_0\^\\infty e\^\{-x\}dx"/)
      continue
    }
    const office = await JSZip.loadAsync(out)
    const expected =
      ext === 'docx'
        ? ['[Content_Types].xml', 'word/document.xml', 'word/styles.xml', 'word/_rels/document.xml.rels']
        : ['xl/workbook.xml', 'xl/styles.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml']
    for (const part of expected) assert.ok(office.file(part), ext + ': ' + part)
    if (ext === 'docx') {
      const documentXml = await office.file('word/document.xml').async('text')
      assert.match(documentXml, /产品发布计划/)
      assert.match(documentXml, />公式：\\int_0\^\\infty e\^\{-x\}dx</)
      const pageBreakAt = documentXml.indexOf('<w:br w:type="page"/>')
      assert.ok(pageBreakAt > 0)
      assert.ok(documentXml.indexOf('>中心主题<') > pageBreakAt)
    }
    if (ext === 'xlsx') {
      const sheet1 = await office.file('xl/worksheets/sheet1.xml').async('text')
      assert.equal(office.file('xl/sharedStrings.xml'), null)
      assert.match(sheet1, /中心主题/)
      assert.match(sheet1, /产品发布计划/)
      assert.match(sheet1, /t="inlineStr"/)
      assert.match(await office.file('xl/workbook.xml').async('text'), /name="画布 2"/)
    }
  }

  // Print IPC rejects invalid data before creating a window.
  assert.equal(await page.evaluate(() => typeof window.electronAPI.printImage), 'function')
  const invalidPrint = await page.evaluate(async () => {
    try {
      await window.electronAPI.printImage('data:image/jpeg;base64,AAAA', '无效')
      return ''
    } catch (e) {
      return e.message
    }
  })
  assert.match(invalidPrint, /PNG/)
  assert.equal(
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length),
    1
  )
  // Record print calls from the hidden disposable window and complete them
  // immediately so no native Windows print dialog can block this smoke run.
  await app.evaluate(({ app }) => {
    globalThis.__printCalls = []
    app.on('browser-window-created', (_event, window) => {
      const contents = window.webContents
      contents.print = (options, callback) => {
        globalThis.__printCalls.push({
          options,
          title: window.getTitle(),
          hidden: !window.isVisible(),
          url: contents.getURL()
        })
        callback(true, '')
      }
    })
  })
  const waitPrintCalls = async (count) => {
    const deadline = Date.now() + 15000
    while (Date.now() < deadline) {
      if ((await app.evaluate(() => globalThis.__printCalls.length)) >= count) return
      await new Promise((resolve) => setTimeout(resolve, 60))
    }
    throw new Error('print call ' + count + ' did not arrive')
  }
  const waitSingleWindow = async () => {
    const deadline = Date.now() + 10000
    while (Date.now() < deadline) {
      if ((await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)) === 1) return
      await new Promise((resolve) => setTimeout(resolve, 60))
    }
    throw new Error('disposable print window was not destroyed')
  }
  await page.locator('.top .title').click()
  const desktopPrintButton = page.locator('.file-menu button').filter({ hasText: '打印' })
  assert.equal(await desktopPrintButton.count(), 1)
  assert.match(await desktopPrintButton.textContent(), /Ctrl P/)
  await desktopPrintButton.click()
  await waitPrintCalls(1)
  await waitSingleWindow()
  await page.keyboard.press('Control+p')
  await waitPrintCalls(2)
  await waitSingleWindow()
  const printCalls = await app.evaluate(() => globalThis.__printCalls)
  for (const call of printCalls) {
    assert.equal(call.hidden, true)
    assert.equal(call.options.silent, false)
    assert.equal(call.options.printBackground, true)
    assert.match(call.title, /测试导图/)
    assert.match(call.url, /ymind-print-[0-9a-f-]+\.html$/)
  }
  await app.evaluate((_, p) => {
    globalThis.__saveFile = p
  }, file)
  await page.getByRole('button', { name: '画布 2', exact: true }).click()
  await page.waitForFunction(() => document.querySelectorAll('.smm-node').length === 1)
  const first = await readFile(file)
  const contents = await page.evaluate((path) => window.electronAPI.readFileByPath(path), file)
  assert.equal(contents.dataBase64, first.toString('base64'))
  await page.locator('button[title="添加画布"]').click()
  await page.waitForFunction(() => document.title.startsWith('*'))
  await page.keyboard.press('Control+s')
  await page.waitForFunction(() => !document.title.startsWith('*'))
  const archive = await JSZip.loadAsync(await readFile(file))
  assert.equal(JSON.parse(await archive.file('content.json').async('text')).length, 3)
  await page.keyboard.press('Control+n')
  await page.waitForFunction(() => document.querySelectorAll('.sheet').length === 1)
  await page.keyboard.press('Control+o')
  await page.waitForFunction(() => document.querySelectorAll('.sheet').length === 3)
  await page.keyboard.press('Control+n')
  await page.waitForFunction(() => document.querySelectorAll('.sheet').length === 1)
  // Use a disk-backed File so webUtils.getPathForFile runs across the isolated bridge.
  await page.evaluate(() => {
    const input = document.createElement('input')
    input.id = 'drop-source'
    input.type = 'file'
    document.body.append(input)
  })
  await page.locator('#drop-source').setInputFiles(file)
  await page.evaluate(() => {
    const dataTransfer = new DataTransfer()
    dataTransfer.items.add(document.getElementById('drop-source').files[0])
    document
      .querySelector('.canvas')
      .dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }))
  })
  await page.waitForFunction(() => document.querySelectorAll('.sheet').length === 3)

  // ---- Recent files -------------------------------------------------------
  const getRecent = () => page.evaluate(() => window.electronAPI.getRecentFiles())
  const autosave = page.locator('footer .autosave')
  const banner = page.locator('.recovery')
  assert.equal(await page.evaluate(() => typeof window.electronAPI.readRecovery), 'function')
  assert.equal(await page.evaluate(() => typeof window.electronAPI.openRecentFile), 'function')
  let recent = await getRecent()
  assert.equal(recent[0].path, file)
  assert.equal(recent[0].name, '测试导图.xmind')
  assert.equal(typeof recent[0].openedAt, 'number')
  assert.equal(JSON.parse(await readFile(join(folder, 'recent-files.json'), 'utf8'))[0].path, file)
  // Only absolute .xmind/.json paths are recorded.
  assert.equal((await page.evaluate((p) => window.electronAPI.addRecentFile(p), join(folder, 'x.md'))).length, recent.length)
  assert.equal((await page.evaluate(() => window.electronAPI.addRecentFile('relative.xmind'))).length, recent.length)
  // Deduplicated, newest first, capped at ten.
  for (let i = 0; i < 12; i++)
    await page.evaluate((p) => window.electronAPI.addRecentFile(p), join(folder, 'r' + i + '.xmind'))
  recent = await getRecent()
  assert.equal(recent.length, 10)
  assert.equal(recent[0].path, join(folder, 'r11.xmind'))
  recent = await page.evaluate((p) => window.electronAPI.addRecentFile(p), file)
  assert.equal(recent.length, 10)
  assert.equal(recent[0].path, file)
  assert.equal(recent.filter((entry) => entry.path === file).length, 1)
  recent = await page.evaluate((p) => window.electronAPI.removeRecentFile(p), file)
  assert.ok(!recent.some((entry) => entry.path === file))
  // A vanished file is dropped from the list with a friendly error.
  const missing = join(folder, 'gone.xmind')
  await page.evaluate((p) => window.electronAPI.addRecentFile(p), missing)
  const missingError = await page.evaluate(async (p) => {
    try {
      await window.electronAPI.openRecentFile(p)
      return ''
    } catch (e) {
      return e.message
    }
  }, missing)
  assert.match(missingError, /文件不存在，已从最近列表移除/)
  assert.ok(!(await getRecent()).some((entry) => entry.path === missing))
  const outsideError = await page.evaluate(async (p) => {
    try {
      await window.electronAPI.openRecentFile(p)
      return ''
    } catch (e) {
      return e.message
    }
  }, mdFile)
  assert.match(outsideError, /不在最近/)
  await page.evaluate(() => window.electronAPI.clearRecentFiles())
  assert.deepEqual(await getRecent(), [])
  await page.evaluate((p) => window.electronAPI.addRecentFile(p), file)
  // The File menu lists recent files and opens one (the document is clean, so no confirm).
  await page.keyboard.press('Control+n')
  await page.waitForFunction(() => document.querySelectorAll('.sheet').length === 1)
  await page.locator('.top .title').click()
  await page.locator('.menu').getByText('最近打开').waitFor()
  const recentButton = page.locator('.menu button.recent-file').first()
  assert.match(await recentButton.textContent(), /测试导图\.xmind/)
  await recentButton.click()
  await page.waitForFunction(() => document.querySelectorAll('.sheet').length === 3)
  await page.waitForFunction(() => document.title === '测试导图.xmind - Ymind')
  assert.equal((await getRecent())[0].path, file)
  await page.locator('.top .title').click()
  await page.locator('.menu .recent-clear').click()
  await page.waitForFunction(async () => (await window.electronAPI.getRecentFiles()).length === 0)
  assert.equal(await page.locator('.menu').count(), 0)

  // ---- Recovery IPC -------------------------------------------------------
  assert.equal(await page.evaluate(() => window.electronAPI.readRecovery()), null)
  await page.evaluate(() => window.electronAPI.writeRecovery('{"probe":1}'))
  assert.equal(await page.evaluate(() => window.electronAPI.readRecovery()), '{"probe":1}')
  assert.equal(await readFile(join(folder, 'autosave-recovery.json'), 'utf8'), '{"probe":1}')
  await page.evaluate(() => window.electronAPI.clearRecovery())
  assert.equal(await page.evaluate(() => window.electronAPI.readRecovery()), null)
  const oversize = await page.evaluate(async () => {
    try {
      await window.electronAPI.writeRecovery('x'.repeat(16 * 1024 * 1024 + 1))
      return ''
    } catch (e) {
      return e.message
    }
  })
  assert.match(oversize, /16 MB/)
  assert.equal(await page.evaluate(() => window.electronAPI.readRecovery()), null)

  // ---- Debounced autosave, banner restore and clearing on save ------------
  await page.locator('button[title="添加画布"]').click()
  await page.waitForFunction(() => document.querySelectorAll('.sheet').length === 4)
  await autosave.waitFor({ timeout: 8000 })
  assert.match(await autosave.textContent(), /已自动备份 \d{2}:\d{2}/)
  const snapshot = JSON.parse(await readFile(join(folder, 'autosave-recovery.json'), 'utf8'))
  assert.equal(typeof snapshot.savedAt, 'number')
  assert.equal(snapshot.filePath, file)
  assert.equal(snapshot.book.sheets.length, 4)
  await page.reload()
  await banner.waitFor()
  assert.match(
    await banner.textContent(),
    /检测到上次未保存的自动备份（\d{4}-\d\d-\d\d \d\d:\d\d · 测试导图\.xmind），是否恢复？/
  )
  await banner.getByRole('button', { name: '恢复备份' }).click()
  await page.waitForFunction(() => document.querySelectorAll('.sheet').length === 4)
  assert.equal(await page.title(), '* 测试导图.xmind - Ymind')
  await page.keyboard.press('Control+s')
  await page.waitForFunction(() => document.title === '测试导图.xmind - Ymind')
  assert.equal(await page.evaluate(() => window.electronAPI.readRecovery()), null)
  assert.equal(await autosave.count(), 0)
  assert.equal(
    JSON.parse(await (await JSZip.loadAsync(await readFile(file))).file('content.json').async('text')).length,
    4
  )
  // Ignore dismisses the banner and clears the stored snapshot.
  await page.locator('button[title="添加画布"]').click()
  await page.waitForFunction(() => document.querySelectorAll('.sheet').length === 5)
  await autosave.waitFor({ timeout: 8000 })
  await page.reload()
  await banner.waitFor()
  await banner.getByRole('button', { name: '忽略' }).click()
  await banner.waitFor({ state: 'detached' })
  assert.equal(await page.evaluate(() => window.electronAPI.readRecovery()), null)
  await page.waitForFunction(() => document.querySelectorAll('.sheet').length === 1)
  // A malformed snapshot is discarded on startup instead of offering recovery.
  await page.evaluate(() => window.electronAPI.writeRecovery('{"savedAt":"bad"}'))
  await page.reload()
  await page.waitForFunction(async () => (await window.electronAPI.readRecovery()) === null)
  assert.equal(await banner.count(), 0)

  // ---- Markdown import (Ctrl+O) and export to .xmind, then drop a .md -----
  await app.evaluate((_, paths) => {
    globalThis.__openFile = paths.open
    globalThis.__saveFile = paths.save
  }, { open: mdFile, save: exported })
  await page.keyboard.press('Control+o')
  await page.waitForFunction(() => document.title === '* 笔记 - Ymind')
  await page.locator('.toast', { hasText: '已导入 Markdown · 笔记.md' }).waitFor()
  await page.waitForFunction(() => document.querySelectorAll('.smm-node').length === 2)
  await page.keyboard.press('Control+s')
  await page.waitForFunction(() => document.title === '笔记导出.xmind - Ymind')
  assert.equal(await readFile(mdFile, 'utf8'), markdown)
  const converted = JSON.parse(
    await (await JSZip.loadAsync(await readFile(exported))).file('content.json').async('text')
  )
  assert.equal(converted[0].title, '导入')
  assert.equal(converted[0].rootTopic.title, '根主题')
  assert.deepEqual(converted[0].rootTopic.labels, ['标签'])
  const convertedChild = converted[0].rootTopic.children.attached[0]
  assert.equal(convertedChild.title, '子主题 官网')
  assert.equal(convertedChild.href, 'https://example.org')
  assert.equal(convertedChild.notes.plain.content, '备注')
  assert.equal((await getRecent())[0].path, exported)
  // The reloads above replaced the document, so create the drop helper input again.
  await page.evaluate(() => {
    const input = document.createElement('input')
    input.id = 'drop-source'
    input.type = 'file'
    document.body.append(input)
  })
  await page.locator('#drop-source').setInputFiles(dropMd)
  await page.evaluate(() => {
    const dataTransfer = new DataTransfer()
    dataTransfer.items.add(document.getElementById('drop-source').files[0])
    document
      .querySelector('.canvas')
      .dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }))
  })
  await page.waitForFunction(() => document.title === '* drop - Ymind')
  await page.locator('.toast', { hasText: '已导入 Markdown · drop.md' }).waitFor()
  await page.waitForFunction(() => document.querySelectorAll('.smm-node').length === 2)

  // ===== Floating topics (自由主题): overlay, editing, dragging, sync and .xmind round-trip =====
  await dButton('适应画布').click()
  await page.waitForTimeout(200)
  const fl = page.locator('.floating-topic')
  const flInput = page.locator('.floating-topic-input')
  const dBlankSvgPoint = () =>
    page.evaluate(() => {
      const stage = document.querySelector('.stage').getBoundingClientRect()
      const svg = document.querySelector('.canvas > svg')
      for (let y = Math.round(stage.top) + 22; y < stage.bottom - 22; y += 16) {
        for (let x = Math.round(stage.left) + 22; x < stage.right - 22; x += 16) {
          if (document.elementFromPoint(x, y) === svg) return { x, y }
        }
      }
      return null
    })
  const dFloatingSync = () =>
    page.evaluate(() => {
      const layer = document.querySelector('.floating-layer')
      const lm = new DOMMatrixReadOnly(getComputedStyle(layer).transform)
      const tm = document.querySelector('.canvas > svg .smm-container').getCTM()
      return {
        layer: { a: lm.a, d: lm.d, e: lm.e, f: lm.f },
        map: { a: tm.a, d: tm.d, e: tm.e, f: tm.f }
      }
    })
  const dAssertSynced = async () => {
    const sync = await dFloatingSync()
    for (const key of ['a', 'd', 'e', 'f'])
      assert.ok(Math.abs(sync.layer[key] - sync.map[key]) < 0.05, 'floating layer follows map ' + key)
    return sync.layer
  }
  const dCreatePoint = await dBlankSvgPoint()
  assert.ok(dCreatePoint, 'found a blank canvas point')
  await page.mouse.dblclick(dCreatePoint.x, dCreatePoint.y)
  await fl.waitFor()
  await flInput.waitFor()
  assert.equal(await flInput.inputValue(), '自由主题')
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), '自由主题文字')
  const dCreatedStage = await page.locator('.stage').boundingBox()
  const dCreatedMatrix = await dAssertSynced()
  const dCreated = await fl.evaluate((el) => ({ x: parseFloat(el.style.left), y: parseFloat(el.style.top) }))
  assert.ok(Math.abs(dCreatedStage.x + dCreatedMatrix.e + dCreatedMatrix.a * dCreated.x - dCreatePoint.x) <= 2)
  assert.ok(Math.abs(dCreatedStage.y + dCreatedMatrix.f + dCreatedMatrix.d * dCreated.y - dCreatePoint.y) <= 2)

  await page.keyboard.insertText('桌面自由主题')
  await page.keyboard.press('Enter')
  await flInput.waitFor({ state: 'detached' })
  assert.equal((await fl.textContent()).trim(), '桌面自由主题')
  await dCount(2)
  assert.equal(await page.locator('.smm-node.active').count(), 0)

  // Selecting a chip clears the tree's active node; selecting the tree node clears the chip.
  await dTopic('拖入子').click()
  await page.locator('.smm-node.active').waitFor()
  await page.waitForTimeout(200)
  await fl.click()
  await page.waitForFunction(() => document.querySelectorAll('.smm-node.active').length === 0)
  assert.ok(await fl.evaluate((el) => el.classList.contains('active')))
  await dTopic('拖入子').click()
  await page.waitForFunction(() => !document.querySelector('.floating-topic.active'))

  // Double-click edits, Escape cancels the text change.
  await fl.dblclick()
  await flInput.waitFor()
  await flInput.fill('不应保存')
  await page.keyboard.press('Escape')
  await flInput.waitFor({ state: 'detached' })
  assert.equal((await fl.textContent()).trim(), '桌面自由主题')

  // Drag: screen pixel movement is divided by the live zoom scale and committed on pointerup.
  const dBeforeDrag = await fl.evaluate((el) => ({ x: parseFloat(el.style.left), y: parseFloat(el.style.top) }))
  const dScale = (await dAssertSynced()).a
  const dFloatingBox = await fl.boundingBox()
  await page.mouse.move(dFloatingBox.x + dFloatingBox.width / 2, dFloatingBox.y + dFloatingBox.height / 2)
  await page.mouse.down()
  await page.mouse.move(
    dFloatingBox.x + dFloatingBox.width / 2 + 120,
    dFloatingBox.y + dFloatingBox.height / 2 + 50,
    { steps: 12 }
  )
  await page.waitForTimeout(200)
  assert.ok(await fl.evaluate((el) => el.classList.contains('dragging')))
  await page.mouse.up()
  await page.waitForTimeout(200)
  const dAfterDrag = await fl.evaluate((el) => ({ x: parseFloat(el.style.left), y: parseFloat(el.style.top) }))
  assert.ok(Math.abs(dAfterDrag.x - (dBeforeDrag.x + 120 / dScale)) <= 1.5)
  assert.ok(Math.abs(dAfterDrag.y - (dBeforeDrag.y + 50 / dScale)) <= 1.5)

  // Zoom + pan: the overlay matrix mirrors simple-mind-map exactly and canvas x/y stay unchanged.
  const dZoomPoint = await dBlankSvgPoint()
  await page.mouse.move(dZoomPoint.x, dZoomPoint.y)
  await page.mouse.wheel(0, -120)
  await page.waitForFunction(() => parseInt(document.querySelector('.percent').textContent) > 100)
  await page.waitForTimeout(200)
  const dZoomMatrix = await dAssertSynced()
  assert.ok(dZoomMatrix.a > 1.05)
  const dPanPoint = await dBlankSvgPoint()
  await page.mouse.move(dPanPoint.x, dPanPoint.y)
  await page.mouse.down()
  await page.mouse.move(dPanPoint.x - 80, dPanPoint.y - 36, { steps: 10 })
  await page.mouse.up()
  await page.waitForTimeout(200)
  const dPanMatrix = await dAssertSynced()
  assert.ok(Math.abs(dPanMatrix.e - dZoomMatrix.e) > 20)
  assert.deepEqual(
    await fl.evaluate((el) => ({ x: parseFloat(el.style.left), y: parseFloat(el.style.top) })),
    dAfterDrag
  )
  assert.equal(await page.locator('.stage').evaluate((el) => el.scrollTop), 0)

  // Floating-topic context menu with colours.
  await fl.click({ button: 'right' })
  const dFloatingMenu = page.locator('.context-menu')
  await dFloatingMenu.waitFor()
  assert.equal(await dFloatingMenu.getAttribute('data-context-menu'), '自由主题菜单')
  for (const id of [
    'floating-edit',
    'floating-copy',
    'floating-color-default',
    'floating-color-blue',
    'floating-color-green',
    'floating-color-orange',
    'floating-color-purple',
    'floating-delete'
  ])
    assert.equal(await dFloatingMenu.locator('[data-action="' + id + '"]').count(), 1, id)
  const dFloatingMenuText = await dFloatingMenu.innerText()
  for (const label of ['编辑文字', '复制自由主题', '默认', '蓝', '绿', '橙', '紫', '删除'])
    assert.ok(dFloatingMenuText.includes(label), label)
  await dFloatingMenu.locator('[data-action="floating-color-green"]').click()
  await page.waitForTimeout(200)
  assert.equal(await fl.evaluate((el) => getComputedStyle(el).backgroundColor), 'rgb(220, 245, 232)')
  assert.equal(await fl.evaluate((el) => getComputedStyle(el).color), 'rgb(18, 105, 75)')

  // Save the markdown-imported workbook as a real .xmind through the native save dialog stub.
  await app.evaluate((_, p) => {
    globalThis.__saveFile = p
  }, floatingFile)
  await page.keyboard.press('Control+s')
  await page.waitForFunction(() => document.title === '测试自由主题.xmind - Ymind')
  const dFloatingZip = await JSZip.loadAsync(await readFile(floatingFile))
  const dFloatingSheet = JSON.parse(await dFloatingZip.file('content.json').async('text'))[0]
  const dDetached = dFloatingSheet.rootTopic.children.detached
  assert.equal(dDetached.length, 1)
  assert.equal(dDetached[0].class, 'topic')
  assert.equal(dDetached[0].id, await fl.getAttribute('data-floating-uid'))
  assert.equal(dDetached[0].title, '桌面自由主题')
  assert.deepEqual(dDetached[0].position, dAfterDrag)
  assert.equal(dDetached[0].style.properties['svg:fill'], '#dcf5e8')
  assert.equal(dDetached[0].style.properties['fo:color'], '#12694b')

  // New document -> reopen the saved file: the floating topic comes back in place.
  await page.keyboard.press('Control+n')
  await page.waitForFunction(() => document.querySelectorAll('.smm-node').length === 1)
  await app.evaluate((_, p) => {
    globalThis.__openFile = p
  }, floatingFile)
  await page.keyboard.press('Control+o')
  await page.waitForFunction(() => document.title === '测试自由主题.xmind - Ymind')
  await page.waitForFunction(() => document.querySelectorAll('.smm-node').length === 2)
  await fl.waitFor()
  assert.equal((await fl.textContent()).trim(), '桌面自由主题')
  assert.equal(await fl.getAttribute('data-floating-uid'), dDetached[0].id)
  const dReopened = await fl.evaluate((el) => ({
    x: parseFloat(el.style.left),
    y: parseFloat(el.style.top),
    bg: getComputedStyle(el).backgroundColor
  }))
  assert.deepEqual({ x: dReopened.x, y: dReopened.y }, dAfterDrag)
  assert.equal(dReopened.bg, 'rgb(220, 245, 232)')
  await dAssertSynced()

  // F2 enters editing on the selected chip.
  await fl.click()
  await page.keyboard.press('F2')
  await flInput.waitFor()
  await page.keyboard.press('Escape')
  await flInput.waitFor({ state: 'detached' })

  // Duplicate from the menu, delete the copy with Delete, then delete the original through the menu.
  await fl.click({ button: 'right' })
  await page.locator('.context-menu [data-action="floating-copy"]').click()
  await page.waitForFunction(() => document.querySelectorAll('.floating-topic').length === 2)
  await page.keyboard.press('Delete')
  await page.waitForFunction(() => document.querySelectorAll('.floating-topic').length === 1)
  await dCount(2)
  await fl.click({ button: 'right' })
  await page.locator('.context-menu [data-action="floating-delete"]').click()
  await page.waitForFunction(() => document.querySelectorAll('.floating-topic').length === 0)

  // Toolbar ribbon and the blank-canvas context menu create floating topics in edit mode.
  await dButton('自由主题').click()
  await flInput.waitFor()
  await page.keyboard.insertText('工具栏自由主题')
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => document.querySelectorAll('.floating-topic').length === 1)
  assert.equal((await fl.textContent()).trim(), '工具栏自由主题')

  const dMenuPoint = await dBlankSvgPoint()
  await page.mouse.click(dMenuPoint.x, dMenuPoint.y, { button: 'right' })
  const dAddFloating = page.locator('.context-menu [data-action="add-floating"]')
  await dAddFloating.waitFor()
  const dMatrixBeforeAdd = await dAssertSynced()
  await dAddFloating.click()
  await flInput.waitFor()
  await page.keyboard.insertText('菜单自由主题')
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => document.querySelectorAll('.floating-topic').length === 2)
  const dMenuChip = page.locator('.floating-topic').filter({ hasText: '菜单自由主题' })
  const dMenuPos = await dMenuChip.evaluate((el) => ({ x: parseFloat(el.style.left), y: parseFloat(el.style.top) }))
  const dMenuStage = await page.locator('.stage').boundingBox()
  assert.ok(Math.abs(dMenuStage.x + dMatrixBeforeAdd.e + dMatrixBeforeAdd.a * dMenuPos.x - dMenuPoint.x) <= 2.5)
  assert.ok(Math.abs(dMenuStage.y + dMatrixBeforeAdd.f + dMatrixBeforeAdd.d * dMenuPos.y - dMenuPoint.y) <= 2.5)

  // Double-clicking a mind-map node edits it and never creates a floating topic.
  const dCountBeforeNode = await page.locator('.floating-topic').count()
  await dTopic('拖入子').dblclick()
  await page.locator('[contenteditable=true]:visible').waitFor()
  assert.equal(await page.locator('.floating-topic').count(), dCountBeforeNode)
  await page.keyboard.press('Enter')
  await page.locator('[contenteditable=true]:visible').waitFor({ state: 'detached' })

  // ---- Template Library: fishbone/swot, custom templates via Electron IPC --
  assert.deepEqual(
    await page.evaluate(() => ({
      read: typeof window.electronAPI.readCustomTemplates,
      write: typeof window.electronAPI.writeCustomTemplates
    })),
    { read: 'function', write: 'function' }
  )
  assert.equal(await page.evaluate(() => window.electronAPI.readCustomTemplates()), null)
  const desktopTemplatesFile = join(folder, 'custom-templates.json')
  const desktopGallery = page.locator('.tpl-modal')
  const desktopCard = desktopGallery.locator('.tpl-card')
  await dButton('模板库').click()
  await desktopGallery.waitFor()
  assert.equal(await desktopCard.count(), 18)
  assert.deepEqual(
    await desktopGallery.locator('.tpl-pill').evaluateAll((els) =>
      els.map((el) => el.textContent.replace(/\s+/g, ''))
    ),
    ['全部18', '工作商务5', '分析决策4', '学习知识4', '个人生活3', '创意与AI2', '我的模板0']
  )
  await desktopGallery.locator('.tpl-search input').fill('鱼骨图')
  await page.waitForFunction(() => document.querySelectorAll('.tpl-card').length === 1)
  assert.equal((await desktopCard.locator('h3').textContent()).trim(), '鱼骨图根因分析')
  // 「新建使用」 replaces the dirty workbook with a clean fishbone sheet.
  await desktopCard.getByRole('button', { name: '新建使用', exact: true }).click()
  await choose('放弃改动')
  await desktopGallery.waitFor({ state: 'detached' })
  await page.waitForFunction(() => document.title === '鱼骨图根因分析 - Ymind')
  await page.locator('.layouts button.chosen', { hasText: '鱼骨图' }).waitFor()
  assert.equal((await page.locator('.layouts button.chosen').innerText()).trim(), '鱼骨图')
  assert.equal(await page.locator('.sheet').count(), 1)
  await dCount(20) // 19 template nodes + the summary node
  // 「插入画布」 appends SWOT as a second sheet and switches to it.
  await dButton('模板库').click()
  await desktopGallery.waitFor()
  await desktopGallery.locator('.tpl-search input').fill('SWOT')
  await page.waitForFunction(() => document.querySelectorAll('.tpl-card').length === 1)
  await desktopCard.getByRole('button', { name: '插入画布', exact: true }).click()
  await desktopGallery.waitFor({ state: 'detached' })
  await page.waitForFunction(() => document.querySelectorAll('.sheet').length === 2)
  assert.equal(await page.locator('.sheet .sheet-name').first().innerText(), '鱼骨图根因分析')
  assert.equal(await page.locator('.sheet.current .sheet-name').innerText(), 'SWOT 战略分析')
  await page.locator('.layouts button.chosen', { hasText: '思维导图' }).waitFor()
  await dCount(23) // 22 template nodes + the summary node
  // Save the current SWOT sheet under 我的模板 through the real Electron IPC.
  await dButton('模板库').click()
  await desktopGallery.waitFor()
  await desktopGallery.getByRole('button', { name: '将当前画布存为模板', exact: true }).click()
  await desktopGallery.locator('.tpl-save-panel').waitFor()
  await desktopGallery.getByLabel('模板名称').fill('桌面自定义 SWOT')
  await desktopGallery.getByLabel('模板描述').fill('通过 Electron IPC 保存')
  await desktopGallery.getByRole('button', { name: '保存到我的模板', exact: true }).click()
  await desktopGallery.locator('.tpl-flash').waitFor()
  await desktopGallery.locator('.tpl-pill.on', { hasText: '我的模板' }).waitFor()
  assert.equal(await desktopCard.count(), 1)
  assert.equal((await desktopCard.locator('h3').textContent()).trim(), '桌面自定义 SWOT')
  assert.equal(await desktopCard.getByRole('button', { name: '删除', exact: true }).count(), 1)
  const desktopTemplateJson = JSON.parse(await readFile(desktopTemplatesFile, 'utf8'))
  assert.equal(desktopTemplateJson.version, 1)
  assert.equal(desktopTemplateJson.templates.length, 1)
  assert.equal(desktopTemplateJson.templates[0].name, '桌面自定义 SWOT')
  assert.equal(desktopTemplateJson.templates[0].layout, 'mindMap')
  assert.equal(desktopTemplateJson.templates[0].root.children.length, 5)
  assert.equal(JSON.stringify(desktopTemplateJson).includes('dataBase64'), false)
  assert.equal(
    resolve(await app.evaluate(({ app }) => app.getPath('userData'))).toLowerCase(),
    resolve(folder).toLowerCase()
  )
  // Reload: custom templates come back over IPC from userData, not localStorage.
  await page.reload()
  await page.waitForFunction(() => document.querySelectorAll('.smm-node').length === 1)
  await dButton('模板库').click()
  await desktopGallery.waitFor()
  await desktopGallery.getByRole('tab', { name: /我的模板/ }).click()
  await desktopCard.waitFor()
  assert.equal((await desktopCard.locator('h3').textContent()).trim(), '桌面自定义 SWOT')
  await desktopCard.getByRole('button', { name: '删除', exact: true }).click()
  await desktopGallery.locator('.tpl-flash', { hasText: '已删除自定义模板' }).waitFor()
  await page.waitForFunction(() => document.querySelectorAll('.tpl-card').length === 0)
  assert.equal(JSON.parse(await readFile(desktopTemplatesFile, 'utf8')).templates.length, 0)
  await page.keyboard.press('Escape')
  await desktopGallery.waitFor({ state: 'detached' })
  // Malformed / oversized IPC writes are rejected and leave the stored document intact.
  const badTemplateWrite = await page.evaluate(async () => {
    try {
      await window.electronAPI.writeCustomTemplates('not json')
      return ''
    } catch (e) {
      return e.message
    }
  })
  assert.match(badTemplateWrite, /无效/)
  const oversizedTemplateWrite = await page.evaluate(async () => {
    try {
      await window.electronAPI.writeCustomTemplates('x'.repeat(16 * 1024 * 1024 + 1))
      return ''
    } catch (e) {
      return e.message
    }
  })
  assert.match(oversizedTemplateWrite, /16 MB/)
  assert.equal(JSON.parse(await readFile(desktopTemplatesFile, 'utf8')).templates.length, 0)

  // ---- AI 助手: Electron main-process fetch + safeStorage-backed config ------
  const encryptionAvailable = await app.evaluate(({ safeStorage }) =>
    safeStorage.isEncryptionAvailable()
  )
  await runAiAssistantSmoke({
    page,
    mock: mockAi,
    topic: dTopic,
    count: dCount,
    surface: 'desktop',
    userDataDir: folder,
    encryptionAvailable
  })

  assert.deepEqual(errors, [])
  console.log(
    'Electron launched; first-run Quick-Start Tutorial (auto-open, 4 steps, onboarding.json via IPC, reload persistence, File-menu reopen, Esc) and About Ymind (authors, real clipboard copy + toast, modal switch) plus title, save-as, overwrite, read, reopen, drop, recent files, recovery, Markdown import, Office exports, print IPC, Zen mode, Presentation mode, floating topics, the Template Library (search, use, insert, custom templates via IPC, reload, delete) and the AI assistant (IPC config, mock connection test, generate, expand, summarize, new canvas, quick actions) passed.'
  )
  await requestClose()
  await choose('取消')
  assert.match(await page.title(), /^\*/)
  await app.evaluate(({ dialog }) => {
    dialog.showSaveDialog = async () => {
      globalThis.__cancelledSave = true
      return { canceled: true }
    }
  })
  await requestClose()
  await choose('保存并退出')
  await page.getByRole('alertdialog').waitFor({ state: 'detached' })
  await page.waitForTimeout(300)
  assert.equal(await app.evaluate(() => globalThis.__cancelledSave), true)
  assert.match(await page.title(), /^\*/)
  await requestClose()
  await Promise.all([app.waitForEvent('close'), choose('不保存')])
  await assert.rejects(readFile(join(folder, 'autosave-recovery.json')), { code: 'ENOENT' })
  app = undefined

  // ---- Command-line launch: cold start with a real .xmind ------------------
  const launchProfile = join(folder, 'launch-profile')
  await mkdir(launchProfile)
  const launchFile = join(folder, '启动导图.xmind')
  const launchZip = new JSZip()
  launchZip.file(
    'content.json',
    JSON.stringify([
      {
        id: 'launch-sheet',
        class: 'sheet',
        title: '启动画布',
        rootTopic: {
          id: 'launch-root',
          class: 'topic',
          title: '命令行启动',
          structureClass: 'org.xmind.ui.map.unbalanced',
          children: { attached: [{ id: 'launch-child', class: 'topic', title: '已自动打开' }] }
        }
      }
    ])
  )
  launchZip.file('metadata.json', JSON.stringify({ activeSheetId: 'launch-sheet' }))
  await writeFile(launchFile, await launchZip.generateAsync({ type: 'nodebuffer' }))
  launched = await electron.launch({
    executablePath,
    args: ['.', '--smoke-test', '--user-data-dir=' + launchProfile, launchFile],
    timeout: 30000
  })
  const launchPage = await launched.firstWindow()
  const launchErrors = []
  launchPage.on('pageerror', (e) => launchErrors.push(e.message))
  launchPage.setDefaultTimeout(8000)
  await launchPage.waitForFunction(() => document.title === '启动导图.xmind - Ymind')
  // A CLI-supplied document suppresses the first-run tutorial even on a fresh profile.
  await launchPage.waitForTimeout(250)
  assert.equal(await launchPage.locator('.ob-overlay').count(), 0)
  await launchPage.locator('.toast', { hasText: '已打开 · 启动导图.xmind' }).waitFor()
  await launchPage.waitForFunction(() => document.querySelectorAll('.smm-node').length === 2)
  assert.equal(await launchPage.locator('.sheet', { hasText: '启动画布' }).count(), 1)
  // The command-line file was consumed exactly once and recorded as recent.
  assert.equal(await launchPage.evaluate(() => window.electronAPI.consumeLaunchFile()), null)
  let launchRecent = await launchPage.evaluate(() => window.electronAPI.getRecentFiles())
  assert.equal(launchRecent[0].path, launchFile)
  // A command-line .xmind is writable, so Ctrl+S must save without a prompt.
  await launched.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].show())
  await launchPage.locator('button[title="添加画布"]').click()
  await launchPage.waitForFunction(() => document.title.startsWith('*'))
  await launchPage.keyboard.press('Control+s')
  await launchPage.waitForFunction(() => document.title === '启动导图.xmind - Ymind')
  assert.equal(
    JSON.parse(
      await (await JSZip.loadAsync(await readFile(launchFile))).file('content.json').async('text')
    ).length,
    2
  )

  // ---- Command-line launch: warm second-instance handoff -------------------
  const warmFile = join(folder, '第二实例.xmind')
  const warmZip = new JSZip()
  warmZip.file(
    'content.json',
    JSON.stringify([
      {
        id: 'warm-sheet',
        class: 'sheet',
        title: '热启动画布',
        rootTopic: {
          id: 'warm-root',
          class: 'topic',
          title: '第二实例',
          children: {
            attached: [
              { id: 'warm-a', class: 'topic', title: '交给已有窗口' },
              { id: 'warm-b', class: 'topic', title: '已自动打开' }
            ]
          }
        }
      }
    ])
  )
  await writeFile(warmFile, await warmZip.generateAsync({ type: 'nodebuffer' }))
  await launchPage.locator('button[title="添加画布"]').click()
  await launchPage.waitForFunction(() => document.title.startsWith('*'))
  const secondEnv = { ...process.env }
  // Playwright removes this for its own launches; a plain child process must too.
  delete secondEnv.ELECTRON_RUN_AS_NODE
  const second = spawn(
    executablePath,
    ['.', '--smoke-test', '--user-data-dir=' + launchProfile, warmFile],
    { cwd: process.cwd(), env: secondEnv, stdio: 'ignore' }
  )
  const secondExit = await new Promise((done, fail) => {
    const timeout = setTimeout(() => {
      second.kill()
      fail(new Error('second Electron instance did not exit'))
    }, 20000)
    second.once('error', (e) => {
      clearTimeout(timeout)
      fail(e)
    })
    second.once('exit', (code) => {
      clearTimeout(timeout)
      done(code)
    })
  })
  assert.equal(secondExit, 0)
  await launchPage.getByRole('alertdialog').getByText('保存并继续').click()
  await launchPage.waitForFunction(() => document.title === '第二实例.xmind - Ymind')
  await launchPage.locator('.toast', { hasText: '已打开 · 第二实例.xmind' }).waitFor()
  await launchPage.waitForFunction(() => document.querySelectorAll('.smm-node').length === 3)
  launchRecent = await launchPage.evaluate(() => window.electronAPI.getRecentFiles())
  assert.equal(launchRecent[0].path, warmFile)
  assert.equal(
    await launched.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length),
    1
  )
  // Files handed over by a second instance are writable as well.
  await launchPage.keyboard.press('Control+s')
  await launchPage.locator('.toast', { hasText: '已保存 · 第二实例.xmind' }).waitFor()
  assert.deepEqual(launchErrors, [])
  await launchPage.locator('.smm-node').first().dblclick()
  const activeEdit = launchPage.locator('[contenteditable=true]:visible')
  await activeEdit.fill('退出时保存的主题')
  await launched.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close())
  await Promise.all([
    launched.waitForEvent('close'),
    launchPage.getByRole('alertdialog').getByText('保存并退出').click()
  ])
  const savedWarm = await JSZip.loadAsync(await readFile(warmFile))
  assert.match(await savedWarm.file('content.json').async('text'), /退出时保存的主题/)
  launched = undefined
  console.log('Command-line .xmind cold start and second-instance handoff passed.')

  // ---- Command-line launch: an unreadable path still opens the app ---------
  launched = await electron.launch({
    executablePath,
    args: [
      '.',
      '--smoke-test',
      '--user-data-dir=' + launchProfile,
      join(folder, '不存在.xmind')
    ],
    timeout: 30000
  })
  const missingPage = await launched.firstWindow()
  const missingErrors = []
  missingPage.on('pageerror', (e) => missingErrors.push(e.message))
  missingPage.setDefaultTimeout(8000)
  await missingPage.locator('.toast', { hasText: '打开失败 ·' }).waitFor()
  await missingPage.waitForFunction(() => document.querySelectorAll('.smm-node').length === 1)
  await missingPage.waitForFunction(() => document.title === '未命名导图 - Ymind')
  assert.equal(await missingPage.locator('.ob-overlay').count(), 0)
  assert.equal(await missingPage.evaluate(() => window.electronAPI.consumeLaunchFile()), null)
  assert.deepEqual(missingErrors, [])
  await Promise.all([
    launched.waitForEvent('close'),
    launched.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close())
  ])
  launched = undefined
  console.log('Unreadable launch argument surfaced a toast and kept the editor usable.')
} finally {
  releases.close()
  for (const instance of [launched, app]) {
    await instance?.evaluate(({ BrowserWindow }) => {
      for (const win of BrowserWindow.getAllWindows()) win.destroy()
    }).catch(() => {})
  }
  await mockAi.close()
  if (dirname(resolve(folder)) === resolve(tmpdir()) && folder.startsWith(join(tmpdir(), 'ymind-test-'))) {
    await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
}
