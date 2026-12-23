/**
 * Shared end-to-end AI assistant smoke flow for the browser and Electron
 * smoke tests. It drives the real UI against the local mock OpenAI server:
 * configure → test connection → save → generate → expand → summarize →
 * append a canvas → node context-menu quick action.
 */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

export const AI_SMOKE_KEY = 'sk-mock-ai-key-123456'

export async function runAiAssistantSmoke({
  page,
  mock,
  topic,
  count,
  surface,
  userDataDir,
  encryptionAvailable
}) {
  const payloads = mock.payloads
  const panel = page.locator('.ai-panel')
  assert.equal(await panel.count(), 0, 'AI drawer should start closed')

  // ---- Open the drawer from the toolbar and hit the unconfigured guard ------
  await page.getByRole('button', { name: 'AI 助手', exact: true }).click()
  await panel.waitFor()
  await panel.locator('.ai-model-strip').waitFor()

  await panel.locator('.ai-source').fill(payloads.source)
  await panel.locator('[data-ai-generate="replace"]').click()
  const guard = panel.locator('.ai-error')
  await guard.waitFor()
  assert.match(await guard.innerText(), /API Key/)
  await panel.locator('.ai-error-link').click()
  await panel.locator('.ai-preset[data-preset="custom"]').waitFor()
  assert.equal(await panel.locator('.ai-tab[data-tab="settings"]').getAttribute('aria-selected'), 'true')

  // ---- All six presets, Ollama key hint and preset defaults -----------------
  assert.deepEqual(await panel.locator('.ai-preset').allTextContents(), [
    'DeepSeek',
    '通义千问',
    'OpenAI',
    'Kimi',
    '本地 Ollama',
    '自定义'
  ])
  await panel.locator('.ai-preset[data-preset="ollama"]').click()
  await panel.locator('.ai-ollama-note').waitFor()
  assert.match(await panel.locator('.ai-ollama-note').innerText(), /不需要 API Key/)
  assert.equal(await page.locator('#ai-base-url').inputValue(), 'http://127.0.0.1:11434/v1')
  assert.equal(await page.locator('#ai-model').inputValue(), 'qwen2.5:7b')
  await panel.locator('.ai-preset[data-preset="deepseek"]').click()
  assert.equal(await page.locator('#ai-base-url').inputValue(), 'https://api.deepseek.com/v1')
  assert.equal(await page.locator('#ai-model').inputValue(), 'deepseek-chat')

  // ---- Custom (mock) endpoint: test connection, save, verify persistence ----
  await panel.locator('.ai-preset[data-preset="custom"]').click()
  await page.locator('#ai-base-url').fill(mock.baseUrl)
  await page.locator('#ai-model').fill('mock-ai')
  await page.locator('#ai-api-key').fill(AI_SMOKE_KEY)
  assert.equal(await page.getByLabel('接口地址 (Base URL)').inputValue(), mock.baseUrl)
  assert.equal(await page.getByLabel('模型名称 (Model)').inputValue(), 'mock-ai')
  await panel.locator('.ai-test').click()
  await panel.locator('.ai-test-ok').waitFor()
  const okText = (await panel.locator('.ai-test-ok').innerText()).replace(/\s+/g, ' ')
  assert.match(okText, /连接成功/)
  assert.match(okText, /\d+ ms/)
  assert.ok((await panel.locator('.ai-key-saved').count()) === 0, 'key is not saved before 保存设置')

  await panel.locator('.ai-save').click()
  await page.locator('.toast', { hasText: '模型设置已保存' }).waitFor()
  await panel.locator('.ai-key-saved').waitFor()
  const savedText = await panel.locator('.ai-key-saved').innerText()
  assert.match(savedText, /3456/)
  assert.ok(!savedText.includes(AI_SMOKE_KEY), 'masked indicator must not leak the full key')
  assert.equal(await page.locator('#ai-api-key').inputValue(), '')

  if (surface === 'web') {
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('ymind:ai-config') || 'null'))
    assert.equal(stored.provider, 'custom')
    assert.equal(stored.baseUrl, mock.baseUrl)
    assert.equal(stored.model, 'mock-ai')
    assert.equal(stored.apiKey, AI_SMOKE_KEY)
  } else {
    const stored = JSON.parse(await readFile(join(userDataDir, 'ai-config.json'), 'utf8'))
    assert.equal(stored.provider, 'custom')
    assert.equal(stored.baseUrl, mock.baseUrl)
    assert.equal(stored.model, 'mock-ai')
    if (stored.encrypted === true) {
      assert.notEqual(stored.apiKey, AI_SMOKE_KEY, 'key must be stored as ciphertext when encryption is available')
      assert.ok(!stored.apiKey.includes(AI_SMOKE_KEY))
    } else {
      assert.equal(encryptionAvailable, false, 'safeStorage was available but the key was stored in plaintext')
      assert.equal(stored.apiKey, AI_SMOKE_KEY, 'plaintext fallback keeps the key when encryption is unavailable')
    }
    if (encryptionAvailable) assert.equal(stored.encrypted, true)
    const pub = await page.evaluate(() => window.electronAPI.getAiConfig())
    assert.equal(pub.provider, 'custom')
    assert.equal(pub.hasApiKey, true)
    assert.ok(pub.apiKeyMasked.includes('3456'))
    assert.ok(!pub.apiKeyMasked.includes(AI_SMOKE_KEY))
    // Saving with apiKey omitted keeps the stored key (and can never echo it).
    const kept = await page.evaluate(
      async (baseUrl) =>
        window.electronAPI.saveAiConfig({ provider: 'custom', baseUrl, model: 'mock-ai' }),
      mock.baseUrl
    )
    assert.equal(kept.hasApiKey, true)
    assert.ok(kept.apiKeyMasked.includes('3456'))
  }

  const testRequest = mock.requests.find(
    (request) => request.body?.messages?.[0]?.content?.includes('连接测试') === true
  )
  assert.ok(testRequest, '测试连接 should call the mock chat/completions endpoint')
  assert.equal(testRequest.url, '/v1/chat/completions')
  assert.equal(testRequest.headers.authorization, 'Bearer ' + AI_SMOKE_KEY)
  assert.equal(testRequest.body.model, 'mock-ai')
  assert.equal(testRequest.body.stream, false)

  // ---- Generate a new mind map (replaces the workbook) -----------------------
  await panel.locator('.ai-tab[data-tab="create"]').click()
  await panel.locator('.ai-source').waitFor()
  assert.equal(await panel.locator('.ai-source').inputValue(), payloads.source)
  await panel.locator('[data-ai-generate="replace"]').click()
  await count(payloads.expectedNodeCount)
  await page.locator('.toast', { hasText: 'AI 已生成新导图' }).waitFor()
  assert.equal(await page.locator('.sheet').count(), 1)
  assert.equal((await page.locator('.sheet.current .sheet-name').innerText()).trim(), 'AI 产品发布')
  assert.match(await page.title(), /AI 产品发布/)
  await topic('市场调研').waitFor()

  // ---- Expand the selected node under itself ---------------------------------
  await topic('市场调研').click()
  await page.locator('.smm-node.active').filter({ hasText: '市场调研' }).waitFor()
  await page.waitForFunction(
    () => document.querySelector('.ai-selected strong')?.textContent?.trim() === '市场调研'
  )
  await panel.locator('[data-ai-action="expand"]').click()
  await count(payloads.expandedNodeCount)
  await panel.locator('.ai-result-note', { hasText: '扩展 5 个子节点' }).waitFor()
  await topic(payloads.childText).waitFor()

  // The new children must be one indent level below 市场调研 in the real tree.
  await page.locator('button[title="大纲"]').first().click()
  const outline = page.locator('aside.outline')
  await outline.waitFor()
  const depthOf = async (title) =>
    outline
      .locator('.outline-item button[title="' + title + '"]')
      .first()
      .evaluate((el) => parseInt(el.parentElement.style.paddingLeft, 10))
  assert.equal(await depthOf(payloads.childText), (await depthOf('市场调研')) + 14)
  await outline.locator('button[title="关闭大纲"]').click()
  await outline.waitFor({ state: 'detached' })
  await count(payloads.expandedNodeCount)
  assert.match(await panel.locator('.ai-selected').innerText(), /市场调研/)

  // ---- Summarize the branch → generalization node -----------------------------
  await panel.locator('[data-ai-action="summarize"]').click()
  await count(payloads.summarizedNodeCount)
  await page.locator('.smm-node').filter({ hasText: payloads.summaryText }).first().waitFor()
  await panel.locator('.ai-result-note', { hasText: '添加概要' }).waitFor()

  // ---- Append another AI sheet without touching the first one ----------------
  await panel.locator('[data-ai-generate="canvas"]').click()
  await page.waitForFunction(() => document.querySelectorAll('.sheet').length === 2)
  await count(payloads.expectedNodeCount)
  await page.locator('.toast', { hasText: 'AI 已生成到新画布' }).waitFor()
  assert.equal((await page.locator('.sheet.current .sheet-name').innerText()).trim(), 'AI 产品发布 (2)')

  // ---- Node context-menu quick actions (AI 补充备注解释) ---------------------
  await topic('市场调研').click({ button: 'right' })
  const menu = page.locator('.context-menu')
  await menu.waitFor()
  for (const [id, label] of [
    ['ai-expand', 'AI 扩展子节点'],
    ['ai-summarize', 'AI 归纳为概要'],
    ['ai-explain', 'AI 补充备注解释']
  ]) {
    const item = menu.locator('[data-action="' + id + '"]')
    assert.equal(await item.count(), 1, id)
    assert.equal((await item.innerText()).replace(/\s+/g, ' ').trim(), label)
  }
  await menu.locator('[data-action="ai-explain"]').click()
  await page.locator('.toast', { hasText: '已补充「市场调研」的备注解释' }).waitFor()
  await panel.locator('.ai-result-note', { hasText: '补充' }).waitFor()

  // The explanation really landed in the node note (visible in the inspector).
  await panel.locator('.ai-close').click()
  await panel.waitFor({ state: 'detached' })
  await page.locator('button[title="备注"]').first().click()
  const noteBox = page.getByPlaceholder('添加备注…')
  await noteBox.waitFor()
  assert.equal(await noteBox.inputValue(), payloads.explainText)

  // ---- All mock traffic came from the real prompts ----------------------------
  assert.ok(mock.requests.length >= 6, 'expected test/generate/expand/summary/append/explain calls')
  for (const request of mock.requests) {
    assert.equal(request.url, '/v1/chat/completions')
    assert.equal(request.body.model, 'mock-ai')
    assert.equal(request.body.stream, false)
    assert.equal(request.headers.authorization, 'Bearer ' + AI_SMOKE_KEY)
  }
  const systemOf = (request) =>
    request.body.messages
      .filter((message) => message.role === 'system')
      .map((message) => message.content)
      .join('\n')
  const userOf = (request) =>
    request.body.messages
      .filter((message) => message.role === 'user')
      .map((message) => message.content)
      .join('\n')
  const generate = mock.requests.find((request) => /12\s*[–—~-]\s*25/.test(systemOf(request)))
  assert.ok(generate, 'generate_map prompt should reach the server')
  assert.ok(userOf(generate).includes('AI 产品发布计划'))
  const expand = mock.requests.find((request) => /4\s*[–—~-]\s*6/.test(systemOf(request)))
  assert.ok(expand, 'expand_node prompt should reach the server')
  assert.ok(userOf(expand).includes('市场调研'))
  assert.ok(userOf(expand).includes('已有子节点：用户访谈、竞品分析'))
  const summarize = mock.requests.find((request) => systemOf(request).includes('keyPoints'))
  assert.ok(summarize, 'summarize_branch prompt should reach the server')
  assert.ok(userOf(summarize).includes('市场调研'))
  assert.ok(userOf(summarize).includes('用户访谈'))
  const explain = mock.requests.find((request) => systemOf(request).includes('备注解释'))
  assert.ok(explain, 'explain_note prompt should reach the server')
  assert.ok(userOf(explain).includes('主题：市场调研'))
}
