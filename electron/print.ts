const PNG_PREFIX = 'data:image/png;base64,'
const PNG_DATA_URL = /^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/
const BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/

export function isPrintPngDataUrl(value: unknown): value is string {
  if (typeof value !== 'string' || !value.startsWith(PNG_PREFIX)) return false
  const match = PNG_DATA_URL.exec(value)
  return !!match && match[1].length % 4 === 0 && BASE64.test(match[1])
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** Build the self-contained page used for both Electron printing and the browser fallback. */
export function buildPrintHtml(dataUrl: string, title: string): string {
  if (!isPrintPngDataUrl(dataUrl)) throw new Error('打印需要有效的 PNG 图片')
  const safeTitle = escapeHtml(typeof title === 'string' && title.trim() ? title : '思维导图')
  return [
    '<!doctype html>',
    '<html lang="zh-CN">',
    '<head>',
    '  <meta charset="utf-8">',
    '  <meta name="viewport" content="width=device-width, initial-scale=1">',
    '  <meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'">',
    '  <title>' + safeTitle + '</title>',
    '  <style>',
    '    @page { margin: 10mm; }',
    '    * { box-sizing: border-box; }',
    '    html, body { width: 100%; height: 100%; margin: 0; padding: 0; }',
    '    body { display: flex; align-items: center; justify-content: center; overflow: hidden; background: #fff; }',
    '    img { display: block; width: 100%; height: 100%; max-width: 100%; max-height: 100%; object-fit: contain; object-position: center; print-color-adjust: exact; -webkit-print-color-adjust: exact; }',
    '  </style>',
    '</head>',
    '<body>',
    '  <img src="' + dataUrl + '" alt="' + safeTitle + '">',
    '</body>',
    '</html>',
    ''
  ].join('\n')
}
