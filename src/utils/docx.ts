import JSZip from 'jszip'
import type { SheetData, Topic, TopicData, Workbook } from '../model'
import {
  escapeXmlAttribute,
  escapeXmlText,
  formattedTags,
  summariesOf,
  XML_DECLARATION
} from './ooxml'

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const REL = 'http://schemas.openxmlformats.org/package/2006/relationships'
const OFFICE_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const CONTENT_TYPES = 'http://schemas.openxmlformats.org/package/2006/content-types'

type RunStyle = {
  style?: string
  bold?: boolean
  italic?: boolean
  color?: string
  size?: number
  underline?: boolean
}

type Relationship = { id: string; type: string; target: string; external?: boolean }

function runProperties(style: RunStyle = {}): string {
  let xml = ''
  if (style.style) xml += '<w:rStyle w:val="' + style.style + '"/>'
  if (style.bold) xml += '<w:b/><w:bCs/>'
  if (style.italic) xml += '<w:i/><w:iCs/>'
  if (style.color) xml += '<w:color w:val="' + style.color + '"/>'
  if (style.size) xml += '<w:sz w:val="' + style.size + '"/><w:szCs w:val="' + style.size + '"/>'
  if (style.underline) xml += '<w:u w:val="single"/>'
  return xml
}

/** A run that keeps authored line breaks as Word breaks. */
function run(text: string | undefined, style: RunStyle = {}): string {
  const properties = runProperties(style)
  const lines = String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
  const body = lines
    .map((line, index) => (index ? '<w:br/>' : '') + '<w:t xml:space="preserve">' + escapeXmlText(line) + '</w:t>')
    .join('')
  return '<w:r>' + (properties ? '<w:rPr>' + properties + '</w:rPr>' : '') + body + '</w:r>'
}

function paragraph(content: string, style?: string, extraProperties = ''): string {
  const properties = (style ? '<w:pStyle w:val="' + style + '"/>' : '') + extraProperties
  return '<w:p>' + (properties ? '<w:pPr>' + properties + '</w:pPr>' : '') + content + '</w:p>'
}

function contentTypes(): string {
  return [
    XML_DECLARATION,
    '<Types xmlns="' + CONTENT_TYPES + '">',
    '  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
    '  <Default Extension="xml" ContentType="application/xml"/>',
    '  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>',
    '  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>',
    '</Types>',
    ''
  ].join('\n')
}

function packageRelationships(): string {
  return [
    XML_DECLARATION,
    '<Relationships xmlns="' + REL + '">',
    '  <Relationship Id="rId1" Type="' + OFFICE_REL + '/officeDocument" Target="word/document.xml"/>',
    '</Relationships>',
    ''
  ].join('\n')
}

function documentRelationships(relationships: Relationship[]): string {
  const lines = relationships.map(
    (rel) =>
      '  <Relationship Id="' +
      rel.id +
      '" Type="' +
      rel.type +
      '" Target="' +
      escapeXmlAttribute(rel.target) +
      '"' +
      (rel.external ? ' TargetMode="External"' : '') +
      '/>'
  )
  return [XML_DECLARATION, '<Relationships xmlns="' + REL + '">', ...lines, '</Relationships>', ''].join('\n')
}

function stylesXml(): string {
  return [
    XML_DECLARATION,
    '<w:styles xmlns:w="' + W + '">',
    '  <w:docDefaults>',
    '    <w:rPrDefault>',
    '      <w:rPr>',
    '        <w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Microsoft YaHei" w:cs="Calibri"/>',
    '        <w:color w:val="1F2937"/>',
    '        <w:sz w:val="22"/><w:szCs w:val="22"/>',
    '        <w:lang w:val="en-US" w:eastAsia="zh-CN"/>',
    '      </w:rPr>',
    '    </w:rPrDefault>',
    '    <w:pPrDefault>',
    '      <w:pPr><w:spacing w:after="100" w:line="300" w:lineRule="auto"/></w:pPr>',
    '    </w:pPrDefault>',
    '  </w:docDefaults>',
    '  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">',
    '    <w:name w:val="Normal"/><w:qFormat/>',
    '  </w:style>',
    '  <w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont">',
    '    <w:name w:val="Default Paragraph Font"/><w:uiPriority w:val="1"/><w:semiHidden/><w:unhideWhenUsed/>',
    '  </w:style>',
    '  <w:style w:type="paragraph" w:styleId="Heading1">',
    '    <w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/>',
    '    <w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="320" w:after="140"/><w:outlineLvl w:val="0"/></w:pPr>',
    '    <w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Microsoft YaHei" w:cs="Calibri"/><w:b/><w:bCs/><w:color w:val="1F3864"/><w:sz w:val="36"/><w:szCs w:val="36"/></w:rPr>',
    '  </w:style>',
    '  <w:style w:type="paragraph" w:styleId="Heading2">',
    '    <w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="9"/><w:unhideWhenUsed/><w:qFormat/>',
    '    <w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="260" w:after="100"/><w:outlineLvl w:val="1"/></w:pPr>',
    '    <w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Microsoft YaHei" w:cs="Calibri"/><w:b/><w:bCs/><w:color w:val="1F4E79"/><w:sz w:val="30"/><w:szCs w:val="30"/></w:rPr>',
    '  </w:style>',
    '  <w:style w:type="paragraph" w:styleId="Heading3">',
    '    <w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="9"/><w:unhideWhenUsed/><w:qFormat/>',
    '    <w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="200" w:after="80"/><w:outlineLvl w:val="2"/></w:pPr>',
    '    <w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Microsoft YaHei" w:cs="Calibri"/><w:b/><w:bCs/><w:color w:val="1F4E79"/><w:sz w:val="26"/><w:szCs w:val="26"/></w:rPr>',
    '  </w:style>',
    '  <w:style w:type="paragraph" w:styleId="SheetLabel">',
    '    <w:name w:val="Sheet Label"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/>',
    '    <w:pPr><w:keepNext/><w:spacing w:before="100" w:after="80"/></w:pPr>',
    '    <w:rPr><w:color w:val="6B7280"/><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr>',
    '  </w:style>',
    '  <w:style w:type="paragraph" w:styleId="MindMapBullet">',
    '    <w:name w:val="MindMap Bullet"/><w:basedOn w:val="Normal"/>',
    '    <w:pPr><w:spacing w:before="40" w:after="40" w:line="280" w:lineRule="auto"/></w:pPr>',
    '  </w:style>',
    '  <w:style w:type="paragraph" w:styleId="MindMapMeta">',
    '    <w:name w:val="MindMap Meta"/><w:basedOn w:val="Normal"/>',
    '    <w:pPr><w:spacing w:before="20" w:after="20"/></w:pPr>',
    '    <w:rPr><w:color w:val="4B5563"/><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr>',
    '  </w:style>',
    '  <w:style w:type="paragraph" w:styleId="MindMapNote">',
    '    <w:name w:val="MindMap Note"/><w:basedOn w:val="Normal"/>',
    '    <w:pPr><w:spacing w:before="40" w:after="120"/></w:pPr>',
    '    <w:rPr><w:color w:val="6B7280"/><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr>',
    '  </w:style>',
    '  <w:style w:type="character" w:styleId="Hyperlink">',
    '    <w:name w:val="Hyperlink"/><w:basedOn w:val="DefaultParagraphFont"/><w:uiPriority w:val="99"/><w:unhideWhenUsed/>',
    '    <w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr>',
    '  </w:style>',
    '</w:styles>',
    ''
  ].join('\n')
}

function indent(depth: number) {
  return Math.min(7200, Math.max(360, depth * 360))
}

function headingStyle(depth: number) {
  return depth === 0 ? 'Heading1' : depth === 1 ? 'Heading2' : depth === 2 ? 'Heading3' : 'MindMapBullet'
}

function documentXml(book: Workbook): { xml: string; relationships: Relationship[] } {
  const relationships: Relationship[] = []
  let relationshipId = 0
  const nextRelationship = () => 'rId' + ++relationshipId
  const stylesRelId = nextRelationship()
  relationships.push({
    id: stylesRelId,
    type: OFFICE_REL + '/styles',
    target: 'styles.xml'
  })
  const hyperlinkIds = new Map<string, string>()
  const hyperlinkRelationship = (target: string) => {
    let id = hyperlinkIds.get(target)
    if (!id) {
      id = nextRelationship()
      hyperlinkIds.set(target, id)
      relationships.push({ id, type: OFFICE_REL + '/hyperlink', target, external: true })
    }
    return id
  }

  const body: string[] = []
  const pageBreak = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'

  function metadata(depth: number, text: string, style = 'MindMapMeta') {
    body.push(
      paragraph(
        run(text),
        style,
        '<w:ind w:left="' + indent(depth) + '"/>'
      )
    )
  }

  function topic(node: Topic, depth: number) {
    const data = node.data
    if (depth <= 2) body.push(paragraph(run(data.text ?? ''), headingStyle(depth)))
    else {
      body.push(
        paragraph(
          run('• ') + run(data.text ?? ''),
          'MindMapBullet',
          '<w:ind w:left="' + Math.min(7200, depth * 360) + '" w:hanging="260"/>'
        )
      )
    }
    const tags = formattedTags(data)
    if (tags) metadata(depth, '标签：' + tags)
    if (data.formula?.trim()) metadata(depth, '公式：' + data.formula.trim())
    if (data.hyperlink?.trim()) {
      const target = data.hyperlink.trim()
      if (/^https?:\/\//i.test(target)) {
        const id = hyperlinkRelationship(target)
        const label = data.hyperlinkTitle?.trim() || target
        body.push(
          paragraph(
            run('链接：') +
              '<w:hyperlink r:id="' +
              id +
              '" w:history="1">' +
              run(label, { style: 'Hyperlink' }) +
              '</w:hyperlink>',
            'MindMapMeta',
            '<w:ind w:left="' + indent(depth) + '"/>'
          )
        )
      } else metadata(depth, '链接：' + target)
    }
    if (data.note?.trim()) {
      body.push(
        paragraph(
          run('备注：' + data.note),
          'MindMapNote',
          '<w:ind w:left="' + Math.min(7560, indent(depth) + 360) + '"/>'
        )
      )
    }
    for (const child of node.children) topic(child, depth + 1)
    for (const summary of summariesOf(data)) {
      if (summary.text?.trim()) metadata(depth, '概要：' + summary.text.trim())
    }
  }

  book.sheets.forEach((sheet: SheetData, index: number) => {
    if (index) body.push(pageBreak)
    if (book.sheets.length > 1) body.push(paragraph(run('工作表：' + sheet.title), 'SheetLabel'))
    topic(sheet.root, 0)
    if (sheet.floatingTopics?.length) {
      body.push(paragraph(run('自由主题'), 'Heading2'))
      for (const ft of sheet.floatingTopics) {
        body.push(
          paragraph(
            run('• ') + run(ft.text ?? ''),
            'MindMapBullet',
            '<w:ind w:left="360" w:hanging="260"/>'
          )
        )
      }
    }
  })

  const section =
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/><w:cols w:space="708"/><w:docGrid w:linePitch="312"/></w:sectPr>'
  const xml = [
    XML_DECLARATION,
    '<w:document xmlns:w="' + W + '" xmlns:r="' + R + '">',
    '  <w:body>',
    ...body.map((line) => '    ' + line),
    '    ' + section,
    '  </w:body>',
    '</w:document>',
    ''
  ].join('\n')
  return { xml, relationships }
}

/** Generate a standards-compliant WordprocessingML (.docx) package in memory. */
export async function exportDocx(book: Workbook): Promise<Uint8Array> {
  const document = documentXml(book)
  const zip = new JSZip()
  zip.file('[Content_Types].xml', contentTypes())
  zip.file('_rels/.rels', packageRelationships())
  zip.file('word/document.xml', document.xml)
  zip.file('word/_rels/document.xml.rels', documentRelationships(document.relationships))
  zip.file('word/styles.xml', stylesXml())
  return zip.generateAsync({
    type: 'uint8array',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 }
  })
}
