import {
  uid,
  walk,
  type FloatingTopic,
  type Layout,
  type SheetData,
  type Theme,
  type Topic,
  type TopicData
} from '../model'

/**
 * The built-in template catalog. Every template is a self-contained, static
 * description of a sheet: `instantiateTemplate` turns it into a fresh SheetData
 * with brand-new UIDs, so the definitions here are never edited at runtime.
 */

export const templateCategories = [
  '全部',
  '工作商务',
  '分析决策',
  '学习知识',
  '个人生活',
  '创意与 AI',
  '我的模板'
] as const
export type TemplateCategory = (typeof templateCategories)[number]
export type BuiltInCategory = Exclude<TemplateCategory, '全部' | '我的模板'>
export type CustomCategory = '我的模板'

export interface Template {
  id: string
  name: string
  description: string
  category: BuiltInCategory
  layout: Layout
  theme: Theme
  tags: string[]
  root: Topic
  floatingTopics?: FloatingTopic[]
}

/** The minimum shape needed to instantiate a template (built-in or custom). */
export type TemplateSource = Pick<Template, 'name' | 'layout' | 'theme' | 'root' | 'floatingTopics'>

interface Seed {
  text: string
  icon?: string[]
  tag?: string[]
  note?: string
  formula?: string
  /** A summary that spans this branch's children (simple-mind-map generalization). */
  summary?: string
  children?: Seed[]
}

interface TemplateMeta {
  id: string
  name: string
  description: string
  category: BuiltInCategory
  layout: Layout
  theme: Theme
  tags: string[]
}

interface FloatingSeed {
  text: string
  x: number
  y: number
  fillColor?: string
  color?: string
}

function stableUidBuilder(prefix: string) {
  let counter = 0
  let summaryCounter = 0
  function build(seed: Seed): Topic {
    const data: TopicData = { uid: prefix + '-' + counter++, text: seed.text }
    if (seed.icon?.length) data.icon = [...seed.icon]
    if (seed.tag?.length) data.tag = [...seed.tag]
    if (seed.note) data.note = seed.note
    if (seed.formula) data.formula = seed.formula
    if (seed.summary)
      data.generalization = [{ uid: prefix + '-s' + summaryCounter++, text: seed.summary, range: null }]
    return { data, children: (seed.children ?? []).map(build) }
  }
  return build
}

function defineTemplate(meta: TemplateMeta, seed: Seed, floating?: FloatingSeed[]): Template {
  const template: Template = {
    ...meta,
    root: stableUidBuilder('tpl-' + meta.id)(seed)
  }
  if (floating?.length)
    template.floatingTopics = floating.map((item) => ({
      uid: 'tpl-' + meta.id + '-float-' + floating.indexOf(item),
      text: item.text,
      x: item.x,
      y: item.y,
      ...(item.fillColor ? { fillColor: item.fillColor } : {}),
      ...(item.color ? { color: item.color } : {})
    }))
  return template
}

/* -------------------------------------------------------------------------- */
/*  工作商务                                                                    */
/* -------------------------------------------------------------------------- */

const okr = defineTemplate(
  {
    id: 'okr',
    name: 'OKR 目标与关键结果',
    description: '用有野心的 O 对齐方向，用量化的 KR 验收结果，并附上季度复盘节奏。',
    category: '工作商务',
    layout: 'logicalStructure',
    theme: 'blue',
    tags: ['OKR', '目标管理', '关键结果', '季度规划', '绩效', '对齐']
  },
  {
    text: 'OKR 目标与关键结果',
    icon: ['star_yellow'],
    tag: ['季度规划'],
    note: 'O 回答「我们要去哪里」，KR 回答「怎么知道到了」。每个 O 建议 2–4 个 KR，并有唯一负责人。',
    summary: '复盘口诀：每周看信心指数，每月看进度，季度末打分并重新对齐。',
    children: [
      {
        text: 'O1 提升产品体验与口碑',
        icon: ['priority_1'],
        tag: ['O1', '体验'],
        note: '目标：让新用户在 5 分钟内感受到核心价值。',
        summary: '负责人：产品体验小组 · 季度权重 30%',
        children: [
          {
            text: 'KR1 核心任务完成率 ≥ 80%',
            icon: ['progress_5'],
            tag: ['KR', '量化'],
            note: '以埋点数据为准，周五同步会上更新。'
          },
          { text: 'KR2 NPS 净推荐值 ≥ 45', tag: ['KR', '量化'] },
          { text: 'KR3 首周留存率提升至 35%', tag: ['KR', '增长'] }
        ]
      },
      {
        text: 'O2 实现高质量增长与商业化验证',
        icon: ['priority_2'],
        tag: ['O2', '增长'],
        children: [
          { text: 'KR1 付费转化率达到 6%', tag: ['KR'] },
          { text: 'KR2 月度经常性收入 MRR 突破 ¥50 万', tag: ['KR', '收入'] },
          { text: 'KR3 获客成本 CAC 下降 20%', tag: ['KR', '效率'] }
        ]
      },
      {
        text: 'O3 打造高效、可复用的团队能力',
        icon: ['priority_3'],
        tag: ['O3', '组织'],
        children: [
          { text: 'KR1 关键岗位招聘完成率 100%' },
          { text: 'KR2 核心流程文档覆盖率 ≥ 90%' }
        ]
      },
      {
        text: '复盘节奏',
        icon: ['flag_blue'],
        tag: ['节奏', '复盘'],
        note: 'OKR 不是一次性任务：用固定节奏检查进展，及时调整策略。',
        children: [
          { text: '每周五 · 更新信心指数（0.1–1.0）' },
          { text: '每月末 · 进度回顾与障碍清理' },
          { text: '季度末 · 评分（0–1）与下季对齐' }
        ]
      }
    ]
  }
)

const roadmap = defineTemplate(
  {
    id: 'roadmap',
    name: '产品路线图',
    description: '以季度为轴，从需求探索、核心研发到灰度发布与增长迭代的完整产品节奏。',
    category: '工作商务',
    layout: 'timeline',
    theme: 'classic',
    tags: ['路线图', '产品规划', '里程碑', 'Roadmap', '版本规划']
  },
  {
    text: '产品路线图',
    icon: ['flag_blue'],
    tag: ['年度规划'],
    note: '用时间轴串联「探索 → 研发 → 发布 → 增长」。每个季度只保留一条最关键的主线，避免路线图变成愿望清单。',
    children: [
      {
        text: 'Q1 需求探索',
        icon: ['flag_blue'],
        tag: ['发现', 'Q1'],
        note: '验证问题是否值得解决：多和用户待在一起，少在会议室里猜。',
        children: [
          { text: '用户访谈与场景复盘' },
          { text: '竞品拆解与机会地图' },
          { text: '输出 MVP 需求清单', icon: ['star_yellow'] }
        ]
      },
      {
        text: 'Q2 核心研发',
        icon: ['progress_3'],
        tag: ['构建', 'Q2'],
        children: [
          { text: '完成核心功能开发' },
          { text: '技术评审与性能基线' },
          { text: '内测版本封版' }
        ]
      },
      {
        text: 'Q3 灰度发布',
        icon: ['flag_green'],
        tag: ['验证', 'Q3'],
        summary: '上线准入：核心指标稳定 + 无 P0 级问题',
        children: [
          { text: '10% 灰度放量与监控' },
          { text: '收集反馈并快速修复' },
          { text: '发布公告与客户成功手册' }
        ]
      },
      {
        text: 'Q4 增长迭代',
        icon: ['star_green'],
        tag: ['增长', 'Q4'],
        note: '用数据回看全年路线：哪些假设被验证？哪些投入应该停止？',
        children: [{ text: '关键漏斗数据分析' }, { text: '制定下一年度产品规划' }]
      }
    ]
  }
)

const wbs = defineTemplate(
  {
    id: 'wbs',
    name: '项目计划与 WBS 拆解',
    description: '把项目拆成可估算、可分配、可验收的工作包，覆盖从立项到风险管控的全流程。',
    category: '工作商务',
    layout: 'catalogOrganization',
    theme: 'blue',
    tags: ['WBS', '项目管理', '计划', '拆解', '工作分解', '交付']
  },
  {
    text: '项目计划与 WBS 拆解',
    icon: ['flag_blue'],
    tag: ['项目管理'],
    note: 'WBS 的终点是「工作包」：小到可以估算工期、指定负责人、定义完成标准。建议每个工作包不超过 3 人日。',
    children: [
      {
        text: '1 立项启动',
        icon: ['flag_blue'],
        tag: ['启动'],
        note: '先对齐「为什么做」和「做到什么程度」，再谈怎么做。',
        children: [
          { text: '明确项目目标与成功标准' },
          { text: '识别干系人与 RACI 分工' },
          { text: '完成立项评审与预算确认' }
        ]
      },
      {
        text: '2 需求设计',
        icon: ['star_blue'],
        tag: ['设计'],
        children: [
          { text: '用户调研与需求池整理' },
          { text: '输出 PRD 与交互原型' },
          { text: '设计评审与需求冻结' }
        ]
      },
      {
        text: '3 研发测试',
        icon: ['progress_5'],
        tag: ['研发'],
        summary: '质量门禁：单测覆盖 ≥ 70%，P0 缺陷清零',
        children: [
          { text: '技术方案与任务估算' },
          { text: '迭代开发与代码评审' },
          { text: '测试用例、联调与回归' }
        ]
      },
      {
        text: '4 上线交付',
        icon: ['flag_green'],
        tag: ['交付'],
        note: '上线不是终点：准备好回滚预案、监控看板和交接文档。',
        children: [
          { text: '上线检查清单与回滚预案' },
          { text: '灰度发布与线上监控' },
          { text: '交付文档与培训支持' }
        ]
      },
      {
        text: '5 风险管控',
        icon: ['flag_red'],
        tag: ['风险'],
        children: [
          { text: '识别风险并维护风险登记册' },
          { text: '制定应对预案与负责人' }
        ]
      }
    ]
  }
)

const meeting = defineTemplate(
  {
    id: 'meeting',
    name: '会议纪要与行动项',
    description: '用结构化的纪要记录背景、议题与决议，让每个行动项都有负责人和截止日期。',
    category: '工作商务',
    layout: 'logicalStructure',
    theme: 'light',
    tags: ['会议', '纪要', '行动项', '协作', 'Meeting Notes', '跟进']
  },
  {
    text: '会议纪要与行动项',
    tag: ['模板'],
    note: '一份好纪要 = 结论 + 负责人 + 截止日期。会前发议程，会后 24 小时内发出记录。',
    children: [
      {
        text: '会议背景',
        icon: ['flag_blue'],
        tag: ['背景'],
        children: [{ text: '会议主题与目标' }, { text: '参会人员与时间' }]
      },
      {
        text: '核心议题',
        icon: ['star_yellow'],
        tag: ['议题'],
        children: [
          { text: '议题一：现状与关键数据' },
          { text: '议题二：备选方案对比' },
          { text: '议题三：需要拍板的决策' }
        ]
      },
      {
        text: '达成决议',
        icon: ['progress_9'],
        tag: ['决议'],
        summary: '每条决议都要写清楚：做什么、不做什么、由谁拍板。',
        children: [{ text: '决议 1：……' }, { text: '决议 2：……' }]
      },
      {
        text: '行动项（负责人 / 截止日期）',
        icon: ['flag_red'],
        tag: ['行动项'],
        note: '每条行动项都要有唯一负责人和明确的截止日期；没有负责人，就没有行动。',
        children: [
          { text: '行动项 1 · 负责人：@ 姓名 · 截止：MM-DD' },
          { text: '行动项 2 · 负责人：@ 姓名 · 截止：MM-DD' },
          { text: '行动项 3 · 负责人：@ 姓名 · 截止：MM-DD' },
          { text: '下次同步时间与议程' }
        ]
      }
    ]
  }
)

const orgChart = defineTemplate(
  {
    id: 'org-chart',
    name: '企业组织架构图',
    description: '从 CEO 到四大部门的清晰汇报线，展示产品研发、市场增长、运营支持与职能中心。',
    category: '工作商务',
    layout: 'organizationStructure',
    theme: 'blue',
    tags: ['组织架构', 'Org Chart', '团队', '职责', '汇报线', '部门']
  },
  {
    text: 'CEO 首席执行官',
    icon: ['star_yellow'],
    tag: ['决策层'],
    note: '企业组织架构图 · 双击替换为你的公司名称与汇报线；跨部门虚线汇报关系可用「关联线」标注。',
    children: [
      {
        text: '产品研发部',
        icon: ['flag_blue'],
        tag: ['技术'],
        summary: '目标：把需求变成可靠、可交付的产品',
        children: [
          { text: '产品组：需求、设计、项目管理' },
          { text: '研发组：前端、后端、测试、运维' }
        ]
      },
      {
        text: '市场增长部',
        icon: ['flag_orange'],
        tag: ['增长'],
        children: [{ text: '品牌市场组：内容、活动、公关' }, { text: '增长运营组：获客、转化、渠道' }]
      },
      {
        text: '运营支持部',
        icon: ['flag_green'],
        tag: ['运营'],
        children: [{ text: '客户成功组：实施、培训、续费' }, { text: '用户运营组：社群、服务、反馈' }]
      },
      {
        text: '职能中心',
        icon: ['flag_purple'],
        tag: ['职能'],
        children: [{ text: '人力资源：招聘、绩效、文化' }, { text: '财务法务：预算、核算、合规' }]
      }
    ]
  }
)

/* -------------------------------------------------------------------------- */
/*  分析决策                                                                    */
/* -------------------------------------------------------------------------- */

const swot = defineTemplate(
  {
    id: 'swot',
    name: 'SWOT 战略分析',
    description: '从优势、劣势、机会、威胁四个维度提问，并用 SO / WO / ST / WT 策略完成战略推导。',
    category: '分析决策',
    layout: 'mindMap',
    theme: 'classic',
    tags: ['SWOT', '战略', '优势', '劣势', '机会', '威胁', '竞争分析', 'Strategy']
  },
  {
    text: 'SWOT 战略分析',
    icon: ['star_yellow'],
    tag: ['战略分析'],
    note: '先客观罗列事实，再做交叉组合：SO 增长、WO 补短、ST 防御、WT 规避。引导问题比答案更重要。',
    children: [
      {
        text: 'Strengths 优势（内部）',
        icon: ['star_yellow'],
        tag: ['S', '内部'],
        note: '引导问题：我们比竞争对手强在哪里？哪些资源难以被复制？',
        children: [
          { text: 'S1 品牌与口碑：用户信任从哪里来？' },
          { text: 'S2 核心能力：技术、专利或独家资源？' },
          { text: 'S3 成本与效率：哪里做得更省、更快？' }
        ]
      },
      {
        text: 'Weaknesses 劣势（内部）',
        icon: ['flag_orange'],
        tag: ['W', '内部'],
        note: '引导问题：客户流失的真实原因是什么？我们最薄弱的环节在哪里？',
        children: [
          { text: 'W1 短板：人才、资金、产品缺口？' },
          { text: 'W2 流程与体验：哪些环节让客户抱怨？' },
          { text: 'W3 资源约束：预算、渠道、数据是否不足？' }
        ]
      },
      {
        text: 'Opportunities 机会（外部）',
        icon: ['star_green'],
        tag: ['O', '外部'],
        note: '引导问题：政策、技术、人群或渠道正在发生什么变化？',
        children: [
          { text: 'O1 趋势：政策、技术与消费变化' },
          { text: 'O2 市场空白：未被很好满足的需求' },
          { text: 'O3 合作与渠道：可以借力的生态伙伴' }
        ]
      },
      {
        text: 'Threats 威胁（外部）',
        icon: ['flag_red'],
        tag: ['T', '外部'],
        note: '引导问题：如果什么都不做，半年后最大的风险是什么？',
        children: [
          { text: 'T1 竞争：新进入者与替代方案' },
          { text: 'T2 环境：监管、成本与供应链波动' },
          { text: 'T3 需求变化：客户偏好迁移与流失' }
        ]
      },
      {
        text: '行动策略（交叉组合）',
        icon: ['flag_blue'],
        tag: ['行动', '策略'],
        summary: '输出：3 条可执行的战略举措 + 本季度的一个优先事项',
        children: [
          { text: 'SO 增长策略：用优势抓住机会' },
          { text: 'WO 扭转型策略：借机会补齐劣势' },
          { text: 'ST 多元化策略：用优势对冲威胁' },
          { text: 'WT 防御型策略：收缩战线、控制风险' }
        ]
      }
    ]
  }
)

const fishbone = defineTemplate(
  {
    id: 'fishbone',
    name: '鱼骨图根因分析',
    description: '围绕人、机、料、法、环、测六大主骨层层追问，找出问题背后可验证的根本原因。',
    category: '分析决策',
    layout: 'fishbone',
    theme: 'orange',
    tags: ['鱼骨图', '根因分析', '因果图', 'Ishikawa', '质量问题', '5Why', '复盘']
  },
  {
    text: '核心问题：7 日留存率为何下降 15%？',
    icon: ['flag_red'],
    tag: ['问题陈述'],
    note: '把「结果」写在鱼头，6 大主骨逐一追问「为什么」，直到找到可验证的根本原因。先数据后观点。',
    children: [
      {
        text: '人员',
        icon: ['flag_orange'],
        tag: ['人', 'Man'],
        note: '是否与人的能力、意识、状态或协作有关？',
        children: [{ text: '新成员培训是否到位？' }, { text: '关键岗位是否缺位或超负荷？' }]
      },
      {
        text: '流程',
        icon: ['flag_blue'],
        tag: ['法', 'Method'],
        summary: '排查顺序：流程 → 测量 → 人员 → 工具 → 材料 → 环境',
        children: [{ text: '关键流程是否缺少检查点？' }, { text: '跨团队交接是否存在断点？' }]
      },
      {
        text: '工具',
        icon: ['flag_purple'],
        tag: ['机', 'Machine'],
        children: [{ text: '工具链是否稳定、易用？' }, { text: '监控与告警是否及时？' }]
      },
      {
        text: '材料',
        icon: ['flag_green'],
        tag: ['料', 'Material'],
        children: [{ text: '输入数据或内容质量是否达标？' }, { text: '供应商物料是否发生变更？' }]
      },
      {
        text: '环境',
        icon: ['flag_yellow'],
        tag: ['环', 'Environment'],
        children: [{ text: '市场与竞争环境有何变化？' }, { text: '使用场景与设备是否改变？' }]
      },
      {
        text: '测量',
        icon: ['flag_red'],
        tag: ['测', 'Measurement'],
        children: [{ text: '指标口径与埋点是否一致？' }, { text: '样本是否存在偏差？' }]
      }
    ]
  }
)

const fiveWhy = defineTemplate(
  {
    id: 'five-why',
    name: '5-Why 追问分析法',
    description: '从问题现象出发连续追问五层为什么，定位根因，并制定纠正与预防措施。',
    category: '分析决策',
    layout: 'logicalStructure',
    theme: 'orange',
    tags: ['5Why', '根因分析', '追问', '问题解决', '复盘', 'RCA']
  },
  {
    text: '5-Why 追问分析法',
    icon: ['flag_orange'],
    tag: ['问题解决'],
    note: '每一次追问都要有事实或数据支撑。当答案落到「人可以避免」时，继续问：是什么让这个错误容易发生？',
    children: [
      {
        text: '问题现象',
        icon: ['flag_red'],
        tag: ['现象'],
        note: '用事实描述：发生了什么、何时、何地、影响多大。不要在这时下结论。',
        children: [{ text: '观察到的事实与影响范围' }]
      },
      {
        text: '追问 1 · 为什么？',
        tag: ['Why 1'],
        note: '直接原因是什么？用数据确认它确实成立。',
        children: [{ text: '回答：直接原因是什么？证据：____' }]
      },
      {
        text: '追问 2 · 为什么？',
        tag: ['Why 2'],
        note: '是什么让「直接原因」得以发生？',
        children: [{ text: '回答：是什么让直接原因发生？证据：____' }]
      },
      {
        text: '追问 3 · 为什么？',
        tag: ['Why 3'],
        note: '继续向下，看看是否已经触及流程或系统层。',
        children: [{ text: '回答：是否涉及流程或系统漏洞？证据：____' }]
      },
      {
        text: '追问 4 · 为什么？',
        tag: ['Why 4'],
        note: '是否涉及制度、资源、设计或激励？',
        children: [{ text: '回答：是否涉及制度、资源或设计？证据：____' }]
      },
      {
        text: '追问 5 · 为什么？',
        tag: ['Why 5'],
        note: '追问到可行动、可验证的层面就可以停下；不一定非要凑满五层。',
        children: [{ text: '回答：可行动、可验证的根因是什么？证据：____' }]
      },
      {
        text: '根因定位',
        icon: ['star_red'],
        tag: ['根因'],
        note: '根因必须可用数据或实验验证，而不是「员工不小心」。写下验证方式与反证。',
        children: [{ text: '根本原因：____（须可验证）' }]
      },
      {
        text: '纠正与预防措施',
        icon: ['progress_9'],
        tag: ['行动'],
        note: '纠正解决当下问题，预防避免再次发生。两者缺一不可。',
        summary: '验证标准：同类问题 30 天内不再复发',
        children: [
          { text: '临时纠正：止血措施' },
          { text: '长期预防：制度 / 流程 / 产品改进' },
          { text: '负责人、截止日期与验证指标' }
        ]
      }
    ]
  }
)

const businessModel = defineTemplate(
  {
    id: 'business-model-canvas',
    name: '商业模式画布',
    description: '用九宫格梳理价值主张、客户、渠道、资源、成本与收入，一页纸看清商业模式。',
    category: '分析决策',
    layout: 'mindMap',
    theme: 'dark',
    tags: ['商业模式', 'Business Model Canvas', '画布', '战略', '创业', '价值主张']
  },
  {
    text: '商业模式画布',
    icon: ['star_yellow'],
    tag: ['战略工具'],
    note: '用一页纸看清「为谁创造价值、如何交付、如何赚钱」。建议先填价值主张与客户细分，再逐步补全。',
    children: [
      {
        text: '价值主张 Value Proposition',
        icon: ['star_yellow'],
        tag: ['核心'],
        summary: '一句话价值主张：帮助 ____ 实现 ____',
        children: [
          { text: '我们为客户解决什么核心问题？' },
          { text: '为什么客户选择我们而不是替代方案？' }
        ]
      },
      {
        text: '客户细分 Customer Segments',
        icon: ['star_blue'],
        tag: ['客户'],
        children: [{ text: '谁是我们的核心客户？哪类客户暂不服务？' }]
      },
      {
        text: '渠道通路 Channels',
        icon: ['flag_blue'],
        tag: ['渠道'],
        children: [{ text: '客户通过哪些渠道认识、购买和获得服务？' }]
      },
      {
        text: '客户关系 Customer Relationships',
        icon: ['flag_green'],
        tag: ['关系'],
        children: [{ text: '如何获取、维系并提升客户价值？' }]
      },
      {
        text: '核心资源 Key Resources',
        icon: ['flag_purple'],
        tag: ['资源'],
        children: [{ text: '哪些人才、技术、品牌或数据是必要条件？' }]
      },
      {
        text: '关键业务 Key Activities',
        icon: ['flag_orange'],
        tag: ['业务'],
        children: [{ text: '每天必须做好的 3 件关键事是什么？' }]
      },
      {
        text: '合作伙伴 Key Partners',
        icon: ['flag_yellow'],
        tag: ['伙伴'],
        children: [{ text: '谁为我们提供关键资源或渠道？双方各得到什么？' }]
      },
      {
        text: '成本结构 Cost Structure',
        icon: ['flag_red'],
        tag: ['成本'],
        children: [{ text: '最大 3 项成本是什么？固定成本与变动成本如何分布？' }]
      },
      {
        text: '收入来源 Revenue Streams',
        icon: ['progress_5'],
        tag: ['收入'],
        children: [{ text: '客户愿意为什么付费？一次性、订阅还是分成？' }]
      }
    ]
  }
)

/* -------------------------------------------------------------------------- */
/*  学习知识                                                                    */
/* -------------------------------------------------------------------------- */

const cornell = defineTemplate(
  {
    id: 'cornell-notes',
    name: '康奈尔笔记法',
    description: '按线索区、主笔记区、总结区分区记录，并附复习自测清单，把课堂内容真正变成自己的。',
    category: '学习知识',
    layout: 'logicalStructure',
    theme: 'green',
    tags: ['康奈尔', 'Cornell', '笔记法', '学习', '复习', '课堂', '自测']
  },
  {
    text: '康奈尔笔记法',
    icon: ['star_green'],
    tag: ['学习方法'],
    note: '把一页纸分成三区：线索区记关键词，主笔记区记课堂内容，总结区用自己的话提炼。课后 24 小时内完成线索与总结。',
    children: [
      {
        text: '线索与关键词',
        icon: ['star_green'],
        tag: ['线索区'],
        note: '课后回看主笔记，把能触发回忆的关键词、问题写在这里。',
        children: [{ text: '关键词 / 关键人名与术语' }, { text: '转化为自测问题（谁、什么、为什么）' }]
      },
      {
        text: '课堂主笔记',
        icon: ['flag_green'],
        tag: ['主笔记区'],
        note: '上课时只记要点：用缩写、符号和缩进代替逐字抄写。',
        children: [
          { text: '核心概念与定义' },
          { text: '论据、例子与推导过程' },
          { text: '老师强调的考点与疑点' }
        ]
      },
      {
        text: '核心总结',
        icon: ['star_yellow'],
        tag: ['总结区'],
        note: '用 2–3 句话回答：这一页最重要的内容是什么？',
        summary: '总结模板：本页主要讲了 ____，核心是 ____，可以用来解释 ____。',
        children: [{ text: '用自己的话概括本页主旨' }, { text: '写出与已有知识的联系' }]
      },
      {
        text: '复习自测清单',
        icon: ['progress_5'],
        tag: ['复习'],
        note: '遮住主笔记，只看线索区回答问题；答不出的地方用荧光笔标记。',
        children: [
          { text: '24 小时内：合上笔记复述一遍' },
          { text: '1 周后：只看线索区自测' },
          { text: '1 个月后：讲给别人听或做练习' }
        ]
      }
    ]
  }
)

const readingNotes = defineTemplate(
  {
    id: 'reading-notes',
    name: '读书笔记与拆解',
    description: '从书籍信息、核心观点、金句到延伸思考和个人实践，把一本书真正读成自己的。',
    category: '学习知识',
    layout: 'mindMap',
    theme: 'green',
    tags: ['读书笔记', '阅读', '拆解', '知识管理', '书评', '实践']
  },
  {
    text: '读书笔记与拆解',
    icon: ['star_green'],
    tag: ['阅读'],
    note: '读书笔记不是摘抄：记下「作者说了什么、我如何理解、我要怎么用」。每本书至少产出一条行动。',
    children: [
      {
        text: '书籍信息',
        icon: ['flag_green'],
        tag: ['书籍'],
        children: [{ text: '书名 / 作者 / 出版年' }, { text: '阅读目的与一句话推荐' }]
      },
      {
        text: '核心观点',
        icon: ['star_yellow'],
        tag: ['观点'],
        children: [
          { text: '作者要解决的核心问题' },
          { text: '全书论证结构与关键论据' },
          { text: '我认同与存疑的地方' }
        ]
      },
      {
        text: '金句摘录',
        icon: ['flag_orange'],
        tag: ['金句'],
        children: [{ text: '原文摘录 + 页码' }, { text: '为什么这句话打动我？' }]
      },
      {
        text: '延伸思考',
        icon: ['flag_blue'],
        tag: ['思考'],
        children: [{ text: '它与哪些书 / 经验互相印证？' }, { text: '如果要反驳作者，我会怎么说？' }]
      },
      {
        text: '个人实践清单',
        icon: ['progress_5'],
        tag: ['行动'],
        note: '一本书能带来改变，往往只因为落实了一两条行动。',
        summary: '30 天实践：1 个习惯 + 1 次分享',
        children: [{ text: '今天就能做的一件小事' }, { text: '未来 30 天的练习计划' }]
      }
    ]
  }
)

const thesis = defineTemplate(
  {
    id: 'thesis-outline',
    name: '学术论文大纲',
    description: '按选题摘要、文献综述、研究方法、实验结果、讨论结论搭好论文骨架，并提示每一节的关键问题。',
    category: '学习知识',
    layout: 'catalogOrganization',
    theme: 'light',
    tags: ['论文', '学术写作', '大纲', '研究', '开题', 'Thesis']
  },
  {
    text: '学术论文大纲',
    icon: ['flag_blue'],
    tag: ['学术写作'],
    note: '先搭骨架再填血肉：每一节都回答一个明确的问题，让审稿人一眼看懂你的研究缺口与贡献。',
    children: [
      {
        text: '选题与摘要',
        icon: ['flag_blue'],
        tag: ['选题'],
        children: [
          { text: '研究问题与核心论点' },
          { text: '研究意义与创新点' },
          { text: '摘要：背景—方法—发现—贡献' }
        ]
      },
      {
        text: '文献综述',
        icon: ['flag_purple'],
        tag: ['综述'],
        children: [{ text: '已有研究脉络与主要流派' }, { text: '研究缺口（Gap）是什么？' }]
      },
      {
        text: '研究方法',
        icon: ['flag_green'],
        tag: ['方法'],
        children: [
          { text: '研究设计、样本与数据来源' },
          { text: '变量、测量工具与分析策略' }
        ]
      },
      {
        text: '实验结果',
        icon: ['progress_5'],
        tag: ['结果'],
        children: [{ text: '描述性统计与主要发现' }, { text: '稳健性检验与消融实验' }]
      },
      {
        text: '讨论与结论',
        icon: ['star_yellow'],
        tag: ['讨论'],
        summary: '贡献清单：理论贡献 / 方法贡献 / 实践启示，各写一条',
        children: [
          { text: '结果解释与理论贡献' },
          { text: '实践启示、局限与未来方向' }
        ]
      }
    ]
  }
)

const knowledgeTree = defineTemplate(
  {
    id: 'knowledge-tree',
    name: '学科知识树',
    description: '以基础概念、公式定理、典型题型、易错复盘四层结构梳理学科知识，附可编辑公式示例。',
    category: '学习知识',
    layout: 'mindMap',
    theme: 'blue',
    tags: ['知识树', '学习', '复习', '公式', '物理', '知识框架', '错题']
  },
  {
    text: '学科知识树',
    icon: ['star_blue'],
    tag: ['知识框架'],
    note: '用「概念 → 公式 → 题型 → 易错点」四层结构，把零散知识长成一棵树。示例主题为近代物理，可直接换成你的学科。',
    children: [
      {
        text: '基础概念',
        icon: ['flag_blue'],
        tag: ['概念'],
        children: [{ text: '质量与能量' }, { text: '光速不变原理' }, { text: '相对论时空观' }]
      },
      {
        text: '核心公式定理',
        icon: ['star_yellow'],
        tag: ['公式'],
        summary: '先理解公式的适用条件，再记公式本身',
        children: [
          {
            text: '质能方程',
            icon: ['priority_1'],
            formula: 'E = mc^2',
            note: '质量与能量可以相互转化；ΔE = Δm·c²。',
            tag: ['必考']
          },
          {
            text: '光电效应方程',
            icon: ['priority_2'],
            formula: 'E_k = h\\nu - W_0',
            note: '入射光频率必须大于截止频率，才会产生光电子。',
            tag: ['选考']
          },
          { text: '能量守恒与动量守恒' }
        ]
      },
      {
        text: '典型题型',
        icon: ['flag_green'],
        tag: ['题型'],
        children: [
          { text: '质能方程计算：先求质量亏损' },
          { text: '光电效应图像：看斜率与截距' },
          { text: '板块模型：动量与能量守恒' }
        ]
      },
      {
        text: '易错复盘',
        icon: ['flag_red'],
        tag: ['易错'],
        note: '每道错题只记录三件事：错在哪、为什么、下次如何识别。',
        children: [
          { text: '单位与量纲检查' },
          { text: '混淆「质量亏损」与「质量减少」' },
          { text: '条件适用边界：宏观低速 vs 微观高速' }
        ]
      }
    ]
  }
)

/* -------------------------------------------------------------------------- */
/*  个人生活                                                                    */
/* -------------------------------------------------------------------------- */

const yearlyReview = defineTemplate(
  {
    id: 'yearly-review',
    name: '年度目标与复盘',
    description: '围绕事业、财务、健康、学习、家庭五个维度设定年度目标，并留出一页年度复盘。',
    category: '个人生活',
    layout: 'mindMap',
    theme: 'orange',
    tags: ['年度目标', '复盘', '计划', '个人成长', 'OKR', '年度总结']
  },
  {
    text: '年度目标与复盘',
    icon: ['star_orange'],
    tag: ['个人成长'],
    note: '年度目标贵精不贵多：每个领域写 1 个目标 + 2 个关键行动，每季度回顾一次。',
    children: [
      {
        text: '事业成长',
        icon: ['star_orange'],
        tag: ['事业'],
        children: [{ text: '目标：晋升 / 项目 / 作品' }, { text: '关键行动：每季度 1 次复盘' }]
      },
      {
        text: '财务规划',
        icon: ['flag_orange'],
        tag: ['财务'],
        children: [{ text: '目标：储蓄率与应急金' }, { text: '关键行动：每月记账与预算' }]
      },
      {
        text: '健康运动',
        icon: ['star_green'],
        tag: ['健康'],
        children: [{ text: '目标：每周运动 3 次' }, { text: '关键行动：固定作息与年度体检' }]
      },
      {
        text: '学习输入',
        icon: ['star_blue'],
        tag: ['学习'],
        children: [{ text: '目标：读完 12 本书 / 掌握 1 项技能' }, { text: '关键行动：每周 3 小时深度学习' }]
      },
      {
        text: '家庭人际',
        icon: ['star_red'],
        tag: ['关系'],
        children: [{ text: '目标：高质量陪伴与重要联系' }, { text: '关键行动：每月一次家庭活动' }]
      },
      {
        text: '年度复盘',
        icon: ['progress_9'],
        tag: ['复盘'],
        note: '用数据回看目标：完成了什么？为什么？明年继续、停止、开始什么？',
        summary: 'Keep · Stop · Start：各写一条，明年只改一件最重要的事',
        children: [{ text: '继续做 Keep / 停止做 Stop / 开始做 Start' }, { text: '写下新一年的三个关键词' }]
      }
    ]
  }
)

const modelWeek = defineTemplate(
  {
    id: 'model-week',
    name: '高效周计划 (Model Week)',
    description: '先定本周三大要事，再为周一到周日安排时间块，配合习惯打卡与周末复盘。',
    category: '个人生活',
    layout: 'timeline',
    theme: 'green',
    tags: ['周计划', '时间管理', 'Model Week', '习惯', '复盘', '日程', '效率']
  },
  {
    text: '高效周计划 · Model Week',
    icon: ['star_green'],
    tag: ['时间管理'],
    note: '把一周当作一个系统来设计：要事先行、时间块聚焦、周末复盘迭代。时间块留出 20% 空白应对意外。',
    children: [
      {
        text: '本周三大要事',
        icon: ['star_yellow'],
        tag: ['要事'],
        note: '如果这周只能完成三件事，会是哪三件？先给它们预约时间。',
        summary: '先预约要事，再安排其他',
        children: [
          { text: '要事 1：____（完成后带来的最大价值）' },
          { text: '要事 2：____' },
          { text: '要事 3：____' }
        ]
      },
      {
        text: '周一 · 计划与深度工作',
        icon: ['flag_blue'],
        tag: ['周一'],
        children: [{ text: '上午定要事与日程 · 下午 2 小时深度工作' }]
      },
      {
        text: '周二 · 推进关键项目',
        icon: ['flag_blue'],
        tag: ['周二'],
        children: [{ text: '上午推进关键项目 · 下午会议与协作沟通' }]
      },
      {
        text: '周三 · 中段检查',
        icon: ['flag_green'],
        tag: ['周三'],
        children: [{ text: '检查要事进度并调整 · 留 1 小时处理积压' }]
      },
      {
        text: '周四 · 攻坚与输出',
        icon: ['flag_green'],
        tag: ['周四'],
        children: [{ text: '深度工作做最难的 1 件事 · 输出一份可见成果' }]
      },
      {
        text: '周五 · 收尾与复盘',
        icon: ['flag_orange'],
        tag: ['周五'],
        children: [{ text: '清理收件箱、排下周日程 · 完成周复盘' }]
      },
      {
        text: '周六 · 恢复与充电',
        icon: ['flag_purple'],
        tag: ['周六'],
        children: [{ text: '运动 / 家人 / 兴趣 · 尽量不处理工作消息' }]
      },
      {
        text: '周日 · 留白与准备',
        icon: ['flag_purple'],
        tag: ['周日'],
        children: [{ text: '独处思考与阅读 · 准备下周三大要事' }]
      },
      {
        text: '习惯打卡',
        icon: ['progress_7'],
        tag: ['习惯'],
        children: [{ text: '睡眠 7–8 小时 · 运动 3 次 · 阅读 30 分钟' }]
      },
      {
        text: '周末复盘',
        icon: ['progress_9'],
        tag: ['复盘'],
        note: '复盘不是自责：记录事实，找出一个可以改进的杠杆点。',
        children: [{ text: '本周完成与亮点 · 下周改进的一件事' }]
      }
    ]
  }
)

const travel = defineTemplate(
  {
    id: 'travel-guide',
    name: '旅行行程攻略',
    description: '从行前清单、交通住宿到每日路线、美食打卡和预算应急，一次旅行规划全覆盖。',
    category: '个人生活',
    layout: 'mindMap',
    theme: 'classic',
    tags: ['旅行', '攻略', '行程', '清单', '自由行', '预算', 'Travel']
  },
  {
    text: '旅行行程攻略',
    icon: ['star_yellow'],
    tag: ['旅行计划'],
    note: '一次好旅行 = 行前准备充分 + 行程张弛有度 + 预算应急兜底。每天只安排 1–2 个核心体验。',
    children: [
      {
        text: '行前清单',
        icon: ['flag_blue'],
        tag: ['准备'],
        children: [
          { text: '证件签证与旅行保险' },
          { text: '机票 / 酒店 / 门票预订' },
          { text: '天气、衣物与药品清单' }
        ]
      },
      {
        text: '交通住宿',
        icon: ['flag_green'],
        tag: ['交通'],
        children: [{ text: '往返大交通与市内交通卡' }, { text: '住宿位置：靠近地铁或景点' }]
      },
      {
        text: '每日路线',
        icon: ['flag_orange'],
        tag: ['行程'],
        summary: '每天只安排 1–2 个核心体验，留出空白',
        children: [
          { text: 'Day 1 抵达与城市漫步' },
          { text: 'Day 2 核心景点深度游' },
          { text: 'Day 3 小众体验与返程' }
        ]
      },
      {
        text: '美食打卡',
        icon: ['star_orange'],
        tag: ['美食'],
        children: [{ text: '必吃当地菜与口碑小店' }, { text: '预订提醒与饮食禁忌' }]
      },
      {
        text: '预算与应急',
        icon: ['flag_red'],
        tag: ['预算'],
        note: '预留 15% 的弹性预算；保存当地紧急电话、保险理赔方式与备用支付。',
        children: [
          { text: '交通 / 住宿 / 餐饮 / 门票预算' },
          { text: '紧急联系人、保险与备用支付' }
        ]
      }
    ]
  }
)

/* -------------------------------------------------------------------------- */
/*  创意与 AI                                                                   */
/* -------------------------------------------------------------------------- */

const brainstorm = defineTemplate(
  {
    id: 'brainstorm',
    name: '头脑风暴与创意发散',
    description: '先发散再收敛：从核心命题、用户痛点到大胆假设与可行方案，最后用落地筛选收敛。附自由主题激发灵感。',
    category: '创意与 AI',
    layout: 'mindMap',
    theme: 'classic',
    tags: ['头脑风暴', '创意', '发散', '创新', '设计思维', 'Brainstorm', '点子']
  },
  {
    text: '头脑风暴与创意发散',
    icon: ['star_yellow'],
    tag: ['创意'],
    note: '先求数量、再求质量：发散阶段不评判，收敛阶段再用「价值 × 可行性」筛选。给自己 15 分钟只写不删。',
    children: [
      {
        text: '核心命题',
        icon: ['flag_blue'],
        tag: ['命题'],
        note: '把问题写成一句开放式的「我们如何（How Might We）……？」',
        children: [{ text: '我们真正要解决的问题是什么？' }, { text: '成功的标准与边界条件' }]
      },
      {
        text: '用户痛点',
        icon: ['flag_orange'],
        tag: ['用户'],
        children: [{ text: '用户现在的替代方案与抱怨' }, { text: '用户说不出口的隐性需求' }]
      },
      {
        text: '大胆假设',
        icon: ['star_blue'],
        tag: ['假设'],
        note: '先不做可行性判断：列出 10 个「如果……会怎样」的假设。',
        children: [
          { text: '如果成本降为零，会怎样？' },
          { text: '如果用户只有 1 分钟，会怎样？' },
          { text: '如果反过来做，会怎样？' }
        ]
      },
      {
        text: '可行方案',
        icon: ['flag_green'],
        tag: ['方案'],
        children: [
          { text: '方案 A：借力现有资源' },
          { text: '方案 B：小成本快速试验' },
          { text: '方案 C：跨界合作共创' }
        ]
      },
      {
        text: '落地筛选',
        icon: ['progress_5'],
        tag: ['收敛'],
        note: '用「影响 × 可行性 × 成本」给方案打分，选 1 个本周就能验证的试验。',
        summary: '选 1 个最快可验证的试验，本周就做',
        children: [{ text: '价值高、成本低的优先验证' }, { text: '明确下一步：负责人 / 时间 / 验证指标' }]
      }
    ]
  },
  [
    {
      text: '💡 如果不受预算限制，我们会怎么做？',
      x: 480,
      y: -170,
      fillColor: '#fff3c4',
      color: '#7a5200'
    },
    {
      text: '⚡ 如果只能明天上线，最小可行方案是什么？',
      x: -500,
      y: 190,
      fillColor: '#e0edff',
      color: '#1d4ed8'
    }
  ]
)

const aiPrompt = defineTemplate(
  {
    id: 'ai-prompt-workflow',
    name: 'AI 提示词与工作流',
    description: '用角色、任务、上下文、输出规范、评估迭代和工具链六段式，设计稳定可复用的 AI 工作流。',
    category: '创意与 AI',
    layout: 'logicalStructure',
    theme: 'dark',
    tags: ['AI', '提示词', 'Prompt', '工作流', '效率', 'Agent', '大模型']
  },
  {
    text: 'AI 提示词与工作流',
    icon: ['star_yellow'],
    tag: ['AI 工作流'],
    note: '好提示词 = 清晰角色 + 明确目标 + 必要上下文 + 可验收的输出规范。把常用提示词沉淀成模板，持续迭代。',
    children: [
      {
        text: '角色定义',
        icon: ['star_yellow'],
        tag: ['Role'],
        note: '告诉 AI「你是谁、为谁服务、用什么专业视角思考」。',
        children: [{ text: '角色：你是一位资深的 ____ 专家' }, { text: '服务对象：____，他们的目标是 ____' }]
      },
      {
        text: '任务目标',
        icon: ['flag_blue'],
        tag: ['Task'],
        children: [{ text: '用一句动词开头的话描述任务' }, { text: '明确要交付的成果与不做什么' }]
      },
      {
        text: '上下文模板',
        icon: ['star_blue'],
        tag: ['Context'],
        children: [
          { text: '背景信息：____' },
          { text: '可用素材 / 数据：____' },
          { text: '限制条件：时间、预算、风格' }
        ]
      },
      {
        text: '输出规范',
        icon: ['flag_green'],
        tag: ['Output'],
        children: [
          { text: '格式：Markdown 表格 / 清单 / JSON' },
          { text: '长度、语气与必须包含的字段' },
          { text: '给出 1 个示例（Few-shot）' }
        ]
      },
      {
        text: '评估迭代',
        icon: ['progress_7'],
        tag: ['Eval'],
        note: '把评价标准写出来：AI 才能知道什么叫「好」，你才能稳定复现。',
        summary: '把验收标准变成可复用的测试集',
        children: [{ text: '验收标准：准确性、完整性、可用性' }, { text: '记录 Bad Case → 修改提示词 → 再测试' }]
      },
      {
        text: '工具链',
        icon: ['flag_purple'],
        tag: ['Tools'],
        children: [
          { text: '输入处理：搜索 / 文档 / 数据' },
          { text: '执行与自动化：插件 / API / 工作流' },
          { text: '人工复核与最终交付' }
        ]
      }
    ]
  }
)

/** All 18 built-in popular templates, grouped by category. */
export const templates: Template[] = [
  okr,
  roadmap,
  wbs,
  meeting,
  orgChart,
  swot,
  fishbone,
  fiveWhy,
  businessModel,
  cornell,
  readingNotes,
  thesis,
  knowledgeTree,
  yearlyReview,
  modelWeek,
  travel,
  brainstorm,
  aiPrompt
]

export const builtInCategories: BuiltInCategory[] = [
  '工作商务',
  '分析决策',
  '学习知识',
  '个人生活',
  '创意与 AI'
]

/** Convenience aliases for consumers that prefer an explicit constant name. */
export const builtInTemplates = templates
export const TEMPLATES = templates
export default templates

/** Count every topic in a tree (root included). */
export function countTemplateNodes(root: Topic): number {
  let count = 0
  walk(root, () => count++)
  return count
}

const searchCorpusCache = new WeakMap<object, string>()

function searchCorpus(template: TemplateSource): string {
  const cached = searchCorpusCache.get(template)
  if (cached !== undefined) return cached
  let corpus = (
    template.name +
    ' ' +
    ((template as Partial<Template>).description ?? '') +
    ' ' +
    ((template as Partial<Template>).tags ?? []).join(' ') +
    ' ' +
    ((template as Partial<Template>).category ?? '') +
    ' ' +
    (template as Partial<Template>).id +
    ' ' +
    (template as Partial<Template>).layout
  ).toLowerCase()
  walk(template.root, (node) => {
    corpus += ' ' + node.data.text
    if (node.data.note) corpus += ' ' + node.data.note
    if (node.data.tag) corpus += ' ' + node.data.tag.join(' ')
    for (const summary of [node.data.generalization ?? []].flat()) corpus += ' ' + summary.text
  })
  for (const floating of template.floatingTopics ?? []) corpus += ' ' + floating.text
  searchCorpusCache.set(template, corpus)
  return corpus
}

/**
 * Keep templates in the selected category whose name, description, tags,
 * layout, category, topic text, notes or summaries match every query term.
 * Search is case-insensitive and works for Chinese and English keywords.
 */
export function filterTemplates<T extends TemplateSource>(
  list: readonly T[],
  category: TemplateCategory,
  query = ''
): T[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  return list.filter((template) => {
    if (category !== '全部') {
      const own = (template as { category?: string }).category
      if (own !== category) return false
    }
    if (!terms.length) return true
    const corpus = searchCorpus(template)
    return terms.every((term) => corpus.includes(term))
  })
}

/**
 * Materialise a template into an independent sheet. Deep-clones the tree and
 * re-generates every UID (sheet, topics, summaries, floating topics, frames and
 * relationship targets), so repeated calls never share identifiers.
 */
export function instantiateTemplate(template: TemplateSource): SheetData {
  const root = structuredClone(template.root)
  const uids = new Map<string, string>()
  walk(root, (node) => {
    const fresh = uid()
    uids.set(node.data.uid, fresh)
    node.data.uid = fresh
  })
  walk(root, (node) => {
    for (const summary of [node.data.generalization ?? []].flat()) summary.uid = uid()
    const frame = node.data.outerFrame
    if (frame) {
      const groupId = uids.get('frame:' + frame.groupId) ?? uid()
      uids.set('frame:' + frame.groupId, groupId)
      frame.groupId = groupId
    }
  })
  walk(root, (node) => {
    const data = node.data
    if (data.associativeLineTargets)
      data.associativeLineTargets = data.associativeLineTargets.map((id) => uids.get(id) ?? id)
    if (data.associativeLineText)
      data.associativeLineText = Object.fromEntries(
        Object.entries(data.associativeLineText).map(([id, text]) => [uids.get(id) ?? id, text])
      )
  })
  const sheet: SheetData = {
    id: uid(),
    title: template.name,
    layout: template.layout,
    theme: template.theme,
    root
  }
  if (template.floatingTopics?.length)
    sheet.floatingTopics = structuredClone(template.floatingTopics).map((floating) => ({
      ...floating,
      uid: uid()
    }))
  return sheet
}
