/**
 * Unified AI client: uses the Electron main process (no CORS, encrypted key
 * storage) when running as a desktop app, and a localStorage + fetch fallback
 * in the browser.
 */
import type {
  AiChatMessage,
  AiChatResult,
  AiConfigInput,
  AiProvider,
  AiPublicConfig,
  AiTestResult
} from '../../electron/api'
import {
  AI_PROVIDER_INFO,
  AI_TIMEOUT_MS,
  aiChatEndpoint,
  describeAiNetworkError,
  extractAiContent,
  formatAiHttpError,
  isAiProvider,
  maskApiKey
} from '../../electron/aiCore'

export const AI_CONFIG_STORAGE_KEY = 'ymind:ai-config'

export interface StoredBrowserAiConfig {
  provider: AiProvider
  baseUrl: string
  model: string
  apiKey?: string
}

interface ResolvedAiConfig {
  provider: AiProvider
  baseUrl: string
  model: string
  apiKey: string
}

function desktop() {
  return typeof window !== 'undefined' ? window.electronAPI : undefined
}

export function aiErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? '')
  const clean = raw
    .replace(/^Error invoking remote method '[^']+':\s*/, '')
    .replace(/^(?:Error: )+/, '')
    .trim()
  return clean || 'AI 请求失败，请稍后重试'
}

/** Human readable reason that a config is not usable yet ('' when configured). */
export function aiConfigIssue(
  config: Pick<AiPublicConfig, 'provider' | 'baseUrl' | 'model' | 'hasApiKey'>
): string {
  if (!config.baseUrl || !config.baseUrl.trim()) return '请先填写接口地址（Base URL）'
  if (!config.model || !config.model.trim()) return '请先填写模型名称（Model）'
  const info = AI_PROVIDER_INFO[config.provider]
  if (info?.requiresKey && !config.hasApiKey) return '尚未配置 API Key，请填写 API Key 后保存'
  return ''
}

export function isAiConfigured(
  config: Pick<AiPublicConfig, 'provider' | 'baseUrl' | 'model' | 'hasApiKey'>
): boolean {
  return !aiConfigIssue(config)
}

function defaultStored(): StoredBrowserAiConfig {
  return {
    provider: 'deepseek',
    baseUrl: AI_PROVIDER_INFO.deepseek.baseUrl,
    model: AI_PROVIDER_INFO.deepseek.model
  }
}

function readBrowserStored(): StoredBrowserAiConfig {
  const base = defaultStored()
  try {
    const raw = window.localStorage.getItem(AI_CONFIG_STORAGE_KEY)
    if (!raw) return base
    const parsed = JSON.parse(raw) as Record<string, unknown>
    if (!parsed || typeof parsed !== 'object') return base
    const provider = isAiProvider(parsed.provider) ? parsed.provider : base.provider
    const info = AI_PROVIDER_INFO[provider]
    const stored: StoredBrowserAiConfig = {
      provider,
      baseUrl:
        typeof parsed.baseUrl === 'string' && parsed.baseUrl.trim()
          ? parsed.baseUrl.trim()
          : info.baseUrl,
      model:
        typeof parsed.model === 'string' && parsed.model.trim()
          ? parsed.model.trim()
          : info.model
    }
    if (typeof parsed.apiKey === 'string' && parsed.apiKey) stored.apiKey = parsed.apiKey
    return stored
  } catch {
    return base
  }
}

function writeBrowserStored(stored: StoredBrowserAiConfig): void {
  try {
    window.localStorage.setItem(AI_CONFIG_STORAGE_KEY, JSON.stringify(stored))
  } catch {
    throw new Error('无法写入浏览器本地存储，请检查是否禁用了站点存储')
  }
}

function browserPublic(stored: StoredBrowserAiConfig): AiPublicConfig {
  const key = stored.apiKey ?? ''
  return {
    provider: stored.provider,
    baseUrl: stored.baseUrl,
    model: stored.model,
    hasApiKey: !!key,
    apiKeyMasked: maskApiKey(key)
  }
}

export async function getAiConfig(): Promise<AiPublicConfig> {
  const api = desktop()
  if (api) return api.getAiConfig()
  return browserPublic(readBrowserStored())
}

export async function saveAiConfig(input: AiConfigInput): Promise<AiPublicConfig> {
  const api = desktop()
  if (api) return api.saveAiConfig(input)
  if (!input || typeof input !== 'object') throw new Error('AI 配置无效')
  const raw = input as unknown as Record<string, unknown>
  if (!isAiProvider(raw.provider)) throw new Error('未知的 AI 服务商')
  const provider = raw.provider
  const info = AI_PROVIDER_INFO[provider]
  const stored = readBrowserStored()
  let baseUrl = typeof raw.baseUrl === 'string' ? raw.baseUrl.trim() : stored.baseUrl
  let model = typeof raw.model === 'string' ? raw.model.trim() : stored.model
  if (!baseUrl) baseUrl = info.baseUrl
  if (!model) model = info.model
  if (!baseUrl) throw new Error('请填写接口地址（Base URL）')
  if (!model) throw new Error('请填写模型名称（Model）')
  if (baseUrl.length > 2048) throw new Error('接口地址过长')
  if (model.length > 200) throw new Error('模型名称过长')
  aiChatEndpoint(baseUrl)
  const next: StoredBrowserAiConfig = { provider, baseUrl, model }
  if (raw.clearApiKey === true) {
    // no key
  } else if (typeof raw.apiKey === 'string' && raw.apiKey.trim()) {
    if (raw.apiKey.trim().length > 8192) throw new Error('API Key 过长')
    next.apiKey = raw.apiKey.trim()
  } else if (stored.apiKey) {
    // apiKey omitted → keep the stored key
    next.apiKey = stored.apiKey
  }
  writeBrowserStored(next)
  return browserPublic(next)
}

function resolveBrowserConfig(override?: AiConfigInput): ResolvedAiConfig {
  const stored = readBrowserStored()
  if (override !== undefined && override !== null) {
    if (typeof override !== 'object' || Array.isArray(override)) throw new Error('AI 配置无效')
  }
  if (override && override.provider !== undefined && !isAiProvider(override.provider)) {
    throw new Error('未知的 AI 服务商')
  }
  const provider = override && isAiProvider(override.provider) ? override.provider : stored.provider
  // A provided override is taken literally (empty fields are reported as
  // missing) so "测试连接" reflects exactly what is typed in the form.
  const baseUrl = override
    ? typeof override.baseUrl === 'string'
      ? override.baseUrl.trim()
      : ''
    : stored.baseUrl
  const model = override
    ? typeof override.model === 'string'
      ? override.model.trim()
      : ''
    : stored.model
  let apiKey = override?.clearApiKey === true ? '' : stored.apiKey ?? ''
  if (override && typeof override.apiKey === 'string' && override.apiKey.trim()) {
    apiKey = override.apiKey.trim()
  }
  return { provider, baseUrl, model, apiKey }
}

async function browserChat(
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
    response = await fetch(endpoint, {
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
  const api = desktop()
  if (api) return api.testAiConnection(override)
  try {
    const config = resolveBrowserConfig(override)
    const started = Date.now()
    // No max_tokens / temperature here: several newer OpenAI models reject
    // max_tokens, and "请只回复 OK" is tiny anyway.
    const result = await browserChat(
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
    return { ok: false, message: aiErrorMessage(error) }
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
    if (raw.role !== 'system' && raw.role !== 'user') throw new Error('AI 对话消息角色无效')
    if (typeof raw.content !== 'string' || !raw.content.trim()) throw new Error('AI 对话消息内容不能为空')
    total += raw.content.length
    if (total > 400_000) throw new Error('AI 对话消息过长，请精简后重试')
    out.push({ role: raw.role, content: raw.content })
  }
  return out
}

export async function runAiChat(
  messages: AiChatMessage[],
  override?: AiConfigInput
): Promise<AiChatResult> {
  const api = desktop()
  if (api) return api.runAiChat(messages, override)
  const clean = cleanMessages(messages)
  const config = resolveBrowserConfig(override)
  return browserChat(clean, config)
}

export { AI_PROVIDER_INFO, aiChatEndpoint, maskApiKey }
