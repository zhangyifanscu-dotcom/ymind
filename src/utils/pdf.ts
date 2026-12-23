import type { jsPDF as JsPDF } from 'jspdf'

/** Margin around the exported map, in PDF points (1/72 inch). */
export const PDF_MARGIN = 24
/** PDF user space allows at most 14400 units on either axis. */
export const PDF_MAX_PAGE = 14400
/**
 * The mind map PNG is rendered at >= 2x device pixels, so half a point per
 * pixel lands close to the map's on-screen size while staying sharp in print.
 */
export const PDF_POINTS_PER_PIXEL = 0.5

export function pngSize(bytes: Uint8Array) {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  if (bytes.length < 24 || signature.some((value, index) => bytes[index] !== value))
    throw new Error('PDF 导出需要有效的 PNG 图片')
  if (String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]) !== 'IHDR')
    throw new Error('PDF 导出需要有效的 PNG 图片')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const width = view.getUint32(16)
  const height = view.getUint32(20)
  if (!width || !height) throw new Error('PDF 导出需要有效的 PNG 图片')
  return { width, height }
}

/** Page geometry (in points) for an image, preserving its aspect ratio. */
export function pdfPageSize(width: number, height: number, margin = PDF_MARGIN) {
  const limit = PDF_MAX_PAGE - margin * 2
  const scale = Math.min(1, limit / (width * PDF_POINTS_PER_PIXEL), limit / (height * PDF_POINTS_PER_PIXEL))
  const drawWidth = Math.max(1, width * PDF_POINTS_PER_PIXEL * scale)
  const drawHeight = Math.max(1, height * PDF_POINTS_PER_PIXEL * scale)
  return {
    pageWidth: drawWidth + margin * 2,
    pageHeight: drawHeight + margin * 2,
    drawWidth,
    drawHeight
  }
}

function decodeBase64(s: string) {
  const binary = atob(s.replace(/\s+/g, ''))
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

/**
 * Wrap a PNG data URL in a single-page PDF whose page matches the bitmap's
 * aspect ratio. The bitmap already contains the rendered CJK text, icons and
 * theme colours; keeping it intact avoids PDF font substitution problems.
 */
export async function pngDataUrlToPdf(dataUrl: string): Promise<Uint8Array> {
  const match = /^data:image\/png;base64,([\s\S]+)$/.exec(dataUrl)
  if (!match) throw new Error('PDF 导出需要 PNG 图片')
  const { width, height } = pngSize(decodeBase64(match[1]))
  const { pageWidth, pageHeight, drawWidth, drawHeight } = pdfPageSize(width, height)
  const { jsPDF } = await import('jspdf')
  const doc: JsPDF = new jsPDF({
    orientation: pageWidth >= pageHeight ? 'landscape' : 'portrait',
    unit: 'pt',
    format: [pageWidth, pageHeight],
    compress: true
  })
  doc.addImage(dataUrl, 'PNG', PDF_MARGIN, PDF_MARGIN, drawWidth, drawHeight, undefined, 'FAST')
  return new Uint8Array(doc.output('arraybuffer'))
}
