import { describe, expect, it } from 'vitest'
import JSZip from 'jszip'
import { decodeJson, decodeXmind, encodeXmind } from '../src/utils/xmindCodec'
import { duplicate, layouts, newSheet, topic, type Layout } from '../src/model'

function zip(name: string, text: string) {
  return new JSZip().file(name, text).generateAsync({ type: 'uint8array' })
}

describe('Xmind workbooks', () => {
  it('reads plain topic styling from another editor and emits standard style properties', async () => {
    const data = [
      {
        title: 'Styling',
        theme: { title: 'Dark' },
        rootTopic: {
          title: '主题',
          style: {
            properties: {
              'svg:fill': '#114477',
              'fo:font-size': '21pt',
              'fo:font-weight': 'bold',
              'fo:color': '#ffffff'
            }
          },
          href: 'javascript:alert(1)'
        }
      }
    ]
    const book = await decodeXmind(await zip('content.json', '\uFEFF' + JSON.stringify(data)))
    expect(book.sheets[0].theme).toBe('dark')
    expect(book.sheets[0].root.data).toMatchObject({
      fillColor: '#114477',
      color: '#ffffff',
      fontSize: 21,
      fontWeight: 'bold',
      hyperlink: ''
    })
    const file = await JSZip.loadAsync(await encodeXmind(book))
    const output = JSON.parse(await file.file('content.json')!.async('text'))
    expect(output[0].rootTopic.style.properties).toEqual(data[0].rootTopic.style.properties)
    expect(output[0].rootTopic.href).toBeUndefined()
  })
  it('imports JSON with a legacy tag object and assigns distinct IDs to copies', () => {
    const child = { data: { uid: 'same', text: 'test', tag: [{ text: 'red' }] } }
    const sheet = { id: 'copy', root: { data: { text: 'root' }, children: [child, child] } }
    const { sheets } = decodeJson(JSON.stringify({ sheets: [sheet, sheet] }))
    expect(sheets[0].id).not.toBe(sheets[1].id)
    const [a, b] = sheets[0].root.children
    expect(a.data.uid).not.toBe(b.data.uid)
    expect(a.data.tag).toEqual(['red'])
  })
  it('writes a manifest and preserves annotated sheets, ranges, styles, images and relationships', async () => {
    const sheet = newSheet(1)
    sheet.title = '项目 α'
    sheet.layout = 'logicalStructureLeft'
    sheet.theme = 'blue'
    sheet.background = '#dfefff'
    sheet.line = 'straight'
    const a = topic('甲', [topic('第三级')]),
      b = topic('乙')
    sheet.root.children = [a, b]
    sheet.root.data.generalization = [{ text: '结果', range: [0, 1] }]
    Object.assign(a.data, {
      note: '第一行\n💡',
      tag: ['目标', '完成'],
      icon: ['priority_1', 'progress_4', 'flag_red', 'star_yellow', 'xmind:people-blue'],
      hyperlink: 'https://example.com/?a=1&b=2',
      hyperlinkTitle: '主页',
      fillColor: '#123abc',
      borderWidth: 3,
      image: 'data:image/png;base64,iVBORw0KGgo=',
      imageSize: { width: 88, height: 34 },
      associativeLineTargets: [b.data.uid],
      associativeLineText: { [b.data.uid]: '依赖' },
      generalization: [{ text: '单主题', range: null }],
      outerFrame: { groupId: 'group', text: '范围' }
    })
    const other = duplicate(sheet)
    other.root.data.text = '另一个主题'
    const raw = await encodeXmind({ sheets: [sheet, other] })
    const files = await JSZip.loadAsync(raw)
    const entries = JSON.parse(await files.file('manifest.json')!.async('text'))['file-entries']
    for (const path of Object.keys(entries)) expect(files.file(path)).toBeTruthy()
    expect(Object.keys(entries)).toHaveLength(4)
    expect(JSON.parse(await files.file('metadata.json')!.async('text')).activeSheetId).toBe(sheet.id)
    const [first] = JSON.parse(await files.file('content.json')!.async('text'))
    expect(first.rootTopic.children.attached[0].markers[0].markerId).toBe('priority-1')
    expect(first.rootTopic.children.summary.map((s: any) => s.title)).toEqual(['结果', '单主题'])
    const { sheets } = await decodeXmind(raw)
    expect(sheets).toHaveLength(2)
    expect(sheets[0]).toMatchObject({ ...sheet, root: { data: sheet.root.data } })
    const { outerFrame, ...expected } = a.data
    expect(sheets[0].root.children[0].data).toMatchObject(expected)
    expect(sheets[0].root.children[0].data.outerFrame?.text).toBe(outerFrame?.text)
    expect(sheets[0].root.children[0].children[0].data.text).toBe('第三级')
    expect(sheets[1].root.data.text).toBe('另一个主题')
    expect(sheets[1].root.children[0].data.associativeLineTargets).toEqual([other.root.children[1].data.uid])
  })
  it.each(Object.keys(layouts) as Layout[])('maps structureClass for %s', async (layout) => {
    const raw = await encodeXmind({ sheets: [{ ...newSheet(1), layout }] })
    expect((await decodeXmind(raw)).sheets[0].layout).toBe(layout)
  })
  it('reads independent Zen content including folded nodes, labels and both summary forms', async () => {
    const raw = await zip(
      'content.json',
      JSON.stringify([
        {
          class: 'sheet',
          id: 's',
          title: 'Roadmap',
          rootTopic: {
            id: 'r',
            title: 'Plan',
            structureClass: 'org.xmind.ui.org-chart.down',
            children: {
              attached: [
                {
                  id: 'one',
                  title: 'A',
                  branch: 'folded',
                  notes: { plain: { content: 'first' } },
                  labels: ['red'],
                  href: 'https://example.org',
                  markers: [{ markerId: 'task-half' }]
                },
                { id: 'two', title: 'B' }
              ],
              summary: [
                { id: 'sum', title: 'All' },
                { id: 'single', title: 'B only' }
              ]
            },
            summaries: [
              { topicId: 'sum', range: '(0,1)' },
              { topicId: 'single', range: '(1,1)' }
            ]
          }
        }
      ])
    )
    const [s] = (await decodeXmind(raw)).sheets
    expect(s.layout).toBe('organizationStructure')
    expect(s.root.data.generalization).toMatchObject([{ range: [0, 1], text: 'All' }])
    expect(s.root.children[0].data).toMatchObject({
      text: 'A',
      expand: false,
      note: 'first',
      tag: ['red'],
      icon: ['progress_5'],
      hyperlink: 'https://example.org'
    })
    expect(s.root.children[1].data.generalization).toMatchObject([{ text: 'B only', range: null }])
  })
  it('reads Xmind 8 namespaced XML with singleton and repeated elements and imports detached topics', async () => {
    const raw = await zip(
      'content.xml',
      '<xmap-content xmlns="urn:xmind:xmap:xmlns:content:2.0">' +
        '<sheet id="s"><title>老文件</title><topic id="root" structure-class="org.xmind.ui.logic.right"><title>A &amp; B</title>' +
        '<children><topics type="attached"><topic><title>001</title></topic><topic><title>第二个</title>' +
        '<children><topics type="attached"><topic><title>孙节点</title></topic></topics></children></topic></topics>' +
        '<topics type="detached"><topic><title>floating</title></topic></topics></children></topic></sheet>' +
        '<sheet><topic><title>下一页</title></topic></sheet></xmap-content>'
    )
    const { sheets } = await decodeXmind(raw)
    expect(sheets[0].title).toBe('老文件')
    expect(sheets[0].layout).toBe('logicalStructure')
    expect(sheets[0].root.data.text).toBe('A & B')
    expect(sheets[0].root.children.map((n) => n.data.text)).toEqual(['001', '第二个'])
    expect(sheets[0].root.children[1].children[0].data.text).toBe('孙节点')
    expect(sheets[0].floatingTopics).toEqual([expect.objectContaining({ text: 'floating', x: 0, y: 0 })])
    expect(sheets[1].root.data.text).toBe('下一页')
  })
  it('rejects malformed documents and accepts a bare simple-mind-map tree', async () => {
    await expect(decodeXmind(await zip('other', 'x'))).rejects.toThrow('缺少')
    await expect(decodeXmind(await zip('content.json', '[]'))).rejects.toThrow('画布')
    await expect(decodeXmind(await zip('content.xml', '<a>'))).rejects.toThrow('XML')
    expect(() => decodeJson('{}')).toThrow()
    expect(decodeJson('{"data":{"text":"hello","richText":true}}').sheets[0].root.data).not.toHaveProperty(
      'richText'
    )
    const book = { sheets: [newSheet(1), newSheet(2)] }
    expect(decodeJson(JSON.stringify(book))).toMatchObject(book)
  })
  it('round-trips formulas, voice notes, attachments and an SVG sticker through .xmind', async () => {
    const sheet = newSheet(1)
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" width="96" height="96"><rect x="3" y="3" width="90" height="90" rx="26" fill="#E6F0FF"/><path d="M20 60L48 20L76 60Z" fill="#FF6B57" stroke="#23304A" stroke-width="3"/></svg>'
    const svgUrl = 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64')
    const audio = Buffer.from('fake audio payload for round trip').toString('base64')
    const attachment = Buffer.from('attachment payload').toString('base64')
    const child = topic('公式与媒体')
    child.data.formula = '\\frac{a}{b}'
    child.data.image = svgUrl
    child.data.imageTitle = '火箭'
    child.data.imageSize = { width: 72, height: 72 }
    child.data.audio = { name: '语音备注.webm', mime: 'audio/webm', dataBase64: audio, duration: 4.2 }
    child.data.attachments = [
      { id: 'att-1', name: '需求 方案.pdf', mime: 'application/pdf', size: 18, dataBase64: attachment }
    ]
    sheet.root.children = [child]
    const raw = await encodeXmind({ sheets: [sheet] })
    const files = await JSZip.loadAsync(raw)
    const entries = Object.keys(JSON.parse(await files.file('manifest.json')!.async('text'))['file-entries'])
    const audioPath = 'resources/audio-' + child.data.uid + '.webm'
    const attachmentPath = 'resources/att-att-1-需求 方案.pdf'
    expect(entries).toContain(audioPath)
    expect(entries).toContain(attachmentPath)
    const svgPath = entries.find((path) => /\.svg$/.test(path))!
    expect(svgPath).toBeTruthy()
    expect(await files.file(audioPath)!.async('base64')).toBe(audio)
    expect(await files.file(attachmentPath)!.async('base64')).toBe(attachment)
    expect(Buffer.from(await files.file(svgPath)!.async('uint8array')).toString()).toBe(svg)
    const content = JSON.parse(await files.file('content.json')!.async('text'))
    const written = content[0].rootTopic.children.attached[0]
    expect(written.image.src).toBe('xap:' + svgPath)
    expect(written.extensions[0].provider).toBe('cn.ymind.editor')
    expect(written.extensions[0].content).toMatchObject({ formula: '\\frac{a}{b}', imageTitle: '火箭' })
    expect(written.extensions[0].content.audio).toMatchObject({
      name: '语音备注.webm',
      mime: 'audio/webm',
      resource: audioPath,
      duration: 4.2
    })
    expect(written.extensions[0].content.attachments[0]).toMatchObject({
      id: 'att-1',
      name: '需求 方案.pdf',
      mime: 'application/pdf',
      size: 18,
      resource: attachmentPath
    })
    const { sheets } = await decodeXmind(raw)
    const restored = sheets[0].root.children[0].data
    expect(restored.formula).toBe('\\frac{a}{b}')
    expect(restored.image).toBe(svgUrl)
    expect(restored.imageTitle).toBe('火箭')
    expect(restored.imageSize).toEqual({ width: 72, height: 72 })
    expect(restored.audio).toEqual({ name: '语音备注.webm', mime: 'audio/webm', dataBase64: audio, duration: 4.2 })
    expect(restored.attachments).toEqual([
      {
        id: 'att-1',
        name: '需求 方案.pdf',
        mime: 'application/pdf',
        size: 18,
        dataBase64: attachment
      }
    ])
  })
  it('reads legacy cn.zhitu.editor extensions as a fallback', async () => {
    const sheet = newSheet(1)
    sheet.theme = 'dark'
    sheet.line = 'straight'
    const child = topic('旧版扩展')
    child.data.formula = '\\frac{a}{b}'
    sheet.root.children = [child]
    const raw = await encodeXmind({ sheets: [sheet] })
    const files = await JSZip.loadAsync(raw)
    const metadata = JSON.parse(await files.file('metadata.json')!.async('text'))
    expect(metadata.creator.name).toBe('Ymind')
    const content = JSON.parse(await files.file('content.json')!.async('text'))
    expect(content[0].extensions[0].provider).toBe('cn.ymind.editor')
    expect(content[0].rootTopic.children.attached[0].extensions[0].provider).toBe('cn.ymind.editor')
    content[0].extensions[0].provider = 'cn.zhitu.editor'
    content[0].rootTopic.children.attached[0].extensions[0].provider = 'cn.zhitu.editor'
    files.file('content.json', JSON.stringify(content))
    const { sheets } = await decodeXmind(await files.generateAsync({ type: 'uint8array' }))
    expect(sheets[0]).toMatchObject({ theme: 'dark', line: 'straight' })
    expect(sheets[0].root.children[0].data.formula).toBe('\\frac{a}{b}')
  })
  it('keeps formulas, audio and attachments through JSON and rejects unsafe SVG or bad payloads', () => {
    const sheet = newSheet(1)
    Object.assign(sheet.root.data, {
      formula: 'E = mc^2',
      audio: { name: '录音.wav', mime: 'audio/wav', dataBase64: 'UklGRg==', duration: 3 },
      attachments: [
        { id: 'a1', name: '清单.txt', mime: 'text/plain', size: 5, dataBase64: 'aGVsbG8=' }
      ]
    })
    const book = decodeJson(JSON.stringify({ sheets: [sheet] }))
    expect(book.sheets[0].root.data).toMatchObject({ formula: 'E = mc^2' })
    expect(book.sheets[0].root.data.audio).toMatchObject({ name: '录音.wav', mime: 'audio/wav', duration: 3 })
    expect(book.sheets[0].root.data.attachments?.[0]).toMatchObject({ id: 'a1', name: '清单.txt', size: 5 })
    // Round-tripping the decoded JSON keeps every media field.
    expect(decodeJson(JSON.stringify(book)).sheets[0].root.data).toEqual(book.sheets[0].root.data)

    const bad = decodeJson(
      JSON.stringify({
        sheets: [
          {
            root: {
              data: {
                text: 'bad',
                image: 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>').toString('base64'),
                audio: { name: 'x.webm', mime: 'audio/webm', dataBase64: 'not-base64!!' },
                attachments: [{ id: 'x', name: 'x.bin', dataBase64: 'bad' }]
              }
            }
          }
        ]
      })
    )
    expect(bad.sheets[0].root.data.image).toBeUndefined()
    expect(bad.sheets[0].root.data.audio).toBeUndefined()
    expect(bad.sheets[0].root.data.attachments).toBeUndefined()
  })
})
