import JSZip from 'jszip'
import type { SheetData, Topic, TopicData, Workbook } from '../model'
import { cleanXml, escapeXmlAttribute, escapeXmlText, formattedTags, XML_DECLARATION } from './ooxml'

const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const OFFICE_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const REL = 'http://schemas.openxmlformats.org/package/2006/relationships'
const CONTENT_TYPES = 'http://schemas.openxmlformats.org/package/2006/content-types'

export function columnName(index: number): string {
  let name = ''
  let value = index + 1
  while (value > 0) {
    const remainder = (value - 1) % 26
    name = String.fromCharCode(65 + remainder) + name
    value = Math.floor((value - 1) / 26)
  }
  return name
}

/**
 * Excel worksheet names may not contain : \ / ? * [ ], must be 1-31 characters,
 * and are compared case-insensitively. Keep the first name stable and suffix later
 * collisions rather than dropping sheets.
 */
export function sanitizeSheetNames(titles: readonly string[]): string[] {
  const used = new Set<string>()
  return titles.map((raw, index) => {
    let base = cleanXml(raw)
      .replace(/[\\/?*\[\]:\u0000-\u001f\u007f]/g, '')
      .trim()
      .replace(/^'+|'+$/g, '')
      .trim()
    if (!base) base = 'Sheet' + (index + 1)
    if (/^history$/i.test(base)) base = 'History_'
    base = cutName(base, 31).replace(/'+$/g, '').trimEnd()
    if (!base) base = 'Sheet' + (index + 1)
    let name = base
    let suffixNumber = 2
    while (used.has(name.toLowerCase())) {
      const suffix = ' (' + suffixNumber + ')'
      name = cutName(base, Math.max(1, 31 - suffix.length)).trimEnd() + suffix
      suffixNumber++
    }
    used.add(name.toLowerCase())
    return name
  })
}

/** Respect Excel's 31-character limit without leaving half of a surrogate pair behind. */
function cutName(value: string, length: number) {
  const cut = value.slice(0, length)
  return /[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut
}

function contentTypes(sheetCount: number): string {
  const sheets = Array.from(
    { length: sheetCount },
    (_, index) =>
      '  <Override PartName="/xl/worksheets/sheet' +
      (index + 1) +
      '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
  )
  return [
    XML_DECLARATION,
    '<Types xmlns="' + CONTENT_TYPES + '">',
    '  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
    '  <Default Extension="xml" ContentType="application/xml"/>',
    '  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
    '  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>',
    ...sheets,
    '</Types>',
    ''
  ].join('\n')
}

function packageRelationships(): string {
  return [
    XML_DECLARATION,
    '<Relationships xmlns="' + REL + '">',
    '  <Relationship Id="rId1" Type="' + OFFICE_REL + '/officeDocument" Target="xl/workbook.xml"/>',
    '</Relationships>',
    ''
  ].join('\n')
}

function workbookXml(names: string[]): string {
  const sheets = names
    .map(
      (name, index) =>
        '    <sheet name="' +
        escapeXmlAttribute(name) +
        '" sheetId="' +
        (index + 1) +
        '" r:id="rId' +
        (index + 1) +
        '"/>'
    )
    .join('\n')
  return [
    XML_DECLARATION,
    '<workbook xmlns="' + MAIN + '" xmlns:r="' + OFFICE_REL + '">',
    '  <bookViews><workbookView activeTab="0"/></bookViews>',
    '  <sheets>',
    sheets,
    '  </sheets>',
    '</workbook>',
    ''
  ].join('\n')
}

function workbookRelationships(sheetCount: number): string {
  const lines: string[] = []
  for (let index = 0; index < sheetCount; index++) {
    lines.push(
      '  <Relationship Id="rId' +
        (index + 1) +
        '" Type="' +
        OFFICE_REL +
        '/worksheet" Target="worksheets/sheet' +
        (index + 1) +
        '.xml"/>'
    )
  }
  lines.push(
    '  <Relationship Id="rId' +
      (sheetCount + 1) +
      '" Type="' +
      OFFICE_REL +
      '/styles" Target="styles.xml"/>'
  )
  return [XML_DECLARATION, '<Relationships xmlns="' + REL + '">', ...lines, '</Relationships>', ''].join('\n')
}

function stylesXml(): string {
  return [
    XML_DECLARATION,
    '<styleSheet xmlns="' + MAIN + '">',
    '  <fonts count="3">',
    '    <font><sz val="11"/><color rgb="FF1F2937"/><name val="Calibri"/><family val="2"/></font>',
    '    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>',
    '    <font><u/><sz val="11"/><color rgb="FF0563C1"/><name val="Calibri"/><family val="2"/></font>',
    '  </fonts>',
    '  <fills count="3">',
    '    <fill><patternFill patternType="none"/></fill>',
    '    <fill><patternFill patternType="gray125"/></fill>',
    '    <fill><patternFill patternType="solid"><fgColor rgb="FF2563EB"/><bgColor indexed="64"/></patternFill></fill>',
    '  </fills>',
    '  <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>',
    '  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>',
    '  <cellXfs count="3">',
    '    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>',
    '    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>',
    '    <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>',
    '  </cellXfs>',
    '  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>',
    '  <dxfs count="0"/>',
    '  <tableStyles count="0" defaultTableStyle="TableStyleMedium2" defaultPivotStyle="PivotStyleLight16"/>',
    '</styleSheet>',
    ''
  ].join('\n')
}

type TableRow = { path: string[]; data: TopicData }

function collectRows(sheet: SheetData): { rows: TableRow[]; levels: number } {
  const rows: TableRow[] = []
  let levels = 1
  function visit(node: Topic, path: string[]) {
    const next = [...path, String(node.data.text ?? '')]
    levels = Math.max(levels, next.length)
    rows.push({ path: next, data: node.data })
    for (const child of node.children) visit(child, next)
  }
  visit(sheet.root, [])
  return { rows, levels }
}

function inlineCell(reference: string, value: string, style = 0): string {
  const styleAttribute = style ? ' s="' + style + '"' : ''
  return (
    '<c r="' +
    reference +
    '" t="inlineStr"' +
    styleAttribute +
    '><is><t xml:space="preserve">' +
    escapeXmlText(String(value ?? '').replace(/\r\n?/g, '\n')) +
    '</t></is></c>'
  )
}

function worksheetXml(sheet: SheetData): string {
  const { rows, levels } = collectRows(sheet)
  const headers = [
    '中心主题',
    ...Array.from({ length: levels - 1 }, (_, index) => '分支 ' + (index + 1)),
    '标签',
    '备注',
    '超链接',
    '公式'
  ]
  const widths = [32, ...Array.from({ length: levels - 1 }, () => 27), 24, 44, 42, 30]
  const columnCount = levels + 4
  const floating = sheet.floatingTopics ?? []
  const lastRow = rows.length + 1 + (floating.length ? floating.length + 1 : 0)
  const dimension = 'A1:' + columnName(columnCount - 1) + lastRow

  const columns = widths
    .map(
      (width, index) =>
        '<col min="' + (index + 1) + '" max="' + (index + 1) + '" width="' + width + '" customWidth="1"/>'
    )
    .join('')
  const headerRow =
    '<row r="1">' + headers.map((header, index) => inlineCell(columnName(index) + '1', header, 1)).join('') + '</row>'
  const dataRows = rows.map(({ path, data }, rowIndex) => {
    const rowNumber = rowIndex + 2
    const cells: string[] = []
    for (let depth = 0; depth < path.length; depth++) {
      cells.push(inlineCell(columnName(depth) + rowNumber, path[depth]))
    }
    const metadata = [
      formattedTags(data),
      data.note ?? '',
      data.hyperlink?.trim() ?? '',
      data.formula?.trim() ?? ''
    ]
    metadata.forEach((value, index) => {
      if (value) {
        cells.push(inlineCell(columnName(levels + index) + rowNumber, value, index === 2 ? 2 : 0))
      }
    })
    return '<row r="' + rowNumber + '">' + cells.join('') + '</row>'
  })
  // Floating topics are not part of the tree: list them in their own group below it.
  const floatingRows: string[] = []
  let floatingRowNumber = rows.length + 2
  if (floating.length) {
    floatingRows.push(
      '<row r="' + floatingRowNumber + '">' + inlineCell('A' + floatingRowNumber, '自由主题', 1) + '</row>'
    )
    floatingRowNumber++
    for (const ft of floating) {
      floatingRows.push(
        '<row r="' +
          floatingRowNumber +
          '">' +
          inlineCell('A' + floatingRowNumber, ft.text ?? '') +
          inlineCell(columnName(levels) + floatingRowNumber, '自由主题') +
          '</row>'
      )
      floatingRowNumber++
    }
  }

  return [
    XML_DECLARATION,
    '<worksheet xmlns="' + MAIN + '">',
    '  <dimension ref="' + dimension + '"/>',
    '  <sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>',
    '  <sheetFormatPr defaultRowHeight="15"/>',
    '  <cols>' + columns + '</cols>',
    '  <sheetData>',
    '    ' + headerRow,
    ...dataRows.map((row) => '    ' + row),
    ...floatingRows.map((row) => '    ' + row),
    '  </sheetData>',
    '  <autoFilter ref="' + dimension + '"/>',
    '  <pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>',
    '</worksheet>',
    ''
  ].join('\n')
}

/** Generate a standards-compliant SpreadsheetML (.xlsx) package using inline strings only. */
export async function exportXlsx(book: Workbook): Promise<Uint8Array> {
  if (!book.sheets.length) throw new Error('工作簿没有画布，无法导出 Excel')
  const names = sanitizeSheetNames(book.sheets.map((sheet) => sheet.title))
  const zip = new JSZip()
  zip.file('[Content_Types].xml', contentTypes(book.sheets.length))
  zip.file('_rels/.rels', packageRelationships())
  zip.file('xl/workbook.xml', workbookXml(names))
  zip.file('xl/_rels/workbook.xml.rels', workbookRelationships(book.sheets.length))
  zip.file('xl/styles.xml', stylesXml())
  book.sheets.forEach((sheet, index) => {
    zip.file('xl/worksheets/sheet' + (index + 1) + '.xml', worksheetXml(sheet))
  })
  return zip.generateAsync({
    type: 'uint8array',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 }
  })
}
