import { describe, expect, it } from 'vitest'
import { resolve } from 'node:path'
import { extractLaunchFile } from '../electron/launch'

describe('extractLaunchFile', () => {
  it('reads the file argument of a packaged exe', () => {
    expect(extractLaunchFile(['Ymind.exe', 'C:\\docs\\map.xmind'], true)).toBe(
      'C:\\docs\\map.xmind'
    )
  })

  it('skips the dev entry, electron flags and --dev in unpackaged mode', () => {
    expect(extractLaunchFile(['electron.exe', '.', '--dev', 'C:\\docs\\map.xmind'], false)).toBe(
      'C:\\docs\\map.xmind'
    )
    expect(
      extractLaunchFile(
        ['electron.exe', '--inspect=5858', 'dist-electron/main.js', '--dev', 'C:\\docs\\map.xmind'],
        false
      )
    ).toBe('C:\\docs\\map.xmind')
    // A second-instance command line carries Chromium switches before the entry.
    expect(
      extractLaunchFile(
        ['electron.exe', '--user-data-dir=C:\\tmp\\p', '--allow-file-access-from-files', 'main.js', 'C:\\docs\\map.xmind'],
        false
      )
    ).toBe('C:\\docs\\map.xmind')
  })

  it('returns null for flags-only command lines', () => {
    expect(extractLaunchFile(['Ymind.exe', '--inspect'], true)).toBeNull()
    expect(extractLaunchFile(['electron.exe', '.', '--dev'], false)).toBeNull()
    expect(extractLaunchFile([], true)).toBeNull()
  })

  it('returns null for unsupported extensions', () => {
    expect(extractLaunchFile(['Ymind.exe', 'notes.txt'], true)).toBeNull()
    expect(extractLaunchFile(['Ymind.exe', 'C:\\docs\\map.xmind.bak'], true)).toBeNull()
    expect(extractLaunchFile(['Ymind.exe', 'folder.xmind\\readme'], true)).toBeNull()
  })

  it('skips the executable even when it looks like a document', () => {
    expect(extractLaunchFile(['C:\\apps\\Ymind.xmind'], true)).toBeNull()
  })

  it('accepts Unicode paths and every supported extension case-insensitively', () => {
    expect(extractLaunchFile(['Ymind.exe', 'C:\\文档\\导图 一.XMIND'], true)).toBe(
      'C:\\文档\\导图 一.XMIND'
    )
    expect(extractLaunchFile(['Ymind.exe', 'D:\\工作\\data.JSON'], true)).toBe(
      'D:\\工作\\data.JSON'
    )
    expect(extractLaunchFile(['Ymind.exe', 'D:\\笔记\\outline.md'], true)).toBe(
      'D:\\笔记\\outline.md'
    )
    expect(extractLaunchFile(['Ymind.exe', 'D:\\笔记\\outline.Markdown'], true)).toBe(
      'D:\\笔记\\outline.Markdown'
    )
  })

  it('resolves relative paths and takes the first supported file', () => {
    expect(extractLaunchFile(['Ymind.exe', 'docs\\map.xmind'], true)).toBe(
      resolve('docs\\map.xmind')
    )
    expect(
      extractLaunchFile(['Ymind.exe', '--flag', 'first.md', 'C:\\docs\\second.xmind'], true)
    ).toBe(resolve('first.md'))
  })

  it('ignores option values that happen to end in a supported extension', () => {
    expect(
      extractLaunchFile(['Ymind.exe', '--user-data-dir=C:\\tmp\\profile.xmind'], true)
    ).toBeNull()
  })
})
