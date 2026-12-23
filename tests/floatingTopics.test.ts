import { describe, expect, it } from 'vitest'
import JSZip from 'jszip'
import { XMLParser, XMLValidator } from 'fast-xml-parser'
import { decodeJson, decodeXmind, encodeXmind } from '../src/utils/xmindCodec'
import { duplicate, newSheet, topic, type FloatingTopic, type Workbook } from '../src/model'
import { parseRecovery, serializeRecovery, type RecoverySnapshot } from '../src/utils/recovery'
import { exportMarkdown } from '../src/utils/markdownExport'
import { exportDocx } from '../src/utils/docx'
import { exportOpml } from '../src/utils/opml'
import { exportXlsx } from '../src/utils/xlsx'

function zip(name: string, text: string) {
  return new JSZip().file(name, text).generateAsync({ type: 'uint8array' })
}

const floating: FloatingTopic[] = [
  { uid: 'float-a', text: '随时记一笔', x: 120, y: -48, fillColor: '#e3eeff', color: '#1d4ed8' },
  { uid: 'float-b', text: '无颜色 <主题>', x: 0, y: 0 }
]

function floatingBook(): Workbook {
  const sheet = newSheet(1)
  sheet.title = '漂浮测试'
  sheet.root.children = [topic('子主题')]
  sheet.floatingTopics = floating.map((f) => ({ ...f }))
  return { sheets: [sheet] }
}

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

describe('floating topics: native Xmind codec', () => {
  it('encodes rootTopic.children.detached and round-trips every floating field', async () => {
    const book = floatingBook()
    const raw = await encodeXmind(book)
    const files = await JSZip.loadAsync(raw)
    const content = JSON.parse(await files.file('content.json')!.async('text'))
    const root = content[0].rootTopic
    expect(root.children.attached).toHaveLength(1)
    expect(root.children.detached).toHaveLength(2)
    expect(root.children.detached[0]).toMatchObject({
      id: 'float-a',
      class: 'topic',
      title: '随时记一笔',
      position: { x: 120, y: -48 }
    })
    expect(root.children.detached[0].style.properties).toEqual({
      'svg:fill': '#e3eeff',
      'fo:color': '#1d4ed8'
    })
    expect(root.children.detached[1]).toMatchObject({ id: 'float-b', title: '无颜色 <主题>', position: { x: 0, y: 0 } })
    expect(root.children.detached[1].style).toBeUndefined()

    const { sheets } = await decodeXmind(raw)
    expect(sheets[0].floatingTopics).toEqual(floating)
    expect(sheets[0].root.children.map((n) => n.data.text)).toEqual(['子主题'])
  })

  it('rounds coordinates when writing and leaves non-finite coordinates at zero', async () => {
    const sheet = newSheet(1)
    sheet.floatingTopics = [
      { uid: 'r1', text: '四舍五入', x: 10.6, y: -3.4 },
      { uid: 'r2', text: 'NaN', x: Number.NaN, y: Number.POSITIVE_INFINITY }
    ]
    const raw = await encodeXmind({ sheets: [sheet] })
    const files = await JSZip.loadAsync(raw)
    const root = JSON.parse(await files.file('content.json')!.async('text'))[0].rootTopic
    expect(root.children.detached.map((t: any) => t.position)).toEqual([
      { x: 11, y: -3 },
      { x: 0, y: 0 }
    ])
    const { sheets } = await decodeXmind(raw)
    expect(sheets[0].floatingTopics?.[0]).toEqual({ uid: 'r1', text: '四舍五入', x: 11, y: -3 })
    expect(Number.isFinite(sheets[0].floatingTopics?.[1].x)).toBe(true)
    expect(Number.isFinite(sheets[0].floatingTopics?.[1].y)).toBe(true)
  })

  it('reads detached topics from external content.json, keeping valid numbers and colors only', async () => {
    const raw = await zip(
      'content.json',
      JSON.stringify([
        {
          id: 'external',
          title: '外部文件',
          rootTopic: {
            id: 'root',
            title: '中心',
            children: {
              attached: [{ id: 'a', title: '一个分支' }],
              detached: [
                {
                  id: 'd1',
                  title: '外部浮动',
                  position: { x: '30', y: '-12.5' },
                  style: { properties: { 'svg:fill': '#ABCDEF', 'fo:color': '#123456' } }
                },
                { id: 'd2', title: '坏坐标', position: { x: 'oops', y: null } },
                'junk'
              ]
            }
          }
        }
      ])
    )
    const [sheet] = (await decodeXmind(raw)).sheets
    expect(sheet.root.children.map((n) => n.data.text)).toEqual(['一个分支'])
    expect(sheet.floatingTopics).toEqual([
      {
        uid: 'd1',
        text: '外部浮动',
        x: 30,
        y: -12.5,
        fillColor: '#ABCDEF',
        color: '#123456'
      },
      { uid: 'd2', text: '坏坐标', x: 0, y: 0 }
    ])
  })

  it('imports legacy Xmind 8 <topics type="detached"> with position', async () => {
    const raw = await zip(
      'content.xml',
      '<xmap-content xmlns="urn:xmind:xmap:xmlns:content:2.0"><sheet id="s"><title>旧文件</title>' +
        '<topic id="root"><title>中心</title><children>' +
        '<topics type="attached"><topic id="a"><title>分支甲</title></topic></topics>' +
        '<topics type="detached">' +
        '<topic id="legacy-float"><title>Xmind 8 浮动</title><position x="210" y="-66"/></topic>' +
        '<topic id="legacy-float-2"><title>无坐标浮动</title></topic>' +
        '</topics></children></topic></sheet></xmap-content>'
    )
    const [sheet] = (await decodeXmind(raw)).sheets
    expect(sheet.root.children.map((n) => n.data.text)).toEqual(['分支甲'])
    expect(sheet.floatingTopics).toEqual([
      { uid: 'legacy-float', text: 'Xmind 8 浮动', x: 210, y: -66 },
      { uid: 'legacy-float-2', text: '无坐标浮动', x: 0, y: 0 }
    ])
  })
})

describe('floating topics: JSON, recovery and duplication', () => {
  it('preserves floatingTopics through decodeJson and duplicate(sheet)', () => {
    const book = floatingBook()
    const decoded = decodeJson(JSON.stringify(book))
    expect(decoded.sheets[0].floatingTopics).toEqual(floating)

    const sheet = book.sheets[0]
    const copy = duplicate(sheet)
    expect(copy.id).not.toBe(sheet.id)
    expect(copy.floatingTopics).toEqual(floating)
    expect(copy.floatingTopics).not.toBe(sheet.floatingTopics)
    copy.floatingTopics![0].x = 999
    expect(sheet.floatingTopics![0].x).toBe(120)
  })

  it('filters malformed floatingTopics in JSON instead of rejecting the workbook', () => {
    const sheet = newSheet(3)
    const decoded = decodeJson(
      JSON.stringify({
        sheets: [
          {
            ...sheet,
            floatingTopics: [
              { uid: 'ok', text: '正常', x: 1, y: 2 },
              { uid: 'bad-x', text: '坏坐标', x: 'nope', y: 0 },
              null,
              { text: '缺 uid', x: 1, y: 1 },
              { uid: 'bad-color', text: '坏颜色', x: 0, y: 0, fillColor: 'rgb(1,2,3)', color: 7 }
            ]
          }
        ]
      })
    )
    expect(decoded.sheets[0].floatingTopics).toEqual([
      { uid: 'ok', text: '正常', x: 1, y: 2 },
      { uid: 'bad-color', text: '坏颜色', x: 0, y: 0 }
    ])
  })

  it('validates floating topics inside recovery snapshots', () => {
    const snapshot: RecoverySnapshot = {
      savedAt: 1700000000000,
      filePath: '',
      name: '漂浮测试',
      index: 0,
      book: floatingBook()
    }
    expect(parseRecovery(serializeRecovery(snapshot))).toEqual(snapshot)

    const withFloating = (floatingTopics: unknown) =>
      JSON.stringify({
        ...snapshot,
        book: { sheets: [{ ...newSheet(1), floatingTopics }] }
      })
    for (const invalid of [
      'nope',
      [null],
      [{ uid: 'a', text: 't', x: '1', y: 0 }],
      [{ uid: 'a', text: 't', x: 0, y: null }],
      [{ uid: 'a', text: 't', x: 0, y: 0, fillColor: 5 }],
      [{ uid: 1, text: 't', x: 0, y: 0 }]
    ]) {
      expect(parseRecovery(withFloating(invalid)), JSON.stringify(invalid)).toBeNull()
    }
    expect(parseRecovery(withFloating([]))).not.toBeNull()
    // Older snapshots without the optional field stay valid.
    expect(parseRecovery(JSON.stringify({ ...snapshot, book: { sheets: [newSheet(1)] } }))).not.toBeNull()
  })
})

describe('floating topics: outline and document exports', () => {
  it('exports a 自由主题 group in Markdown only when floating topics exist', () => {
    const md = exportMarkdown(floatingBook())
    expect(md).toContain('## 自由主题')
    expect(md).toContain('- 随时记一笔')
    expect(md).toContain('- 无颜色 \\<主题\\>')
    expect(exportMarkdown({ sheets: [newSheet(1)] })).not.toContain('自由主题')
  })

  it('adds a 自由主题 section to Word exports', async () => {
    const zip = await JSZip.loadAsync(await exportDocx(floatingBook()))
    const xml = await zip.file('word/document.xml')!.async('text')
    expect(XMLValidator.validate(xml)).toBe(true)
    expect(xml).toContain('>自由主题<')
    expect(xml).toContain('随时记一笔')
    expect(xml).toContain('无颜色 &lt;主题&gt;')
    expect(xml).toContain('<w:pStyle w:val="Heading2"/>')
  })

  it('adds 自由主题 rows to Excel exports after the tree', async () => {
    const zip = await JSZip.loadAsync(await exportXlsx(floatingBook()))
    const xml = await zip.file('xl/worksheets/sheet1.xml')!.async('text')
    expect(XMLValidator.validate(xml)).toBe(true)
    expect(xml).toContain('>自由主题<')
    expect(xml).toContain('>随时记一笔<')
    expect(xml).toContain('>无颜色 &lt;主题&gt;<')
    // header + 2 tree rows + group label + 2 floating rows, 6 columns including 分支 1
    expect(xml).toContain('<dimension ref="A1:F6"/>')
  })

  it('adds a 自由主题 group to OPML exports', () => {
    const xml = exportOpml(floatingBook())
    expect(XMLValidator.validate(xml)).toBe(true)
    const outlines = parser.parse(xml).opml.body.outline
    expect(outlines).toHaveLength(2)
    expect(outlines[1]['@_text']).toBe('自由主题')
    const children = Array.isArray(outlines[1].outline) ? outlines[1].outline : [outlines[1].outline]
    expect(children.map((child: Record<string, string>) => child['@_text'])).toEqual([
      '随时记一笔',
      '无颜色 <主题>'
    ])
    expect(xml).toContain('&lt;主题&gt;')
  })
})
