import { describe, expect, it } from 'vitest'
import JSZip from 'jszip'
import { XMLParser, XMLValidator } from 'fast-xml-parser'
import { newSheet, topic, type Workbook } from '../src/model'
import {
  exportDocx,
  exportOpml,
  exportXlsx,
  sanitizeSheetNames
} from '../src/utils/officeExport'
import { buildPrintHtml, isPrintPngDataUrl } from '../src/utils/print'

const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAECAIAAAA8r+mnAAAAFElEQVR4nGN45m4LR86tCMRAPQkAzH0m8dqFjSwAAAAASUVORK5CYII='
const XML_DECLARATION = '<?xml version="1.0" encoding="UTF-8"?>'

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  parseTagValue: false,
  parseAttributeValue: false,
  processEntities: true,
  htmlEntities: true,
  trimValues: false
})

function richBook(): Workbook {
  const first = newSheet(1)
  first.title = '项目:计划/一?*[2026]'
  first.root = topic('产品发布计划', [
    topic('产品设计', [
      topic('交互原型', [topic('筛选交互')]),
      topic('视觉设计')
    ]),
    topic('开发实施', [topic('联调测试')])
  ])
  Object.assign(first.root.data, {
    note: '总备注\n第二行',
    tag: ['年度', '重点'],
    formula: 'E = mc^2',
    hyperlink: 'https://example.org/plan?a=1&b=2',
    hyperlinkTitle: '项目主页',
    generalization: { text: '整体概要' }
  })
  const design = first.root.children[0].children[0]
  Object.assign(design.data, {
    note: '设计备注\n第二行',
    tag: ['原型', '高优'],
    formula: 'x^2 + y^2',
    hyperlink: 'https://example.org/design?a=1&b=2',
    generalization: [{ text: '交互概要' }]
  })
  const second = newSheet(2)
  second.title = '第二张 & <画布>'
  second.root = topic('第二页主题', [topic('第二页分支')])
  return { sheets: [first, second] }
}

async function loadOffice(bytes: Uint8Array) {
  return JSZip.loadAsync(bytes)
}

async function validateAllXml(zip: JSZip) {
  const names = Object.keys(zip.files).filter((name) => /\.(xml|rels)$/i.test(name))
  expect(names.length).toBeGreaterThan(0)
  for (const name of names) {
    const xml = await zip.file(name)!.async('text')
    expect(XMLValidator.validate(xml), name).toBe(true)
  }
}

function paragraphs(xml: string) {
  return (xml.match(/<w:p>[\s\S]*?<\/w:p>/g) ?? []).map((raw) => ({
    raw,
    style: /<w:pStyle w:val="([^"]+)"\/>/.exec(raw)?.[1],
    text: [...raw.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g)].map((match) => match[1]).join('')
  }))
}

describe('OPML export', () => {
  it('writes valid OPML 2.0 with the root directly under body for one sheet', () => {
    const sheet = newSheet(1)
    sheet.title = '不会作为外层节点'
    sheet.root = topic('唯一中心主题', [topic('子主题')])
    const xml = exportOpml({ sheets: [sheet] })
    expect(XMLValidator.validate(xml)).toBe(true)
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true)
    expect(xml).toContain('<opml version="2.0">')
    expect(xml).toContain('<head>')
    expect(xml).toContain('<body>')

    const parsed = parser.parse(xml).opml
    expect(parsed.body.outline['@_text']).toBe('唯一中心主题')
    expect(parsed.body.outline.outline['@_text']).toBe('子主题')
    expect(xml).not.toContain('不会作为外层节点')
  })

  it('emits one top-level outline per sheet for a multi-sheet workbook', () => {
    const book = richBook()
    const xml = exportOpml(book)
    expect(XMLValidator.validate(xml)).toBe(true)
    const body = parser.parse(xml).opml.body
    expect(Array.isArray(body.outline)).toBe(true)
    expect(body.outline).toHaveLength(2)
    expect(body.outline[0]['@_text']).toBe(book.sheets[0].title)
    expect(body.outline[1]['@_text']).toBe(book.sheets[1].title)
    expect(body.outline[0].outline['@_text']).toBe('产品发布计划')
    expect(body.outline[1].outline['@_text']).toBe('第二页主题')
  })

  it('escapes XML attribute characters and encodes newlines as &#10;', () => {
    const sheet = newSheet(1)
    sheet.root = topic(`A & B < C > "D" 'E'\nF`)
    sheet.root.data.note = `N & < > " ' 甲\n乙`
    sheet.root.data.hyperlink = `https://example.org/?a=1&b="two"`
    const xml = exportOpml({ sheets: [sheet] })
    expect(XMLValidator.validate(xml)).toBe(true)
    expect(xml).toContain('&amp;')
    expect(xml).toContain('&lt;')
    expect(xml).toContain('&gt;')
    expect(xml).toContain('&quot;')
    expect(xml).toContain('&apos;')
    expect(xml).toContain('&#10;')

    const root = parser.parse(xml).opml.body.outline
    expect(root['@_text']).toBe(`A & B < C > "D" 'E'\nF`)
    expect(root['@__note']).toBe(`N & < > " ' 甲\n乙`)
    expect(root['@_url']).toBe(`https://example.org/?a=1&b="two"`)
  })

  it('combines note, tags, formula and summaries in _note and only exports http(s) urls', () => {
    const book = richBook()
    const xml = exportOpml(book)
    expect(XMLValidator.validate(xml)).toBe(true)
    const body = parser.parse(xml).opml.body
    const root = body.outline[0].outline
    expect(root['@__note']).toBe(
      [
        '总备注',
        '第二行',
        '标签：[年度] [重点]',
        '公式：E = mc^2',
        '概要：整体概要'
      ].join('\n')
    )
    expect(root['@_url']).toBe('https://example.org/plan?a=1&b=2')

    const design = root.outline[0].outline[0]
    expect(design['@__note']).toContain('标签：[原型] [高优]')
    expect(design['@__note']).toContain('公式：x^2 + y^2')
    expect(design['@__note']).toContain('概要：交互概要')
    expect(design['@_url']).toBe('https://example.org/design?a=1&b=2')

    for (const unsafe of ['javascript:alert(1)', 'data:text/html,<script>alert(1)</script>', 'ftp://example.org/a']) {
      const sheet = newSheet(1)
      sheet.root.data.hyperlink = unsafe
      const single = exportOpml({ sheets: [sheet] })
      expect(XMLValidator.validate(single)).toBe(true)
      expect(parser.parse(single).opml.body.outline['@_url']).toBeUndefined()
    }
  })
})

describe('Word (.docx) export', () => {
  it('creates a valid OOXML package with every XML part well formed', async () => {
    const book = richBook()
    const bytes = await exportDocx(book)
    expect(bytes).toBeInstanceOf(Uint8Array)
    expect(String.fromCharCode(bytes[0], bytes[1])).toBe('PK')
    const zip = await loadOffice(bytes)
    for (const part of [
      '[Content_Types].xml',
      '_rels/.rels',
      'word/document.xml',
      'word/_rels/document.xml.rels',
      'word/styles.xml'
    ])
      expect(zip.file(part), part).toBeTruthy()
    await validateAllXml(zip)
  })

  it('renders headings, deep bullets, tags, formulas, notes, summaries and Chinese topic text', async () => {
    const zip = await loadOffice(await exportDocx(richBook()))
    const documentXml = await zip.file('word/document.xml')!.async('text')
    const list = paragraphs(documentXml)
    const paragraph = (text: string) => list.find((entry) => entry.text.includes(text))

    expect(paragraph('产品发布计划')?.style).toBe('Heading1')
    expect(paragraph('产品设计')?.style).toBe('Heading2')
    expect(paragraph('交互原型')?.style).toBe('Heading3')
    expect(paragraph('筛选交互')?.style).toBe('MindMapBullet')
    expect(paragraph('筛选交互')?.text).toContain('• ')
    expect(paragraph('第二页主题')?.style).toBe('Heading1')

    expect(documentXml).toContain('标签：')
    expect(documentXml).toContain('标签：[年度] [重点]')
    expect(documentXml).toContain('公式：E = mc^2')
    expect(documentXml).toContain('[年度] [重点]')
    expect(documentXml).toContain('[原型] [高优]')
    expect(paragraph('公式：E = mc^2')).toBeTruthy()
    expect(paragraph('公式：x^2 + y^2')).toBeTruthy()
    expect(paragraph('概要：整体概要')).toBeTruthy()
    expect(paragraph('概要：交互概要')).toBeTruthy()
    expect(paragraph('设计备注')?.style).toBe('MindMapNote')
    expect(paragraph('设计备注')?.raw).toContain('<w:br/>')
    expect(paragraph('总备注')?.style).toBe('MindMapNote')
  })

  it('adds clickable http(s) relationships and page breaks between sheets', async () => {
    const zip = await loadOffice(await exportDocx(richBook()))
    const documentXml = await zip.file('word/document.xml')!.async('text')
    const rels = parser.parse(
      await zip.file('word/_rels/document.xml.rels')!.async('text')
    ).Relationships.Relationship
    const relationships = Array.isArray(rels) ? rels : [rels]
    const links = relationships.filter((rel: Record<string, string>) => rel['@_TargetMode'] === 'External')
    const targets = new Map(links.map((rel: Record<string, string>) => [rel['@_Id'], rel['@_Target']]))
    const ids = [...documentXml.matchAll(/<w:hyperlink r:id="([^"]+)"/g)].map((match) => match[1])
    expect(ids).toHaveLength(2)
    expect(ids.map((id) => targets.get(id))).toEqual([
      'https://example.org/plan?a=1&b=2',
      'https://example.org/design?a=1&b=2'
    ])
    expect(links.every((rel: Record<string, string>) => /\/hyperlink$/.test(rel['@_Type']))).toBe(true)
    expect((documentXml.match(/<w:br w:type="page"\/>/g) ?? []).length).toBe(1)
    expect(documentXml.indexOf('第二页主题')).toBeGreaterThan(documentXml.indexOf('<w:br w:type="page"/>'))
    expect(documentXml).toContain('第二张 &amp; &lt;画布&gt;')
  })

  it('defines CJK-friendly fonts and the required heading styles', async () => {
    const zip = await loadOffice(await exportDocx(richBook()))
    const styles = await zip.file('word/styles.xml')!.async('text')
    expect(styles).toContain('w:eastAsia="Microsoft YaHei"')
    expect(styles).toContain('w:ascii="Calibri"')
    for (const style of ['Heading1', 'Heading2', 'Heading3', 'MindMapBullet', 'MindMapNote', 'Hyperlink'])
      expect(styles).toContain('w:styleId="' + style + '"')
  })
})

describe('Excel (.xlsx) export', () => {
  it('creates a valid multi-sheet OOXML package with inline string cells', async () => {
    const book = richBook()
    const bytes = await exportXlsx(book)
    expect(bytes).toBeInstanceOf(Uint8Array)
    expect(String.fromCharCode(bytes[0], bytes[1])).toBe('PK')
    const zip = await loadOffice(bytes)
    for (const part of [
      '[Content_Types].xml',
      '_rels/.rels',
      'xl/workbook.xml',
      'xl/_rels/workbook.xml.rels',
      'xl/styles.xml',
      'xl/worksheets/sheet1.xml',
      'xl/worksheets/sheet2.xml'
    ])
      expect(zip.file(part), part).toBeTruthy()
    expect(zip.file('xl/sharedStrings.xml')).toBeFalsy()
    await validateAllXml(zip)

    const sheet1 = await zip.file('xl/worksheets/sheet1.xml')!.async('text')
    expect(sheet1).not.toMatch(/<c [^>]*t="s"/)
    expect(sheet1).toContain('t="inlineStr"')
    for (const header of ['中心主题', '分支 1', '分支 2', '分支 3', '标签', '备注', '超链接', '公式'])
      expect(sheet1).toContain('>' + header + '<')
    for (const topicText of ['产品发布计划', '产品设计', '交互原型', '筛选交互', '开发实施', '联调测试'])
      expect(sheet1).toContain('>' + topicText + '<')
    expect(sheet1).toContain('>[原型] [高优]<')
    expect(sheet1).toContain('>设计备注\n第二行<')
    expect(sheet1).toContain('>x^2 + y^2<')
    expect(sheet1).toContain('>https://example.org/design?a=1&amp;b=2<')
    expect(sheet1).toContain('<cols>')
    expect(sheet1).toMatch(/<col min="1" max="1" width="32" customWidth="1"\/>/)
    expect(sheet1).toContain('<autoFilter ref="A1:')
  })

  it('sanitizes and deduplicates worksheet tab names within 31 characters', async () => {
    const zip = await loadOffice(await exportXlsx(richBook()))
    const workbook = await zip.file('xl/workbook.xml')!.async('text')
    const workbookParsed = parser.parse(workbook).workbook
    const sheetNodes = workbookParsed.sheets.sheet
    const names = sheetNodes.map((sheet: Record<string, string>) => sheet['@_name'])
    expect(names[0]).toBe('项目计划一2026')
    expect(names[1]).toBe('第二张 & <画布>')
    expect(names.every((name: string) => name.length > 0 && name.length <= 31)).toBe(true)
    expect(workbook).toContain('name="第二张 &amp; &lt;画布&gt;"')
  })

  it('keeps names unique case-insensitively and falls back for empty or reserved names', () => {
    const long = '这是一个非常非常非常非常非常非常非常非常非常非常非常非常非常非常非常长的表名'
    const names = sanitizeSheetNames([
      'A:B\\C/D?E*F[G]H',
      'a:b\\c/d?e*f[g]h',
      'History',
      long + '甲',
      long + '乙',
      '   ',
      "'Quoted'",
      "# & ' 引用"
    ])
    expect(names[0]).toBe('ABCDEFGH')
    expect(names[1]).toBe('abcdefgh (2)')
    expect(names[2]).toBe('History_')
    expect(names[3]).toHaveLength(31)
    expect(names[4]).toHaveLength(31)
    expect(names.every((name) => name.length > 0 && name.length <= 31)).toBe(true)
    expect(new Set(names.map((name) => name.toLowerCase())).size).toBe(names.length)
    for (const name of names) {
      expect(name).not.toMatch(/[\\/?*[\]:]/)
      expect(name).not.toMatch(/^'|'$/)
    }
    expect(names[5]).toBe('Sheet6')
    expect(names[6]).toBe('Quoted')
  })
})

describe('print HTML helper', () => {
  it('builds a self-contained print page with fit-to-page CSS', () => {
    const html = buildPrintHtml(PNG, '季度计划')
    expect(html).toContain('<!doctype html>')
    expect(html).toContain('<title>季度计划</title>')
    expect(html).toContain('@page { margin: 10mm; }')
    expect(html).toContain('object-fit: contain')
    expect(html).toContain('<img src="' + PNG + '"')
    expect(html).toContain('</html>')
  })

  it('escapes the title in both the title element and image alt text', () => {
    const title = `</title><script>alert("x")</script> & '图'`
    const html = buildPrintHtml(PNG, title)
    expect(html).not.toContain('<script>')
    expect(html).not.toContain('</title><script')
    expect(html).toContain('&lt;/title&gt;&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;图&#39;')
    expect(html.match(/&lt;\/title&gt;/g)?.length).toBe(2)
  })

  it('rejects anything other than a base64 PNG data URL', () => {
    for (const invalid of [
      'data:image/jpeg;base64,/9j/4AAQ',
      'data:image/svg+xml;base64,PHN2Zz4=',
      'data:image/png;base64,not base64!!',
      'data:image/png;base64,',
      'javascript:alert(1)',
      ''
    ]) {
      expect(() => buildPrintHtml(invalid, '标题')).toThrow(/PNG/)
      expect(isPrintPngDataUrl(invalid)).toBe(false)
    }
    expect(() => buildPrintHtml(null as unknown as string, '标题')).toThrow(/PNG/)
    expect(isPrintPngDataUrl(PNG)).toBe(true)
  })
})
