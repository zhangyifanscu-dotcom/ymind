import { app, ipcMain, net, safeStorage } from 'electron'
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type {
  AiChatMessage,
  AiChatResult,
  AiConfigInput,
  AiProvider,
  AiPublicConfig,
  AiTestResult
} from './api'
import {
  AI_PROVIDER_INFO,
  AI_TIMEOUT_MS,
  aiChatEndpoint,
  describeAiNetworkError,
  extractAiContent,
  formatAiHttpError,
  isAiProvider,
  maskApiKey
} from './aiCore'

interface StoredAiConfig {
  provider: AiProvider
  baseUrl: string
  model: string
  /** Plain text when `encrypted` is false; base64 safeStorage ciphertext when true. */
  apiKey?: string
  encrypted?: boolean
}

interface ResolvedAiConfig {
  provider: AiProvider
  baseUrl: string
  model: string
  apiKey: string
}

const defaults = (): StoredAiConfig => ({
  provider: 'deepseek',
  baseUrl: AI_PROVIDER_INFO.deepseek.baseUrl,
  model: AI_PROVIDER_INFO.deepseek.model
})

const configFile = () => join(app.getPath('userData'), 'ai-config.json')

// Config reads and writes share one queue so a save can never overtake a read.
let configQueue: Promise<unknown> = Promise.resolve()
function serialConfig<T>(task: () => Promise<T>): Promise<T> {
  const result = configQueue.then(task, task)
  configQueue = result.catch(() => undefined)
  return result
}

function sanitizeStored(raw: unknown): StoredAiConfig {
  const base = defaults()
  if (!raw || typeof raw !== 'object') return base
  const value = raw as Record<string, unknown>
  const provider = isAiProvider(value.provider) ? value.provider : base.provider
  const info = AI_PROVIDER_INFO[provider]
  const stored: StoredAiConfig = {
    provider,
    baseUrl: typeof value.baseUrl === 'string' && value.baseUrl.trim() ? value.baseUrl.trim() : info.baseUrl,
    model: typeof value.model === 'string' && value.model.trim() ? value.model.trim() : info.model
  }
  if (typeof value.apiKey === 'string' && value.apiKey) {
    stored.apiKey = value.apiKey
    if (value.encrypted === true) stored.encrypted = true
  }
  return stored
}

async function readStored(): Promise<StoredAiConfig> {
  try {
    const raw = await readFile(configFile(), 'utf8')
    if (raw.length > 256 * 1024) return defaults()
    return sanitizeStored(JSON.parse(raw))
  } catch {
    // Missing, unreadable or corrupt config falls back to clean defaults instead
    // of breaking the AI panel.
    return defaults()
  }
}

/** Atomic temp + rename write, mirroring the app's other userData stores. */
async function writeStored(stored: StoredAiConfig): Promise<void> {
  const file = configFile()
  await mkdir(dirname(file), { recursive: true })
  const temp = file + '.' + randomUUID() + '.tmp'
  try {
    await writeFile(temp, JSON.stringify(stored, null, 2), { encoding: 'utf8', flag: 'wx', flush: true })
    await rename(temp, file)
  } catch (error) {
    await unlink(temp).catch(() => {})
    throw error
  }
}

function decryptStoredKey(stored: StoredAiConfig): string {
  if (!stored.apiKey) return ''
  if (!stored.encrypted) return stored.apiKey
  try {
    if (!safeStorage.isEncryptionAvailable()) return ''
    return safeStorage.decryptString(Buffer.from(stored.apiKey, 'base64'))
  } catch {
    // A key encrypted on another machine / OS account cannot be decrypted here.
    return ''
  }
}

function toPublic(stored: StoredAiConfig): AiPublicConfig {
  const key = decryptStoredKey(stored)
  return {
    provider: stored.provider,
    baseUrl: stored.baseUrl,
    model: stored.model,
    hasApiKey: !!key,
    apiKeyMasked: maskApiKey(key)
  }
}

export function getAiConfig(): Promise<AiPublicConfig> {
  return serialConfig(async () => toPublic(await readStored()))
}

export function saveAiConfig(input: AiConfigInput): Promise<AiPublicConfig> {
  return serialConfig(async () => {
    if (!input || typeof input !== 'object') throw new Error('AI 配置无效')
    const raw = input as unknown as Record<string, unknown>
    if (!isAiProvider(raw.provider)) throw new Error('未知的 AI 服务商')
    const provider = raw.provider
    const info = AI_PROVIDER_INFO[provider]
    const stored = await readStored()

    let baseUrl = typeof raw.baseUrl === 'string' ? raw.baseUrl.trim() : stored.baseUrl
    let model = typeof raw.model === 'string' ? raw.model.trim() : stored.model
    if (!baseUrl) baseUrl = info.baseUrl
    if (!model) model = info.model
    if (!baseUrl) throw new Error('请填写接口地址（Base URL）')
    if (!model) throw new Error('请填写模型名称（Model）')
    if (baseUrl.length > 2048) throw new Error('接口地址过长')
    if (model.length > 200) throw new Error('模型名称过长')
    aiChatEndpoint(baseUrl) // validates http/https and the URL shape

    const next: StoredAiConfig = { ...stored, provider, baseUrl, model }
    if (raw.clearApiKey === true) {
      delete next.apiKey
      delete next.encrypted
    } else if (typeof raw.apiKey === 'string' && raw.apiKey.trim()) {
      const key = raw.apiKey.trim()
      if (key.length > 8192) throw new Error('API Key 过长')
      let encrypted = false
      try {
        if (safeStorage.isEncryptionAvailable()) {
          next.apiKey = safeStorage.encryptString(key).toString('base64')
          encrypted = true
        }
      } catch {
        encrypted = false
      }
      if (!encrypted) next.apiKey = key
      next.encrypted = encrypted
    }
    await writeStored(next)
    return toPublic(next)
  })
}

async function resolveConfig(override?: AiConfigInput): Promise<ResolvedAiConfig> {
  const stored = await readStored()
  let over: AiConfigInput | undefined
  if (override !== undefined && override !== null) {
    if (typeof override !== 'object' || Array.isArray(override)) throw new Error('AI 配置无效')
    over = override
  }
  if (over && over.provider !== undefined && !isAiProvider(over.provider)) {
    throw new Error('未知的 AI 服务商')
  }
  const provider = over && isAiProvider(over.provider) ? over.provider : stored.provider
  // A provided override is taken literally (empty fields are reported as
  // missing) so "测试连接" reflects exactly what is typed in the form.
  const baseUrl = over ? (typeof over.baseUrl === 'string' ? over.baseUrl.trim() : '') : stored.baseUrl
  const model = over ? (typeof over.model === 'string' ? over.model.trim() : '') : stored.model
  let apiKey = over?.clearApiKey === true ? '' : decryptStoredKey(stored)
  if (over && typeof over.apiKey === 'string' && over.apiKey.trim()) apiKey = over.apiKey.trim()
  return { provider, baseUrl, model, apiKey }
}

async function performChat(
  messages: AiChatMessage[],
  config: ResolvedAiConfig,
  options: { maxTokens?: number } = {}
): Promise<AiChatResult> {
  const info = AI_PROVIDER_INFO[config.provider]
  if (info.requiresKey && !config.apiKey) {
    throw new Error('尚未配置 API Key，请前往「模型设置」填写 API Key')
  }
  if (!config.model.trim()) throw new Error('请先填写模型名称（Model）')
  const endpoint = aiChatEndpoint(config.baseUrl)
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json'
  }
  if (config.apiKey) headers.Authorization = 'Bearer ' + config.apiKey
  const body: Record<string, unknown> = { model: config.model, messages, stream: false }
  if (options.maxTokens) body.max_tokens = options.maxTokens

  const controller = new AbortController()
  let timedOut = false
  const timeout = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, AI_TIMEOUT_MS)
  let response: Response
  let raw = ''
  try {
    response = await net.fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal
    })
    raw = await response.text()
  } catch (error) {
    throw new Error(describeAiNetworkError(error, timedOut))
  } finally {
    clearTimeout(timeout)
  }

  if (!response.ok) {
    let message = formatAiHttpError(response.status, raw)
    // Never echo a secret that a misbehaving server might reflect back.
    if (config.apiKey && config.apiKey.length >= 6) message = message.split(config.apiKey).join('***')
    throw new Error(message)
  }
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    throw new Error('AI 服务返回了无法解析的内容（HTTP ' + response.status + '）')
  }
  const result = extractAiContent(data)
  if (!result.content.trim()) throw new Error('AI 返回了空内容，请重试')
  return { content: result.content, model: result.model || config.model }
}

export async function testAiConnection(override?: AiConfigInput): Promise<AiTestResult> {
  try {
    const config = await resolveConfig(override)
    const started = Date.now()
    // No max_tokens / temperature here: several newer OpenAI models reject
    // max_tokens, and "请只回复 OK" is tiny anyway.
    const result = await performChat(
      [
        { role: 'system', content: '你是连接测试助手。' },
        { role: 'user', content: '请只回复 OK' }
      ],
      config
    )
    return {
      ok: true,
      message: '连接成功，模型已响应：' + result.model,
      latencyMs: Math.max(0, Date.now() - started)
    }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message || '连接失败' : String(error) }
  }
}

function cleanMessages(value: unknown): AiChatMessage[] {
  if (!Array.isArray(value) || value.length === 0) throw new Error('AI 对话消息不能为空')
  if (value.length > 40) throw new Error('AI 对话消息过多')
  let total = 0
  const out: AiChatMessage[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object') throw new Error('AI 对话消息格式无效')
    const raw = item as Record<string, unknown>
    const role = raw.role
    const content = raw.content
    if (role !== 'system' && role !== 'user') throw new Error('AI 对话消息角色无效')
    if (typeof content !== 'string' || !content.trim()) throw new Error('AI 对话消息内容不能为空')
    total += content.length
    if (total > 400_000) throw new Error('AI 对话消息过长，请精简后重试')
    out.push({ role, content })
  }
  return out
}

export async function runAiChat(messages: AiChatMessage[], override?: AiConfigInput): Promise<AiChatResult> {
  const clean = cleanMessages(messages)
  const config = await resolveConfig(override)
  return performChat(clean, config)
}

let registered = false
/** Register the AI IPC channels once. Called from the main process after app ready. */
export function registerAiIpc(): void {
  if (registered) return
  registered = true
  ipcMain.handle('ai:get-config', () => getAiConfig())
  ipcMain.handle('ai:save-config', (_event, input: unknown) => saveAiConfig(input as AiConfigInput))
  ipcMain.handle('ai:test-connection', (_event, override: unknown) =>
    testAiConnection(override as AiConfigInput | undefined)
  )
  ipcMain.handle('ai:run-chat', (_event, messages: unknown, override: unknown) =>
    runAiChat(messages as AiChatMessage[], override as AiConfigInput | undefined)
  )
}
