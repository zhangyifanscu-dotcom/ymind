import { describe, expect, it } from 'vitest'
import {
  UPDATE_COOLDOWN_MS, UPDATE_REPO_URL, compareSemver, extractLatestTagFromUrl,
  extractReleaseNotesFromHtml, isEmptyReleasesUrl, parseSemver, pickDownloadAsset, shouldAutoCheck
} from '../electron/updateCore'

describe('GitHub release checks', () => {
  it('compares numeric components and ignores suffixes', () => {
    expect(parseSemver('v1.2.3-beta.1+build')).toEqual([1, 2, 3])
    expect(parseSemver('1.2')).toBeNull()
    expect(parseSemver('1.2.3/invalid')).toBeNull()
    expect(compareSemver('1.10.0', 'v1.9.99')).toBeGreaterThan(0)
    expect(compareSemver('1.0.1', '1.0.2')).toBeLessThan(0)
    expect(compareSemver('2.0.0', 'v2.0.0-beta.1')).toBe(0)
  })

  it('extracts only version tags from release paths', () => {
    expect(extractLatestTagFromUrl(UPDATE_REPO_URL + '/releases/tag/v1.0.1?x=1')).toBe('v1.0.1')
    expect(extractLatestTagFromUrl('/releases/latest')).toBeNull()
    expect(extractLatestTagFromUrl('/releases/tag/v1.2.3%2Ffile')).toBeNull()
  })

  it('recognizes only the releases list as an empty releases page', () => {
    expect(isEmptyReleasesUrl(UPDATE_REPO_URL + '/releases')).toBe(true)
    expect(isEmptyReleasesUrl(UPDATE_REPO_URL + '/releases/')).toBe(true)
    expect(isEmptyReleasesUrl(UPDATE_REPO_URL + '/releases?page=2')).toBe(true)
    expect(isEmptyReleasesUrl('/releases/')).toBe(true)
    expect(isEmptyReleasesUrl(UPDATE_REPO_URL + '/releases/tag/v1.0.0')).toBe(false)
    expect(isEmptyReleasesUrl(UPDATE_REPO_URL + '/releases/latest')).toBe(false)
    expect(isEmptyReleasesUrl('')).toBe(false)
  })

  it('limits plain text to the release notes, including nested blocks', () => {
    const html = '<div class="other markdown-body"><div>A &amp; B</div>  <p>&lt;fix&gt;&#39;&nbsp;好</p></div>footer'
    expect(extractReleaseNotesFromHtml(html)).toBe("A & B <fix>' 好")
    expect(extractReleaseNotesFromHtml('no notes')).toBe('')
    expect(extractReleaseNotesFromHtml('<div class="markdown-body">' + 'a'.repeat(700) + '</div>')).toHaveLength(600)
  })

  it.each([
    ['win32', 'x64', 'setup.exe', 'Windows 安装包'],
    ['darwin', 'arm64', 'arm64.dmg', 'macOS Apple 芯片安装包'],
    ['darwin', 'x64', 'x64.dmg', 'macOS Intel 芯片安装包']
  ])('selects %s %s artifacts', (platform, arch, suffix, label) => {
    expect(pickDownloadAsset(UPDATE_REPO_URL, 'v1.1.0', platform, arch)).toEqual({
      label, url: UPDATE_REPO_URL + '/releases/download/v1.1.0/Ymind-1.1.0-' + suffix
    })
  })

  it('falls back to the release page', () => {
    expect(pickDownloadAsset(UPDATE_REPO_URL, '1.1.0', 'linux', 'x64').url)
      .toBe(UPDATE_REPO_URL + '/releases/tag/v1.1.0')
  })

  it('checks on first launch and after 24 hours only when enabled', () => {
    const prefs = { autoCheck: true, lastCheckedAt: 1000, ignoredVersion: '' }
    expect(shouldAutoCheck({ ...prefs, lastCheckedAt: 0 }, 5)).toBe(true)
    expect(shouldAutoCheck(prefs, UPDATE_COOLDOWN_MS)).toBe(false)
    expect(shouldAutoCheck(prefs, 1000 + UPDATE_COOLDOWN_MS)).toBe(true)
    expect(shouldAutoCheck({ ...prefs, autoCheck: false }, 2 * UPDATE_COOLDOWN_MS)).toBe(false)
  })
})
