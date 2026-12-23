// Rasterise public/mark.svg into a 1024x1024 PNG used by electron-builder.
// electron-builder converts this PNG to .icns on macOS, so the repository does
// not need a pre-generated Apple icon or native macOS tools on Windows.
//
// Usage: npm run icon:render  (uses local Chrome; BROWSER_CHANNEL=msedge works)
import { chromium } from 'playwright-core'
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const svgPath = join(root, 'public', 'mark.svg')
const outPath = join(root, 'public', 'ymind.png')
const SIZE = 1024

const svg = await readFile(svgPath, 'utf8')
const sizedSvg = svg.replace(/<svg\b/, `<svg width="${SIZE}" height="${SIZE}"`)
if (sizedSvg === svg) throw new Error('public/mark.svg has no <svg> root element')

const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome', headless: true })
try {
  const page = await browser.newPage({ viewport: { width: SIZE, height: SIZE }, deviceScaleFactor: 1 })
  await page.setContent(
    [
      '<!doctype html><html><head><style>',
      'html,body{margin:0;padding:0;background:transparent;width:100%;height:100%;overflow:hidden}',
      'svg{display:block}',
      '</style></head><body>',
      sizedSvg,
      '</body></html>'
    ].join('')
  )
  await page.evaluate(() => document.fonts?.ready)
  const png = await page.screenshot({
    omitBackground: true,
    clip: { x: 0, y: 0, width: SIZE, height: SIZE }
  })
  await writeFile(outPath, png)
  console.log(`Rendered ${SIZE}x${SIZE} PNG -> ${outPath} (${png.length} bytes)`)
} finally {
  await browser.close()
}
