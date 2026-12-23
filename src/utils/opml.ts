import type { FloatingTopic, SheetData, Topic, TopicData, Workbook } from '../model'
import { escapeXmlAttribute, formattedTags, summariesOf } from './ooxml'

const INDENT = '  '
const OPML_DECLARATION = '<?xml version="1.0" encoding="UTF-8"?>'

/** The combined OPML `_note`: notes plus the metadata that OPML has no native field for. */
function noteAttribute(data: TopicData): string {
  const parts: string[] = []
  if (data.note?.trim()) parts.push(data.note)
  const tags = formattedTags(data)
  if (tags) parts.push('标签：' + tags)
  if (data.formula?.trim()) parts.push('公式：' + data.formula.trim())
  for (const summary of summariesOf(data)) {
    if (summary.text?.trim()) parts.push('概要：' + summary.text.trim())
  }
  return parts.join('\n')
}

function outline(topic: Topic, depth: number): string {
  const { data, children } = topic
  const pad = INDENT.repeat(depth)
  const attributes = ['text="' + escapeXmlAttribute(data.text ?? '') + '"']
  const note = noteAttribute(data)
  if (note) attributes.push('_note="' + escapeXmlAttribute(note) + '"')
  const url = typeof data.hyperlink === 'string' ? data.hyperlink.trim() : ''
  if (/^https?:\/\//i.test(url)) attributes.push('url="' + escapeXmlAttribute(url) + '"')
  const open = '<outline ' + attributes.join(' ') + '>'
  if (!children.length) return pad + open.slice(0, -1) + '/>'
  return (
    pad +
    open +
    '\n' +
    children.map((child) => outline(child, depth + 1)).join('\n') +
    '\n' +
    pad +
    '</outline>'
  )
}

function floatingOutline(items: FloatingTopic[], depth: number): string {
  const pad = INDENT.repeat(depth)
  return [
    pad + '<outline text="自由主题">',
    ...items.map(
      (ft) =>
        INDENT.repeat(depth + 1) +
        '<outline text="' +
        escapeXmlAttribute(ft.text ?? '') +
        '"/>'
    ),
    pad + '</outline>'
  ].join('\n')
}

/** The tree plus, when present, a `自由主题` group holding the detached topics. */
function sheetOutline(sheet: SheetData, depth: number): string {
  const parts = [outline(sheet.root, depth)]
  if (sheet.floatingTopics?.length) parts.push(floatingOutline(sheet.floatingTopics, depth))
  return parts.join('\n')
}

/** Export a workbook as UTF-8 OPML 2.0. A single sheet is placed directly under <body>. */
export function exportOpml(book: Workbook): string {
  const sheets = book.sheets
  const body = sheets
    .map((sheet) =>
      sheets.length === 1
        ? sheetOutline(sheet, 2)
        : INDENT.repeat(2) +
          '<outline text="' +
          escapeXmlAttribute(sheet.title) +
          '">\n' +
          sheetOutline(sheet, 3) +
          '\n' +
          INDENT.repeat(2) +
          '</outline>'
    )
    .join('\n')
  return [
    OPML_DECLARATION,
    '<opml version="2.0">',
    INDENT + '<head>',
    INDENT.repeat(2) + '<title>思维导图</title>',
    INDENT + '</head>',
    INDENT + '<body>',
    body,
    INDENT + '</body>',
    '</opml>',
    ''
  ]
    .filter((line, index, lines) => line !== '' || index === lines.length - 1)
    .join('\n')
}
