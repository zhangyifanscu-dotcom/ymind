import { chromium } from 'playwright-core'
import { preview } from 'vite'
import assert from 'node:assert/strict'
import JSZip from 'jszip'
import { readFile } from 'node:fs/promises'
import { runAiAssistantSmoke } from './ai-smoke-flow.mjs'
import { startMockAiServer } from './mock-ai-server.mjs'
import { loadExampleWorkbook } from './example-fixture.mjs'

// Exercise the built renderer and its native browser file fallback without a desktop session.
const mockAi = await startMockAiServer()
const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false, strictPort: false } })
let browser
try {
  browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome', headless: true })
  const page = await browser.newPage({ viewport: { width: 1366, height: 835 }, acceptDownloads: true })
  // Allow the About modal's copy button to be verified through the real clipboard.
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {})
  // Record the browser fallback's iframe print call instead of opening a real
  // print dialog. addInitScript runs in the temporary srcdoc frame as well.
  await page.addInitScript(() => {
    window.__printCalls = []
    Object.defineProperty(window, 'print', {
      configurable: true,
      value() {
        if (window.top !== window) {
          window.top.__printCalls.push({ title: document.title, width: window.innerWidth, height: window.innerHeight })
          setTimeout(() => window.dispatchEvent(new Event('afterprint')), 0)
        }
      }
    })
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('dialog', (dialog) => {
    if (dialog.type() === 'confirm') errors.push('Unexpected native confirm')
    return dialog.accept()
  })
  const confirm = page.getByRole('alertdialog')
  const choose = (name) => confirm.getByRole('button', { name, exact: true }).click()
  page.setDefaultTimeout(7000)
  const settle = () => page.waitForTimeout(170)
  const byTitle = (title) => page.locator('button[title^="' + title + '"]').first()
  const button = (name) => page.getByRole('button', { name, exact: true }).first()
  const topic = (name) => page.locator('.smm-node').filter({ hasText: name }).first()
  const press = async (key) => {
    await page.keyboard.press(key)
    await settle()
  }
  const count = async (n) => {
    await page.waitForFunction((expected) => document.querySelectorAll('.smm-node').length === expected, n)
  }
  const save = async (action) => {
    const [download] = await Promise.all([page.waitForEvent('download'), action()])
    const bytes = await readFile(await download.path())
    assert.ok(bytes.length > 80)
    return bytes
  }
  const download = async (action) => {
    const [event] = await Promise.all([page.waitForEvent('download'), action()])
    return { name: event.suggestedFilename(), bytes: await readFile(await event.path()) }
  }
  // The app boots into a blank canvas; the rich demo workbook lives in
  // src/model.ts as a test fixture and is opened through the regular JSON path.
  const exampleFile = {
    name: '产品发布计划.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(await loadExampleWorkbook()))
  }
  const openExample = async (discardDraft = false) => {
    await page.locator('input[accept=".xmind,.json,.md,.markdown"]').setInputFiles(exampleFile)
    if (discardDraft) await choose('放弃改动')
    await count(25)
    await settle()
    // Give the fixture an .xmind save target (via the real "另存为 Xmind" path)
    // so later Ctrl+S shortcuts keep downloading Xmind archives.
    await page.locator('.top .title').click()
    const [saved] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('.file-menu button', { hasText: '另存为 Xmind' }).click()
    ])
    assert.equal(saved.suggestedFilename(), '产品发布计划.xmind')
    await count(25)
    await settle()
  }
  /** A tiny but valid 8 kHz mono WAV, used as a voice note fixture. */
  const wav = (seconds = 0.25, rate = 8000) => {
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

  await page.goto('http://127.0.0.1:' + server.httpServer.address().port)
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
  assert.match(await onboarding.locator('.ob-list').textContent(), /双击空白画布/)
  for (const title of [
    '多布局、18 套热门模板与富媒体',
    '专注全屏、演说模式与 AI 助手',
    '多格式导出、打印与自动备份'
  ]) {
    await onboarding.getByRole('button', { name: '下一步', exact: true }).click()
    assert.equal((await onboarding.locator('.ob-title').textContent()).trim(), title)
  }
  assert.equal((await onboarding.locator('.ob-counter').textContent()).trim(), '4 / 4')
  assert.ok((await onboarding.locator('.ob-key').allTextContents()).includes('Ctrl+P'))
  await onboarding.getByRole('button', { name: '开始使用 Ymind', exact: true }).click()
  await onboarding.waitFor({ state: 'detached' })
  assert.equal(await page.evaluate(() => localStorage.getItem('ymind:onboarding-seen')), 'true')

  // Reload: the dismissed tutorial stays dismissed.
  await page.reload()
  await count(1)
  await page.waitForTimeout(350)
  assert.equal(await onboarding.count(), 0)

  // Reopen from the File menu; Esc and a backdrop click both dismiss it.
  await openFileMenu()
  assert.equal(await page.locator('.file-menu button', { hasText: '快速上手教程' }).count(), 1)
  assert.equal(await page.locator('.file-menu button', { hasText: '关于软件' }).count(), 1)
  await page.locator('.file-menu button', { hasText: '快速上手教程' }).click()
  await onboarding.waitFor()
  assert.equal((await onboarding.locator('.ob-counter').textContent()).trim(), '1 / 4')
  await page.keyboard.press('Escape')
  await onboarding.waitFor({ state: 'detached' })
  await openFileMenu()
  await page.locator('.file-menu button', { hasText: '快速上手教程' }).click()
  await onboarding.waitFor()
  await onboarding.click({ position: { x: 8, y: 8 } })
  await onboarding.waitFor({ state: 'detached' })

  // About modal: brand, version, authors, WeChat copy + toast, clean close.
  await openFileMenu()
  await page.locator('.file-menu button', { hasText: '关于软件' }).click()
  await about.waitFor()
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
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), 'zhangyifan5045')
  await about.getByRole('button', { name: '关闭', exact: true }).click()
  await about.waitFor({ state: 'detached' })
  // The About modal's tutorial button switches modals without stacking them.
  await openFileMenu()
  await page.locator('.file-menu button', { hasText: '关于软件' }).click()
  await about.waitFor()
  await about.getByRole('button', { name: '快速上手教程', exact: true }).click()
  await onboarding.waitFor()
  assert.equal(await about.count(), 0)
  await onboarding.getByRole('button', { name: '跳过教程', exact: true }).click()
  await onboarding.waitFor({ state: 'detached' })

  // ---- Blank initial canvas: one clean sheet, never the demo workbook ------
  await count(1)
  assert.equal((await topic('中心主题').textContent()).trim(), '中心主题')
  assert.equal((await page.locator('.sheet .sheet-name').first().innerText()).trim(), '画布 1')
  await page.waitForFunction(() => document.title === '未命名导图 - Ymind')
  assert.ok(!(await page.title()).startsWith('*'))
  // The blank canvas is editable straight away: add a child through the keyboard.
  await topic('中心主题').click()
  await press('Tab')
  await page.keyboard.insertText('草稿分支')
  await press('Enter')
  await count(2)
  await topic('草稿分支').waitFor()
  // Load the demo workbook as a fixture for the feature-focused assertions below.
  await openExample(true)

  await count(25)
  await settle()
  assert.ok(!(await page.title()).startsWith('*'))
  await press('Control+z')
  await count(25)
  await topic('产品设计').click()
  await press('/')
  await count(22)
  await press('/')
  await count(25)
  await page.mouse.move(500, 400)
  await page.mouse.wheel(0, -120)
  await page.waitForFunction(() => parseInt(document.querySelector('.percent').textContent) > 100)
  await byTitle('适应画布').click()
  await settle()
  const center = async (name) => {
    const box = await topic(name).boundingBox()
    return [box.x + box.width / 2, box.y + box.height / 2]
  }
  await page.mouse.move(...(await center('竞品分析')))
  await page.mouse.down()
  await page.waitForTimeout(370)
  await page.mouse.move(...(await center('渠道投放')), { steps: 22 })
  await page.waitForTimeout(320)
  await page.mouse.up()
  await page.waitForTimeout(350)
  const moved = await JSZip.loadAsync(await save(() => press('Control+s')))
  const branch = JSON.parse(await moved.file('content.json').async('text'))[0].rootTopic.children.attached[3]
  assert.equal(branch.children.attached[1].children.attached[0].title, '竞品分析')
  await press('Control+z')
  await count(25)
  await byTitle('大纲').click()
  await page.getByPlaceholder('筛选主题').fill('原型')
  await page.locator('.outline-item button[title="交互原型"]').click()
  await page.locator('.smm-node.active').waitFor()
  await byTitle('大纲').click()
  await byTitle('备注').click()
  await page.getByPlaceholder('添加备注…').fill('注释测试')
  await byTitle('标签').click()
  await page.getByPlaceholder('输入标签，回车添加').fill('验证')
  await press('Enter')
  await byTitle('超链接').click()
  await page.getByPlaceholder('https://').fill('https://example.org')
  await byTitle('图标').click()
  await byTitle('星标 3').click()
  await byTitle('加粗').click()
  await byTitle('适应画布').click()
  await topic('验收清单').click()
  await press('Tab')
  await page.keyboard.insertText('测试节点')
  await press('Enter')
  await count(26)
  await topic('测试节点').click()
  await press('Enter')
  await page.keyboard.insertText('同级测试')
  await press('Enter')
  await count(27)
  await topic('同级测试').click()
  await press('Delete')
  await count(26)
  await press('Control+z')
  await count(27)
  await press('Control+y')
  await count(26)

  // ---- Zen / focus mode: chrome disappears, the canvas fills the viewport
  // and normal editing shortcuts (Tab, Enter, Delete, undo/redo, save) work.
  await button('专注').click()
  const zenPill = page.locator('.zen-pill')
  await zenPill.waitFor()
  await page.waitForFunction(() => !document.querySelector('header, footer, aside'))
  await page.waitForFunction(() => {
    const r = document.querySelector('.canvas').getBoundingClientRect()
    return (
      Math.abs(r.x) < 1 &&
      Math.abs(r.y) < 1 &&
      Math.abs(r.width - innerWidth) < 2 &&
      Math.abs(r.height - innerHeight) < 2
    )
  })
  await topic('测试节点').click()
  await press('Tab')
  await page.keyboard.insertText('专注节点')
  await press('Enter')
  await count(27)
  await topic('专注节点').click()
  const zenBytes = await save(() => press('Control+s'))
  assert.ok(zenBytes.length > 80)
  await press('Delete')
  await count(26)
  await press('Control+z')
  await count(27)
  await press('Control+y')
  await count(26)
  // Escape leaves Zen, restores the chrome and releases fullscreen.
  await press('Escape')
  await page.locator('header').waitFor()
  await page.locator('footer').waitFor()
  await page.locator('aside').waitFor()
  await zenPill.waitFor({ state: 'detached' })
  assert.equal(await page.evaluate(() => document.fullscreenElement), null)
  // F11 toggles Zen; Ctrl+Shift+F enters it and the floating pill drives the view.
  await press('F11')
  await zenPill.waitFor()
  await page.waitForFunction(() => !document.querySelector('header, footer, aside'))
  await press('Escape')
  await zenPill.waitFor({ state: 'detached' })
  await page.locator('header').waitFor()
  await press('Control+Shift+f')
  await zenPill.waitFor()
  await zenPill.locator('button[title="适应画布"]').click()
  await zenPill.locator('button[title="居中"]').click()
  await zenPill.locator('button').last().click()
  await zenPill.waitFor({ state: 'detached' })
  await page.locator('header').waitFor()
  await page.locator('footer').waitFor()
  await page.locator('aside').waitFor()
  assert.equal(await page.evaluate(() => document.fullscreenElement), null)
  await count(26)

  await byTitle('搜索').click()
  await page.getByPlaceholder('搜索主题').fill('测试')
  await page.getByText('1/3', { exact: true }).waitFor()
  await press('Escape')
  await byTitle('小地图').click()
  await page.locator('.mini img').waitFor()
  await byTitle('小地图').click()
  await button('画布').click()
  for (const layout of [
    '逻辑结构图',
    '向左逻辑图',
    '组织结构图',
    '目录组织图',
    '鱼骨图',
    '时间轴',
    '思维导图'
  ]) {
    await button(layout).click()
    await settle()
    await count(26)
  }
  await button('深邃黑').click()
  await button('商务蓝').click()
  await topic('产品设计').click()
  await byTitle('关联线').click()
  await topic('开发实施').click()
  await settle()
  await topic('技术方案').click()
  await byTitle('外框').click()
  await settle()
  await topic('用户画像').click()
  await byTitle('概要').click()
  await page.locator('[contenteditable=true]:visible').waitFor()
  await page.keyboard.insertText('目标用户')
  await press('Enter')
  await byTitle('适应画布').click()
  await topic('视觉设计').click()
  await page.locator('input[accept^="image/png"]').setInputFiles('docs/workspace.png')
  await page.locator('.smm-node image').first().waitFor()
  await settle()

  // ---- Presentation / pitch mode --------------------------------------------
  // F5 is ignored while a node is being edited (and must not reload the page).
  await topic('交互原型').dblclick()
  await page.locator('[contenteditable=true]:visible').waitFor()
  await press('F5')
  assert.equal(await page.locator('.presentation').count(), 0)
  await press('Enter')
  await page.locator('[contenteditable=true]:visible').waitFor({ state: 'detached' })

  await button('演说').click()
  const presentation = page.locator('.presentation')
  await presentation.waitFor()
  await presentation.locator('.pres-slide-cover').waitFor()
  const presCounter = presentation.locator('.pres-counter')
  const counterText = async () => (await presCounter.textContent()).replace(/\s+/g, ' ').trim()
  assert.match(await counterText(), /^1 \/ \d+$/)
  const presTotal = Number((await counterText()).split('/')[1].trim())
  assert.equal(presTotal, 8)
  assert.equal(await presentation.locator('.pres-cover-title').textContent(), '产品发布计划')
  assert.equal(await presentation.locator('.pres-overview-chip').count(), 6)
  assert.ok(await presentation.evaluate((el) => el.classList.contains('is-light')))
  // The slide deck follows the sheet: the image-bearing topic gets a detail slide.
  await press('ArrowRight')
  await press('ArrowRight')
  assert.equal(await counterText(), '3 / ' + presTotal)
  assert.ok(await presentation.locator('.pres-slide-detail').count())
  assert.equal((await presentation.locator('.pres-title').textContent()).trim(), '视觉设计')
  const crumbs = (await presentation.locator('.pres-crumbs').textContent()).replace(/\s+/g, ' ')
  assert.match(crumbs, /产品发布计划/)
  assert.match(crumbs, /产品设计/)
  assert.match(crumbs, /视觉设计/)
  await press('Home')
  assert.equal(await counterText(), '1 / ' + presTotal)
  for (const key of ['ArrowRight', 'ArrowDown', 'PageDown', 'Space', 'Enter']) {
    const before = Number((await counterText()).split('/')[0].trim())
    await press(key)
    assert.equal(Number((await counterText()).split('/')[0].trim()), before + 1, key + ' advances a slide')
  }
  assert.equal((await presentation.locator('.pres-title').textContent()).trim(), '市场推广')
  for (const key of ['ArrowLeft', 'ArrowUp', 'PageUp']) {
    const before = Number((await counterText()).split('/')[0].trim())
    await press(key)
    assert.equal(Number((await counterText()).split('/')[0].trim()), before - 1, key + ' goes back a slide')
  }
  await press('End')
  assert.equal(await counterText(), presTotal + ' / ' + presTotal)
  await press('Home')
  assert.equal(await counterText(), '1 / ' + presTotal)

  // Control-bar buttons and the light/dark presenter theme.
  await presentation.locator('button[aria-label="下一页"]').click()
  await settle()
  assert.equal(await counterText(), '2 / ' + presTotal)
  await presentation.locator('button[aria-label="上一页"]').click()
  await settle()
  assert.equal(await counterText(), '1 / ' + presTotal)
  await presentation.locator('button[aria-label="切换为深色演说"]').click()
  await page.waitForFunction(() => document.querySelector('.presentation')?.classList.contains('is-dark'))
  await presentation.locator('button[aria-label="切换为浅色演说"]').click()
  await page.waitForFunction(() => document.querySelector('.presentation')?.classList.contains('is-light'))
  // Fullscreen can be toggled from the presentation bar too (when the browser grants it).
  if (await page.evaluate(() => !!document.fullscreenElement)) {
    await presentation.locator('button[aria-label="退出全屏"]').click()
    await page.waitForFunction(() => !document.fullscreenElement)
    await presentation.locator('button[aria-label="进入全屏"]').click()
    await page.waitForFunction(() => !!document.fullscreenElement)
  }

  // G opens the clickable overview grid; Escape closes only the grid first.
  await press('g')
  await presentation.locator('.pres-overview').waitFor()
  assert.equal(await presentation.locator('.pres-thumb').count(), presTotal)
  await press('Escape')
  await page.waitForFunction(() => !document.querySelector('.pres-overview'))
  assert.equal(await presentation.count(), 1)
  await presentation.locator('button[aria-label="幻灯片概览"]').click()
  await presentation.locator('.pres-overview').waitFor()
  await presentation.locator('.pres-thumb').nth(2).click()
  await page.waitForFunction(() => !document.querySelector('.pres-overview'))
  assert.equal(await counterText(), '3 / ' + presTotal)
  assert.equal((await presentation.locator('.pres-title').textContent()).trim(), '视觉设计')

  // Escape leaves Presentation mode, restores the editor and leaves fullscreen.
  await press('Escape')
  await presentation.waitFor({ state: 'detached' })
  await page.locator('header').waitFor()
  await page.locator('footer').waitFor()
  await page.locator('aside').waitFor()
  assert.equal(await page.locator('.zen-pill').count(), 0)
  assert.equal(await page.evaluate(() => document.fullscreenElement), null)
  await count(27)
  // F5 enters the deck directly from the editor.
  await press('F5')
  await presentation.waitFor()
  await presentation.locator('.pres-slide-cover').waitFor()
  assert.equal(await counterText(), '1 / ' + presTotal)
  await press('Escape')
  await presentation.waitFor({ state: 'detached' })
  await count(27)

  await byTitle('添加画布').click()
  await count(1)
  await topic('中心主题').dblclick()
  await settle()
  await press('Control+a')
  await page.keyboard.insertText('新主题')
  await press('Enter')
  await page.locator('.current .sheet-name').dblclick()
  await page.locator('.sheet input').fill('计划二')
  await press('Enter')
  await byTitle('画布选项').click()
  await button('复制画布').click()
  await count(1)
  await byTitle('画布选项').click()
  await button('删除画布').click()
  await choose('取消')
  assert.equal(await page.locator('.sheet').count(), 3)
  await byTitle('画布选项').click()
  await button('删除画布').click()
  await choose('删除画布')
  assert.equal(await page.locator('.sheet').count(), 2)
  await button('画布 1').click()
  await count(27)
  await byTitle('新建').click()
  await confirm.waitFor()
  await page.mouse.move(10, 10)
  await page.screenshot({ path: 'docs/smoke-confirm-modal.png' })
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  assert.equal(await confirm.locator(':focus').textContent(), '放弃改动')
  await page.keyboard.press('Escape')
  await confirm.waitFor({ state: 'detached' })
  await byTitle('新建').click()
  await confirm.waitFor()
  await page.mouse.click(10, 10)
  await confirm.waitFor({ state: 'detached' })
  assert.equal(await page.locator('.sheet').count(), 2)
  const bytes = await save(() => press('Control+s'))
  const zip = await JSZip.loadAsync(bytes)
  const sheets = JSON.parse(await zip.file('content.json').async('text'))
  assert.equal(sheets.length, 2)
  assert.equal(sheets[1].title, '计划二')
  const first = sheets[0].rootTopic.children.attached[0].children.attached[0]
  assert.equal(first.notes.plain.content, '注释测试')
  assert.deepEqual(first.labels, ['验证'])
  assert.equal(first.href, 'https://example.org')
  assert.equal(first.markers.length, 2)
  assert.equal(sheets[0].relationships.length, 1)
  const branches = sheets[0].rootTopic.children.attached
  assert.equal(branches[1].children.summary[0].title, '目标用户')
  assert.match(branches[0].children.attached[1].image.src, /^xap:resources\//)
  assert.equal(sheets[0].rootTopic.children.attached[2].boundaries[0].range, '(0,0)')
  for (const ext of ['svg', 'png', 'md', 'json', 'pdf', 'docx', 'xlsx', 'opml']) {
    await button('导出').click()
    const out = await save(() => page.locator('.menu button:has-text(".' + ext + '")').click())
    if (ext === 'png') assert.equal(out.toString('hex', 0, 8), '89504e470d0a1a0a')
    if (ext === 'svg') assert.match(out.toString(), /<svg/)
    if (ext === 'json') assert.equal(JSON.parse(out).sheets.length, 2)
    if (ext === 'md') assert.match(out.toString(), /计划二/)
    if (ext === 'pdf') {
      assert.equal(out.subarray(0, 5).toString(), '%PDF-')
      assert.ok(out.length > 1000)
    }
    if (ext === 'docx') {
      const office = await JSZip.loadAsync(out)
      for (const part of [
        '[Content_Types].xml',
        '_rels/.rels',
        'word/document.xml',
        'word/_rels/document.xml.rels',
        'word/styles.xml'
      ])
        assert.ok(office.file(part), ext + ': ' + part)
      const documentXml = await office.file('word/document.xml').async('text')
      assert.match(documentXml, /产品发布计划/)
      assert.match(documentXml, /\[验证\]/)
      assert.match(documentXml, /注释测试/)
      assert.match(documentXml, /<w:br w:type="page"\/>/)
      assert.match(await office.file('word/styles.xml').async('text'), /Microsoft YaHei/)
    }
    if (ext === 'xlsx') {
      const office = await JSZip.loadAsync(out)
      for (const part of [
        'xl/workbook.xml',
        'xl/styles.xml',
        'xl/worksheets/sheet1.xml',
        'xl/worksheets/sheet2.xml'
      ])
        assert.ok(office.file(part), ext + ': ' + part)
      assert.equal(office.file('xl/sharedStrings.xml'), null)
      const firstSheet = await office.file('xl/worksheets/sheet1.xml').async('text')
      assert.match(firstSheet, /中心主题/)
      assert.match(firstSheet, /产品发布计划/)
      assert.match(firstSheet, /\[验证\]/)
      assert.match(firstSheet, /t="inlineStr"/)
      assert.match(await office.file('xl/workbook.xml').async('text'), /name="计划二"/)
    }
    if (ext === 'opml') {
      const xml = out.toString('utf8')
      assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?>/)
      assert.match(xml, /<opml version="2.0">/)
      assert.match(xml, /<outline text="画布 1">/)
      assert.match(xml, /<outline text="计划二">/)
      assert.match(xml, /_note="[^"]*注释测试[^"]*"/)
      assert.match(xml, /url="https:\/\/example\.org"/)
    }
  }
  // File-menu print and Ctrl+P use the browser iframe fallback; the init script
  // captures the call and dispatches afterprint so the frame removes itself.
  await page.locator('.top .title').click()
  const printButton = page.locator('.file-menu button').filter({ hasText: '打印' })
  assert.equal(await printButton.count(), 1)
  assert.match(await printButton.textContent(), /Ctrl P/)
  await printButton.click()
  await page.waitForFunction(() => (window.__printCalls || []).length === 1)
  assert.equal((await page.evaluate(() => window.__printCalls))[0].title, '产品发布计划')
  await page.waitForFunction(() => !document.querySelector('[data-print-frame]'))
  await press('Control+p')
  await page.waitForFunction(() => (window.__printCalls || []).length === 2)
  assert.match((await page.evaluate(() => window.__printCalls))[1].title, /产品发布计划/)
  await page.waitForFunction(() => !document.querySelector('[data-print-frame]'))
  await byTitle('新建').click()
  await count(1)
  await page
    .locator('input[accept=".xmind,.json,.md,.markdown"]')
    .setInputFiles({ name: '书.xmind', mimeType: 'application/zip', buffer: bytes })
  await count(27)
  await button('计划二').click()
  await topic('新主题').waitFor()

  // Markdown import is an unsaved workbook: Ctrl+S downloads .xmind instead of overwriting .md.
  await byTitle('添加画布').click()
  await page.waitForFunction(() => document.title.startsWith('*'))
  const markdown = ['# 导入测试', '', '- 根主题 #标签', '  - 子主题 [链接](https://example.org)', '    > 备注', ''].join('\n')
  await page
    .locator('input[accept=".xmind,.json,.md,.markdown"]')
    .setInputFiles({ name: '笔记.md', mimeType: 'text/markdown', buffer: Buffer.from(markdown) })
  await choose('放弃改动')
  await count(2)
  await page.locator('.toast', { hasText: '已导入 Markdown · 笔记.md' }).waitFor()
  assert.match(await page.title(), /^\* 笔记 - Ymind$/)
  await topic('根主题').waitFor()
  assert.equal(JSON.parse(await page.evaluate(() => localStorage.getItem('ymind:autosave-recovery'))), null)

  // Debounced browser autosave -> recovery banner after reload -> restore.
  const autosave = page.locator('footer .autosave')
  await autosave.waitFor({ timeout: 8000 })
  assert.match(await autosave.textContent(), /已自动备份 \d\d:\d\d/)
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('ymind:autosave-recovery')))
  assert.equal(stored.name, '笔记')
  assert.equal(stored.book.sheets[0].root.children[0].data.text, '子主题 链接')
  assert.equal(stored.book.sheets[0].root.children[0].data.hyperlink, 'https://example.org')
  await page.reload()
  const banner = page.locator('.recovery')
  await banner.waitFor()
  assert.match(await banner.textContent(), /检测到上次未保存的自动备份（\d{4}-\d\d-\d\d \d\d:\d\d · 笔记），是否恢复？/)
  // The recovery banner is chrome too: Zen hides it and Esc brings it back.
  await button('专注').click()
  await page.locator('.zen-pill').waitFor()
  await page.waitForFunction(() => !document.querySelector('.recovery, header, footer, aside'))
  await press('Escape')
  await banner.waitFor()
  await page.locator('.zen-pill').waitFor({ state: 'detached' })
  await page.locator('header').waitFor()
  await banner.getByRole('button', { name: '恢复备份' }).click()
  await count(2)
  await topic('子主题').waitFor()
  assert.match(await page.title(), /^\* 笔记 - Ymind$/)
  await autosave.waitFor({ timeout: 8000 })
  // Ignore clears the stored snapshot.
  await page.reload()
  await banner.waitFor()
  await banner.getByRole('button', { name: '忽略' }).click()
  await banner.waitFor({ state: 'detached' })
  assert.equal(await page.evaluate(() => localStorage.getItem('ymind:autosave-recovery')), null)
  // Ignoring the backup returns to the blank initial canvas, not the demo.
  await count(1)

  // ===== Xmind parity: context menus, stickers, formulas, voice notes, attachments =====
  await openExample()
  await byTitle('适应画布').click()
  await settle()
  const menu = page.locator('.context-menu')
  const stageBox = await page.locator('.stage').boundingBox()
  const blank = [Math.round(stageBox.x + 28), Math.round(stageBox.y + stageBox.height - 28)]

  // Node menu: right-clicking an inactive node activates it first.
  await topic('市场推广').click({ button: 'right' })
  await menu.waitFor()
  assert.equal(await menu.getAttribute('data-context-menu'), '主题菜单')
  assert.equal(await page.locator('.smm-node.active').filter({ hasText: '市场推广' }).count(), 1)
  for (const id of [
    'insert-child',
    'insert-sibling',
    'copy',
    'cut',
    'paste',
    'delete',
    'toggle-branch',
    'summary',
    'frame',
    'relation',
    'note',
    'tag',
    'sticker',
    'formula',
    'audio',
    'attachment'
  ])
    assert.equal(await menu.locator('[data-action="' + id + '"]').count(), 1, id)
  assert.ok(await menu.locator('[data-action="insert-sibling"]').isEnabled())
  assert.ok(await menu.locator('[data-action="delete"]').isEnabled())
  await page.screenshot({ path: 'docs/smoke-context-menu-node.png' })
  await press('Escape')
  await menu.waitFor({ state: 'detached' })

  // Root restrictions and divider layout.
  await topic('产品发布计划').click({ button: 'right' })
  await menu.waitFor()
  for (const id of ['insert-sibling', 'cut', 'delete', 'summary', 'frame'])
    assert.equal(await menu.locator('[data-action="' + id + '"]').isDisabled(), true, id)
  assert.ok(await menu.locator('[data-action="insert-child"]').isEnabled())
  assert.ok((await menu.locator('.context-menu-sep').count()) >= 3)
  await press('Escape')

  // Node action: collapse and re-expand a branch through the menu (also after folding).
  await topic('产品设计').click({ button: 'right' })
  await menu.waitFor()
  await menu.locator('[data-action="toggle-branch"]').click()
  await count(22)
  await topic('产品设计').click({ button: 'right' })
  await menu.waitFor()
  assert.match(await menu.locator('[data-action="toggle-branch"]').textContent(), /展开分支/)
  await menu.locator('[data-action="toggle-branch"]').click()
  await count(25)

  // Node action: insert a child from the menu, then delete it again through the menu.
  await topic('市场推广').click({ button: 'right' })
  await menu.waitFor()
  await menu.locator('[data-action="insert-child"]').click()
  await page.locator('[contenteditable=true]:visible').waitFor()
  await page.keyboard.insertText('菜单子主题')
  await press('Enter')
  await count(26)
  await topic('菜单子主题').click({ button: 'right' })
  await menu.waitFor()
  await menu.locator('[data-action="delete"]').click()
  await count(25)

  // Canvas menu at the bottom-right of the stage is clamped inside the viewport.
  await page.mouse.click(
    Math.round(stageBox.x + stageBox.width - 13),
    Math.round(stageBox.y + stageBox.height - 13),
    { button: 'right' }
  )
  await page.locator('.context-menu[data-context-menu="画布菜单"]').waitFor()
  for (const id of ['center', 'fit', 'expand-all', 'collapse-all', 'undo', 'redo', 'zen', 'present'])
    assert.equal(await menu.locator('[data-action="' + id + '"]').count(), 1, id)
  await page.waitForTimeout(350)
  const clamped = await menu.boundingBox()
  const viewport = page.viewportSize()
  assert.ok(
    clamped.x >= 0 &&
      clamped.y >= 0 &&
      clamped.x + clamped.width <= viewport.width + 0.5 &&
      clamped.y + clamped.height <= viewport.height + 0.5,
    'context menu is clamped inside the viewport'
  )
  await page.screenshot({ path: 'docs/smoke-context-menu-canvas.png' })

  // Canvas action: collapse all then expand all again.
  await menu.locator('[data-action="collapse-all"]').click()
  await count(7)
  await page.mouse.click(blank[0], blank[1], { button: 'right' })
  await menu.waitFor()
  await menu.locator('[data-action="expand-all"]').click()
  await count(25)

  // Dismiss on wheel, outside click and Escape.
  await page.mouse.click(blank[0], blank[1], { button: 'right' })
  await menu.waitFor()
  await page.mouse.wheel(0, 12)
  await menu.waitFor({ state: 'detached' })
  await byTitle('适应画布').click()
  await page.mouse.click(blank[0], blank[1], { button: 'right' })
  await menu.waitFor()
  await page.mouse.click(blank[0] + 160, blank[1] - 180)
  await menu.waitFor({ state: 'detached' })
  await topic('产品设计').click({ button: 'right' })
  await menu.waitFor()
  await press('Escape')
  await menu.waitFor({ state: 'detached' })

  // Sticker library: 3 categories x 8 stickers; clicking one sets the topic image.
  await byTitle('适应画布').click()
  await topic('产品设计').click()
  await byTitle('贴纸').click()
  await page.locator('#sticker').waitFor()
  for (const category of ['办公计划', '协作创意', '状态标记']) {
    await page.getByRole('tab', { name: category }).click()
    assert.equal(await page.locator('.sticker-cell').count(), 8, category)
  }
  await page.getByRole('tab', { name: '办公计划' }).click()
  await page.locator('.sticker-cell[data-sticker="rocket"]').click()
  await page.locator('.toast', { hasText: '已添加贴纸「火箭」' }).waitFor()
  await page.locator('.smm-node image').first().waitFor()
  assert.equal(await page.locator('.smm-node image').count(), 1)
  assert.match(await page.locator('.smm-node image').first().getAttribute('href'), /^data:image\/svg\+xml;base64,/)

  // Formula: live preview, friendly error, preset apply, badge and formula image.
  await topic('市场推广').click()
  await byTitle('公式').click()
  await page.locator('#formula').waitFor()
  await page.locator('#formula-input').fill('\\frac{a')
  await page.locator('.formula-error').waitFor()
  assert.match(await page.locator('.formula-error').textContent(), /公式语法有误/)
  assert.equal(await page.locator('#formula').getByRole('button', { name: '应用', exact: true }).isDisabled(), true)
  await page.locator('.formula-preset').nth(4).click()
  assert.equal(await page.locator('#formula-input').inputValue(), 'E = mc^2')
  await page.locator('.formula-preview .katex').waitFor()
  await page.screenshot({ path: 'docs/smoke-formula.png' })
  await page.locator('#formula').getByRole('button', { name: '应用', exact: true }).click()
  await page.locator('.ymind-node-badge[data-badge="formula"]').waitFor()
  await page.locator('.formula-image').click()
  await page.locator('.toast', { hasText: '已应用公式并插入为图片' }).waitFor({ timeout: 15000 })
  await page.waitForFunction(() => document.querySelectorAll('.smm-node image').length === 2)

  // Voice note: import a WAV; the audio element must be playable (CSP media-src).
  const wavBytes = wav()
  await byTitle('语音').click()
  await page.locator('#audio').waitFor()
  await page.locator('#audio input[data-role="audio-input"]').setInputFiles({
    name: 'voice-note.wav',
    mimeType: 'audio/wav',
    buffer: wavBytes
  })
  await page.locator('.audio-card audio').waitFor()
  assert.equal(await page.locator('.audio-name').textContent(), 'voice-note.wav')
  assert.match(await page.locator('.audio-card audio').getAttribute('src'), /^data:audio\/wav;base64,/)
  const exportedAudio = await download(() =>
    page.locator('.audio-card').getByRole('button', { name: '导出音频' }).click()
  )
  assert.equal(exportedAudio.name, 'voice-note.wav')
  assert.deepEqual(exportedAudio.bytes, wavBytes)
  // A denied microphone surfaces the friendly toast instead of throwing.
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException('denied', 'NotAllowedError'))
  })
  await page.getByRole('button', { name: '开始录音', exact: true }).click()
  await page.locator('.toast', { hasText: '无法访问麦克风，请检查权限或改为导入音频文件' }).waitFor()

  // Attachments: add two files; export one through the browser Blob fallback.
  await byTitle('附件').click()
  await page.locator('#attachment').waitFor()
  const attachmentBytes = Buffer.from('Attachment round-trip payload.\n')
  await page.locator('#attachment input[data-role="attachment-input"]').setInputFiles({
    name: '季度计划.txt',
    mimeType: 'text/plain',
    buffer: attachmentBytes
  })
  await page.locator('.attachment-row').waitFor()
  assert.match(await page.locator('.attachment-row').textContent(), /季度计划\.txt/)
  assert.match(await page.locator('.attachment-row').textContent(), /31 B/)
  const exportedAttachment = await download(() =>
    page.locator('.attachment-row').getByRole('button', { name: '保存' }).click()
  )
  assert.equal(exportedAttachment.name, '季度计划.txt')
  assert.deepEqual(exportedAttachment.bytes, attachmentBytes)
  await page.locator('#attachment input[data-role="attachment-input"]').setInputFiles({
    name: '预算表.bin',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from([1, 2, 3, 4])
  })
  await page.waitForFunction(() => document.querySelectorAll('.attachment-row').length === 2)
  await page.locator('.ymind-node-badge[data-badge="audio"]').waitFor()
  await page.locator('.ymind-node-badge[data-badge="attachment"]').waitFor()
  await page.screenshot({ path: 'docs/smoke-parity-features.png' })

  // Save: binary resources live inside the .xmind and are referenced in the manifest.
  const parityXmind = await save(() => press('Control+s'))
  const parityZip = await JSZip.loadAsync(parityXmind)
  const parityEntries = JSON.parse(await parityZip.file('manifest.json').async('text'))['file-entries']
  assert.ok(Object.keys(parityEntries).some((p) => /^resources\/audio-[a-z0-9]+\.wav$/.test(p)))
  assert.ok(Object.keys(parityEntries).some((p) => /^resources\/att-[a-z0-9]+-季度计划\.txt$/.test(p)))
  assert.ok(Object.keys(parityEntries).some((p) => p.endsWith('.svg')))
  const parityContent = JSON.parse(await parityZip.file('content.json').async('text'))
  const parityBranches = parityContent[0].rootTopic.children.attached
  assert.match(parityBranches[0].image.src, /^xap:resources\/.*\.svg$/)
  assert.equal(parityBranches[3].extensions[0].content.formula, 'E = mc^2')
  assert.match(parityBranches[3].extensions[0].content.audio.resource, /^resources\/audio-/)
  assert.equal(parityBranches[3].extensions[0].content.attachments.length, 2)
  assert.equal(parityBranches[3].extensions[0].content.attachments[0].name, '季度计划.txt')

  // Reopen the saved .xmind and verify every feature came back.
  await page
    .locator('input[accept=".xmind,.json,.md,.markdown"]')
    .setInputFiles({ name: 'parity.xmind', mimeType: 'application/zip', buffer: parityXmind })
  await count(25)
  await page.locator('.ymind-node-badge[data-badge="formula"]').waitFor()
  await page.locator('.ymind-node-badge[data-badge="audio"]').waitFor()
  await page.locator('.ymind-node-badge[data-badge="attachment"]').waitFor()
  await page.waitForFunction(() => document.querySelectorAll('.smm-node image').length === 2)
  await topic('市场推广').click()
  await byTitle('公式').click()
  assert.equal(await page.locator('#formula-input').inputValue(), 'E = mc^2')
  await byTitle('语音').click()
  await page.locator('.audio-card audio').waitFor()
  assert.equal(await page.locator('.audio-name').textContent(), 'voice-note.wav')
  await byTitle('附件').click()
  assert.equal(await page.locator('.attachment-row').count(), 2)

  // Presentation overlay renders the KaTeX formula and audio/attachment badges.
  await button('演说').click()
  await presentation.waitFor()
  for (let i = 0; i < 4; i++) await press('ArrowRight')
  assert.equal((await presentation.locator('.pres-title').textContent()).trim(), '市场推广')
  await presentation.locator('.pres-formula .katex').waitFor()
  assert.equal(await presentation.locator('.pres-media').count(), 3)
  assert.match((await presentation.locator('.pres-media').allTextContents()).join(' '), /语音备注/)
  assert.match((await presentation.locator('.pres-media').allTextContents()).join(' '), /季度计划\.txt/)
  await page.waitForTimeout(400)
  await page.screenshot({ path: 'docs/smoke-presentation-formula.png' })
  await press('Escape')
  await presentation.waitFor({ state: 'detached' })

  // JSON export keeps the same fields and can be reopened.
  await page.locator('.top .title').click()
  const parityJson = await download(() => page.locator('.menu button:has-text("另存为 JSON")').click())
  const parsedJson = JSON.parse(parityJson.bytes.toString())
  assert.equal(parsedJson.sheets[0].root.children[0].data.imageTitle, '火箭')
  assert.equal(parsedJson.sheets[0].root.children[3].data.formula, 'E = mc^2')
  assert.equal(parsedJson.sheets[0].root.children[3].data.audio.name, 'voice-note.wav')
  assert.equal(parsedJson.sheets[0].root.children[3].data.attachments.length, 2)
  await page
    .locator('input[accept=".xmind,.json,.md,.markdown"]')
    .setInputFiles({ name: 'parity.json', mimeType: 'application/json', buffer: parityJson.bytes })
  await count(25)
  await page.locator('.ymind-node-badge[data-badge="formula"]').waitFor()
  await topic('市场推广').click()
  await byTitle('公式').click()
  assert.equal(await page.locator('#formula-input').inputValue(), 'E = mc^2')
  await byTitle('附件').click()
  assert.equal(await page.locator('.attachment-row').count(), 2)

  // ===== Floating topics (自由主题): overlay, editing, dragging, sync and .xmind round-trip =====
  await byTitle('适应画布').click()
  await settle()
  const blankSvgPoint = () =>
    page.evaluate(() => {
      const stage = document.querySelector('.stage').getBoundingClientRect()
      const svg = document.querySelector('.canvas > svg')
      // Prefer the top of the stage: a chip dragged there stays visible after zoom/pan.
      for (let y = Math.round(stage.top) + 22; y < stage.bottom - 22; y += 16) {
        for (let x = Math.round(stage.left) + 22; x < stage.right - 22; x += 16) {
          if (document.elementFromPoint(x, y) === svg) return { x, y }
        }
      }
      return null
    })
  const floatingSync = () =>
    page.evaluate(() => {
      const layer = document.querySelector('.floating-layer')
      const lm = new DOMMatrixReadOnly(getComputedStyle(layer).transform)
      const tm = document.querySelector('.canvas > svg .smm-container').getCTM()
      return {
        layer: { a: lm.a, d: lm.d, e: lm.e, f: lm.f },
        map: { a: tm.a, d: tm.d, e: tm.e, f: tm.f }
      }
    })
  const assertFloatingSynced = async () => {
    const sync = await floatingSync()
    for (const key of ['a', 'd', 'e', 'f'])
      assert.ok(Math.abs(sync.layer[key] - sync.map[key]) < 0.05, 'floating layer follows map ' + key)
    return sync.layer
  }
  const floating = page.locator('.floating-topic')
  const floatingInput = page.locator('.floating-topic-input')
  const createPoint = await blankSvgPoint()
  assert.ok(createPoint, 'found a blank canvas point')
  await page.mouse.dblclick(createPoint.x, createPoint.y)
  await floating.waitFor()
  await floatingInput.waitFor()
  assert.equal(await floatingInput.inputValue(), '自由主题')
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), '自由主题文字')
  const createdStage = await page.locator('.stage').boundingBox()
  const createdMatrix = await assertFloatingSynced()
  const created = await floating.evaluate((el) => ({
    x: parseFloat(el.style.left),
    y: parseFloat(el.style.top)
  }))
  assert.ok(Math.abs(createdStage.x + createdMatrix.e + createdMatrix.a * created.x - createPoint.x) <= 2)
  assert.ok(Math.abs(createdStage.y + createdMatrix.f + createdMatrix.d * created.y - createPoint.y) <= 2)

  await page.keyboard.insertText('自由主题一')
  await press('Enter')
  await floatingInput.waitFor({ state: 'detached' })
  assert.equal((await floating.textContent()).trim(), '自由主题一')
  await count(25)
  assert.equal(await page.locator('.smm-node.active').count(), 0)

  // Selecting a chip clears the tree's active node; selecting a node clears the chip.
  await topic('产品设计').click()
  await page.locator('.smm-node.active').waitFor()
  await settle()
  await floating.click()
  await page.waitForFunction(() => document.querySelectorAll('.smm-node.active').length === 0)
  assert.ok(await floating.evaluate((el) => el.classList.contains('active')))
  await topic('产品设计').click()
  await page.waitForFunction(() => !document.querySelector('.floating-topic.active'))

  // Double-click edits; Escape reverts the live-synced text.
  await floating.dblclick()
  await floatingInput.waitFor()
  await floatingInput.fill('不应保存')
  await press('Escape')
  await floatingInput.waitFor({ state: 'detached' })
  assert.equal((await floating.textContent()).trim(), '自由主题一')

  // Blur (clicking blank canvas) commits the text; blank clicks also clear the chip selection.
  await floating.dblclick()
  await floatingInput.waitFor()
  await floatingInput.fill('失焦提交')
  const fClearPoint = await blankSvgPoint()
  await page.mouse.click(fClearPoint.x, fClearPoint.y)
  await floatingInput.waitFor({ state: 'detached' })
  assert.equal((await floating.textContent()).trim(), '失焦提交')
  await page.waitForFunction(() => !document.querySelector('.floating-topic.active'))
  await floating.dblclick()
  await floatingInput.waitFor()
  await floatingInput.fill('自由主题一')
  await press('Enter')
  await floating.click()
  await page.waitForFunction(() => !!document.querySelector('.floating-topic.active'))
  await page.mouse.click(fClearPoint.x, fClearPoint.y)
  await page.waitForFunction(() => !document.querySelector('.floating-topic.active'))

  // Drag in screen pixels: motion is divided by the live zoom scale and committed on pointerup.
  const fBeforeDrag = await floating.evaluate((el) => ({ x: parseFloat(el.style.left), y: parseFloat(el.style.top) }))
  const fScale = (await assertFloatingSynced()).a
  const fBox = await floating.boundingBox()
  await page.mouse.move(fBox.x + fBox.width / 2, fBox.y + fBox.height / 2)
  await page.mouse.down()
  await page.mouse.move(fBox.x + fBox.width / 2 + 140, fBox.y + fBox.height / 2 + 60, { steps: 14 })
  await settle()
  assert.ok(await floating.evaluate((el) => el.classList.contains('dragging')))
  await page.mouse.up()
  await settle()
  const fAfterDrag = await floating.evaluate((el) => ({ x: parseFloat(el.style.left), y: parseFloat(el.style.top) }))
  assert.ok(Math.abs(fAfterDrag.x - (fBeforeDrag.x + 140 / fScale)) <= 1.5)
  assert.ok(Math.abs(fAfterDrag.y - (fBeforeDrag.y + 60 / fScale)) <= 1.5)

  // Zoom and pan: the shared matrix keeps the overlay glued to the map; canvas x/y stay put.
  const fZoomPoint = await blankSvgPoint()
  await page.mouse.move(fZoomPoint.x, fZoomPoint.y)
  await page.mouse.wheel(0, -120)
  await page.waitForFunction(() => parseInt(document.querySelector('.percent').textContent) > 100)
  await settle()
  const fZoomMatrix = await assertFloatingSynced()
  assert.ok(fZoomMatrix.a > 1.05)
  const fPanPoint = await blankSvgPoint()
  await page.mouse.move(fPanPoint.x, fPanPoint.y)
  await page.mouse.down()
  await page.mouse.move(fPanPoint.x - 90, fPanPoint.y - 40, { steps: 10 })
  await page.mouse.up()
  await settle()
  const fPanMatrix = await assertFloatingSynced()
  assert.ok(Math.abs(fPanMatrix.e - fZoomMatrix.e) > 20)
  assert.deepEqual(
    await floating.evaluate((el) => ({ x: parseFloat(el.style.left), y: parseFloat(el.style.top) })),
    fAfterDrag
  )
  const fScreen = await floating.boundingBox()
  const fStageAfterPan = await page.locator('.stage').boundingBox()
  assert.ok(Math.abs(fStageAfterPan.x + fPanMatrix.e + fPanMatrix.a * fAfterDrag.x - fScreen.x) <= 1.5)
  assert.ok(Math.abs(fStageAfterPan.y + fPanMatrix.f + fPanMatrix.d * fAfterDrag.y - fScreen.y) <= 1.5)
  // The stage must stay a clipped, non-scrollable box while the transformed overlay moves inside it.
  assert.equal(await page.locator('.stage').evaluate((el) => el.scrollTop), 0)

  // Floating-topic context menu: edit, copy, colour presets and delete.
  await floating.click({ button: 'right' })
  const floatingMenu = page.locator('.context-menu')
  await floatingMenu.waitFor()
  assert.equal(await floatingMenu.getAttribute('data-context-menu'), '自由主题菜单')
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
    assert.equal(await floatingMenu.locator('[data-action="' + id + '"]').count(), 1, id)
  const floatingMenuText = await floatingMenu.innerText()
  for (const label of ['编辑文字', '复制自由主题', '默认', '蓝', '绿', '橙', '紫', '删除'])
    assert.ok(floatingMenuText.includes(label), label)
  await floatingMenu.locator('[data-action="floating-color-blue"]').click()
  await settle()
  assert.equal(await floating.evaluate((el) => getComputedStyle(el).backgroundColor), 'rgb(227, 238, 255)')
  assert.equal(await floating.evaluate((el) => getComputedStyle(el).color), 'rgb(29, 78, 216)')

  // Save as .xmind and inspect the native detached topic.
  await page.locator('.top .title').click()
  const fSaved = await save(() => page.locator('.menu button:has-text("另存为 Xmind")').click())
  const fArchive = await JSZip.loadAsync(fSaved)
  const fContent = JSON.parse(await fArchive.file('content.json').async('text'))
  const fDetached = fContent[0].rootTopic.children.detached
  assert.equal(fDetached.length, 1)
  assert.equal(fDetached[0].class, 'topic')
  assert.equal(fDetached[0].id, await floating.getAttribute('data-floating-uid'))
  assert.equal(fDetached[0].title, '自由主题一')
  assert.deepEqual(fDetached[0].position, fAfterDrag)
  assert.equal(fDetached[0].style.properties['svg:fill'], '#e3eeff')
  assert.equal(fDetached[0].style.properties['fo:color'], '#1d4ed8')

  // Reopen the .xmind: the floating topic (position, colours, uid) is restored.
  await page
    .locator('input[accept=".xmind,.json,.md,.markdown"]')
    .setInputFiles({ name: 'floating-topics.xmind', mimeType: 'application/zip', buffer: fSaved })
  await count(25)
  await floating.waitFor()
  assert.equal((await floating.textContent()).trim(), '自由主题一')
  assert.equal(await floating.getAttribute('data-floating-uid'), fDetached[0].id)
  const fReopened = await floating.evaluate((el) => ({
    x: parseFloat(el.style.left),
    y: parseFloat(el.style.top),
    bg: getComputedStyle(el).backgroundColor,
    color: getComputedStyle(el).color
  }))
  assert.deepEqual({ x: fReopened.x, y: fReopened.y }, fAfterDrag)
  assert.equal(fReopened.bg, 'rgb(227, 238, 255)')
  assert.equal(fReopened.color, 'rgb(29, 78, 216)')
  await assertFloatingSynced()

  // F2 edits the selected floating topic (Escape cancels without changing it).
  await floating.click()
  await press('F2')
  await floatingInput.waitFor()
  await press('Escape')
  await floatingInput.waitFor({ state: 'detached' })
  assert.equal((await floating.textContent()).trim(), '自由主题一')

  // Duplicate from the menu, delete the copy with Delete, then remove the original via the menu.
  await floating.click({ button: 'right' })
  await page.locator('.context-menu [data-action="floating-copy"]').click()
  await page.waitForFunction(() => document.querySelectorAll('.floating-topic').length === 2)
  await press('Delete')
  await page.waitForFunction(() => document.querySelectorAll('.floating-topic').length === 1)
  await count(25)
  await floating.click({ button: 'right' })
  await page.locator('.context-menu [data-action="floating-delete"]').click()
  await page.waitForFunction(() => document.querySelectorAll('.floating-topic').length === 0)

  // Toolbar button and blank-canvas context menu both create a floating topic in edit mode.
  await byTitle('自由主题').click()
  await floatingInput.waitFor()
  await page.keyboard.insertText('工具栏自由主题')
  await press('Enter')
  await page.waitForFunction(() => document.querySelectorAll('.floating-topic').length === 1)
  assert.equal((await floating.textContent()).trim(), '工具栏自由主题')

  const fMenuPoint = await blankSvgPoint()
  await page.mouse.click(fMenuPoint.x, fMenuPoint.y, { button: 'right' })
  const addFloatingItem = page.locator('.context-menu [data-action="add-floating"]')
  await addFloatingItem.waitFor()
  const fMatrixBeforeAdd = await assertFloatingSynced()
  await addFloatingItem.click()
  await floatingInput.waitFor()
  await page.keyboard.insertText('菜单自由主题')
  await press('Enter')
  await page.waitForFunction(() => document.querySelectorAll('.floating-topic').length === 2)
  const fMenuChip = page.locator('.floating-topic').filter({ hasText: '菜单自由主题' })
  const fMenuPos = await fMenuChip.evaluate((el) => ({
    x: parseFloat(el.style.left),
    y: parseFloat(el.style.top)
  }))
  const fMenuStage = await page.locator('.stage').boundingBox()
  assert.ok(Math.abs(fMenuStage.x + fMatrixBeforeAdd.e + fMatrixBeforeAdd.a * fMenuPos.x - fMenuPoint.x) <= 2.5)
  assert.ok(Math.abs(fMenuStage.y + fMatrixBeforeAdd.f + fMatrixBeforeAdd.d * fMenuPos.y - fMenuPoint.y) <= 2.5)

  // Double-clicking a mind-map node edits that node and never creates a floating topic.
  const fCountBeforeNode = await page.locator('.floating-topic').count()
  await topic('产品设计').dblclick()
  await page.locator('[contenteditable=true]:visible').waitFor()
  assert.equal(await page.locator('.floating-topic').count(), fCountBeforeNode)
  await press('Enter')
  await page.locator('[contenteditable=true]:visible').waitFor({ state: 'detached' })
  assert.ok(await topic('产品设计').textContent())

  // ---- Template Library (模板库): built-ins, search, use/insert, custom ---
  const templateGallery = page.locator('.tpl-modal')
  const templateCard = templateGallery.locator('.tpl-card')
  // File menu entry: 从模板新建... opens the same gallery.
  await page.locator('.top .title').click()
  await page.locator('.file-menu button', { hasText: '从模板新建...' }).click()
  await templateGallery.waitFor()
  assert.equal(await templateCard.count(), 18)
  assert.deepEqual(
    await templateGallery.locator('.tpl-pill').evaluateAll((els) =>
      els.map((el) => el.textContent.replace(/\s+/g, ''))
    ),
    ['全部18', '工作商务5', '分析决策4', '学习知识4', '个人生活3', '创意与AI2', '我的模板0']
  )
  // The modal takes focus (the search box) and shows its helpful hints.
  assert.equal(await templateGallery.locator('.tpl-search input').getAttribute('placeholder'), '搜索模板，如 SWOT、OKR、鱼骨图、读书笔记...')
  for (const label of ['新建使用', '插入画布', '将当前画布存为模板'])
    assert.ok(await templateGallery.getByRole('button', { name: label, exact: true }).first().isVisible(), label)
  assert.equal(await templateGallery.locator('.tpl-card').first().locator('.tpl-preview-tile svg').count(), 1)
  assert.equal(await templateGallery.locator('.tpl-card').first().locator('.tpl-swatches i').count() > 0, true)
  // Category pills filter the grid (counts stay stable).
  await templateGallery.getByRole('tab', { name: /^分析决策/ }).click()
  assert.equal(await templateCard.count(), 4)
  await templateGallery.getByRole('tab', { name: /^全部/ }).click()
  assert.equal(await templateCard.count(), 18)
  // Live search by name / layout: 鱼骨图 leaves exactly one card.
  await templateGallery.locator('.tpl-search input').fill('鱼骨图')
  await page.waitForFunction(() => document.querySelectorAll('.tpl-card').length === 1)
  assert.equal((await templateCard.locator('h3').textContent()).trim(), '鱼骨图根因分析')
  assert.match(await templateCard.textContent(), /鱼骨图/)
  // 新建使用 replaces the workbook with a clean fishbone-layout sheet.
  await templateCard.getByRole('button', { name: '新建使用', exact: true }).click()
  await choose('放弃改动')
  await templateGallery.waitFor({ state: 'detached' })
  await page.waitForFunction(() => document.title === '鱼骨图根因分析 - Ymind')
  assert.equal(await page.title(), '鱼骨图根因分析 - Ymind')
  await page.locator('.layouts button.chosen', { hasText: '鱼骨图' }).waitFor()
  assert.equal((await page.locator('.layouts button.chosen').innerText()).trim(), '鱼骨图')
  assert.equal(await page.locator('.sheet').count(), 1)
  assert.equal(await page.locator('.floating-topic').count(), 0)
  await count(20) // 19 template nodes + 1 summary node
  assert.ok(await topic('核心问题').count())

  // 插入画布 appends a new sheet tab for SWOT and switches to it.
  await byTitle('模板库').click()
  await templateGallery.waitFor()
  await templateGallery.locator('.tpl-search input').fill('SWOT')
  await page.waitForFunction(() => document.querySelectorAll('.tpl-card').length === 1)
  assert.equal((await templateCard.locator('h3').textContent()).trim(), 'SWOT 战略分析')
  await templateCard.getByRole('button', { name: '插入画布', exact: true }).click()
  await templateGallery.waitFor({ state: 'detached' })
  await page.waitForFunction(() => document.querySelectorAll('.sheet').length === 2)
  assert.deepEqual(
    (await page.locator('.sheet .sheet-name').allTextContents()).map((text) => text.trim()),
    ['鱼骨图根因分析', 'SWOT 战略分析']
  )
  assert.equal(await page.locator('.sheet.current .sheet-name').innerText(), 'SWOT 战略分析')
  await page.locator('.layouts button.chosen', { hasText: '思维导图' }).waitFor()
  await count(23) // 22 template nodes + 1 summary node
  assert.ok(await topic('Strengths 优势（内部）').count())
  assert.equal(await page.title(), '* 鱼骨图根因分析 - Ymind')

  // Save the current SWOT sheet as a custom template from inside the modal.
  await byTitle('模板库').click()
  await templateGallery.waitFor()
  await templateGallery.getByRole('button', { name: '将当前画布存为模板', exact: true }).click()
  await templateGallery.locator('.tpl-save-panel').waitFor()
  await templateGallery.getByLabel('模板名称').fill('我的 SWOT 复盘')
  await templateGallery.getByLabel('模板描述').fill('浏览器端保存的自定义模板')
  await templateGallery.getByRole('button', { name: '保存到我的模板', exact: true }).click()
  await templateGallery.locator('.tpl-flash').waitFor()
  assert.match(await templateGallery.locator('.tpl-flash').textContent(), /已保存/)
  await templateGallery.locator('.tpl-pill.on', { hasText: '我的模板' }).waitFor()
  assert.equal(await templateCard.count(), 1)
  assert.equal((await templateCard.locator('h3').textContent()).trim(), '我的 SWOT 复盘')
  assert.match(await templateCard.textContent(), /浏览器端保存的自定义模板/)
  assert.equal(await templateCard.getByRole('button', { name: '新建使用', exact: true }).count(), 1)
  assert.equal(await templateCard.getByRole('button', { name: '插入画布', exact: true }).count(), 1)
  assert.equal(await templateCard.getByRole('button', { name: '删除', exact: true }).count(), 1)
  assert.deepEqual(
    await templateGallery.locator('.tpl-pill').evaluateAll((els) =>
      els.map((el) => el.textContent.replace(/\s+/g, ''))
    ),
    ['全部19', '工作商务5', '分析决策4', '学习知识4', '个人生活3', '创意与AI2', '我的模板1']
  )
  const browserTemplates = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('ymind:custom-templates') || 'null')
  )
  assert.equal(browserTemplates.version, 1)
  assert.equal(browserTemplates.templates.length, 1)
  assert.equal(browserTemplates.templates[0].name, '我的 SWOT 复盘')
  assert.equal(browserTemplates.templates[0].layout, 'mindMap')
  assert.equal(browserTemplates.templates[0].root.children.length, 5)

  // Reload: the custom template is still in 我的模板 and the modal closes on Esc.
  await page.reload()
  await count(1)
  await byTitle('模板库').click()
  await templateGallery.waitFor()
  assert.match(await templateGallery.locator('.tpl-pill', { hasText: '我的模板' }).textContent(), /1/)
  await templateGallery.getByRole('tab', { name: /我的模板/ }).click()
  await templateCard.waitFor()
  assert.equal((await templateCard.locator('h3').textContent()).trim(), '我的 SWOT 复盘')
  await press('Escape')
  await templateGallery.waitFor({ state: 'detached' })
  assert.equal(await page.locator('.tpl-overlay').count(), 0)

  // Reopen, delete the custom template, and close by clicking the backdrop.
  await byTitle('模板库').click()
  await templateGallery.waitFor()
  await templateGallery.getByRole('tab', { name: /我的模板/ }).click()
  await templateCard.getByRole('button', { name: '删除', exact: true }).click()
  await templateGallery.locator('.tpl-flash', { hasText: '已删除自定义模板' }).waitFor()
  await page.waitForFunction(() => document.querySelectorAll('.tpl-card').length === 0)
  assert.match(await templateGallery.locator('.tpl-pill', { hasText: '我的模板' }).textContent(), /0/)
  assert.equal(
    await page.evaluate(() => JSON.parse(localStorage.getItem('ymind:custom-templates')).templates.length),
    0
  )
  await templateGallery.locator('.tpl-empty').waitFor()
  await page.locator('.tpl-overlay').click({ position: { x: 6, y: 6 } })
  await templateGallery.waitFor({ state: 'detached' })
  await count(1)

  // ---- AI 助手: local OpenAI-compatible mock, browser fetch fallback --------
  await runAiAssistantSmoke({
    page,
    mock: mockAi,
    topic,
    count,
    surface: 'web'
  })

  assert.deepEqual(errors, [])
  console.log(
    'First-run Quick-Start Tutorial (auto-open, 4 steps, reload persistence, File-menu reopen, all dismiss paths) and About Ymind (authors, WeChat copy + clipboard, modal switch) plus browser editing, seven layouts, workbook operations, all nine formats, print fallback, Markdown import, autosave recovery, Zen mode, Presentation mode, context menus / stickers / formulas / voice notes / attachments / floating topics, the Template Library (search, use, insert, custom save, reload, delete) and the AI assistant (config, mock connection test, generate, expand, summarize, new canvas, quick actions) passed.'
  )
} finally {
  await browser?.close()
  server.httpServer.close()
  await mockAi.close()
}
