/**
 * Pure helpers for reading and editing a mind-map Topic tree for AI actions.
 * Every mutating helper returns a deep-cloned tree: the live book / simple-mind-map
 * state is never mutated in place.
 */
import { uid, type Summary, type Topic } from '../model'
import type { AiSummary } from './aiPrompts'

export function findTopic(root: Topic, id: string): Topic | undefined {
  if (root.data.uid === id) return root
  for (const child of root.children) {
    const found = findTopic(child, id)
    if (found) return found
  }
  return undefined
}

/** Path from the root down to (and including) the topic with `id`. */
export function findTopicPath(root: Topic, id: string): Topic[] | undefined {
  if (root.data.uid === id) return [root]
  for (const child of root.children) {
    const path = findTopicPath(child, id)
    if (path) return [root, ...path]
  }
  return undefined
}

export interface AiNodeContext {
  topic: string
  /** Root → … → selected topic titles. */
  path: string[]
  siblings: string[]
  children: string[]
  outline: string
  note: string
}

export function subtreeOutline(root: Topic, maxLines = 120, maxChars = 6000): string {
  const lines: string[] = []
  let chars = 0
  const visit = (node: Topic, depth: number) => {
    if (lines.length >= maxLines || chars >= maxChars) return
    const text = (node.data.text || '未命名主题').replace(/\s+/g, ' ').trim()
    const line = '  '.repeat(depth) + '- ' + text
    lines.push(line)
    chars += line.length + 1
    for (const child of node.children) visit(child, depth + 1)
  }
  visit(root, 0)
  let outline = lines.join('\n')
  if (chars > maxChars) outline = outline.slice(0, maxChars)
  if (lines.length >= maxLines || chars > maxChars) outline += '\n…'
  return outline
}

/** Gather the selected topic + ancestor path + siblings + children for a prompt. */
export function aiNodeContext(root: Topic, id: string): AiNodeContext | undefined {
  const path = findTopicPath(root, id)
  if (!path) return undefined
  const node = path[path.length - 1]
  const parent = path.length > 1 ? path[path.length - 2] : undefined
  return {
    topic: node.data.text,
    path: path.map((item) => item.data.text),
    siblings: (parent?.children ?? [])
      .filter((item) => item.data.uid !== id)
      .map((item) => item.data.text),
    children: node.children.map((item) => item.data.text),
    outline: subtreeOutline(node),
    note: node.data.note ?? ''
  }
}

function cloneWithTarget(root: Topic, id: string): { next: Topic; target: Topic } {
  const next = structuredClone(root)
  const target = findTopic(next, id)
  if (!target) throw new Error('未找到所选主题，可能已被删除，请重新选择')
  return { next, target }
}

/** Append generated children under the selected topic and make sure it is expanded. */
export function appendChildrenToTopic(root: Topic, id: string, children: Topic[]): Topic {
  if (!children.length) throw new Error('没有可添加的子节点')
  const { next, target } = cloneWithTarget(root, id)
  target.children = [...target.children, ...structuredClone(children)]
  if (target.data.expand === false) target.data.expand = true
  return next
}

export function formatAiSummary(summary: AiSummary): string {
  const text = summary.summary.trim()
  const points = summary.keyPoints.map((item) => item.trim()).filter(Boolean)
  return points.length ? text + '\n' + points.map((point) => '· ' + point).join('\n') : text
}

/**
 * Add or update the generalization summary on the selected topic. A root
 * topic cannot carry a generalization, so its note is written instead.
 */
export function setTopicSummary(root: Topic, id: string, summary: string | AiSummary): Topic {
  const text = typeof summary === 'string' ? summary.trim() : formatAiSummary(summary)
  if (!text) throw new Error('概要内容不能为空')
  const { next, target } = cloneWithTarget(root, id)
  if (next.data.uid === id) {
    target.data.note = text
    return next
  }
  const existing = [target.data.generalization ?? []].flat().filter(Boolean) as Summary[]
  const first = existing[0]
  target.data.generalization = [
    { uid: first?.uid ?? uid(), text, range: first?.range ?? null }
  ]
  return next
}

export function setTopicNote(root: Topic, id: string, note: string): Topic {
  const text = note.trim()
  if (!text) throw new Error('备注内容不能为空')
  const { next, target } = cloneWithTarget(root, id)
  target.data.note = text
  return next
}

export function setTopicText(root: Topic, id: string, text: string): Topic {
  const value = text.trim()
  if (!value) throw new Error('主题文字不能为空')
  const { next, target } = cloneWithTarget(root, id)
  target.data.text = value
  return next
}
