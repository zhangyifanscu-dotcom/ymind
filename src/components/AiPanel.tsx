import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Braces,
  Check,
  CircleAlert,
  GitBranchPlus,
  KeyRound,
  Languages,
  LoaderCircle,
  PencilLine,
  PlugZap,
  Settings2,
  ShieldCheck,
  Sparkles,
  StickyNote,
  Trash2,
  WandSparkles,
  X
} from 'lucide-react'
import type { AiConfigInput, AiProvider, AiPublicConfig } from '../../electron/api'
import type { Topic } from '../model'
import {
  aiPresetList,
  aiPresets,
  buildAiPrompt,
  buildGenerateMapPrompt,
  parseAiChildren,
  parseAiSummary,
  parseAiText,
  parseAiTopicTree,
  type AiAction,
  type AiPromptContext
} from '../utils/aiPrompts'
import {
  aiConfigIssue,
  aiErrorMessage,
  aiChatEndpoint,
  getAiConfig,
  isAiConfigured,
  runAiChat,
  saveAiConfig,
  testAiConnection
} from '../utils/ai'
import {
  aiNodeContext,
  appendChildrenToTopic,
  findTopic,
  setTopicNote,
  setTopicSummary,
  setTopicText
} from '../utils/aiTree'

export type AiNodeAction = 'expand' | 'summarize' | 'explain' | 'polish' | 'translate'

export interface AiPanelRequest {
  action: AiNodeAction
  uid: string
  token: number
}

type Tab = 'create' | 'settings'

const ACTION_TO_AI: Record<AiNodeAction, AiAction> = {
  expand: 'expand_node',
  summarize: 'summarize_branch',
  explain: 'explain_note',
  polish: 'rewrite_node',
  translate: 'rewrite_node'
}

const BUSY_LABELS: Record<string, string> = {
  'generate-replace': 'AI 正在生成思维导图…',
  'generate-canvas': 'AI 正在生成思维导图…',
  expand: 'AI 正在扩展子节点…',
  summarize: 'AI 正在归纳概要…',
  explain: 'AI 正在撰写备注解释…',
  polish: 'AI 正在精简润色…',
  translate: 'AI 正在中英互译…'
}

interface Props {
  sheetId: string
  root: Topic
  selectedUid: string | null
  request?: AiPanelRequest | null
  onRequestHandled?: () => void
  readRoot: (sheetId: string) => Topic | undefined
  onApplyRoot: (sheetId: string, root: Topic) => void
  onReplaceMap: (root: Topic) => Promise<boolean>
  onAppendCanvas: (root: Topic) => void
  notify: (text: string) => void
  onClose: () => void
}

function configHint(message: string): boolean {
  return /API Key|401|403|404|接口地址|模型|无法连接|连接被拒绝|超时|ENOTFOUND|ECONN/i.test(message)
}

export function AiPanel(props: Props) {
  const [tab, setTab] = useState<Tab>('create')
  const [config, setConfig] = useState<AiPublicConfig | null>(null)
  const [source, setSource] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [needsSettings, setNeedsSettings] = useState(false)
  const [lastResult, setLastResult] = useState('')
  const [provider, setProvider] = useState<AiProvider>('deepseek')
  const [baseUrl, setBaseUrl] = useState(aiPresets.deepseek.baseUrl)
  const [model, setModel] = useState(aiPresets.deepseek.model)
  const [apiKeyInput, setApiKeyInput] = useState('')
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<{
    ok: boolean
    message: string
    latencyMs?: number
  } | null>(null)
  const [saving, setSaving] = useState(false)
  const handledRequest = useRef<number | null>(null)

  useEffect(() => {
    let alive = true
    void getAiConfig()
      .then((next) => {
        if (!alive) return
        setConfig(next)
        setProvider(next.provider)
        setBaseUrl(next.baseUrl)
        setModel(next.model)
      })
      .catch((e) => {
        if (alive) setError(aiErrorMessage(e))
      })
    return () => {
      alive = false
    }
  }, [])

  const selected = props.selectedUid ? findTopic(props.root, props.selectedUid) : undefined
  const selectedTitle = selected?.data.text ?? ''

  const endpointPreview = useMemo(() => {
    try {
      return aiChatEndpoint(baseUrl)
    } catch {
      return ''
    }
  }, [baseUrl])

  function showError(e: unknown, hint = false) {
    const message = aiErrorMessage(e)
    setError(message)
    setNeedsSettings(hint || configHint(message))
  }

  function ensureConfigured(): boolean {
    if (!config) {
      setError('正在读取模型设置，请稍候')
      return false
    }
    const issue = aiConfigIssue(config)
    if (issue) {
      setError(issue + '。请前往「模型设置」完成配置。')
      setNeedsSettings(true)
      return false
    }
    return true
  }

  function overrideFromForm(): AiConfigInput {
    const input: AiConfigInput = { provider, baseUrl: baseUrl.trim(), model: model.trim() }
    if (apiKeyInput.trim()) input.apiKey = apiKeyInput.trim()
    return input
  }

  async function saveSettings() {
    if (saving) return
    setSaving(true)
    setError('')
    setNeedsSettings(false)
    try {
      const saved = await saveAiConfig(overrideFromForm())
      setConfig(saved)
      setProvider(saved.provider)
      setBaseUrl(saved.baseUrl)
      setModel(saved.model)
      setApiKeyInput('')
      props.notify('模型设置已保存 · ' + aiPresets[saved.provider].label + ' / ' + saved.model)
    } catch (e) {
      showError(e)
    } finally {
      setSaving(false)
    }
  }

  async function clearKey() {
    if (!config || !config.hasApiKey || saving) return
    setSaving(true)
    setError('')
    setNeedsSettings(false)
    try {
      const saved = await saveAiConfig({
        provider: config.provider,
        baseUrl: config.baseUrl,
        model: config.model,
        clearApiKey: true
      })
      setConfig(saved)
      setApiKeyInput('')
      setTestResult(null)
      props.notify('已清除保存的 API Key')
    } catch (e) {
      showError(e)
    } finally {
      setSaving(false)
    }
  }

  async function runTest() {
    if (testing) return
    setTesting(true)
    setTestResult(null)
    setError('')
    setNeedsSettings(false)
    try {
      const result = await testAiConnection(overrideFromForm())
      setTestResult(result)
    } catch (e) {
      setTestResult({ ok: false, message: aiErrorMessage(e) })
    } finally {
      setTesting(false)
    }
  }

  function selectPreset(id: AiProvider) {
    if (provider !== id) setApiKeyInput('')
    const preset = aiPresets[id]
    setProvider(id)
    setBaseUrl(preset.baseUrl)
    setModel(preset.model)
    setTestResult(null)
    setError('')
    setNeedsSettings(false)
  }

  async function generate(kind: 'replace' | 'canvas') {
    if (busy) return
    const text = source.trim()
    if (!text) {
      setError('请输入主题，或粘贴文章 / 会议笔记内容')
      setNeedsSettings(false)
      return
    }
    if (!ensureConfigured()) return
    setBusy(kind === 'replace' ? 'generate-replace' : 'generate-canvas')
    setError('')
    setNeedsSettings(false)
    setLastResult('')
    try {
      const prompt = buildGenerateMapPrompt(text)
      const response = await runAiChat([
        { role: 'system', content: prompt.system },
        { role: 'user', content: prompt.user }
      ])
      const fallbackTitle = text.replace(/\s+/g, ' ').trim().slice(0, 20) || 'AI 生成主题'
      const root = parseAiTopicTree(response.content, fallbackTitle)
      if (kind === 'replace') {
        const applied = await props.onReplaceMap(root)
        if (!applied) return
        setLastResult('已生成新导图 · ' + root.data.text)
        props.notify('AI 已生成新导图 · ' + root.data.text)
      } else {
        props.onAppendCanvas(root)
        setLastResult('已生成到新画布 · ' + root.data.text)
        props.notify('AI 已生成到新画布 · ' + root.data.text)
      }
    } catch (e) {
      showError(e)
    } finally {
      setBusy(null)
    }
  }

  async function runNodeAction(action: AiNodeAction, uidOverride?: string) {
    if (busy) return
    const uid = uidOverride ?? props.selectedUid
    if (!uid) {
      setError('请先在导图中选择一个主题')
      setNeedsSettings(false)
      return
    }
    if (!ensureConfigured()) return
    const sourceRoot = props.readRoot(props.sheetId) ?? props.root
    const ctx = aiNodeContext(sourceRoot, uid)
    if (!ctx) {
      setError('所选主题已不存在，请重新选择')
      setNeedsSettings(false)
      return
    }
    setBusy(action)
    setError('')
    setNeedsSettings(false)
    setLastResult('')
    try {
      const context: AiPromptContext = {
        topic: ctx.topic,
        path: ctx.path,
        siblings: ctx.siblings,
        children: ctx.children,
        outline: ctx.outline,
        note: ctx.note
      }
      if (action === 'polish') context.mode = 'polish'
      if (action === 'translate') context.mode = 'translate'
      const prompt = buildAiPrompt(ACTION_TO_AI[action], context)
      const response = await runAiChat([
        { role: 'system', content: prompt.system },
        { role: 'user', content: prompt.user }
      ])
      const latest = props.readRoot(props.sheetId)
      if (!latest) throw new Error('当前画布已关闭，无法应用 AI 结果')
      if (!findTopic(latest, uid)) throw new Error('所选主题已不存在，可能已被删除，请重新选择')

      let next: Topic | undefined
      let message = ''
      switch (action) {
        case 'expand': {
          const children = parseAiChildren(response.content)
          next = appendChildrenToTopic(latest, uid, children)
          message = '已为「' + ctx.topic + '」扩展 ' + children.length + ' 个子节点'
          break
        }
        case 'summarize': {
          const summary = parseAiSummary(response.content)
          next = setTopicSummary(latest, uid, summary)
          message =
            latest.data.uid === uid
              ? '已将概要写入中心主题备注'
              : '已为「' + ctx.topic + '」添加概要'
          break
        }
        case 'explain': {
          const note = parseAiText(response.content, 'note')
          next = setTopicNote(latest, uid, note)
          message = '已补充「' + ctx.topic + '」的备注解释'
          break
        }
        case 'polish': {
          const text = parseAiText(response.content, 'text')
          next = setTopicText(latest, uid, text)
          message = '已精简润色「' + ctx.topic + '」'
          break
        }
        case 'translate': {
          const text = parseAiText(response.content, 'text')
          next = setTopicText(latest, uid, text)
          message = '已中英互译「' + ctx.topic + '」'
          break
        }
      }
      if (!next) throw new Error('不支持的 AI 操作')
      props.onApplyRoot(props.sheetId, next)
      setLastResult(message)
      props.notify(message)
    } catch (e) {
      showError(e)
    } finally {
      setBusy(null)
    }
  }

  // Node context-menu quick actions arrive as a request; run them once the
  // saved config has loaded. A request is consumed even when it fails so a
  // later tab switch can never replay it.
  useEffect(() => {
    if (!props.request || !config || busy) return
    if (handledRequest.current === props.request.token) return
    handledRequest.current = props.request.token
    setTab('create')
    void runNodeAction(props.request.action, props.request.uid)
    props.onRequestHandled?.()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.request, config, busy])

  const loading = busy !== null

  return (
    <aside
      className="ai-panel"
      aria-label="AI 助手"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation()
          props.onClose()
        }
      }}
    >
      <div className="ai-head">
        <span className="ai-brand">
          <span className="ai-brand-icon">
            <Sparkles size={16} />
          </span>
          <strong>AI 助手</strong>
        </span>
        <span className="ai-badge">OpenAI 兼容</span>
        <button
          type="button"
          className="ai-close"
          title="关闭 AI 助手"
          aria-label="关闭 AI 助手"
          onClick={props.onClose}
        >
          <X size={17} />
        </button>
      </div>
      <div className="ai-tabs" role="tablist" aria-label="AI 助手标签页">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'create'}
          className={'ai-tab' + (tab === 'create' ? ' on' : '')}
          data-tab="create"
          onClick={() => setTab('create')}
        >
          AI 创作
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'settings'}
          className={'ai-tab' + (tab === 'settings' ? ' on' : '')}
          data-tab="settings"
          onClick={() => setTab('settings')}
        >
          模型设置
        </button>
      </div>

      <div className="ai-body">
        {error && (
          <div className="ai-error" role="alert">
            <CircleAlert size={15} />
            <span className="ai-error-text">{error}</span>
            {needsSettings && tab !== 'settings' && (
              <button
                type="button"
                className="ai-error-link"
                onClick={() => setTab('settings')}
              >
                前往模型设置
              </button>
            )}
            <button
              type="button"
              className="ai-error-dismiss"
              aria-label="关闭错误提示"
              title="关闭"
              onClick={() => {
                setError('')
                setNeedsSettings(false)
              }}
            >
              <X size={13} />
            </button>
          </div>
        )}

        {loading && (
          <div className="ai-loading" role="status">
            <LoaderCircle size={15} className="spin" />
            <span>{BUSY_LABELS[busy ?? ''] ?? 'AI 正在思考…'}</span>
          </div>
        )}

        {tab === 'create' && (
          <>
            <div className="ai-model-strip">
              <i className={'ai-dot' + (config && isAiConfigured(config) ? ' ok' : '')} />
              <span>当前模型</span>
              <strong className="ai-model-name">
                {config
                  ? aiPresets[config.provider].label + ' · ' + (config.model || '未设置')
                  : '读取中…'}
              </strong>
              <button type="button" onClick={() => setTab('settings')}>
                切换 / 设置
              </button>
            </div>

            {config && !isAiConfigured(config) && (
              <div className="ai-setup-tip">
                <Sparkles size={14} />
                <span>还没有完成模型配置？接入任意 OpenAI 兼容接口，或使用免费的本地 Ollama。</span>
                <button type="button" onClick={() => setTab('settings')}>
                  去设置
                </button>
              </div>
            )}

            <section className="ai-section">
              <div className="ai-section-head">
                <span className="ai-section-title">
                  <WandSparkles size={15} />
                  一键生成思维导图
                </span>
                <span className="ai-section-sub">2–3 级 · 12–25 个节点</span>
              </div>
              <textarea
                className="ai-source"
                aria-label="主题或文章内容"
                placeholder="输入主题，或粘贴文章 / 会议笔记，让 AI 整理成思维导图…"
                rows={7}
                maxLength={20000}
                value={source}
                onChange={(event) => setSource(event.target.value)}
              />
              <div className="ai-source-actions">
                <button
                  type="button"
                  className="ai-btn primary block"
                  data-ai-generate="replace"
                  disabled={!config || loading || !source.trim() || saving || testing}
                  onClick={() => void generate('replace')}
                >
                  {busy === 'generate-replace' ? (
                    <LoaderCircle size={15} className="spin" />
                  ) : (
                    <WandSparkles size={15} />
                  )}
                  生成新导图
                </button>
                <button
                  type="button"
                  className="ai-btn secondary block"
                  data-ai-generate="canvas"
                  disabled={!config || loading || !source.trim() || saving || testing}
                  onClick={() => void generate('canvas')}
                >
                  {busy === 'generate-canvas' ? (
                    <LoaderCircle size={15} className="spin" />
                  ) : (
                    <Sparkles size={15} />
                  )}
                  生成为新画布
                </button>
              </div>
              <p className="ai-hint">
                「生成新导图」会替换当前工作簿；「生成为新画布」会保留现有内容并新增一个 Sheet。
              </p>
            </section>

            <section className="ai-section">
              <div className="ai-section-head">
                <span className="ai-section-title">
                  <GitBranchPlus size={15} />
                  当前节点 AI 操作
                </span>
              </div>
              {selectedTitle ? (
                <div className="ai-selected" title={selectedTitle}>
                  <span>已选主题</span>
                  <strong>{selectedTitle}</strong>
                </div>
              ) : (
                <div className="ai-selected-empty">
                  请在导图中选择一个主题，再使用下面的 AI 快捷操作。
                </div>
              )}
              <div className="ai-actions">
                <button
                  type="button"
                  className="ai-action"
                  data-ai-action="expand"
                  disabled={!selectedTitle || loading || !config}
                  onClick={() => void runNodeAction('expand')}
                >
                  <GitBranchPlus size={15} />
                  扩展子节点
                </button>
                <button
                  type="button"
                  className="ai-action"
                  data-ai-action="summarize"
                  disabled={!selectedTitle || loading || !config}
                  onClick={() => void runNodeAction('summarize')}
                >
                  <Braces size={15} />
                  归纳为概要
                </button>
                <button
                  type="button"
                  className="ai-action"
                  data-ai-action="explain"
                  disabled={!selectedTitle || loading || !config}
                  onClick={() => void runNodeAction('explain')}
                >
                  <StickyNote size={15} />
                  补充备注解释
                </button>
                <button
                  type="button"
                  className="ai-action"
                  data-ai-action="polish"
                  disabled={!selectedTitle || loading || !config}
                  onClick={() => void runNodeAction('polish')}
                >
                  <PencilLine size={15} />
                  精简润色
                </button>
                <button
                  type="button"
                  className="ai-action"
                  data-ai-action="translate"
                  disabled={!selectedTitle || loading || !config}
                  onClick={() => void runNodeAction('translate')}
                >
                  <Languages size={15} />
                  中英互译
                </button>
              </div>
              <p className="ai-hint">
                扩展会在所选主题下插入新的子节点；归纳会添加 / 更新概要（中心主题写入备注）。
              </p>
            </section>

            {lastResult && (
              <div className="ai-result-note" role="status">
                <Check size={13} />
                <span>{lastResult}</span>
              </div>
            )}
          </>
        )}

        {tab === 'settings' && (
          <>
            <section className="ai-section">
              <div className="ai-section-head">
                <span className="ai-section-title">
                  <Settings2 size={15} />
                  选择服务商
                </span>
                <span className="ai-section-sub">OpenAI 兼容接口</span>
              </div>
              <div className="ai-presets">
                {aiPresetList.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className={'ai-preset' + (provider === preset.id ? ' on' : '')}
                    data-preset={preset.id}
                    aria-pressed={provider === preset.id}
                    onClick={() => selectPreset(preset.id)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <p className="ai-hint">{aiPresets[provider].hint}</p>
            </section>

            <section className="ai-section ai-form">
              <div className="ai-field">
                <label htmlFor="ai-base-url">接口地址 (Base URL)</label>
                <input
                  id="ai-base-url"
                  type="url"
                  spellCheck={false}
                  value={baseUrl}
                  placeholder={aiPresets[provider].baseUrl || 'https://your-endpoint/v1'}
                  onChange={(event) => {
                    setBaseUrl(event.target.value)
                    setTestResult(null)
                  }}
                />
                {endpointPreview && (
                  <small>
                    请求地址：<code>{endpointPreview}</code>
                  </small>
                )}
              </div>
              <div className="ai-field">
                <label htmlFor="ai-model">模型名称 (Model)</label>
                <input
                  id="ai-model"
                  spellCheck={false}
                  value={model}
                  placeholder={aiPresets[provider].model || '例如 deepseek-chat'}
                  onChange={(event) => {
                    setModel(event.target.value)
                    setTestResult(null)
                  }}
                />
              </div>
              <div className="ai-field">
                <label htmlFor="ai-api-key">API Key</label>
                <div className="ai-key-row">
                  <input
                    id="ai-api-key"
                    type="password"
                    autoComplete="new-password"
                    spellCheck={false}
                    value={apiKeyInput}
                    placeholder={
                      config?.hasApiKey
                        ? '已保存 ' + config.apiKeyMasked + '，留空则保留'
                        : provider === 'ollama'
                          ? '本地 Ollama 无需 API Key'
                          : provider === 'custom'
                            ? '如接口需要鉴权请填写（可留空）'
                            : '请输入 API Key'
                    }
                    onChange={(event) => setApiKeyInput(event.target.value)}
                  />
                  <button
                    type="button"
                    className="ai-clear-key"
                    disabled={!config?.hasApiKey || saving}
                    onClick={() => void clearKey()}
                  >
                    <Trash2 size={13} />
                    清除密钥
                  </button>
                </div>
                {config?.hasApiKey && (
                  <div className="ai-key-saved">
                    <KeyRound size={12} /> 已保存密钥：{config.apiKeyMasked}（不会回显明文）
                  </div>
                )}
              </div>

              {provider === 'ollama' && (
                <div className="ai-ollama-note">
                  <ShieldCheck size={14} />
                  <span>
                    本地 Ollama 免费且可离线使用，不需要 API Key。请先运行 <code>ollama serve</code>{' '}
                    并拉取模型（例如 <code>ollama pull qwen2.5:7b</code>）。
                  </span>
                </div>
              )}
              {provider === 'custom' && (
                <p className="ai-hint">
                  自定义接口需兼容 OpenAI 的 <code>/chat/completions</code>；Base URL 通常以{' '}
                  <code>/v1</code> 结尾，API Key 可留空。
                </p>
              )}
              {config && config.provider !== provider && config.hasApiKey && (
                <p className="ai-hint">切换服务商并保存时，如未填写新的 API Key，会沿用已保存的密钥。</p>
              )}

              <div className="ai-form-actions">
                <button
                  type="button"
                  className="ai-btn secondary block ai-test"
                  disabled={testing || saving}
                  onClick={() => void runTest()}
                >
                  {testing ? (
                    <LoaderCircle size={14} className="spin" />
                  ) : (
                    <PlugZap size={14} />
                  )}
                  {testing ? '正在测试连接…' : '测试连接'}
                </button>
                <button
                  type="button"
                  className="ai-btn primary block ai-save"
                  disabled={saving || testing}
                  onClick={() => void saveSettings()}
                >
                  {saving ? <LoaderCircle size={14} className="spin" /> : <Check size={14} />}
                  {saving ? '正在保存…' : '保存设置'}
                </button>
              </div>

              {testResult &&
                (testResult.ok ? (
                  <div className="ai-test-result ai-test-ok" role="status">
                    <Check size={14} />
                    <span>
                      连接成功 · {testResult.latencyMs ?? 0} ms
                      {testResult.message ? ' · ' + testResult.message : ''}
                    </span>
                  </div>
                ) : (
                  <div className="ai-test-result ai-test-fail" role="alert">
                    <CircleAlert size={14} />
                    <span>{testResult.message}</span>
                  </div>
                ))}
            </section>
          </>
        )}
      </div>
    </aside>
  )
}
