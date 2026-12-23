import { describe, expect, it } from 'vitest'
import { newSheet, topic, type SheetData, type Topic } from '../src/model'
import {
  buildSlides,
  DETAIL_CHILD_THRESHOLD,
  LONG_NOTE_LENGTH,
  needsDetailSlide,
  type PresentationTopic
} from '../src/utils/presentation'

const ROOT_IMG = 'data:image/png;base64,cm9vdA=='
const BRANCH_IMG = 'data:image/png;base64,YnJhbmNo'
const CHANNEL_IMG = 'data:image/png;base64,Y2hhbm5lbA=='
const ART_IMG = 'data:image/png;base64,YXJ0'

const titles = (topics: PresentationTopic[]) => topics.map((item) => item.text)

function sheetOf(root: Topic, title = '年度规划'): SheetData {
  return { ...newSheet(1), title, root }
}

function branch(root: Topic, text: string): Topic {
  const node = topic(text)
  root.children.push(node)
  return node
}

/** A map with a rich root, two first-level branches and dense second-level topics. */
function multiLevelSheet(): SheetData {
  const root = topic('年度计划')
  root.data.note = '根备注'
  root.data.tag = ['年度', '重点']
  root.data.image = ROOT_IMG
  root.data.icon = ['flag_red']

  const market = branch(root, '市场拓展')
  market.data.icon = ['star_yellow']
  market.data.tag = ['增长']
  market.data.note = '市场分支备注'
  market.data.hyperlink = 'https://example.org/market'
  market.data.hyperlinkTitle = '市场方案'
  market.data.image = BRANCH_IMG

  const channel = topic('渠道投放')
  channel.data.icon = ['priority_1']
  channel.data.tag = ['核心']
  channel.data.note = '渠道备注'
  channel.data.hyperlink = 'https://example.org/channel'
  channel.data.image = CHANNEL_IMG
  const online = topic('线上广告', [topic('搜索广告'), topic('信息流广告')])
  channel.children = [online, topic('线下活动'), topic('合作渠道', [topic('代理商')])]
  market.children.push(channel)

  market.children.push(topic('品牌建设', [topic('视觉升级')]))

  const review = topic('深度复盘', [topic('数据回顾'), topic('经验沉淀')])
  review.data.note = '复盘'.repeat(LONG_NOTE_LENGTH)
  review.data.tag = ['复盘']
  review.data.hyperlink = 'https://example.org/review'
  market.children.push(review)

  const photo = topic('产品照片')
  photo.data.image = ART_IMG
  photo.data.imageTitle = '产品主视觉'
  market.children.push(photo)

  const product = branch(root, '产品研发')
  const tech = topic('技术方案')
  tech.data.note = '架构与接口分工'
  tech.data.tag = ['研发']
  tech.children = [topic('架构设计'), topic('接口设计')]
  product.children = [tech, topic('质量保障', [topic('自动化测试')])]

  branch(root, '个人成长')

  return sheetOf(root)
}

describe('presentation slide builder', () => {
  it('turns a root-only sheet into a single cover slide', () => {
    const root = topic('唯一主题')
    root.data.note = '只有根节点'
    root.data.tag = ['唯一']
    root.data.image = ROOT_IMG
    const sheet = sheetOf(root, '单页画布')

    const slides = buildSlides(sheet)

    expect(slides).toHaveLength(1)
    expect(slides[0]).toMatchObject({
      kind: 'cover',
      title: '唯一主题',
      sheetTitle: '单页画布',
      breadcrumb: [],
      overview: [],
      children: [],
      note: '只有根节点',
      tags: ['唯一'],
      image: ROOT_IMG
    })
    expect(slides[0].topicUid).toBe(root.data.uid)
  })

  it('builds cover, branch and detail slides for a multi-level map', () => {
    const sheet = multiLevelSheet()
    const slides = buildSlides(sheet)

    expect(slides.map((slide) => slide.kind)).toEqual([
      'cover',
      'branch',
      'detail',
      'detail',
      'detail',
      'branch',
      'detail',
      'branch'
    ])
    expect(slides.map((slide) => slide.title)).toEqual([
      '年度计划',
      '市场拓展',
      '渠道投放',
      '深度复盘',
      '产品照片',
      '产品研发',
      '技术方案',
      '个人成长'
    ])
    expect(new Set(slides.map((slide) => slide.id)).size).toBe(slides.length)
  })

  it('keeps root metadata and the first-level overview on the cover', () => {
    const cover = buildSlides(multiLevelSheet())[0]

    expect(cover.kind).toBe('cover')
    expect(cover.title).toBe('年度计划')
    expect(cover.sheetTitle).toBe('年度规划')
    expect(cover.overview).toEqual(['市场拓展', '产品研发', '个人成长'])
    expect(cover.breadcrumb).toEqual([])
    expect(cover.children).toEqual([])
    expect(cover.note).toBe('根备注')
    expect(cover.tags).toEqual(['年度', '重点'])
    expect(cover.icons).toEqual(['flag_red'])
    expect(cover.image).toBe(ROOT_IMG)
  })

  it('renders first-level metadata and two inline levels on a branch slide', () => {
    const slide = buildSlides(multiLevelSheet()).find((item) => item.title === '市场拓展')!

    expect(slide.kind).toBe('branch')
    expect(slide.breadcrumb).toEqual(['年度计划', '市场拓展'])
    expect(slide.note).toBe('市场分支备注')
    expect(slide.tags).toEqual(['增长'])
    expect(slide.icons).toEqual(['star_yellow'])
    expect(slide.hyperlink).toBe('https://example.org/market')
    expect(slide.hyperlinkTitle).toBe('市场方案')
    expect(slide.image).toBe(BRANCH_IMG)
    expect(titles(slide.children)).toEqual(['渠道投放', '品牌建设', '深度复盘', '产品照片'])

    const [channel, brand, review, photo] = slide.children
    expect(channel.detail).toBe(true)
    expect(brand.detail).toBe(false)
    expect(review.detail).toBe(true)
    expect(photo.detail).toBe(true)

    // Second-level cards keep one nested list level (their direct children).
    expect(titles(channel.children)).toEqual(['线上广告', '线下活动', '合作渠道'])
    expect(channel.note).toBe('渠道备注')
    expect(channel.hyperlink).toBe('https://example.org/channel')
    expect(channel.image).toBe(CHANNEL_IMG)
    expect(channel.children[0].children).toEqual([])
    expect(channel.children[0].hidden).toBe(2)

    expect(titles(brand.children)).toEqual(['视觉升级'])
    expect(review.note?.startsWith('复盘')).toBe(true)
    expect(review.note).toHaveLength(LONG_NOTE_LENGTH * 2)
    expect(photo.image).toBe(ART_IMG)
    expect(photo.imageTitle).toBe('产品主视觉')
  })

  it('generates detail slides for dense second-level topics with full breadcrumbs', () => {
    const slides = buildSlides(multiLevelSheet())
    const detail = slides.find((item) => item.kind === 'detail' && item.title === '渠道投放')!

    expect(detail.breadcrumb).toEqual(['年度计划', '市场拓展', '渠道投放'])
    expect(detail.note).toBe('渠道备注')
    expect(detail.tags).toEqual(['核心'])
    expect(detail.icons).toEqual(['priority_1'])
    expect(detail.hyperlink).toBe('https://example.org/channel')
    expect(detail.image).toBe(CHANNEL_IMG)
    expect(titles(detail.children)).toEqual(['线上广告', '线下活动', '合作渠道'])
    // The detail slide expands one more level than the branch slide did.
    expect(titles(detail.children[0].children)).toEqual(['搜索广告', '信息流广告'])
    expect(detail.children[0].hidden).toBe(0)

    const review = slides.find((item) => item.title === '深度复盘')!
    expect(review.kind).toBe('detail')
    expect(review.breadcrumb).toEqual(['年度计划', '市场拓展', '深度复盘'])
    expect(review.note).toHaveLength(LONG_NOTE_LENGTH * 2)

    const photo = slides.find((item) => item.title === '产品照片')!
    expect(photo.kind).toBe('detail')
    expect(photo.breadcrumb).toEqual(['年度计划', '市场拓展', '产品照片'])
    expect(photo.image).toBe(ART_IMG)
    expect(photo.children).toEqual([])

    const tech = slides.find((item) => item.title === '技术方案')!
    expect(tech.kind).toBe('detail')
    expect(tech.breadcrumb).toEqual(['年度计划', '产品研发', '技术方案'])
    expect(titles(tech.children)).toEqual(['架构设计', '接口设计'])
  })

  it('does not create detail slides for sparse second-level topics', () => {
    const slides = buildSlides(multiLevelSheet())

    expect(slides.some((slide) => slide.title === '品牌建设')).toBe(false)
    expect(slides.some((slide) => slide.title === '质量保障')).toBe(false)

    const quality = slides.find((slide) => slide.title === '产品研发')!.children[1]
    expect(quality.text).toBe('质量保障')
    expect(quality.detail).toBe(false)
    expect(titles(quality.children)).toEqual(['自动化测试'])
  })

  it('handles a branch without children', () => {
    const slide = buildSlides(multiLevelSheet()).find((item) => item.title === '个人成长')!

    expect(slide.kind).toBe('branch')
    expect(slide.breadcrumb).toEqual(['年度计划', '个人成长'])
    expect(slide.children).toEqual([])
  })

  it('uses children, images and long notes as the detail threshold', () => {
    expect(DETAIL_CHILD_THRESHOLD).toBe(2)
    expect(needsDetailSlide(topic('两个子主题', [topic('甲'), topic('乙')]))).toBe(true)
    expect(needsDetailSlide(topic('一个子主题', [topic('甲')]))).toBe(false)

    const atLimit = topic('临界备注')
    atLimit.data.note = '备'.repeat(LONG_NOTE_LENGTH)
    expect(needsDetailSlide(atLimit)).toBe(false)
    const overLimit = topic('长备注')
    overLimit.data.note = '备'.repeat(LONG_NOTE_LENGTH + 1)
    expect(needsDetailSlide(overLimit)).toBe(true)

    const withImage = topic('只有图片')
    withImage.data.image = ART_IMG
    expect(needsDetailSlide(withImage)).toBe(true)

    const decorated = topic('只有标签')
    decorated.data.tag = ['标签']
    decorated.data.hyperlink = 'https://example.org'
    expect(needsDetailSlide(decorated)).toBe(false)
  })

  it('is pure and does not share mutable data with the sheet', () => {
    const sheet = multiLevelSheet()
    const before = structuredClone(sheet)

    const slides = buildSlides(sheet)

    expect(sheet).toEqual(before)
    slides[0].tags.push('改动')
    slides[0].overview.push('改动')
    slides[1].children[0].children.push(slides[1].children[0].children[0])
    expect(sheet).toEqual(before)
  })

  it('carries formula and lightweight audio/attachment badges into slides without base64 payloads', () => {
    const root = topic('公式与媒体')
    const branchNode = branch(root, '公式分支')
    branchNode.data.formula = 'E = mc^2'
    branchNode.data.audio = {
      name: 'voice-note.wav',
      mime: 'audio/wav',
      dataBase64: 'UklGRg==',
      duration: 4
    }
    branchNode.data.attachments = [
      { id: 'a1', name: '季度计划.txt', mime: 'text/plain', size: 31, dataBase64: 'aGVsbG8=' }
    ]
    const child = topic('子公式')
    child.data.formula = '\\frac{a}{b}'
    branchNode.children.push(child)

    const slides = buildSlides(sheetOf(root))
    const slide = slides.find((item) => item.title === '公式分支')!
    expect(slide.formula).toBe('E = mc^2')
    expect(slide.audio).toEqual({ name: 'voice-note.wav', duration: 4 })
    expect(slide.attachments).toEqual([{ name: '季度计划.txt', size: 31 }])
    // The slide builder copies only small badge metadata, never the binary payload.
    expect(JSON.stringify(slides)).not.toContain('UklGRg==')
    expect(JSON.stringify(slides)).not.toContain('aGVsbG8=')
    expect(slide.children[0].formula).toBe('\\frac{a}{b}')
  })
})
