import katex from 'katex'

/** Quick-insert LaTeX examples shown above the formula editor. */
export const formulaPresets: { label: string; latex: string }[] = [
  { label: '分式', latex: '\\frac{a}{b}' },
  { label: '根式', latex: '\\sqrt{x^2+y^2}' },
  { label: '求和', latex: '\\sum_{i=1}^{n} i' },
  { label: '积分', latex: '\\int_0^\\infty e^{-x}dx' },
  { label: '质能方程', latex: 'E = mc^2' },
  { label: '希腊字母', latex: '\\alpha + \\beta = \\gamma' }
]

const MAX_FORMULA_LENGTH = 2000

/** Translate the most common KaTeX parser complaints before showing them to the user. */
function describeFormulaError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error)
  let detail = raw.replace(/^KaTeX parse error:\s*/i, '').trim()
  if (/Expected '\}', got 'EOF' at end of input|Unexpected end of input in a macro argument/i.test(detail))
    detail = '缺少右花括号 }'
  else if (/Expected group after/i.test(detail)) detail = '命令后缺少 {...} 参数'
  else if (/Undefined control sequence:\s*(\S+)/i.test(detail)) {
    detail = '未识别的命令 ' + detail.match(/Undefined control sequence:\s*(\S+)/i)![1]
  } else if (/Expected 'EOF', got '&'|Expected 'EOF', got '}'/i.test(detail)) detail = '括号或分组不匹配'
  else if (/Can't use function/i.test(detail)) detail = '该位置不支持此函数'
  else if (/Unknown symbol/i.test(detail)) detail = '存在无法识别的符号'
  return '公式语法有误：' + (detail || '请检查括号与命令拼写')
}

/**
 * Render LaTeX to trusted KaTeX HTML. Never throws: a syntax error comes back as a
 * short Chinese message while `html` stays empty so the UI can show a friendly notice.
 */
export function renderFormulaHtml(latex: string): { html: string; error?: string } {
  const source = String(latex ?? '').trim()
  if (!source) return { html: '', error: '请输入 LaTeX 公式' }
  if (source.length > MAX_FORMULA_LENGTH) return { html: '', error: '公式过长，请控制在 2000 个字符以内' }
  try {
    const html = katex.renderToString(source, {
      throwOnError: true,
      displayMode: false,
      strict: 'ignore',
      trust: false,
      output: 'html'
    })
    return { html }
  } catch (error) {
    return { html: '', error: describeFormulaError(error) }
  }
}

export interface FormulaImage {
  dataUrl: string
  /** Intrinsic CSS-pixel size suitable for `imageSize` on a topic. */
  width: number
  height: number
}

/**
 * Rasterise a formula at high resolution (transparent background) so it can become a
 * regular topic image: visible on the canvas and included in PNG / SVG / PDF exports.
 * html2canvas is loaded lazily because it is only needed for this optional action.
 */
export async function formulaToPng(
  latex: string,
  options: { fontSize?: number; color?: string; scale?: number } = {}
): Promise<FormulaImage> {
  const { html, error } = renderFormulaHtml(latex)
  if (error) throw new Error(error)
  const { default: html2canvas } = await import('html2canvas')
  const holder = document.createElement('div')
  holder.setAttribute('aria-hidden', 'true')
  holder.style.cssText = [
    'position:fixed',
    'left:-10000px',
    'top:0',
    'display:inline-block',
    'padding:14px 18px',
    'font-size:' + (options.fontSize || 26) + 'px',
    'line-height:1.25',
    'color:' + (options.color || '#1f2a44'),
    'background:transparent',
    'white-space:nowrap',
    'pointer-events:none'
  ].join(';')
  holder.innerHTML = html
  document.body.appendChild(holder)
  try {
    if (document.fonts?.ready) await document.fonts.ready
    const scale = options.scale ?? 3
    const canvas = await html2canvas(holder, { backgroundColor: null, scale, logging: false })
    return {
      dataUrl: canvas.toDataURL('image/png'),
      width: Math.ceil(holder.offsetWidth),
      height: Math.ceil(holder.offsetHeight)
    }
  } finally {
    holder.remove()
  }
}
