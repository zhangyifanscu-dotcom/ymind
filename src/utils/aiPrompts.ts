/**
 * Pure prompt + structured response helpers for the AI assistant.
 * No React, Electron or DOM APIs in here so it can be unit tested directly.
 */
import { uid, type Topic, type TopicData } from '../model'
import type { AiProvider } from '../../electron/api'
import { AI_PROVIDER_INFO } from '../../electron/aiCore'

export type { AiProvider }

export interface AiPreset {
  id: AiProvider
  /** Display label (same as `name`, kept for convenience). */
  label: string
  name: string
  /** Initial Base URL shown in the settings form. */
  baseUrl: string
  /** Default model name for this provider. */
  model: string
  requiresKey: boolean
  hint: string
}

/** All supported providers. `custom` accepts any OpenAI-compatible endpoint. */
export const aiPresets: Record<AiProvider, AiPreset> = {
  deepseek: {
    id: 'deepseek',
    label: 'DeepSeek',
    name: 'DeepSeek',
    ...AI_PROVIDER_INFO.deepseek,
    hint: '深度求索 · 官方 OpenAI 兼容接口'
  },
  qwen: {
    id: 'qwen',
    label: '通义千问',
    name: '通义千问',
    ...AI_PROVIDER_INFO.qwen,
    hint: '阿里云 DashScope 兼容模式'
  },
  openai: {
    id: 'openai',
    label: 'OpenAI',
    name: 'OpenAI',
    ...AI_PROVIDER_INFO.openai,
    hint: 'GPT 系列模型 · 官方接口'
  },
  kimi: {
    id: 'kimi',
    label: 'Kimi',
    name: 'Kimi',
    ...AI_PROVIDER_INFO.kimi,
    hint: 'Moonshot AI · 月之暗面'
  },
  ollama: {
    id: 'ollama',
    label: '本地 Ollama',
    name: '本地 Ollama',
    ...AI_PROVIDER_INFO.ollama,
    hint: '免费离线 · 无需 API Key，需先启动 ollama serve'
  },
  custom: {
    id: 'custom',
    label: '自定义',
    name: '自定义',
    ...AI_PROVIDER_INFO.custom,
    hint: '任何 OpenAI 兼容的 /chat/completions 接口'
  }
}

/** Presets in the order they are offered in the settings UI. */
export const aiPresetList: AiPreset[] = [
  aiPresets.deepseek,
  aiPresets.qwen,
  aiPresets.openai,
  aiPresets.kimi,
  aiPresets.ollama,
  aiPresets.custom
]

export type AiAction = 'generate_map' | 'expand_node' | 'summarize_branch' | 'explain_note' | 'rewrite_node'
export type RewriteMode = 'polish' | 'concise' | 'translate'

export const rewriteModeLabels: Record<RewriteMode, string> = {
  polish: '精简润色',
  concise: '更精简',
  translate: '中英互译'
}

export interface AiPrompt {
  system: string
  user: string
}

export interface AiPromptContext {
  /** Topic / article / meeting notes used by `generate_map`. */
  source?: string
  /** Selected topic title for node level actions. */
  topic?: string
  /** Ancestor path from the root to the selected topic (inclusive). */
  path?: string[]
  /** Titles of the selected topic's siblings. */
  siblings?: string[]
  /** Titles of the selected topic's existing children. */
  children?: string[]
  /** Indented outline of the selected topic's whole subtree. */
  outline?: string
  /** Extra context for explanation requests. */
  context?: string
  /** Existing note on the selected topic. */
  note?: string
  /** Rewrite style used by `rewrite_node`. */
  mode?: RewriteMode
}

const clean = (value: unknown) => (typeof value === 'string' ? value.trim() : '')
const clip = (text: string, max: number) => (text.length > max ? text.slice(0, max) + '…' : text)
const cleanList = (items?: string[]) =>
  (items ?? []).map((item) => clean(item)).filter(Boolean)
const jsonOnly =
  '请只输出一个严格合法的 JSON 对象，不要使用 Markdown 代码块，不要输出任何解释或多余文字。'

function requireTopic(topic: unknown, message = '请先选择一个主题'): string {
  const text = clean(topic)
  if (!text) throw new Error(message)
  return text
}

export function buildGenerateMapPrompt(source: string): AiPrompt {
  const text = clean(source)
  if (!text) throw new Error('请输入主题，或粘贴文章 / 会议笔记内容')
  return {
    system: [
      '你是一位专业的思维导图策划师，擅长把主题、文章或会议笔记整理成结构清晰的中文思维导图。',
      jsonOnly,
      'JSON 结构：{"text":"中心主题","note":"可选补充说明","tag":"可选标签","children":[{"text":"一级主题","note":"可选说明","children":[{"text":"二级主题"}]}]}',
      '内容要求：',
      '1. 共生成 12–25 个节点（包含中心主题与所有子节点），层级为 2–3 层。',
      '2. 每个节点的 text 使用简洁的中文主题词或短语（建议 4–14 个字），不要写成长句，不要以句号结尾。',
      '3. 同一层级的内容应当互不重复、逻辑并列或递进；优先提炼核心观点、关键事实与行动项。',
      '4. 可按需为节点添加简短的 note（补充说明）或 tag（标签）；没有必要时可以省略。',
      '5. 如果输入是主题词，请围绕它合理展开；如果输入是文章或会议笔记，请忠实提炼，不要编造原文没有的事实。',
      '6. 只输出 JSON，不要包含注释、Markdown 代码围栏或额外说明。'
    ].join('\n'),
    user: '请根据以下内容生成一份完整的中文思维导图：\n\n"""\n' + clip(text, 12_000) + '\n"""'
  }
}

export function buildExpandPrompt(ctx: AiPromptContext): AiPrompt {
  const topic = requireTopic(ctx.topic)
  const path = cleanList(ctx.path)
  const siblings = cleanList(ctx.siblings)
  const children = cleanList(ctx.children)
  return {
    system: [
      '你是一位思维导图策划师。请围绕用户选中的主题，在其下方补充 4–6 个全新的子主题。',
      jsonOnly,
      'JSON 结构：{"children":[{"text":"新子主题","note":"可选补充说明","children":[{"text":"可选的下级要点"}]}]}',
      '内容要求：',
      '1. 必须生成 4–6 个互不重复、角度互补的新子主题，直接作为所选主题的子节点。',
      '2. 不要重复所选主题、祖先主题、现有兄弟主题或已有子节点，也不要换一种说法重复表达已有内容。',
      '3. 每个 text 使用简洁的中文主题词或短语（建议 4–14 个字），不要写成长句。',
      '4. 如确有必要，可为某个子主题再补充 2–4 个下级要点（children）；也可以省略。',
      '5. 可按需使用 note 补充说明。只输出 JSON。'
    ].join('\n'),
    user: [
      '所选主题：' + topic,
      '祖先路径（从根到所选主题）：' + (path.length ? path.join(' → ') : topic),
      '现有兄弟主题：' + (siblings.length ? clip(siblings.join('、'), 800) : '无'),
      '已有子节点：' + (children.length ? clip(children.join('、'), 800) : '无'),
      '请据此生成 4–6 个新的子主题。'
    ].join('\n')
  }
}

export function buildSummarizePrompt(ctx: AiPromptContext): AiPrompt {
  const topic = requireTopic(ctx.topic)
  const path = cleanList(ctx.path)
  const outline = clean(ctx.outline) || topic
  return {
    system: [
      '你是一位擅长归纳总结的思维导图助手。请阅读所选主题及其整个子树的大纲，用简洁的中文概括核心内容。',
      jsonOnly,
      'JSON 结构：{"summary":"一句话或两句话的概要","keyPoints":["要点一","要点二","要点三"]}',
      '内容要求：',
      '1. summary 用 1–2 句简洁的中文概括整个分支的核心，控制在 80 字以内。',
      '2. keyPoints 给出 3–5 条关键要点，每条为简短的陈述句，避免与 summary 原样重复。',
      '3. 只基于给定大纲，不要编造未出现的事实；不要输出 JSON 以外的内容。'
    ].join('\n'),
    user: [
      '主题：' + topic,
      '祖先路径（从根到所选主题）：' + (path.length ? path.join(' → ') : topic),
      '分支大纲：',
      clip(outline, 6000)
    ].join('\n')
  }
}

export function buildExplainPrompt(ctx: AiPromptContext): AiPrompt {
  const topic = requireTopic(ctx.topic)
  const path = cleanList(ctx.path)
  const siblings = cleanList(ctx.siblings)
  const children = cleanList(ctx.children)
  const lines = [
    '主题：' + topic,
    '祖先路径（从根到所选主题）：' + (path.length ? path.join(' → ') : topic),
    '同级主题：' + (siblings.length ? clip(siblings.join('、'), 500) : '无'),
    '子主题：' + (children.length ? clip(children.join('、'), 500) : '无'),
    '已有备注：' + (clean(ctx.note) ? clip(clean(ctx.note), 800) : '无')
  ]
  if (clean(ctx.context)) lines.push('补充上下文：' + clip(clean(ctx.context), 2000))
  return {
    system: [
      '你是一位思维导图备注助手。请为所选主题撰写清晰、准确、有信息量的中文备注解释，帮助读者理解它是什么、为什么重要以及包含哪些要点。',
      jsonOnly,
      'JSON 结构：{"note":"备注内容"}',
      '内容要求：',
      '1. note 使用简体中文，2–5 句或简洁的分点说明，约 80–220 字；不要重复主题标题，不要空泛。',
      '2. 可以结合祖先路径、同级主题、子主题与已有备注判断语境；不要编造具体数据、来源或事实。',
      '3. 直接输出 JSON，不要使用 Markdown 标题或代码块。'
    ].join('\n'),
    user: lines.join('\n')
  }
}

export function buildRewritePrompt(ctx: AiPromptContext): AiPrompt {
  const topic = requireTopic(ctx.topic)
  const mode: RewriteMode = ctx.mode && rewriteModeLabels[ctx.mode] ? ctx.mode : 'polish'
  const instruction =
    mode === 'polish'
      ? '润色所选主题：保持原意和关键信息不变，让表达更精炼、通顺、有说服力；不要新增事实或改变观点。'
      : mode === 'concise'
        ? '大幅精简所选主题：把它压缩成更短、更有力的主题词或短语，保留核心含义，尽量不超过 12 个汉字。'
        : '中英互译：如果原文以中文为主，翻译成自然、地道的英文；如果原文以英文为主，翻译成简体中文。只输出译文，不保留原文，也不要解释。'
  const path = cleanList(ctx.path)
  return {
    system: [
      '你是一位专业的编辑与中英译者，正在为思维导图改写节点标题。',
      jsonOnly,
      'JSON 结构：{"text":"改写后的主题文字"}',
      '内容要求：',
      '1. ' + instruction,
      '2. 输出必须仍然是适合作为思维导图节点的简短文字，不要换行，不要用引号包裹，不要遗漏核心信息。',
      '3. 只输出 JSON。'
    ].join('\n'),
    user: [
      '改写方式：' + rewriteModeLabels[mode],
      '原主题：' + topic,
      '所在路径（从根到所选主题）：' + (path.length ? path.join(' → ') : topic)
    ].join('\n')
  }
}

/** Dispatch to the prompt builder for an action. */
export function buildAiPrompt(action: AiAction, ctx: AiPromptContext = {}): AiPrompt {
  switch (action) {
    case 'generate_map':
      return buildGenerateMapPrompt(ctx.source ?? '')
    case 'expand_node':
      return buildExpandPrompt(ctx)
    case 'summarize_branch':
      return buildSummarizePrompt(ctx)
    case 'explain_note':
      return buildExplainPrompt(ctx)
    case 'rewrite_node':
      return buildRewritePrompt(ctx)
    default:
      throw new Error('不支持的 AI 操作')
  }
}

/* -------------------------------------------------------------------------- */
/*                              resilient parsing                             */
/* -------------------------------------------------------------------------- */

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function stringValue(value: unknown): string {
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return ''
}

function pickString(source: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = stringValue(source[key])
    if (value) return value
  }
  return ''
}

/** Remove trailing commas (outside strings) so sloppy model JSON still parses. */
function removeTrailingCommas(text: string): string {
  let out = ''
  let inString = false
  let escaped = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (inString) {
      out += ch
      if (escaped) escaped = false
      else if (ch === '\\') escaped = true
      else if (ch === '"') inString = false
      continue
    }
    if (ch === '"') {
      inString = true
      out += ch
      continue
    }
    if (ch === ',') {
      let j = i + 1
      while (j < text.length && /\s/.test(text[j])) j++
      if (text[j] === '}' || text[j] === ']') continue
    }
    out += ch
  }
  return out
}

/** Return the balanced JSON object/array starting at `start`, string-aware. */
function scanJson(text: string, start: number): string | null {
  const stack: string[] = []
  let inString = false
  let escaped = false
  for (let i = start; i < text.length; i++) {
    const ch = text[i]
    if (inString) {
      if (escaped) escaped = false
      else if (ch === '\\') escaped = true
      else if (ch === '"') inString = false
      continue
    }
    if (ch === '"') {
      inString = true
      continue
    }
    if (ch === '{' || ch === '[') stack.push(ch)
    else if (ch === '}' || ch === ']') {
      const open = stack.pop()
      if (!open || (open === '{' && ch !== '}') || (open === '[' && ch !== ']')) return null
      if (!stack.length) return text.slice(start, i + 1)
    }
  }
  return null
}

/** Yield every plausible JSON snippet: whole text, fenced blocks, balanced substrings. */
function* jsonCandidates(raw: string): Generator<string> {
  const text = String(raw ?? '').replace(/^\uFEFF/, '').trim()
  if (!text) return
  const seen = new Set<string>()
  function* push(candidate: string): Generator<string> {
    const trimmed = candidate.trim()
    if (!trimmed || seen.has(trimmed)) return
    seen.add(trimmed)
    yield trimmed
    const fixed = removeTrailingCommas(trimmed)
    if (fixed !== trimmed && !seen.has(fixed)) {
      seen.add(fixed)
      yield fixed
    }
  }
  yield* push(text)
  const blocks: string[] = []
  const fence = /```[^\n`]*\n?([\s\S]*?)```/g
  let match: RegExpExecArray | null
  while ((match = fence.exec(text))) blocks.push(match[1])
  for (const block of blocks) yield* push(block)
  const unfenced = text.replace(/```[a-zA-Z0-9_+-]*/g, '').replace(/```/g, '')
  yield* push(unfenced)
  const sources = [text, ...blocks, unfenced]
  for (const source of sources) {
    for (let i = 0; i < source.length && seen.size < 140; i++) {
      if (source[i] !== '{' && source[i] !== '[') continue
      const balanced = scanJson(source, i)
      if (balanced) yield* push(balanced)
    }
  }
}

/**
 * Try every JSON candidate until `accept` returns a value. `sawJson` tells the
 * caller whether at least one JSON value existed (to pick a shape error rather
 * than a generic "not parseable" error).
 */
function searchJson<T>(
  raw: string,
  accept: (value: unknown) => T | undefined
): { found?: T; sawJson: boolean } {
  let sawJson = false
  for (const candidate of jsonCandidates(raw)) {
    let value: unknown
    try {
      value = JSON.parse(candidate)
    } catch {
      continue
    }
    sawJson = true
    const result = accept(value)
    if (result !== undefined) return { found: result, sawJson: true }
  }
  return { sawJson }
}

function normalizeTags(value: unknown): string[] | undefined {
  let raw: unknown[] = []
  if (Array.isArray(value)) raw = value
  else if (typeof value === 'string') raw = value.split(/[,，、;；]/)
  else if (value != null) raw = [value]
  const tags = raw
    .map((item) => stringValue(item).replace(/^#+/, '').trim())
    .filter(Boolean)
  const unique = [...new Set(tags)].slice(0, 10)
  return unique.length ? unique : undefined
}

interface NodeBudget {
  left: number
}

/** Normalize one loose `{ text, note?, tag?, children? }` shape into a fresh Topic. */
function buildTopic(value: unknown, depth: number, budget: NodeBudget): Topic | null {
  if (budget.left <= 0) return null
  if (typeof value === 'string') {
    const text = value.trim()
    if (!text) return null
    budget.left--
    return { data: { text, uid: uid() }, children: [] }
  }
  if (!isRecord(value)) return null
  const inner = isRecord(value.data) ? value.data : undefined
  let text = pickString(value, ['text', 'title', 'name', 'label', 'topic', 'content'])
  if (!text && inner) text = pickString(inner, ['text', 'title', 'name', 'label', 'topic', 'content'])
  if (!text) return null
  budget.left--
  const data: TopicData = { text, uid: uid() }
  const note =
    pickString(value, ['note', 'notes', 'description', 'desc']) ||
    (inner ? pickString(inner, ['note', 'notes', 'description', 'desc']) : '')
  if (note) data.note = note
  const tags = normalizeTags(
    value.tag ?? value.tags ?? (inner ? inner.tag ?? inner.tags : undefined)
  )
  if (tags) data.tag = tags

  let rawChildren: unknown =
    value.children ?? value.topics ?? value.subtopics ?? value.nodes ?? value.branches
  if (rawChildren === undefined && inner) rawChildren = inner.children
  const list = Array.isArray(rawChildren)
    ? rawChildren
    : rawChildren && typeof rawChildren === 'object'
      ? [rawChildren]
      : []
  const children: Topic[] = []
  if (depth < 16) {
    for (const child of list) {
      const topic = buildTopic(child, depth + 1, budget)
      if (topic) children.push(topic)
      if (budget.left <= 0) break
    }
  }
  return { data, children }
}

function nodesFromList(list: unknown[], budget: NodeBudget): Topic[] {
  const nodes: Topic[] = []
  for (const item of list) {
    const node = buildTopic(item, 1, budget)
    if (node) nodes.push(node)
    if (budget.left <= 0) break
  }
  return nodes
}

/** Accept a tree object, a common envelope, or a forest array. */
function topicTreeFromValue(value: unknown, fallbackTitle: string): Topic | null {
  const budget: NodeBudget = { left: 500 }
  if (Array.isArray(value)) {
    const nodes = nodesFromList(value, budget)
    if (!nodes.length) return null
    if (nodes.length === 1) return nodes[0]
    return { data: { text: fallbackTitle, uid: uid() }, children: nodes }
  }
  if (!isRecord(value)) return null
  if (!pickString(value, ['text', 'title', 'name', 'label', 'topic', 'content'])) {
    for (const key of ['root', 'tree', 'mindmap', 'mindMap', 'result', 'data']) {
      const wrapped = value[key]
      if (wrapped && typeof wrapped === 'object') {
        const found = topicTreeFromValue(wrapped, fallbackTitle)
        if (found) return found
      }
    }
  }
  const root = buildTopic(value, 0, budget)
  if (root) return root
  if (Array.isArray(value.children)) {
    const nodes = nodesFromList(value.children, budget)
    if (nodes.length) return { data: { text: fallbackTitle, uid: uid() }, children: nodes }
  }
  return null
}

function emptyRaw(raw: unknown): boolean {
  return typeof raw !== 'string' || !raw.trim()
}

/**
 * Parse an AI generated mind map. Accepts raw or fenced JSON, JSON surrounded
 * by prose, trailing commas, common field aliases and `{ root: … }` envelopes.
 * Every returned node gets a brand new uid, ignoring any uid sent by the model.
 */
export function parseAiTopicTree(raw: string, fallbackTitle = 'AI 生成主题'): Topic {
  if (emptyRaw(raw)) throw new Error('AI 返回内容为空，请重试')
  const title = clean(fallbackTitle) || 'AI 生成主题'
  const { found, sawJson } = searchJson(
    raw,
    (value) => topicTreeFromValue(value, title) ?? undefined
  )
  if (found) return found
  if (sawJson) {
    throw new Error('AI 返回的思维导图格式不正确：需要包含 text 与 children 的 JSON 节点')
  }
  throw new Error('无法解析 AI 返回的内容：未找到有效的 JSON')
}

/** Parse the `{ children: [...] }` reply produced by the expand-node prompt. */
export function parseAiChildren(raw: string): Topic[] {
  if (emptyRaw(raw)) throw new Error('AI 返回内容为空，请重试')
  const { found, sawJson } = searchJson(raw, (value) => {
    const budget: NodeBudget = { left: 300 }
    let list: unknown[] = []
    if (Array.isArray(value)) list = value
    else if (isRecord(value)) {
      const rawChildren = value.children ?? value.topics ?? value.nodes
      if (Array.isArray(rawChildren)) list = rawChildren
      else if (rawChildren && typeof rawChildren === 'object') list = [rawChildren]
      else if (pickString(value, ['text', 'title', 'name', 'label'])) list = [value]
      else return undefined
    } else return undefined
    const nodes = nodesFromList(list, budget)
    return nodes.length ? nodes : undefined
  })
  if (found) return found
  if (sawJson) {
    throw new Error('AI 返回的子节点格式不正确：需要 {"children":[...]} 结构的 JSON')
  }
  throw new Error('无法解析 AI 返回的内容：未找到有效的 JSON')
}

export interface AiSummary {
  summary: string
  keyPoints: string[]
}

/** Parse the `{ summary, keyPoints }` reply produced by the summarize prompt. */
export function parseAiSummary(raw: string): AiSummary {
  if (emptyRaw(raw)) throw new Error('AI 返回内容为空，请重试')
  const { found, sawJson } = searchJson(raw, (value) => {
    if (typeof value === 'string' && value.trim()) {
      return { summary: value.trim(), keyPoints: [] as string[] }
    }
    if (!isRecord(value)) return undefined
    const summary = pickString(value, ['summary', 'text', 'content', '概要'])
    if (!summary) return undefined
    const rawPoints =
      value.keyPoints ?? value.key_points ?? value.keypoints ?? value.points ?? value.highlights
    let points: string[] = []
    if (Array.isArray(rawPoints)) {
      points = rawPoints
        .map((item) =>
          isRecord(item) ? pickString(item, ['text', 'point', 'content', 'title']) : stringValue(item)
        )
        .filter(Boolean)
    } else if (typeof rawPoints === 'string') {
      points = rawPoints
        .split(/\n+/)
        .map((item) => item.replace(/^[\s\-*•·\d.、)）]+/, '').trim())
        .filter(Boolean)
    }
    return { summary, keyPoints: [...new Set(points)].slice(0, 10) }
  })
  if (found) return found
  if (sawJson) {
    throw new Error('AI 返回的概要格式不正确：需要包含 summary 与 keyPoints 的 JSON')
  }
  throw new Error('无法解析 AI 返回的内容：未找到有效的 JSON')
}

const TEXT_FALLBACK_KEYS = [
  'text',
  'note',
  'summary',
  'content',
  'result',
  'rewritten',
  'translation',
  'translated',
  'polished',
  'revised',
  'output',
  'value'
]

function plainText(raw: string): string {
  return raw
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((line) => !/^\s*```/.test(line))
    .join('\n')
    .replace(/```/g, '')
    .trim()
}

/**
 * Parse a text reply. Complex replies (`{ "text": "…" }`, `{ "note": "…" }`)
 * are read field-first, while a plain prose/fenced answer is the fallback.
 */
export function parseAiText(raw: string, field: string = 'text'): string {
  if (emptyRaw(raw)) throw new Error('AI 返回内容为空，请重试')
  const keys = [field, ...TEXT_FALLBACK_KEYS.filter((key) => key !== field)]
  const { found, sawJson } = searchJson(raw, (value) => {
    if (typeof value === 'string' && value.trim()) return value.trim()
    if (!isRecord(value)) return undefined
    for (const key of keys) {
      const text = pickString(value, [key])
      if (text) return text
    }
    return undefined
  })
  if (found) return found
  if (sawJson) {
    throw new Error('AI 返回的文本格式不正确：缺少可用的 "' + field + '" 文本字段')
  }
  const text = plainText(raw)
  if (text && !/^[\{\[]/.test(text)) return text
  if (text) throw new Error('AI 返回的文本格式不正确：不是有效的 JSON')
  throw new Error('无法解析 AI 返回的内容：未找到可用的文本')
}
