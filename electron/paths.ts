import { posix, win32, type PlatformPath } from 'node:path'

export const READABLE_DOCUMENT_EXTENSIONS = new Set(['xmind', 'json', 'md', 'markdown'])

/** Use the path flavour of the platform being validated (not the host) for tests. */
function pathApi(platform: NodeJS.Platform): PlatformPath {
  return platform === 'win32' ? win32 : posix
}

/**
 * A local document path handed to the main process must be absolute and
 * NUL-free. Windows only accepts drive-letter paths (no root-relative, UNC or
 * NTFS stream syntax); POSIX absolute paths such as /Users/me/foo.xmind are
 * valid on macOS and Linux.
 */
export function isValidLocalPath(path: string, platform: NodeJS.Platform = process.platform): boolean {
  if (typeof path !== 'string' || path.includes('\0')) return false
  return (
    pathApi(platform).isAbsolute(path) &&
    (platform !== 'win32' || /^[a-z]:[\\/][^:]*$/i.test(path))
  )
}

/** Absolute local path with one of the document extensions the app can read. */
export function isSupportedDocumentPath(
  path: string,
  platform: NodeJS.Platform = process.platform
): boolean {
  if (!isValidLocalPath(path, platform)) return false
  return READABLE_DOCUMENT_EXTENSIONS.has(pathApi(platform).extname(path).slice(1).toLowerCase())
}

/** Validate a readable document path and normalise it for the current platform. */
export function documentPathFor(path: string, platform: NodeJS.Platform = process.platform): string {
  if (!isSupportedDocumentPath(path, platform))
    throw new Error('请打开本地 .xmind、.json、.md 或 .markdown 文件')
  return pathApi(platform).resolve(path)
}
