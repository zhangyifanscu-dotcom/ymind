import { describe, expect, it } from 'vitest'
import { PDF_MARGIN, PDF_MAX_PAGE, pdfPageSize, pngDataUrlToPdf, pngSize } from '../src/utils/pdf'

// A tiny 8x4 RGB PNG generated for this test.
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAECAIAAAA8r+mnAAAAFElEQVR4nGN45m4LR86tCMRAPQkAzH0m8dqFjSwAAAAASUVORK5CYII='

const bytesOf = (dataUrl: string) => new Uint8Array(Buffer.from(dataUrl.split(',')[1], 'base64'))

describe('PDF helper', () => {
  it('turns a small PNG data URL into valid PDF bytes', async () => {
    const bytes = await pngDataUrlToPdf(PNG)
    expect(bytes.length).toBeGreaterThan(500)
    expect(Buffer.from(bytes.subarray(0, 5)).toString('latin1')).toBe('%PDF-')
    const text = Buffer.from(bytes).toString('latin1')
    expect(text).toContain('/Subtype /Image')
    expect(text).toContain('/Width 8')
    expect(text).toContain('/Height 4')
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true)
  })

  it('sizes the page to the image aspect ratio with modest margins', () => {
    expect(pngSize(bytesOf(PNG))).toEqual({ width: 8, height: 4 })
    const page = pdfPageSize(8, 4)
    expect(page.drawWidth).toBe(4)
    expect(page.drawHeight).toBe(2)
    expect(page.pageWidth).toBeCloseTo(4 + PDF_MARGIN * 2)
    expect(page.pageHeight).toBeCloseTo(2 + PDF_MARGIN * 2)
    const huge = pdfPageSize(100000, 50000)
    expect(huge.pageWidth).toBeLessThanOrEqual(PDF_MAX_PAGE)
    expect(huge.pageWidth / huge.pageHeight).toBeCloseTo((huge.drawWidth + 2 * PDF_MARGIN) / (huge.drawHeight + 2 * PDF_MARGIN))
  })

  it('rejects data that is not a PNG', async () => {
    await expect(pngDataUrlToPdf('data:image/jpeg;base64,/9j/4AAQ')).rejects.toThrow()
    await expect(pngDataUrlToPdf('data:image/png;base64,aGVsbG8=')).rejects.toThrow()
  })
})
