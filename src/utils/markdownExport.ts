import type { Topic, Workbook } from '../model'

export { importMarkdown } from './markdownImport'

const inline = (s: string) => s.replace(/\r?\n/g, ' ').replace(/([\\*_\[\]<>])/g, '\\$1')
export function exportMarkdown(book: Workbook): string {
  return (
    book.sheets
      .map((sheet) => {
        const lines = ['# ' + inline(sheet.title), '']
        function visit({ data, children }: Topic, depth: number) {
          const indent = '  '.repeat(depth)
          let title = inline(data.text)
          if (data.hyperlink && /^https?:\/\//i.test(data.hyperlink)) {
            title = '[' + title + '](<' + data.hyperlink.replace(/>/g, '%3E') + '>)'
          }
          const tags = (data.tag ?? []).map((t) => ' #' + inline(t)).join('')
          lines.push(indent + '- ' + title + tags)
          for (const line of data.note?.split(/\r?\n/) ?? []) lines.push(indent + '  > ' + inline(line))
          children.forEach((n) => visit(n, depth + 1))
          for (const summary of [data.generalization ?? []].flat()) {
            lines.push(indent + '  - **概要** ' + inline(summary.text))
          }
        }
        visit(sheet.root, 0)
        if (sheet.floatingTopics?.length) {
          lines.push('', '## 自由主题', '')
          for (const ft of sheet.floatingTopics) lines.push('- ' + inline(ft.text))
        }
        return lines.join('\n')
      })
      .join('\n\n---\n\n') + '\n'
  )
}
