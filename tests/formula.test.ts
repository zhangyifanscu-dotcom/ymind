import { describe, expect, it } from 'vitest'
import { formulaPresets, renderFormulaHtml } from '../src/utils/formula'

describe('LaTeX formulas', () => {
  it('renders valid LaTeX to KaTeX HTML', () => {
    const result = renderFormulaHtml('\\frac{a}{b}')
    expect(result.error).toBeUndefined()
    expect(result.html).toContain('class="katex"')
    expect(result.html).toContain('mfrac')
    expect(result.html).toContain('katex-html')
  })

  it('renders every bundled preset without an error', () => {
    expect(formulaPresets.map((preset) => preset.latex)).toEqual([
      '\\frac{a}{b}',
      '\\sqrt{x^2+y^2}',
      '\\sum_{i=1}^{n} i',
      '\\int_0^\\infty e^{-x}dx',
      'E = mc^2',
      '\\alpha + \\beta = \\gamma'
    ])
    for (const preset of formulaPresets) {
      const result = renderFormulaHtml(preset.latex)
      expect(result.error, preset.latex).toBeUndefined()
      expect(result.html, preset.latex).toContain('class="katex"')
    }
  })

  it('returns a friendly error instead of throwing on broken syntax', () => {
    let result: ReturnType<typeof renderFormulaHtml> | undefined
    expect(() => {
      result = renderFormulaHtml('\\frac{a}{b')
    }).not.toThrow()
    expect(result!.html).toBe('')
    expect(result!.error).toMatch(/公式语法有误/)
    expect(result!.error).toContain('缺少右花括号')
  })

  it('reports an unknown command in Chinese without echoing unsafe HTML', () => {
    const result = renderFormulaHtml('\\notacommand{x}')
    expect(result.html).toBe('')
    expect(result.error).toMatch(/公式语法有误/)
    expect(result.error).toContain('未识别的命令')
    expect(result.error).not.toContain('<')
  })

  it('asks for input when the formula is empty or whitespace', () => {
    expect(renderFormulaHtml('   ')).toEqual({ html: '', error: '请输入 LaTeX 公式' })
  })

  it('escapes raw HTML typed into a text formula', () => {
    const result = renderFormulaHtml('\\text{<img src=x onerror=alert(1)>}')
    expect(result.error).toBeUndefined()
    expect(result.html).toContain('class="katex"')
    expect(result.html).not.toContain('<img')
  })
})
