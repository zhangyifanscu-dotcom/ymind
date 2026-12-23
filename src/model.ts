export const layouts = {
  mindMap: '思维导图',
  logicalStructure: '逻辑结构图',
  logicalStructureLeft: '向左逻辑图',
  organizationStructure: '组织结构图',
  catalogOrganization: '目录组织图',
  fishbone: '鱼骨图',
  timeline: '时间轴'
}
export type Layout = keyof typeof layouts
export const themes = {
  classic: {
    name: '经典多彩',
    bg: '#fafbfc',
    root: '#293957',
    colors: ['#4385ee', '#ed7958', '#16b69b', '#a175e5', '#edab38', '#e76697']
  },
  blue: {
    name: '商务蓝',
    bg: '#f5f8ff',
    root: '#17469a',
    colors: ['#3275ef', '#51aeef', '#536ad8', '#2d8dc9']
  },
  green: {
    name: '清新绿',
    bg: '#f7fcf8',
    root: '#19745d',
    colors: ['#18ad8b', '#87ba50', '#31a8ba', '#419879']
  },
  orange: {
    name: '暖阳橙',
    bg: '#fffaf4',
    root: '#be5426',
    colors: ['#ec8841', '#ecb533', '#f36655', '#e59967']
  },
  light: { name: '极简白', bg: '#ffffff', root: '#323844', colors: ['#697486', '#9da6b5', '#555f6f'] },
  dark: {
    name: '深邃黑',
    bg: '#202530',
    root: '#54647d',
    colors: ['#629cff', '#f09769', '#3dc8ae', '#b592f7', '#fac34e', '#ff8caa']
  }
}
export type Theme = keyof typeof themes
export type Line = 'curve' | 'straight' | 'direct'
export type Summary = { uid?: string; text: string; range?: [number, number] | null }
export interface TopicAudio {
  name: string
  mime: string
  dataBase64: string
  duration?: number
}
export interface TopicAttachment {
  id: string
  name: string
  mime: string
  size: number
  dataBase64: string
}
export interface TopicData {
  uid: string
  text: string
  expand?: boolean
  dir?: 'left' | 'right'
  icon?: string[]
  tag?: string[]
  note?: string
  hyperlink?: string
  hyperlinkTitle?: string
  image?: string
  imageTitle?: string
  imageSize?: { width: number; height: number; custom?: boolean }
  /** LaTeX source; rendered with KaTeX in the inspector and presentation overlay. */
  formula?: string
  audio?: TopicAudio
  attachments?: TopicAttachment[]
  generalization?: Summary[] | Summary
  outerFrame?: { groupId: string; text?: string }
  associativeLineTargets?: string[]
  associativeLineText?: Record<string, string>
  fillColor?: string
  color?: string
  fontSize?: number
  fontWeight?: string
  fontStyle?: string
  borderColor?: string
  borderWidth?: number
  borderRadius?: number
  shape?: string
}
/** A free-floating topic positioned in map (draw-layer) coordinates. */
export interface FloatingTopic {
  uid: string
  text: string
  x: number
  y: number
  fillColor?: string
  color?: string
}
export interface Topic {
  data: TopicData
  children: Topic[]
}
export interface SheetData {
  id: string
  title: string
  layout: Layout
  theme: Theme
  root: Topic
  background?: string
  line?: Line
  /** Native Xmind `rootTopic.children.detached` topics. */
  floatingTopics?: FloatingTopic[]
}
export interface Workbook {
  sheets: SheetData[]
}
export const uid = () => crypto.randomUUID().replaceAll('-', '')
export function topic(text: string, children: Topic[] = []): Topic {
  return { data: { text, uid: uid() }, children }
}
export function newSheet(index: number): SheetData {
  return { id: uid(), title: '画布 ' + index, layout: 'mindMap', theme: 'classic', root: topic('中心主题') }
}
export function example(): Workbook {
  const branch = (text: string, ...items: string[]) =>
    topic(
      text,
      items.map((x) => topic(x))
    )
  const sheet = newSheet(1)
  sheet.root = topic('产品发布计划', [
    branch('产品设计', '交互原型', '视觉设计', '可用性测试'),
    branch('目标定位', '用户画像', '核心价值', '竞品分析'),
    branch('开发实施', '技术方案', '功能开发', '联调测试'),
    branch('市场推广', '品牌传播', '渠道投放', '发布会筹备'),
    branch('上线准备', '验收清单', '灰度发布', '正式上线'),
    branch('复盘分析', '数据追踪', '用户反馈', '迭代优化')
  ])
  sheet.root.children[0].children[0].data.icon = ['priority_1']
  sheet.root.children[2].children[1].data.icon = ['progress_5']
  sheet.root.children[1].children[1].data.icon = ['star_yellow']
  sheet.root.children[3].children[2].data.icon = ['flag_red']
  return { sheets: [sheet] }
}
export function walk(root: Topic, visit: (topic: Topic) => void) {
  visit(root)
  root.children.forEach((child) => walk(child, visit))
}
export function duplicate(sheet: SheetData): SheetData {
  const copy = structuredClone(sheet)
  copy.id = uid()
  copy.title += ' 副本'
  const ids = new Map<string, string>()
  walk(copy.root, ({ data }) => {
    ids.set(data.uid, uid())
    data.uid = ids.get(data.uid)!
    for (const summary of [data.generalization ?? []].flat()) summary.uid = uid()
  })
  walk(copy.root, ({ data }) => {
    if (data.associativeLineTargets)
      data.associativeLineTargets = data.associativeLineTargets.map((id) => ids.get(id) ?? id)
    if (data.associativeLineText)
      data.associativeLineText = Object.fromEntries(
        Object.entries(data.associativeLineText).map(([id, text]) => [ids.get(id) ?? id, text])
      )
  })
  return copy
}
