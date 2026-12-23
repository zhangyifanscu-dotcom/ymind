import { extname, isAbsolute, resolve } from 'node:path'

const supported = new Set(['xmind', 'json', 'md', 'markdown'])

function isSupportedFile(value: string) {
  return supported.has(extname(value).slice(1).toLowerCase())
}

function absolutePath(value: string) {
  // Accept Windows absolute paths even when the unit tests run on another OS.
  if (process.platform !== 'win32' && (/^[a-zA-Z]:[\\/]/.test(value) || value.startsWith('\\\\')))
    return value
  return isAbsolute(value) ? resolve(value) : resolve(process.cwd(), value)
}

/**
 * Pick the document a Windows file association / open-file handoff asked for.
 *
 * `argv[0]` is the executable. Development command lines also contain the app
 * entry (`.` / `dist-electron/main.js`) and Chromium switches. `second-instance`
 * command lines are ordered differently from a cold start, so the app entry is
 * skipped by shape (never a supported document) rather than by a fixed index.
 * The returned path is absolute; the main process still validates and reads it.
 */
export function extractLaunchFile(argv: string[], isPackaged: boolean): string | null {
  if (!Array.isArray(argv)) return null
  for (let i = 1; i < argv.length; i++) {
    const raw = argv[i]
    if (typeof raw !== 'string') continue
    const value = raw.trim().replace(/^"(.*)"$/, '$1')
    if (!value || value.startsWith('-')) continue
    // Unpackaged cold starts pass the app entry (`.` / `dist-electron/main.js`)
    // at argv[1]. It never looks like a supported document, so a real
    // .xmind/.json/.md argument at argv[1] still counts.
    if (!isPackaged && i === 1 && !isSupportedFile(value)) continue
    if (!isSupportedFile(value)) continue
    return absolutePath(value)
  }
  return null
}
