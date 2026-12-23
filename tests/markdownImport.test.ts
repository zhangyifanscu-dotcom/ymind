import { describe, expect, it } from 'vitest'
import { exportMarkdown } from '../src/utils/markdownExport'
import { importMarkdown, unescapeMarkdown } from '../src/utils/markdownImport'
import { newSheet, topic, type Topic, type Workbook } from '../src/model'

/** Compare only what Markdown can represent (no generated ids / themes). */
function plain(t: Topic): unknown {
  const d = t.data
  return {
    text: d.text,
    ...(d.hyperlink ? { hyperlink: d.hyperlink } : {}),
    ...(d.tag?.length ? { tag: d.tag } : {}),
    ...(d.note ? { note: d.note } : {}),
    ...(d.generalization
      ? { generalization: [d.generalization].flat().map((s) => s.text) }
      : {}),
    children: t.children.map(plain)
  }
}
const titles = (book: Workbook) => book.sheets.map((s) => s.title)

describe('importMarkdown', () => {
  it('imports headings, nested lists, notes, tags and inline links', () => {
    const markdown = [
      '# 项目计划',
      '',
      '## 需求',
      '',
      '- 用户登录 #核心 #待办',
      '  - 支持 [邮箱登录](https://example.org/login)',
      '    > 需要验证码',
      '    > 第二行说明',
      '* 注册',
      '  1. 填写资料',
      '  2. 上传头像',
      '     + 裁剪图片',
      '+ 登录页',
      '    - 忘记密码',
      '',
      '### 细节',
      '',
      '正文段落 *强调* 与 `code`。',
      '',
      '- 发布',
      '\t- 部署',
      '\t\t- 验证',
      '',
      '---',
      '',
      '# 发布清单',
      '',
      '- 上线',
      '  > 注意回滚',
      '- 复盘'
    ].join('\n')
    const book = importMarkdown(markdown, 'fallback')
    expect(titles(book)).toEqual(['项目计划', '发布清单'])

    const root = book.sheets[0].root
    expect(root.data.text).toBe('项目计划')
    expect(root.children.map((n) => n.data.text)).toEqual(['需求'])
    expect(root.children[0].children.map((n) => n.data.text)).toEqual(['用户登录', '注册', '登录页', '细节'])

    const login = root.children[0].children[0]
    expect(login.data).toMatchObject({ text: '用户登录', tag: ['核心', '待办'] })
    expect(login.children).toHaveLength(1)
    expect(login.children[0].data).toMatchObject({
      text: '支持 邮箱登录',
      hyperlink: 'https://example.org/login',
      note: '需要验证码\n第二行说明'
    })

    const register = root.children[0].children[1]
    expect(register.children.map((n) => n.data.text)).toEqual(['填写资料', '上传头像'])
    expect(register.children[1].children.map((n) => n.data.text)).toEqual(['裁剪图片'])
    const loginPage = root.children[0].children[2]
    expect(loginPage.children.map((n) => n.data.text)).toEqual(['忘记密码'])

    // ### 细节 is nested under ## 需求; the paragraph and tab-indented lists live below it.
    const detail = root.children[0].children[3]
    expect(detail.data.text).toBe('细节')
    expect(detail.children[0].data.text).toBe('正文段落 强调 与 code。')
    expect(detail.children[1].children[0].children[0].data.text).toBe('验证')

    const second = book.sheets[1]
    expect(second.root.data.text).toBe('发布清单')
    expect(second.root.children[0].data).toMatchObject({ text: '上线', note: '注意回滚' })
    expect(second.root.children[1].data.text).toBe('复盘')
  })

  it('nests #..###### headings and keeps links with parentheses or titles', () => {
    const book = importMarkdown(
      [
        '# H1',
        '## H2',
        '### H3',
        '#### H4',
        '##### H5',
        '###### H6',
        '- [维基](https://en.wikipedia.org/wiki/Foo_(bar))',
        '- [带标题](https://example.org "标题")',
        '- [不安全](javascript:alert(1))'
      ].join('\n')
    )
    let node = book.sheets[0].root
    expect(node.data.text).toBe('H1')
    for (let level = 2; level <= 6; level++) {
      expect(node.children[0].data.text).toBe('H' + level)
      node = node.children[0]
    }
    expect(node.children.map((n) => n.data.text)).toEqual(['维基', '带标题', '不安全'])
    expect(node.children[0].data.hyperlink).toBe('https://en.wikipedia.org/wiki/Foo_(bar)')
    expect(node.children[1].data.hyperlink).toBe('https://example.org')
    expect(node.children[2].data.hyperlink).toBeUndefined()
  })

  it('uses the fallback title for plain lists and supports multiple top-level items', () => {
    const single = importMarkdown('- 中心\n  - 子级\n    - 孙级', '我的大纲')
    expect(titles(single)).toEqual(['我的大纲'])
    expect(single.sheets[0].root.data.text).toBe('中心')
    expect(single.sheets[0].root.children[0].children[0].data.text).toBe('孙级')

    const many = importMarkdown('- 分支一\n- 分支二', '我的大纲')
    expect(titles(many)).toEqual(['我的大纲'])
    expect(many.sheets[0].root.data.text).toBe('我的大纲')
    expect(many.sheets[0].root.children.map((n) => n.data.text)).toEqual(['分支一', '分支二'])

    const quoted = importMarkdown('# 标题\n\n> 顶部的备注\n\n- 子主题')
    expect(quoted.sheets[0].root.data.note).toBe('顶部的备注')
    expect(quoted.sheets[0].root.children[0].data.text).toBe('子主题')

    const empty = importMarkdown('', '空文件')
    expect(titles(empty)).toEqual(['空文件'])
    expect(empty.sheets[0].root.data.text).toBe('空文件')
  })

  it('unescapes Markdown punctuation and reads links written inside the heading text', () => {
    expect(unescapeMarkdown('\\\\ \\* \\_ \\[ \\] \\< \\>')).toBe('\\ * _ [ ] < >')
    const book = importMarkdown('# 标题 #1\n\n- a \\*b\\* \\_c\\_ \\[d\\] \\<e\\> \\\\f')
    expect(book.sheets[0].title).toBe('标题 #1')
    expect(book.sheets[0].root.data.text).toBe('a *b* _c_ [d] <e> \\f')
  })

  it('round-trips exportMarkdown output with tags, notes, links, summaries and sheets', () => {
    const first = newSheet(1)
    first.title = '画布 1'
    const task = topic('A [1] *重点* _下划线_ \\ <尖括号>', [
      topic('细节', [topic('更深的 \\* 节点')])
    ])
    Object.assign(task.data, {
      hyperlink: 'https://example.org/a?b=1&c=2',
      tag: ['待办', '本周'],
      note: '甲\n乙 [2] > 引用',
      generalization: [{ text: '总结 *全部* [x]' }]
    })
    const plainRoot = topic('中心主题', [topic('普通分支'), task])
    plainRoot.data.generalization = { text: '总览' }
    plainRoot.data.tag = ['根标签']
    first.root = plainRoot

    const second = newSheet(2)
    second.title = '第二个 画布'
    second.root = topic('另一个中心', [topic('叶子')])
    const book: Workbook = { sheets: [first, second] }

    const markdown = exportMarkdown(book)
    const back = importMarkdown(markdown, 'fallback')
    expect(titles(back)).toEqual(['画布 1', '第二个 画布'])
    expect(plain(back.sheets[0].root)).toEqual(plain(first.root))
    expect(plain(back.sheets[1].root)).toEqual(plain(second.root))
    // Re-exporting an imported workbook stays stable.
    expect(exportMarkdown(back)).toBe(markdown)
  })
})
