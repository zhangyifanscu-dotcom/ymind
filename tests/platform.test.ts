import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { formatShortcut, isMac } from '../src/utils/platform'
import { documentPathFor, isSupportedDocumentPath, isValidLocalPath } from '../electron/paths'

const iconPath = fileURLToPath(new URL('../public/ymind.png', import.meta.url))

describe('isMac', () => {
  it('detects macOS from the navigator platform or user agent', () => {
    expect(
      isMac({
        platform: 'MacIntel',
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36'
      })
    ).toBe(true)
    expect(
      isMac({
        platform: 'Win32',
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      })
    ).toBe(false)
    expect(
      isMac({ platform: 'Linux x86_64', userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36' })
    ).toBe(false)
    expect(isMac(undefined)).toBe(false)
  })
})

describe('formatShortcut', () => {
  it('keeps Windows labels unchanged', () => {
    for (const label of ['Ctrl+S', 'Ctrl+C', 'Ctrl+Shift+S', 'Ctrl N', 'Delete', 'Tab', 'F11']) {
      expect(formatShortcut(label, false)).toBe(label)
    }
  })

  it('uses macOS modifier glyphs for Ctrl shortcuts', () => {
    expect(formatShortcut('Ctrl+S', true)).toBe('⌘S')
    expect(formatShortcut('Ctrl+C', true)).toBe('⌘C')
    expect(formatShortcut('Ctrl+V', true)).toBe('⌘V')
    expect(formatShortcut('Ctrl+G', true)).toBe('⌘G')
    expect(formatShortcut('Ctrl N', true)).toBe('⌘ N')
    expect(formatShortcut('Ctrl+S', true)).not.toMatch(/Ctrl/)
  })

  it('uses the Apple modifier order and delete glyph on macOS', () => {
    expect(formatShortcut('Ctrl+Shift+S', true)).toBe('⇧⌘S')
    expect(formatShortcut('Shift+Ctrl+S', true)).toBe('⇧⌘S')
    expect(formatShortcut('Delete', true)).toBe('⌫')
    expect(formatShortcut('Tab', true)).toBe('Tab')
    expect(formatShortcut('Enter', true)).toBe('Enter')
    expect(formatShortcut('F11', true)).toBe('F11')
  })
})

describe('ymind.png packaging icon', () => {
  it('is a valid square PNG of at least 512x512 for macOS icns generation', () => {
    const png = readFileSync(iconPath)
    // PNG signature + IHDR chunk (width/height are big-endian at bytes 16..24).
    expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
    expect(png.subarray(12, 16).toString('ascii')).toBe('IHDR')
    const width = png.readUInt32BE(16)
    const height = png.readUInt32BE(20)
    expect(width).toBeGreaterThanOrEqual(512)
    expect(height).toBeGreaterThanOrEqual(512)
    expect(width).toBe(height)
    // The IEND chunk terminates a complete file (catches truncated renders).
    expect(png.subarray(-8, -4).toString('ascii')).toBe('IEND')
  })
})

describe('macOS document paths', () => {
  it('accepts POSIX absolute document paths on darwin', () => {
    const path = '/Users/zhang/Documents/产品路线图.xmind'
    expect(isValidLocalPath(path, 'darwin')).toBe(true)
    expect(isSupportedDocumentPath(path, 'darwin')).toBe(true)
    expect(documentPathFor(path, 'darwin')).toBe(path)
    expect(documentPathFor('/Users/zhang/notes.md', 'darwin')).toBe('/Users/zhang/notes.md')
    expect(documentPathFor('/Users/zhang/outline.markdown', 'darwin')).toBe('/Users/zhang/outline.markdown')
  })

  it('rejects relative paths, unsupported extensions and Windows paths on darwin', () => {
    expect(isValidLocalPath('docs/map.xmind', 'darwin')).toBe(false)
    expect(isSupportedDocumentPath('/Users/zhang/map.txt', 'darwin')).toBe(false)
    expect(isValidLocalPath('/Users/zhang/map.xmind', 'win32')).toBe(false)
    expect(isSupportedDocumentPath('/Users/zhang/map.xmind', 'win32')).toBe(false)
    expect(() => documentPathFor('/Users/zhang/map.exe', 'darwin')).toThrow()
    expect(() => documentPathFor('/Users/zhang/bad\0name.xmind', 'darwin')).toThrow()
  })

  it('keeps the strict Windows drive-letter policy', () => {
    expect(isValidLocalPath('C:\\Users\\zhang\\map.xmind', 'win32')).toBe(true)
    expect(isValidLocalPath('C:/Users/zhang/map.json', 'win32')).toBe(true)
    expect(isSupportedDocumentPath('C:\\Users\\zhang\\map.xmind', 'win32')).toBe(true)
    expect(isValidLocalPath('/Users/zhang/map.xmind', 'win32')).toBe(false)
    expect(isSupportedDocumentPath('C:\\Users\\zhang\\map.txt', 'win32')).toBe(false)
    expect(isValidLocalPath('C:\\Users\\a:b\\map.xmind', 'win32')).toBe(false)
  })
})
