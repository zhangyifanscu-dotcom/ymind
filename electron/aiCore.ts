/**
 * Pure AI helpers shared by the Electron main process (Node fetch) and the
 * browser fallback (window.fetch). Keep this module free of Electron imports:
 * it is bundled into the renderer as well as compiled to dist-electron.
 */
import type { AiProvider } from './api'

export const AI_PROVIDERS: AiProvider[] = ['deepseek', 'qwen', 'openai', 'kimi', 'ollama', 'custom']

export interface AiProviderInfo {
  baseUrl: string
  model: string
  requiresKey: boolean
}

/** Defaults for each preset. `src/utils/aiPrompts.ts` adds the display metadata. */
export const AI_PROVIDER_INFO: Record<AiProvider, AiProviderInfo> = {
  deepseek: {
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    requiresKey: true
  },
  qwen: {
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus',
    requiresKey: true
  },
  openai: {
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    requiresKey: true
  },
  kimi: {
    baseUrl: 'https://api.moonshot.cn/v1',
    model: 'moonshot-v1-8k',
    requiresKey: true
  },
  ollama: {
    baseUrl: 'http://127.0.0.1:11434/v1',
    model: 'qwen2.5:7b',
    requiresKey: false
  },
  custom: { baseUrl: '', model: '', requiresKey: false }
}

export function isAiProvider(value: unknown): value is AiProvider {
  return typeof value === 'string' && (AI_PROVIDERS as string[]).includes(value)
}

/** Chat requests are aborted after this many milliseconds. */
export const AI_TIMEOUT_MS = 60_000

/**
 * Turn a user supplied base URL into the OpenAI-compatible chat completions
 * endpoint. Only http(s) URLs are accepted and an already complete
 * `/chat/completions` endpoint is left untouched.
 */
export function aiChatEndpoint(baseUrl: unknown): string {
  const raw = typeof baseUrl === 'string' ? baseUrl.trim() : ''
  if (!raw) throw new Error('请先填写接口地址（Base URL）')
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new Error('接口地址格式无效，请填写以 http:// 或 https:// 开头的完整地址')
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('接口地址仅支持 http:// 或 https:// 开头的地址')
  }
  if (!url.hostname) throw new Error('接口地址格式无效，请检查域名是否正确')
  if (url.username || url.password) {
    throw new Error('接口地址中请不要包含用户名或密码，API Key 请填写在单独的密钥输入框')
  }
  url.hash = ''
  let pathname = url.pathname.replace(/\/+$/, '')
  if (!/\/chat\/completions$/.test(pathname)) pathname += '/chat/completions'
  url.pathname = pathname
  return url.toString()
}

/** Safe display form of an API key; never returns the complete secret. */
export function maskApiKey(key: unknown): string {
  const value = typeof key === 'string' ? key.trim() : ''
  if (!value) return ''
  if (value.length <= 4) return '••••'
  if (value.length <= 10) return value.slice(0, 2) + '••••' + value.slice(-2)
  return value.slice(0, 3) + '••••••' + value.slice(-4)
}

/** Pull the most useful, compact error text out of an OpenAI-style error body. */
export function aiErrorDetail(body: string): string {
  const raw = typeof body === 'string' ? body.trim() : ''
  if (!raw) return ''
  let message = raw
  try {
    const data = JSON.parse(raw) as Record<string, unknown>
    const error = data.error
    if (typeof error === 'string') message = error
    else if (error && typeof error === 'object') {
      const detail = error as Record<string, unknown>
      message = String(detail.message ?? detail.msg ?? detail.detail ?? detail.code ?? '')
    } else if (typeof data.message === 'string') message = data.message
    else if (typeof data.detail === 'string') message = data.detail
    else if (typeof data.msg === 'string') message = data.msg
  } catch {
    // Not JSON (an HTML error page or plain text): use the raw body, but do not
    // dump markup into the UI.
  }
  message = message.replace(/\s+/g, ' ').trim()
  if (!message || /^</.test(message)) return ''
  return message.length > 180 ? message.slice(0, 177) + '…' : message
}

/** Clear Chinese translation of an HTTP error status returned by an AI API. */
export function formatAiHttpError(status: number, serverBody: string): string {
  let text: string
  if (status === 401) text = 'API Key 无效或已过期（HTTP 401），请检查「模型设置」中的密钥'
  else if (status === 403) text = '没有访问该模型的权限（HTTP 403），请确认账号权限或模型名称'
  else if (status === 404) text = '接口地址或模型不存在（HTTP 404），请检查 Base URL 与模型名称'
  else if (status === 429) text = '请求过于频繁或额度不足（HTTP 429），请稍后再试'
  else if (status === 400) text = '请求参数有误（HTTP 400），请检查模型名称（Model）是否正确'
  else if (status >= 500) text = 'AI 服务暂时不可用（HTTP ' + status + '），请稍后再试'
  else text = 'AI 请求失败（HTTP ' + status + '）'
  const detail = aiErrorDetail(serverBody)
  return detail ? text + '。服务返回：' + detail : text
}

/** Translate fetch/undici failures (DNS, refused connections, aborts…) to Chinese. */
export function describeAiNetworkError(error: unknown, timedOut: boolean): string {
  if (timedOut) return 'AI 请求超时（60 秒），请检查网络连接或接口地址后重试'
  const e = (error ?? {}) as {
    name?: string
    message?: string
    code?: string
    cause?: { code?: string; name?: string; message?: string }
  }
  const name = e.name || e.cause?.name || ''
  if (name === 'AbortError' || name === 'TimeoutError') {
    return 'AI 请求超时（60 秒），请检查网络连接或接口地址后重试'
  }
  const code = e.cause?.code || e.code || ''
  if (code === 'ENOTFOUND') return '无法解析服务器域名，请检查网络连接与接口地址'
  if (code === 'ECONNREFUSED') {
    return '连接被拒绝：请检查接口地址是否正确；若使用本地 Ollama，请先运行 ollama serve'
  }
  if (code === 'ECONNRESET' || code === 'EPIPE') return '连接被重置，请稍后重试'
  if (
    code === 'ETIMEDOUT' ||
    code === 'UND_ERR_CONNECT_TIMEOUT' ||
    code === 'UND_ERR_HEADERS_TIMEOUT'
  ) {
    return '连接 AI 服务超时，请检查网络连接或接口地址'
  }
  if (/cert|self.signed/i.test(code)) return '接口的 HTTPS 证书无效，无法建立安全连接'
  if (/Invalid URL|Failed to parse URL/i.test(e.message || '')) {
    return '接口地址格式无效，请填写以 http:// 或 https:// 开头的完整地址'
  }
  return '无法连接到 AI 服务，请检查网络连接、接口地址与代理设置' + (code ? '（' + code + '）' : '')
}

/** Read `choices[0].message.content` (string or content-part array) from a reply. */
export function extractAiContent(payload: unknown): { content: string; model?: string } {
  if (!payload || typeof payload !== 'object') throw new Error('AI 服务返回了无法解析的响应')
  const data = payload as Record<string, unknown>
  if (data.error && !Array.isArray(data.choices)) {
    const error = data.error
    const message =
      typeof error === 'string'
        ? error
        : error && typeof error === 'object'
          ? String((error as Record<string, unknown>).message ?? (error as Record<string, unknown>).code ?? '未知错误')
          : '未知错误'
    throw new Error('AI 服务返回错误：' + message.slice(0, 180))
  }
  const choices = Array.isArray(data.choices) ? data.choices : []
  const choice = choices[0] as Record<string, unknown> | undefined
  const message = choice?.message as Record<string, unknown> | undefined
  let content: unknown = message?.content
  if ((typeof content !== 'string' || !content.trim()) && typeof message?.reasoning_content === 'string') {
    content = message.reasoning_content
  }
  if (content == null) content = choice?.text ?? data.content ?? data.output_text
  if (Array.isArray(content)) {
    content = content
      .map((part) => {
        if (typeof part === 'string') return part
        if (part && typeof part === 'object') {
          const item = part as Record<string, unknown>
          return typeof item.text === 'string' ? item.text : typeof item.content === 'string' ? item.content : ''
        }
        return ''
      })
      .join('')
  }
  if (typeof content !== 'string') {
    throw new Error('AI 服务返回格式异常：缺少 choices[0].message.content')
  }
  return { content, model: typeof data.model === 'string' ? data.model : undefined }
}
