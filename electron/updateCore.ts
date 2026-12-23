import type { UpdatePrefs } from './api'

export const UPDATE_REPO_URL = 'https://github.com/zhangyifanscu-dotcom/ymind'
export const UPDATE_COOLDOWN_MS = 24 * 60 * 60 * 1000

export function parseSemver(version: string): [number, number, number] | null {
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:-[\w.-]+)?(?:\+[\w.-]+)?$/.exec(version.trim())
  if (!match) return null
  const parts: [number, number, number] = [+match[1], +match[2], +match[3]]
  return parts.every(Number.isSafeInteger) ? parts : null
}

export function compareSemver(a: string, b: string): number {
  const left = parseSemver(a)
  const right = parseSemver(b)
  if (!left || !right) return 0
  return left[0] - right[0] || left[1] - right[1] || left[2] - right[2]
}

export function extractLatestTagFromUrl(finalUrl: string): string | null {
  try {
    const path = new URL(finalUrl, UPDATE_REPO_URL).pathname
    const tag = decodeURIComponent(path.match(/\/releases\/tag\/([^/]+)\/?$/)?.[1] ?? '')
    return tag && tag === tag.trim() && parseSemver(tag) ? tag : null
  } catch {
    return null
  }
}

/** GitHub redirects /releases/latest to the /releases list when no release exists yet. */
export function isEmptyReleasesUrl(finalUrl: string): boolean {
  try {
    const pathname = new URL(finalUrl, UPDATE_REPO_URL).pathname.replace(/\/+$/, '')
    return pathname.endsWith('/releases')
  } catch {
    return false
  }
}

export function extractReleaseNotesFromHtml(html: string): string {
  const start = /<div\b[^>]*\bclass\s*=\s*["'][^"']*\bmarkdown-body\b[^"']*["'][^>]*>/i.exec(html)
  if (!start) return ''
  const body = html.slice(start.index + start[0].length)
  let depth = 1
  let end = body.length
  for (const tag of body.matchAll(/<\/?div\b[^>]*>/gi)) {
    depth += tag[0][1] === '/' ? -1 : 1
    if (!depth) {
      end = tag.index
      break
    }
  }
  const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
  return body.slice(0, end)
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(amp|lt|gt|quot|apos|nbsp|#\d+|#x[\da-f]+);/gi, (raw, key: string) => {
      if (key[0] !== '#') return entities[key.toLowerCase()]
      const code = Number(key.slice(1).replace(/^x/i, '0x'))
      return code <= 0x10ffff ? String.fromCodePoint(code) : raw
    })
    .replace(/\s+/g, ' ').trim().slice(0, 600)
}

export function pickDownloadAsset(repoUrl: string, version: string, platform: string, arch: string,
  tag = 'v' + version.replace(/^v/, '')) {
  const clean = version.replace(/^v/, '')
  const releases = repoUrl.replace(/\/+$/, '') + '/releases'
  const prefix = releases + '/download/' + tag + '/Ymind-' + clean
  if (platform === 'win32') return { label: 'Windows 安装包', url: prefix + '-setup.exe' }
  if (platform === 'darwin' && (arch === 'arm64' || arch === 'x64')) {
    return {
      label: arch === 'arm64' ? 'macOS Apple 芯片安装包' : 'macOS Intel 芯片安装包',
      url: prefix + '-' + arch + '.dmg'
    }
  }
  return { label: '发布页', url: releases + '/tag/' + tag }
}

export function shouldAutoCheck(prefs: UpdatePrefs, now: number): boolean {
  return prefs.autoCheck && (!prefs.lastCheckedAt || now - prefs.lastCheckedAt >= UPDATE_COOLDOWN_MS)
}
