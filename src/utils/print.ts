import { buildPrintHtml, isPrintPngDataUrl } from '../../electron/print'

export { buildPrintHtml, isPrintPngDataUrl } from '../../electron/print'

/** How long a browser print frame may live if `afterprint` never arrives. */
export const PRINT_FRAME_TIMEOUT = 60_000

/**
 * Print the current mind map. Electron uses the validated IPC bridge and a
 * hidden disposable window; web browsers print through a temporary iframe.
 */
export async function printMap(dataUrl: string, title: string): Promise<boolean> {
  if (!isPrintPngDataUrl(dataUrl)) throw new Error('打印需要有效的 PNG 图片')
  const api = window.electronAPI
  if (api) return api.printImage(dataUrl, title)
  const html = buildPrintHtml(dataUrl, title)
  if (typeof document === 'undefined') throw new Error('当前环境不支持打印')

  return new Promise<boolean>((resolve, reject) => {
    const frame = document.createElement('iframe')
    frame.setAttribute('aria-hidden', 'true')
    frame.setAttribute('data-print-frame', 'true')
    frame.style.cssText =
      'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;pointer-events:none'
    let settled = false
    let timer = 0

    const finish = (ok: boolean, error?: unknown) => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      frame.remove()
      if (ok) resolve(true)
      else reject(error instanceof Error ? error : new Error(String(error ?? '打印失败')))
    }

    frame.onload = async () => {
      const view = frame.contentWindow
      const image = frame.contentDocument?.querySelector('img')
      if (!view || !image) return finish(false, new Error('无法创建打印页面'))
      try {
        await image.decode()
      } catch {
        if (!image.complete || !image.naturalWidth) return finish(false, new Error('打印图片加载失败'))
      }
      if (settled) return
      view.addEventListener('afterprint', () => finish(true), { once: true })
      // Some browsers never dispatch afterprint (or print() is blocked); never leak the frame.
      timer = window.setTimeout(() => finish(true), PRINT_FRAME_TIMEOUT)
      try {
        view.focus()
        view.print()
      } catch (error) {
        finish(false, error)
      }
    }
    frame.onerror = () => finish(false, new Error('无法加载打印页面'))
    frame.srcdoc = html
    document.body.appendChild(frame)
  })
}
