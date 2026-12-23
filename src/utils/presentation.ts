import type { SheetData, Topic, TopicData } from '../model'

/** A second-level topic earns its own slide once it carries this many children. */
export const DETAIL_CHILD_THRESHOLD = 2
/** Notes longer than this many characters also earn a dedicated slide. */
export const LONG_NOTE_LENGTH = 80

export type PresentationSlideKind = 'cover' | 'branch' | 'detail'

export interface PresentationAudio {
  name: string
  duration?: number
}
export interface PresentationAttachment {
  name: string
  size: number
}

/**
 * A topic as it appears inside a slide. `children` holds the children that are
 * rendered inline (one nested list level); `hidden` counts direct children
 * that fall beyond the inline depth limit.
 */
export interface PresentationTopic {
  uid: string
  text: string
  icons: string[]
  tags: string[]
  note?: string
  hyperlink?: string
  hyperlinkTitle?: string
  image?: string
  imageTitle?: string
  formula?: string
  audio?: PresentationAudio
  attachments?: PresentationAttachment[]
  children: PresentationTopic[]
  hidden: number
  /** A dedicated detail slide exists for this topic. */
  detail: boolean
}

export interface PresentationSlide {
  id: string
  kind: PresentationSlideKind
  sheetTitle: string
  /** Root-first trail including the current topic. Empty for the cover. */
  breadcrumb: string[]
  title: string
  topicUid: string
  icons: string[]
  tags: string[]
  note?: string
  hyperlink?: string
  hyperlinkTitle?: string
  image?: string
  imageTitle?: string
  formula?: string
  audio?: PresentationAudio
  attachments?: PresentationAttachment[]
  /** Cover only: titles of the first-level branches. */
  overview: string[]
  /** Cards shown on the slide; every card may carry one nested list level. */
  children: PresentationTopic[]
}

interface TopicMeta {
  icons: string[]
  tags: string[]
  note?: string
  hyperlink?: string
  hyperlinkTitle?: string
  image?: string
  imageTitle?: string
  formula?: string
  audio?: PresentationAudio
  attachments?: PresentationAttachment[]
}

const EMPTY_IDS: ReadonlySet<string> = new Set()

const titleOf = (data: TopicData) => data.text?.trim() || '未命名主题'
const iconsOf = (data: TopicData) => [...(data.icon ?? [])]
const tagsOf = (data: TopicData) => [...(data.tag ?? [])]

function metaOf(data: TopicData): TopicMeta {
  const meta: TopicMeta = { icons: iconsOf(data), tags: tagsOf(data) }
  if (data.note && data.note.trim()) meta.note = data.note
  if (data.hyperlink) meta.hyperlink = data.hyperlink
  if (data.hyperlinkTitle) meta.hyperlinkTitle = data.hyperlinkTitle
  if (data.image) meta.image = data.image
  if (data.imageTitle) meta.imageTitle = data.imageTitle
  if (data.formula?.trim()) meta.formula = data.formula.trim()
  // Never copy the (potentially large) base64 payload into slides: only a small badge.
  if (data.audio?.dataBase64)
    meta.audio = {
      name: data.audio.name || '语音备注',
      ...(data.audio.duration && data.audio.duration > 0 ? { duration: data.audio.duration } : {})
    }
  if (data.attachments?.length)
    meta.attachments = data.attachments.map((attachment) => ({
      name: attachment.name || '附件',
      size: attachment.size || 0
    }))
  return meta
}

/** True when a second-level topic is too dense (or too visual) to stay inline. */
export function needsDetailSlide(topic: Topic): boolean {
  const note = topic.data.note?.trim() ?? ''
  return (
    (topic.children?.length ?? 0) >= DETAIL_CHILD_THRESHOLD ||
    Boolean(topic.data.image) ||
    note.length > LONG_NOTE_LENGTH
  )
}

function toPresentationTopic(
  node: Topic,
  inlineDepth: number,
  detailIds: ReadonlySet<string>
): PresentationTopic {
  const data = node.data
  const allChildren = node.children ?? []
  const children = inlineDepth > 0 ? allChildren.map((child) => toPresentationTopic(child, inlineDepth - 1, detailIds)) : []
  return {
    uid: data.uid,
    text: titleOf(data),
    ...metaOf(data),
    children,
    hidden: inlineDepth > 0 ? 0 : allChildren.length,
    detail: detailIds.has(data.uid)
  }
}

/**
 * Turn one sheet's mind map tree into a presentation deck.
 *
 * - `cover`: the root topic with its metadata and an overview of the branches.
 * - `branch`: one per first-level branch, with its second-level topics inline.
 * - `detail`: a focused slide for every dense second-level topic.
 *
 * The builder is pure: it never mutates the sheet and the result contains no
 * references to the source data.
 */
export function buildSlides(sheet: SheetData): PresentationSlide[] {
  const root = sheet.root
  const rootTitle = titleOf(root.data)
  const branches = root.children ?? []
  const slides: PresentationSlide[] = [
    {
      id: `${sheet.id}:cover`,
      kind: 'cover',
      sheetTitle: sheet.title,
      breadcrumb: [],
      title: rootTitle,
      topicUid: root.data.uid,
      ...metaOf(root.data),
      overview: branches.map((branch) => titleOf(branch.data)),
      children: []
    }
  ]

  branches.forEach((branch, branchIndex) => {
    const branchTitle = titleOf(branch.data)
    const secondLevel = branch.children ?? []
    const denseTopics = secondLevel.filter(needsDetailSlide)
    const detailIds = new Set(denseTopics.map((topic) => topic.data.uid))

    slides.push({
      id: `${sheet.id}:branch:${branchIndex}:${branch.data.uid}`,
      kind: 'branch',
      sheetTitle: sheet.title,
      breadcrumb: [rootTitle, branchTitle],
      title: branchTitle,
      topicUid: branch.data.uid,
      ...metaOf(branch.data),
      overview: [],
      children: secondLevel.map((child) => toPresentationTopic(child, 1, detailIds))
    })

    denseTopics.forEach((topic) => {
      slides.push({
        id: `${sheet.id}:detail:${branchIndex}:${topic.data.uid}`,
        kind: 'detail',
        sheetTitle: sheet.title,
        breadcrumb: [rootTitle, branchTitle, titleOf(topic.data)],
        title: titleOf(topic.data),
        topicUid: topic.data.uid,
        ...metaOf(topic.data),
        overview: [],
        children: (topic.children ?? []).map((child) => toPresentationTopic(child, 1, EMPTY_IDS))
      })
    })
  })

  return slides
}
