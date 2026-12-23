import { describe, expect, it } from 'vitest'
import {
  layouts,
  themes,
  topic,
  newSheet,
  uid,
  walk,
  type Layout,
  type SheetData,
  type Theme,
  type Topic
} from '../src/model'
import {
  builtInCategories,
  countTemplateNodes,
  filterTemplates,
  instantiateTemplate,
  templateCategories,
  templates,
  type BuiltInCategory,
  type Template
} from '../src/utils/templates'
import {
  CUSTOM_TEMPLATE_LIMIT,
  CUSTOM_TEMPLATES_MAX_BYTES,
  addCustomTemplate,
  createCustomTemplate,
  deleteCustomTemplate,
  parseCustomTemplate,
  parseCustomTemplates,
  serializeCustomTemplates,
  writeCustomTemplates,
  type CustomTemplate
} from '../src/utils/customTemplates'

const catalogue: {
  name: string
  category: BuiltInCategory
  layout: Layout
  theme: Theme
}[] = [
  { name: 'OKR 目标与关键结果', category: '工作商务', layout: 'logicalStructure', theme: 'blue' },
  { name: '产品路线图', category: '工作商务', layout: 'timeline', theme: 'classic' },
  { name: '项目计划与 WBS 拆解', category: '工作商务', layout: 'catalogOrganization', theme: 'blue' },
  { name: '会议纪要与行动项', category: '工作商务', layout: 'logicalStructure', theme: 'light' },
  { name: '企业组织架构图', category: '工作商务', layout: 'organizationStructure', theme: 'blue' },
  { name: 'SWOT 战略分析', category: '分析决策', layout: 'mindMap', theme: 'classic' },
  { name: '鱼骨图根因分析', category: '分析决策', layout: 'fishbone', theme: 'orange' },
  { name: '5-Why 追问分析法', category: '分析决策', layout: 'logicalStructure', theme: 'orange' },
  { name: '商业模式画布', category: '分析决策', layout: 'mindMap', theme: 'dark' },
  { name: '康奈尔笔记法', category: '学习知识', layout: 'logicalStructure', theme: 'green' },
  { name: '读书笔记与拆解', category: '学习知识', layout: 'mindMap', theme: 'green' },
  { name: '学术论文大纲', category: '学习知识', layout: 'catalogOrganization', theme: 'light' },
  { name: '学科知识树', category: '学习知识', layout: 'mindMap', theme: 'blue' },
  { name: '年度目标与复盘', category: '个人生活', layout: 'mindMap', theme: 'orange' },
  { name: '高效周计划 (Model Week)', category: '个人生活', layout: 'timeline', theme: 'green' },
  { name: '旅行行程攻略', category: '个人生活', layout: 'mindMap', theme: 'classic' },
  { name: '头脑风暴与创意发散', category: '创意与 AI', layout: 'mindMap', theme: 'classic' },
  { name: 'AI 提示词与工作流', category: '创意与 AI', layout: 'logicalStructure', theme: 'dark' }
]

function texts(root: Topic): string[] {
  const all: string[] = []
  walk(root, (node) => all.push(node.data.text))
  return all
}

function uidsOf(root: Topic): string[] {
  const list: string[] = []
  walk(root, (node) => {
    list.push(node.data.uid)
    for (const summary of [node.data.generalization ?? []].flat()) list.push(summary.uid ?? '')
  })
  return list
}

function sheetUids(sheet: SheetData): string[] {
  return [sheet.id, ...uidsOf(sheet.root), ...(sheet.floatingTopics ?? []).map((item) => item.uid)]
}

function customSheet(): SheetData {
  const sheet = newSheet(1)
  sheet.id = 'sheet-original'
  sheet.title = '我的项目复盘'
  sheet.layout = 'timeline'
  sheet.theme = 'orange'
  sheet.root = topic('项目复盘', [
    topic('做对了什么', [topic('需求访谈')]),
    topic('可以更好', [topic('提前冻结范围')])
  ])
  sheet.root.data.icon = ['star_yellow']
  sheet.root.data.tag = ['复盘']
  sheet.root.children[0].data.note = '把结论写下来'
  sheet.root.children[0].data.generalization = [{ uid: 'summary-1', text: '继续保持', range: null }]
  sheet.root.children[0].data.audio = {
    name: 'voice.wav',
    mime: 'audio/wav',
    dataBase64: 'UklGRg=='
  }
  sheet.root.children[0].data.attachments = [
    { id: 'att-1', name: 'brief.pdf', mime: 'application/pdf', size: 4, dataBase64: 'JVBERg==' }
  ]
  sheet.floatingTopics = [
    { uid: 'float-1', text: '自由主题示例', x: 20, y: 30, fillColor: '#fff3c4', color: '#7a5200' }
  ]
  return sheet
}

describe('built-in template catalog', () => {
  it('ships exactly 18 unique templates matching the 5 categories, layouts and themes', () => {
    expect(templates).toHaveLength(18)
    expect(new Set(templates.map((item) => item.id)).size).toBe(18)
    expect(new Set(templates.map((item) => item.name)).size).toBe(18)
    expect(templateCategories).toEqual([
      '全部',
      '工作商务',
      '分析决策',
      '学习知识',
      '个人生活',
      '创意与 AI',
      '我的模板'
    ])
    expect(builtInCategories).toEqual(['工作商务', '分析决策', '学习知识', '个人生活', '创意与 AI'])

    const counts: Record<string, number> = {}
    for (const item of templates) counts[item.category] = (counts[item.category] ?? 0) + 1
    expect(counts).toEqual({ 工作商务: 5, 分析决策: 4, 学习知识: 4, 个人生活: 3, '创意与 AI': 2 })

    for (const expected of catalogue) {
      const template = templates.find((item) => item.name === expected.name)
      expect(template, expected.name).toBeTruthy()
      expect(template!.category, expected.name).toBe(expected.category)
      expect(template!.layout, expected.name).toBe(expected.layout)
      expect(template!.theme, expected.name).toBe(expected.theme)
      expect(Object.hasOwn(layouts, template!.layout)).toBe(true)
      expect(Object.hasOwn(themes, template!.theme)).toBe(true)
    }
  })

  it('every template is a valid, rich tree with 10–25 nodes, icons, tags, notes and summaries', () => {
    const allowedLayouts: Layout[] = [
      'mindMap',
      'logicalStructure',
      'organizationStructure',
      'catalogOrganization',
      'fishbone',
      'timeline'
    ]
    for (const template of templates) {
      expect(allowedLayouts, template.name).toContain(template.layout)
      expect(template.description.length, template.name).toBeGreaterThan(10)
      expect(template.tags.length, template.name).toBeGreaterThan(0)
      expect(template.id.length, template.name).toBeGreaterThan(0)

      const count = countTemplateNodes(template.root)
      expect(count, template.name).toBeGreaterThanOrEqual(10)
      expect(count, template.name).toBeLessThanOrEqual(25)

      const seen = new Set<string>()
      let icons = 0
      let tags = 0
      let notes = 0
      let summaries = 0
      const stack: Topic[] = [template.root]
      while (stack.length) {
        const node = stack.pop()!
        expect(typeof node.data.uid).toBe('string')
        expect(node.data.uid.length).toBeGreaterThan(0)
        expect(seen.has(node.data.uid), template.name + ' duplicate ' + node.data.uid).toBe(false)
        seen.add(node.data.uid)
        expect(node.data.text.trim().length, template.name).toBeGreaterThan(0)
        expect(Array.isArray(node.children)).toBe(true)
        if (node.data.icon?.length) {
          icons += 1
          expect(node.data.icon.every((name) => typeof name === 'string')).toBe(true)
        }
        if (node.data.tag?.length) tags += 1
        if (node.data.note) notes += 1
        for (const summary of [node.data.generalization ?? []].flat()) {
          summaries += 1
          expect(summary.text.trim().length).toBeGreaterThan(0)
          expect(typeof summary.uid).toBe('string')
          expect(seen.has(summary.uid!), template.name + ' duplicate summary ' + summary.uid).toBe(false)
          seen.add(summary.uid!)
        }
        stack.push(...node.children)
      }
      expect(icons, template.name + ' icons').toBeGreaterThan(0)
      expect(tags, template.name + ' tags').toBeGreaterThan(0)
      expect(notes, template.name + ' notes').toBeGreaterThan(0)
      expect(summaries, template.name + ' summaries').toBeGreaterThan(0)

      for (const floating of template.floatingTopics ?? []) {
        expect(seen.has(floating.uid), template.name + ' floating duplicate').toBe(false)
        seen.add(floating.uid)
        expect(Number.isFinite(floating.x)).toBe(true)
        expect(Number.isFinite(floating.y)).toBe(true)
        expect(floating.text.length).toBeGreaterThan(0)
      }
    }
  })

  it('carries the required guiding branches for the popular templates', () => {
    const byName = (name: string) => templates.find((item) => item.name === name)!
    const branches = (name: string) => byName(name).root.children.map((child) => child.data.text)

    const okr = byName('OKR 目标与关键结果')
    expect(branches('OKR 目标与关键结果').join(' ')).toMatch(/O1.*O2.*O3/s)
    expect(texts(okr.root).some((text) => /KR/.test(text))).toBe(true)
    expect(branches('OKR 目标与关键结果').some((text) => text.includes('复盘'))).toBe(true)

    expect(branches('产品路线图').map((text) => text.slice(0, 2))).toEqual(['Q1', 'Q2', 'Q3', 'Q4'])
    expect(branches('产品路线图').join(' ')).toMatch(/需求探索.*核心研发.*灰度发布.*增长迭代/s)

    const wbs = branches('项目计划与 WBS 拆解').join(' ')
    expect(wbs).toMatch(/立项启动.*需求设计.*研发测试.*上线交付.*风险管控/s)

    const meeting = branches('会议纪要与行动项').join(' ')
    expect(meeting).toMatch(/会议背景.*核心议题.*达成决议.*行动项/s)
    expect(texts(byName('会议纪要与行动项').root).some((text) => text.includes('负责人'))).toBe(true)
    expect(texts(byName('会议纪要与行动项').root).some((text) => text.includes('截止'))).toBe(true)

    expect(branches('企业组织架构图').join(' ')).toMatch(/产品研发部.*市场增长部.*运营支持部.*职能中心/s)
    expect(byName('企业组织架构图').root.data.text).toContain('CEO')

    const swot = branches('SWOT 战略分析').join(' ')
    expect(swot).toMatch(/Strengths.*Weaknesses.*Opportunities.*Threats/s)
    const swotNotes: string[] = []
    walk(byName('SWOT 战略分析').root, (node) => {
      if (node.data.note) swotNotes.push(node.data.note)
    })
    expect(swotNotes.filter((note) => note.includes('引导问题')).length).toBeGreaterThanOrEqual(4)
    expect(swot).toContain('策略')

    const fishbone = byName('鱼骨图根因分析')
    expect(fishbone.root.children.map((child) => child.data.text)).toEqual([
      '人员',
      '流程',
      '工具',
      '材料',
      '环境',
      '测量'
    ])
    expect(fishbone.root.children.every((child) => child.children.length >= 2)).toBe(true)

    const why = texts(byName('5-Why 追问分析法').root)
    expect(why.filter((text) => /追问 [1-5] · 为什么/.test(text))).toHaveLength(5)
    expect(why.join(' ')).toMatch(/问题现象.*根因定位.*纠正与预防措施/s)

    const canvas = branches('商业模式画布').join(' ')
    expect(canvas).toMatch(/价值主张.*客户细分.*渠道通路.*客户关系.*核心资源.*关键业务.*合作伙伴.*成本.*收入/s)

    const cornell = branches('康奈尔笔记法').join(' ')
    expect(cornell).toMatch(/线索.*主笔记.*总结.*复习/s)

    expect(branches('读书笔记与拆解').join(' ')).toMatch(/书籍信息.*核心观点.*金句.*延伸思考.*实践/s)
    expect(branches('学术论文大纲').join(' ')).toMatch(/选题与摘要.*文献综述.*研究方法.*实验结果.*讨论与结论/s)

    const knowledge = byName('学科知识树')
    expect(branches('学科知识树').join(' ')).toMatch(/基础概念.*公式定理.*典型题型.*易错复盘/s)
    const formulas: string[] = []
    walk(knowledge.root, (node) => {
      if (node.data.formula) formulas.push(node.data.formula)
    })
    expect(formulas).toContain('E = mc^2')

    expect(branches('年度目标与复盘').join(' ')).toMatch(
      /事业成长.*财务规划.*健康运动.*学习输入.*家庭人际.*年度复盘/s
    )
    const week = branches('高效周计划 (Model Week)')
    expect(week.join(' ')).toMatch(/本周三大要事/)
    for (const day of ['周一', '周二', '周三', '周四', '周五', '周六', '周日'])
      expect(week.some((text) => text.startsWith(day)), day).toBe(true)
    expect(week.join(' ')).toMatch(/习惯打卡.*复盘/s)

    expect(branches('旅行行程攻略').join(' ')).toMatch(/行前清单.*交通住宿.*每日路线.*美食打卡.*预算与应急/s)
    expect(branches('头脑风暴与创意发散').join(' ')).toMatch(/核心命题.*用户痛点.*大胆假设.*可行方案.*落地筛选/s)
    expect(byName('头脑风暴与创意发散').floatingTopics).toHaveLength(2)
    expect(branches('AI 提示词与工作流').join(' ')).toMatch(
      /角色定义.*任务目标.*上下文模板.*输出规范.*评估迭代.*工具链/s
    )
  })
})

describe('instantiateTemplate', () => {
  it('returns an independent sheet with brand-new unique UIDs on every call', () => {
    for (const template of templates) {
      const before = JSON.stringify(template)
      const first = instantiateTemplate(template)
      const second = instantiateTemplate(template)
      expect(JSON.stringify(template), template.name + ' must not be mutated').toBe(before)
      expect(first.title).toBe(template.name)
      expect(first.layout).toBe(template.layout)
      expect(first.theme).toBe(template.theme)
      expect(first.id).not.toBe(second.id)
      expect(first.root).not.toBe(template.root)
      expect(first.root.data.uid).not.toBe(template.root.data.uid)

      const sourceIds = new Set([
        ...uidsOf(template.root),
        ...(template.floatingTopics ?? []).map((item) => item.uid)
      ])
      const firstIds = sheetUids(first)
      const secondIds = sheetUids(second)
      expect(new Set(firstIds).size, template.name + ' fresh ids unique').toBe(firstIds.length)
      expect(new Set(secondIds).size, template.name + ' fresh ids unique').toBe(secondIds.length)
      for (const id of firstIds) expect(sourceIds.has(id), template.name + ' shared ' + id).toBe(false)
      for (const id of secondIds) expect(sourceIds.has(id), template.name + ' shared ' + id).toBe(false)
      const both = new Set(firstIds)
      for (const id of secondIds) expect(both.has(id), template.name + ' reused across calls').toBe(false)

      // Structure and content survive cloning untouched (only ids change).
      const strip = (node: Topic): unknown => ({
        text: node.data.text,
        children: node.children.map(strip)
      })
      expect(strip(first.root)).toEqual(strip(template.root))
      expect(first.root.children.length).toBe(template.root.children.length)
      expect(countTemplateNodes(first.root)).toBe(countTemplateNodes(template.root))

      const summaryCount = (sheet: SheetData) =>
        sheetUids(sheet).length - 1 - countTemplateNodes(sheet.root) - (sheet.floatingTopics?.length ?? 0)
      expect(summaryCount(first)).toBe(summaryCount(template as unknown as SheetData))
    }
  })

  it('gives summaries and floating topics fresh UIDs and deep copies', () => {
    const brainstorm = templates.find((item) => item.name === '头脑风暴与创意发散')!
    const sheet = instantiateTemplate(brainstorm)
    expect(sheet.floatingTopics).toHaveLength(2)
    expect(sheet.floatingTopics!.map((item) => item.uid)).not.toEqual(
      brainstorm.floatingTopics!.map((item) => item.uid)
    )
    sheet.floatingTopics![0].text = 'changed'
    expect(brainstorm.floatingTopics![0].text).not.toBe('changed')

    // Every summary uid differs from the source and from other generated ids.
    const sourceSummaryIds = new Set<string>()
    walk(brainstorm.root, (node) => {
      for (const summary of [node.data.generalization ?? []].flat()) sourceSummaryIds.add(summary.uid!)
    })
    expect(sourceSummaryIds.size).toBeGreaterThan(0)
    const generated = new Set(sheetUids(sheet))
    for (const id of sourceSummaryIds) expect(generated.has(id)).toBe(false)
  })
})

describe('filterTemplates', () => {
  it('filters by category and counts every built-in template once', () => {
    expect(filterTemplates(templates, '全部', '')).toHaveLength(18)
    const work = filterTemplates(templates, '工作商务', '')
    expect(work).toHaveLength(5)
    expect(work.every((item) => item.category === '工作商务')).toBe(true)
    expect(filterTemplates(templates, '分析决策', '').map((item) => item.name)).toContain('鱼骨图根因分析')
    expect(filterTemplates(templates, '学习知识', '')).toHaveLength(4)
    expect(filterTemplates(templates, '个人生活', '')).toHaveLength(3)
    expect(filterTemplates(templates, '创意与 AI', '')).toHaveLength(2)
    expect(filterTemplates(templates, '我的模板', '')).toHaveLength(0)
    expect(filterTemplates(templates, '全部', '')).not.toBe(templates)
  })

  it('searches Chinese and English keywords case-insensitively', () => {
    const names = (category: Parameters<typeof filterTemplates>[1], query: string) =>
      filterTemplates(templates, category, query).map((item) => item.name)

    expect(names('全部', 'SWOT')).toEqual(['SWOT 战略分析'])
    expect(names('全部', 'swot')).toEqual(['SWOT 战略分析'])
    expect(names('全部', 'OKR')).toContain('OKR 目标与关键结果')
    expect(names('全部', '鱼骨')).toEqual(['鱼骨图根因分析'])
    expect(names('全部', '鱼骨图')).toEqual(['鱼骨图根因分析'])
    expect(names('全部', '康奈尔')).toEqual(['康奈尔笔记法'])
    expect(names('全部', 'cornell')).toEqual(['康奈尔笔记法'])
    expect(names('全部', '读书笔记')).toEqual(['读书笔记与拆解'])
    expect(names('全部', 'roadmap')).toEqual(['产品路线图'])
    expect(names('全部', 'brainstorm')).toEqual(['头脑风暴与创意发散'])
    expect(names('全部', '光电效应')).toEqual(['学科知识树'])
    expect(names('全部', '  鱼骨  ')).toEqual(['鱼骨图根因分析'])
    expect(names('全部', 'SWOT 战略')).toEqual(['SWOT 战略分析'])
    expect(names('学习知识', 'SWOT')).toEqual([])
    expect(names('全部', '不存在的关键词')).toEqual([])
  })

  it('also filters custom templates tagged as 我的模板', () => {
    const sheet = customSheet()
    const mine = createCustomTemplate(sheet, '我的复盘模板')
    const mixed = [...templates, mine]
    expect(filterTemplates(mixed, '我的模板', '')).toEqual([mine])
    expect(filterTemplates(mixed, '我的模板', '复盘')).toEqual([mine])
    expect(filterTemplates(mixed, '我的模板', 'SWOT')).toEqual([])
    expect(filterTemplates(mixed, '全部', '复盘').map((item) => item.id)).toContain(mine.id)
    expect(filterTemplates(mixed, '工作商务', '复盘').some((item) => item.id === mine.id)).toBe(false)
  })
})

describe('custom templates', () => {
  it('creates a clone from the current sheet and strips audio / attachments', () => {
    const sheet = customSheet()
    const before = JSON.stringify(sheet)
    const template = createCustomTemplate(sheet, '  我的复盘模板  ', '  每季度复盘一次  ')
    expect(template.name).toBe('我的复盘模板')
    expect(template.description).toBe('每季度复盘一次')
    expect(template.category).toBe('我的模板')
    expect(template.layout).toBe('timeline')
    expect(template.theme).toBe('orange')
    expect(template.id).toMatch(/^custom-/)
    expect(template.tags).toContain('自定义')
    expect(template.tags).toContain(layouts.timeline)
    expect(template.createdAt).toBeGreaterThan(0)
    expect(template.root).not.toBe(sheet.root)
    expect(template.root.data.uid).toBe(sheet.root.data.uid)
    expect(JSON.stringify(template)).not.toContain('dataBase64')
    expect(JSON.stringify(template)).not.toContain('voice.wav')
    expect(JSON.stringify(template)).not.toContain('brief.pdf')
    expect(template.root.children[0].data.note).toBe('把结论写下来')
    expect(template.root.data.icon).toEqual(['star_yellow'])
    expect(template.root.children[0].data.generalization).toHaveLength(1)
    expect(template.floatingTopics).toHaveLength(1)
    expect(template.floatingTopics![0].text).toBe('自由主题示例')
    // The live sheet keeps its media untouched.
    expect(JSON.stringify(sheet)).toBe(before)
    expect(sheet.root.children[0].data.audio?.name).toBe('voice.wav')
    expect(sheet.root.children[0].data.attachments).toHaveLength(1)
  })

  it('rejects empty names and oversized sheets with friendly errors', () => {
    const sheet = customSheet()
    expect(() => createCustomTemplate(sheet, '   ', 'x')).toThrow(/请填写模板名称/)
    const huge = newSheet(1)
    huge.root = topic('x'.repeat(CUSTOM_TEMPLATES_MAX_BYTES))
    expect(() => createCustomTemplate(huge, '太大')).toThrow(/过大/)
  })

  it('round-trips through serializeCustomTemplates / parseCustomTemplates', () => {
    const mine = createCustomTemplate(customSheet(), '我的复盘模板', '季度复盘')
    const json = serializeCustomTemplates([mine])
    expect(parseCustomTemplates(json)).toEqual([mine])
    // A raw array from an older build parses as well.
    expect(parseCustomTemplates(JSON.stringify([mine]))).toEqual([mine])
    // Unknown top-level documents / garbage are rejected, not thrown on.
    expect(parseCustomTemplates(null)).toEqual([])
    expect(parseCustomTemplates('')).toEqual([])
    expect(parseCustomTemplates('not json')).toEqual([])
    expect(parseCustomTemplates('{"hello":1}')).toEqual([])
  })

  it('drops malformed entries and oversized or unknown fields on load', () => {
    const valid = createCustomTemplate(customSheet(), '合法模板', '保留')
    const raw = JSON.parse(JSON.stringify(valid)) as Record<string, unknown>
    const badName = { ...raw, id: 'bad-name', name: '   ' }
    const badLayout = { ...raw, id: 'bad-layout', layout: 'danceFloor' }
    const badTheme = { ...raw, id: 'bad-theme', theme: 'neon' }
    const badTree = { ...raw, id: 'bad-tree', root: { data: { uid: 'a', text: 'x' }, children: [{ nope: true }] } }
    const summaryWithBadEntry = {
      ...raw,
      id: 'summary-with-bad-entry',
      root: {
        data: { uid: 'a', text: 'x', generalization: [{ text: 7 }] },
        children: []
      }
    }
    const duplicate = { ...raw, name: '重复 ID' }
    const list = [
      raw,
      badName,
      badLayout,
      badTheme,
      badTree,
      summaryWithBadEntry,
      duplicate,
      { ...raw, id: 'with-media', root: JSON.parse(JSON.stringify(raw.root)) }
    ]
    // Even if a stored payload contains media, reading it strips binary data.
    walk((list[list.length - 1] as { root: Topic }).root, (node) => {
      node.data.audio = { name: 'v.wav', mime: 'audio/wav', dataBase64: 'AAAA' }
      node.data.attachments = [{ id: 'x', name: 'a.bin', mime: 'x', size: 1, dataBase64: 'AAAA' }]
    })
    const parsed = parseCustomTemplates(JSON.stringify({ version: 1, templates: list }))
    // A bad summary entry is dropped while the otherwise valid tree survives.
    expect(parsed.map((item) => item.id)).toEqual([valid.id, 'summary-with-bad-entry', 'with-media'])
    expect(parsed[0].name).toBe('合法模板')
    expect(parsed[1].root.data.generalization).toBeUndefined()
    expect(JSON.stringify(parsed)).not.toContain('dataBase64')
    expect(parsed.every((item) => item.category === '我的模板')).toBe(true)
    // Unknown prototype-polluting keys never survive sanitisation.
    const polluted = JSON.parse(
      '{"id":"p","name":"污染","layout":"mindMap","theme":"classic","root":{"data":{"uid":"u","text":"t","__proto__":{"polluted":true}},"children":[]}}'
    )
    const clean = parseCustomTemplate(polluted)
    expect(clean).toBeTruthy()
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    expect((clean!.root.data as unknown as Record<string, unknown>).polluted).toBeUndefined()
  })

  it('adds, replaces and deletes immutably and enforces the 50-template cap', () => {
    const first = createCustomTemplate(customSheet(), '模板 A')
    const second = createCustomTemplate(customSheet(), '模板 B')
    const one = addCustomTemplate([], first)
    expect(one.map((item) => item.id)).toEqual([first.id])
    const two = addCustomTemplate(one, second)
    expect(two.map((item) => item.id)).toEqual([second.id, first.id])
    expect(one).toHaveLength(1) // add never mutates the previous list

    const replaced = addCustomTemplate(two, { ...first, name: '模板 A 改' })
    expect(replaced).toHaveLength(2)
    expect(replaced.find((item) => item.id === first.id)?.name).toBe('模板 A 改')
    expect(deleteCustomTemplate(two, first.id).map((item) => item.id)).toEqual([second.id])
    expect(two).toHaveLength(2)
    expect(deleteCustomTemplate(two, 'missing')).toHaveLength(2)

    const full: CustomTemplate[] = Array.from({ length: CUSTOM_TEMPLATE_LIMIT }, (_, index) => ({
      ...first,
      id: 'custom-' + index,
      name: '模板 ' + index
    }))
    expect(() => addCustomTemplate(full, { ...first, id: 'one-too-many' })).toThrow(/最多保存 50/)
    // Replacing an existing id is still allowed at the cap.
    expect(addCustomTemplate(full, { ...first, id: 'custom-0' })).toHaveLength(CUSTOM_TEMPLATE_LIMIT)
    // Payloads with more than the cap are trimmed defensively on load.
    const over = JSON.stringify({ version: 1, templates: [...full, { ...first, id: 'overflow' }] })
    expect(parseCustomTemplates(over)).toHaveLength(CUSTOM_TEMPLATE_LIMIT)
  })

  it('enforces the 16 MB persistence guard before writing', async () => {
    expect(CUSTOM_TEMPLATES_MAX_BYTES).toBe(16 * 1024 * 1024)
    await expect(writeCustomTemplates('x'.repeat(CUSTOM_TEMPLATES_MAX_BYTES + 1))).rejects.toThrow(/16 MB/)
  })
})
