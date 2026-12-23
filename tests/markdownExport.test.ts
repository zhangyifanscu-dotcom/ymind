import { it, expect } from 'vitest'
import { exportMarkdown } from '../src/utils/markdownExport'
import { newSheet, topic } from '../src/model'

it('exports indented lists, quoted notes, links, tags, summaries and multiple sheets', () => {
  const sheet = newSheet(1)
  const task = topic('A [1]', [topic('细节')])
  Object.assign(task.data, { hyperlink: 'https://example.org', tag: ['待办', '本周'], note: '甲\n乙' })
  sheet.root.children = [task]
  sheet.root.data.generalization = { text: '总结' }
  expect(exportMarkdown({ sheets: [sheet, newSheet(2)] })).toBe(
    [
      '# 画布 1',
      '',
      '- 中心主题',
      '  - [A \\[1\\]](<https://example.org>) #待办 #本周',
      '    > 甲',
      '    > 乙',
      '    - 细节',
      '  - **概要** 总结',
      '',
      '---',
      '',
      '# 画布 2',
      '',
      '- 中心主题',
      ''
    ].join('\n')
  )
})
it('keeps unsafe links inert and escapes Markdown syntax', () => {
  const sheet = newSheet(1)
  sheet.root.data.text = 'A *B*\nC'
  sheet.root.data.hyperlink = 'javascript:alert(1)'
  expect(exportMarkdown({ sheets: [sheet] })).toBe('# 画布 1\n\n- A \\*B\\* C\n')
})
