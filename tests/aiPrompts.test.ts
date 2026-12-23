import { describe, expect, it } from 'vitest'
import { topic, walk, type Topic } from '../src/model'
import {
  aiPresetList,
  aiPresets,
  buildAiPrompt,
  buildExplainPrompt,
  buildExpandPrompt,
  buildGenerateMapPrompt,
  buildRewritePrompt,
  buildSummarizePrompt,
  parseAiChildren,
  parseAiSummary,
  parseAiText,
  parseAiTopicTree,
  rewriteModeLabels,
  type AiAction,
  type AiPromptContext
} from '../src/utils/aiPrompts'
import {
  aiNodeContext,
  appendChildrenToTopic,
  findTopic,
  setTopicNote,
  setTopicSummary,
  setTopicText,
  subtreeOutline
} from '../src/utils/aiTree'

const treeSource = {
  text: 'AI 产品发布',
  note: 'root note',
  tag: 'ai',
  children: [
    {
      text: '市场调研',
      children: [{ text: '用户访谈' }, { text: '竞品分析', note: '对比' }]
    },
    { text: '产品设计', children: [{ text: '原型设计' }] }
  ]
}

const uidsOf = (node: Topic) => {
  const ids: string[] = []
  walk(node, (item) => ids.push(item.data.uid))
  return ids
}

describe('AI provider presets', () => {
  it('defines all six presets with the expected endpoints, models and key requirements', () => {
    expect(Object.keys(aiPresets)).toEqual(['deepseek', 'qwen', 'openai', 'kimi', 'ollama', 'custom'])
    expect(aiPresets.deepseek).toMatchObject({
      id: 'deepseek',
      label: 'DeepSeek',
      baseUrl: 'https://api.deepseek.com/v1',
      model: 'deepseek-chat',
      requiresKey: true
    })
    expect(aiPresets.qwen).toMatchObject({
      id: 'qwen',
      label: '通义千问',
      baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      model: 'qwen-plus',
      requiresKey: true
    })
    expect(aiPresets.openai).toMatchObject({
      id: 'openai',
      label: 'OpenAI',
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
      requiresKey: true
    })
    expect(aiPresets.kimi).toMatchObject({
      id: 'kimi',
      label: 'Kimi',
      baseUrl: 'https://api.moonshot.cn/v1',
      model: 'moonshot-v1-8k',
      requiresKey: true
    })
    expect(aiPresets.ollama).toMatchObject({
      id: 'ollama',
      label: '本地 Ollama',
      baseUrl: 'http://127.0.0.1:11434/v1',
      model: 'qwen2.5:7b',
      requiresKey: false
    })
    expect(aiPresets.custom).toMatchObject({
      id: 'custom',
      label: '自定义',
      baseUrl: '',
      model: '',
      requiresKey: false
    })
    expect(aiPresetList.map((preset) => preset.label)).toEqual([
      'DeepSeek',
      '通义千问',
      'OpenAI',
      'Kimi',
      '本地 Ollama',
      '自定义'
    ])
    expect(aiPresetList).toHaveLength(6)
  })
})

describe('AI prompt builders', () => {
  it('builds the generate_map prompt with source text and strict JSON instructions', () => {
    const prompt = buildGenerateMapPrompt('请整理一份 AI 产品发布计划')
    expect(prompt.system).toContain('12–25')
    expect(prompt.system).toContain('2–3')
    expect(prompt.system).toContain('"text"')
    expect(prompt.system).toContain('"children"')
    expect(prompt.system).toContain('只输出')
    expect(prompt.user).toContain('请整理一份 AI 产品发布计划')
    expect(() => buildGenerateMapPrompt('   ')).toThrow(/请输入主题/)
  })

  it('builds an expand prompt with ancestors, siblings and existing children', () => {
    const ctx: AiPromptContext = {
      topic: '市场调研',
      path: ['AI 产品发布', '市场调研'],
      siblings: ['产品设计', '发布推广'],
      children: ['用户访谈', '竞品分析']
    }
    const prompt = buildExpandPrompt(ctx)
    expect(prompt.system).toContain('4–6')
    expect(prompt.system).toContain('"children"')
    expect(prompt.system).toContain('不要重复')
    expect(prompt.user).toContain('市场调研')
    expect(prompt.user).toContain('AI 产品发布 → 市场调研')
    expect(prompt.user).toContain('产品设计、发布推广')
    expect(prompt.user).toContain('用户访谈、竞品分析')
    expect(() => buildExpandPrompt({ topic: '  ' })).toThrow(/请先选择一个主题/)
  })

  it('builds a summarize prompt with the branch outline and keyPoints contract', () => {
    const prompt = buildSummarizePrompt({
      topic: '市场调研',
      path: ['AI 产品发布', '市场调研'],
      outline: '- 市场调研\n  - 用户访谈\n  - 竞品分析'
    })
    expect(prompt.system).toContain('keyPoints')
    expect(prompt.system).toContain('"summary"')
    expect(prompt.system).toContain('3–5')
    expect(prompt.user).toContain('- 市场调研')
    expect(prompt.user).toContain('用户访谈')
    expect(prompt.user).toContain('AI 产品发布 → 市场调研')
    expect(() => buildSummarizePrompt({})).toThrow(/请先选择一个主题/)
  })

  it('builds an explain prompt with topic context and the note field', () => {
    const prompt = buildExplainPrompt({
      topic: '市场调研',
      path: ['AI 产品发布', '市场调研'],
      siblings: ['产品设计'],
      children: ['用户访谈'],
      note: '已有备注',
      context: '季度规划会议'
    })
    expect(prompt.system).toContain('"note"')
    expect(prompt.user).toContain('主题：市场调研')
    expect(prompt.user).toContain('已有备注：已有备注')
    expect(prompt.user).toContain('季度规划会议')
    expect(prompt.user).toContain('用户访谈')
    expect(() => buildExplainPrompt({})).toThrow(/请先选择一个主题/)
  })

  it('builds rewrite prompts for polish, concise and translate with a text field', () => {
    const base = { topic: '测试主题', path: ['根主题', '测试主题'] }
    const polish = buildRewritePrompt({ ...base, mode: 'polish' })
    const concise = buildRewritePrompt({ ...base, mode: 'concise' })
    const translate = buildRewritePrompt({ ...base, mode: 'translate' })
    for (const prompt of [polish, concise, translate]) {
      expect(prompt.system).toContain('"text"')
      expect(prompt.user).toContain('测试主题')
      expect(prompt.user).toContain('根主题 → 测试主题')
    }
    expect(polish.system).toContain('润色')
    expect(concise.system).toContain('精简')
    expect(translate.system).toContain('翻译')
    expect(polish.user).toContain(rewriteModeLabels.polish)
    // No mode defaults to polish.
    expect(buildRewritePrompt({ topic: 'x' }).system).toBe(polish.system)
    expect(() => buildRewritePrompt({})).toThrow(/请先选择一个主题/)
  })

  it('dispatches every AiAction to the matching prompt builder', () => {
    const ctx: AiPromptContext = {
      source: '季度复盘',
      topic: '市场调研',
      path: ['AI 产品发布', '市场调研'],
      siblings: ['产品设计'],
      children: ['用户访谈'],
      outline: '- 市场调研\n  - 用户访谈',
      mode: 'translate'
    }
    const expected: Record<AiAction, (ctx: AiPromptContext) => { system: string; user: string }> = {
      generate_map: () => buildGenerateMapPrompt(ctx.source!),
      expand_node: () => buildExpandPrompt(ctx),
      summarize_branch: () => buildSummarizePrompt(ctx),
      explain_note: () => buildExplainPrompt(ctx),
      rewrite_node: () => buildRewritePrompt(ctx)
    }
    for (const action of Object.keys(expected) as AiAction[]) {
      expect(buildAiPrompt(action, ctx)).toEqual(expected[action](ctx))
    }
    expect(() => buildAiPrompt('nope' as AiAction, ctx)).toThrow(/不支持/)
  })
})

describe('parseAiTopicTree', () => {
  it('parses raw JSON, mapping note/tag and nested children', () => {
    const tree = parseAiTopicTree(JSON.stringify(treeSource))
    expect(tree.data.text).toBe('AI 产品发布')
    expect(tree.data.note).toBe('root note')
    expect(tree.data.tag).toEqual(['ai'])
    expect(tree.children.map((child) => child.data.text)).toEqual(['市场调研', '产品设计'])
    expect(tree.children[0].children.map((child) => child.data.text)).toEqual(['用户访谈', '竞品分析'])
    expect(tree.children[0].children[1].data.note).toBe('对比')
    expect(tree.children[1].children[0].data.text).toBe('原型设计')
  })

  it('parses markdown-fenced JSON surrounded by prose', () => {
    const fenced = '好的，这是为你生成的思维导图：\n```json\n' + JSON.stringify(treeSource) + '\n```\n希望有帮助！'
    const tree = parseAiTopicTree(fenced)
    expect(tree.data.text).toBe('AI 产品发布')
    expect(tree.children).toHaveLength(2)
    const plainFence = '```\n' + JSON.stringify(treeSource) + '\n```'
    expect(parseAiTopicTree(plainFence).children[0].data.text).toBe('市场调研')
  })

  it('accepts array forests, wrapper objects, aliases and trailing commas', () => {
    const forest = parseAiTopicTree(
      JSON.stringify([
        { title: '一级 A', children: [{ name: '二级 A1' }] },
        { text: '一级 B' }
      ]),
      '我的主题'
    )
    expect(forest.data.text).toBe('我的主题')
    expect(forest.children.map((child) => child.data.text)).toEqual(['一级 A', '一级 B'])
    expect(forest.children[0].children[0].data.text).toBe('二级 A1')

    const wrapped = parseAiTopicTree(JSON.stringify({ root: { text: '包装根', children: [{ text: '子' }] } }))
    expect(wrapped.data.text).toBe('包装根')
    expect(wrapped.children[0].data.text).toBe('子')

    const loose = parseAiTopicTree('{"text":"根","children":[{"text":"A",},],}')
    expect(loose.children.map((child) => child.data.text)).toEqual(['A'])
  })

  it('generates brand-new unique uids and ignores any uid provided by the model', () => {
    const withIds = {
      text: '根',
      uid: 'model-root',
      children: [
        { text: 'A', uid: 'model-a', children: [{ text: 'A1', uid: 'model-a1' }] },
        { text: 'B', uid: 'model-b' }
      ]
    }
    const tree = parseAiTopicTree(JSON.stringify(withIds))
    const ids = uidsOf(tree)
    expect(ids).toHaveLength(4)
    expect(new Set(ids).size).toBe(4)
    for (const id of ids) {
      expect(id).not.toBe('model-root')
      expect(['model-a', 'model-a1', 'model-b']).not.toContain(id)
      expect(id).toMatch(/^[a-f0-9]{32}$/)
    }
    const again = parseAiTopicTree(JSON.stringify(withIds))
    expect(uidsOf(again).some((id) => ids.includes(id))).toBe(false)
  })

  it('throws clear Chinese errors for malformed or non-tree input', () => {
    expect(() => parseAiTopicTree('')).toThrow(/为空/)
    expect(() => parseAiTopicTree('   ')).toThrow(/为空/)
    expect(() => parseAiTopicTree('这不是 JSON，只是一段说明')).toThrow(/无法解析/)
    expect(() => parseAiTopicTree('{"text":')).toThrow(/无法解析/)
    expect(() => parseAiTopicTree('{"foo":"bar"}')).toThrow(/格式不正确/)
    expect(() => parseAiTopicTree('{"text":"","children":[]}')).toThrow(/格式不正确/)
    expect(() => parseAiTopicTree('{"children":[{"note":"no text"}]}')).toThrow(/格式不正确/)
    expect(() => parseAiTopicTree('[]')).toThrow(/格式不正确/)
  })
})

describe('parseAiChildren', () => {
  it('parses raw JSON children including nested grandchildren', () => {
    const nodes = parseAiChildren(
      JSON.stringify({
        children: [
          { text: '新子主题一' },
          { text: '新子主题二', note: '补充说明', children: [{ text: '下级要点' }] }
        ]
      })
    )
    expect(nodes.map((node) => node.data.text)).toEqual(['新子主题一', '新子主题二'])
    expect(nodes[1].data.note).toBe('补充说明')
    expect(nodes[1].children[0].data.text).toBe('下级要点')
  })

  it('parses fenced JSON, prose and bare arrays, and assigns fresh unique uids', () => {
    const payload = [{ text: '甲', uid: 'fixed' }, { text: '乙' }, { text: '丙' }]
    const fenced = '以下是新子节点：\n```json\n' + JSON.stringify(payload) + '\n```\n完成。'
    const nodes = parseAiChildren(fenced)
    expect(nodes.map((node) => node.data.text)).toEqual(['甲', '乙', '丙'])
    const ids = nodes.map((node) => node.data.uid)
    expect(new Set(ids).size).toBe(3)
    expect(ids).not.toContain('fixed')
    const again = parseAiChildren(JSON.stringify({ children: payload }))
    expect(again.map((node) => node.data.uid).some((id) => ids.includes(id))).toBe(false)
  })

  it('throws clear Chinese errors for empty, prose or wrongly shaped replies', () => {
    expect(() => parseAiChildren('')).toThrow(/为空/)
    expect(() => parseAiChildren('没有 JSON')).toThrow(/无法解析/)
    expect(() => parseAiChildren('{"children":[]}')).toThrow(/格式不正确/)
    expect(() => parseAiChildren('{"foo":"bar"}')).toThrow(/格式不正确/)
    expect(() => parseAiChildren('{"children":[{"note":"no text"}]}')).toThrow(/格式不正确/)
    expect(() => parseAiChildren('{"children":')).toThrow(/无法解析/)
  })
})

describe('parseAiSummary', () => {
  const valid = {
    summary: '市场调研聚焦用户需求与竞争格局。',
    keyPoints: ['梳理用户痛点', '对比核心竞品', '汇总产品机会']
  }

  it('parses raw JSON and markdown-fenced JSON summaries', () => {
    expect(parseAiSummary(JSON.stringify(valid))).toEqual(valid)
    const fenced = '概要如下：\n```json\n' + JSON.stringify(valid) + '\n```'
    expect(parseAiSummary(fenced)).toEqual(valid)
    const alias = parseAiSummary(
      JSON.stringify({ summary: '概要', key_points: '一\n二；三', extra: 'ignored' })
    )
    expect(alias.summary).toBe('概要')
    expect(alias.keyPoints).toEqual(['一', '二；三'])
    expect(parseAiSummary(JSON.stringify('一句概要好文本'))).toEqual({
      summary: '一句概要好文本',
      keyPoints: []
    })
  })

  it('throws clear Chinese errors when the summary is missing or unparseable', () => {
    expect(() => parseAiSummary('')).toThrow(/为空/)
    expect(() => parseAiSummary('只有一段普通文字')).toThrow(/无法解析/)
    expect(() => parseAiSummary('{"keyPoints":["a"]}')).toThrow(/格式不正确/)
    expect(() => parseAiSummary('{"foo":"bar"}')).toThrow(/格式不正确/)
    expect(() => parseAiSummary('{"summary":')).toThrow(/无法解析/)
  })
})

describe('parseAiText', () => {
  it('reads the requested field from raw or fenced JSON', () => {
    expect(parseAiText('{"text":"精简后的标题"}')).toBe('精简后的标题')
    expect(parseAiText('```json\n{"text":"Fenced title"}\n```')).toBe('Fenced title')
    expect(parseAiText('说明\n{"note":"这是一段备注解释"}\n', 'note')).toBe('这是一段备注解释')
    expect(parseAiText(JSON.stringify({ translated: 'Translated' }), 'text')).toBe('Translated')
    expect(parseAiText('"直接返回的字符串"')).toBe('直接返回的字符串')
  })

  it('falls back to trimmed plain text (including fenced plain text) when there is no JSON', () => {
    expect(parseAiText('  润色后的主题文字  ')).toBe('润色后的主题文字')
    expect(parseAiText('```text\n译文内容\n```')).toBe('译文内容')
    expect(parseAiText('```\n译文内容\n```')).toBe('译文内容')
  })

  it('throws clear Chinese errors for empty replies and malformed JSON without the field', () => {
    expect(() => parseAiText('')).toThrow(/为空/)
    expect(() => parseAiText('{"foo":"bar"}')).toThrow(/格式不正确/)
    expect(() => parseAiText('{"text":')).toThrow(/格式不正确/)
    expect(() => parseAiText('[1,2,3]')).toThrow(/格式不正确/)
    expect(() => parseAiText('```json\n{"foo":"bar"}\n```')).toThrow(/格式不正确/)
  })
})

describe('AI tree helpers', () => {
  function sampleTree(): Topic {
    return topic('根主题', [
      topic('市场调研', [topic('用户访谈'), topic('竞品分析')]),
      topic('产品设计', [topic('原型设计')]),
      topic('发布推广')
    ])
  }

  it('collects the selected topic context: path, siblings, children and outline', () => {
    const root = sampleTree()
    const id = root.children[0].data.uid
    const ctx = aiNodeContext(root, id)!
    expect(ctx.topic).toBe('市场调研')
    expect(ctx.path).toEqual(['根主题', '市场调研'])
    expect(ctx.siblings).toEqual(['产品设计', '发布推广'])
    expect(ctx.children).toEqual(['用户访谈', '竞品分析'])
    expect(ctx.outline).toContain('- 市场调研')
    expect(ctx.outline).toContain('  - 用户访谈')
    expect(ctx.outline).not.toContain('    - ')
    expect(subtreeOutline(root)).toContain('- 根主题')
    expect(aiNodeContext(root, 'missing')).toBeUndefined()
  })

  it('appends AI children under the selected topic without mutating the original tree', () => {
    const root = sampleTree()
    const id = root.children[0].data.uid
    const before = root.children[0].children.length
    const fresh = [topic('新主题一'), topic('新主题二', [topic('下级')])]
    const next = appendChildrenToTopic(root, id, fresh)
    expect(root.children[0].children).toHaveLength(before) // original untouched
    const target = findTopic(next, id)!
    expect(target.children.map((child) => child.data.text)).toEqual([
      '用户访谈',
      '竞品分析',
      '新主题一',
      '新主题二'
    ])
    expect(target.children[3].children[0].data.text).toBe('下级')
    expect(target.data.uid).toBe(id)
    expect(() => appendChildrenToTopic(root, 'missing', fresh)).toThrow(/未找到所选主题/)
    expect(() => appendChildrenToTopic(root, id, [])).toThrow(/没有可添加的子节点/)
  })

  it('updates generalization on a branch and writes a root summary to the note', () => {
    const root = sampleTree()
    const branch = root.children[0]
    const first = setTopicSummary(root, branch.data.uid, {
      summary: '市场调研聚焦需求。',
      keyPoints: ['梳理痛点', '对比竞品']
    })
    const updated = findTopic(first, branch.data.uid)!
    const summary = (updated.data.generalization as { uid: string; text: string }[])[0]
    expect(summary.text).toContain('市场调研聚焦需求。')
    expect(summary.text).toContain('· 梳理痛点')
    expect(summary.text).toContain('· 对比竞品')
    expect(summary.uid).toBeTruthy()
    expect(root.children[0].data.generalization).toBeUndefined()

    // Updating keeps the existing summary uid and range.
    const second = setTopicSummary(first, branch.data.uid, { summary: '新的概要', keyPoints: [] })
    const secondSummary = (
      findTopic(second, branch.data.uid)!.data.generalization as { uid: string; text: string }[]
    )[0]
    expect(secondSummary.uid).toBe(summary.uid)
    expect(secondSummary.text).toBe('新的概要')

    const rootSummary = setTopicSummary(root, root.data.uid, {
      summary: '根摘要',
      keyPoints: ['要点一']
    })
    expect(rootSummary.data.note).toContain('根摘要')
    expect(rootSummary.data.note).toContain('要点一')
    expect(rootSummary.data.generalization).toBeUndefined()
    expect(root.data.note).toBeUndefined()
    expect(() => setTopicSummary(root, 'missing', 'x')).toThrow(/未找到所选主题/)
  })

  it('sets a note or the node text in a cloned tree', () => {
    const root = sampleTree()
    const id = root.children[1].data.uid
    const noted = setTopicNote(root, id, '  这是备注  ')
    expect(findTopic(noted, id)!.data.note).toBe('这是备注')
    expect(findTopic(root, id)!.data.note).toBeUndefined()
    const renamed = setTopicText(root, id, '  产品体验设计  ')
    expect(findTopic(renamed, id)!.data.text).toBe('产品体验设计')
    expect(findTopic(root, id)!.data.text).toBe('产品设计')
    expect(findTopic(renamed, id)!.data.uid).toBe(id)
    expect(() => setTopicNote(root, id, ' ')).toThrow(/不能为空/)
    expect(() => setTopicText(root, id, '')).toThrow(/不能为空/)
    expect(() => setTopicText(root, 'missing', 'x')).toThrow(/未找到所选主题/)
  })
})
