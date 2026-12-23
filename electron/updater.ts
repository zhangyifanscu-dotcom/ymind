import { app, ipcMain } from 'electron'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { UpdateCheckResult, UpdatePrefs } from './api'
import {
  UPDATE_REPO_URL, compareSemver, extractLatestTagFromUrl, extractReleaseNotesFromHtml,
  parseSemver, pickDownloadAsset, shouldAutoCheck
} from './updateCore'

const defaults: UpdatePrefs = { autoCheck: true, lastCheckedAt: 0, ignoredVersion: '' }

function mergePrefs(current: UpdatePrefs, patch: Partial<UpdatePrefs>): UpdatePrefs {
  const next = { ...current }
  if (typeof patch?.autoCheck === 'boolean') next.autoCheck = patch.autoCheck
  if (typeof patch?.lastCheckedAt === 'number' && Number.isSafeInteger(patch.lastCheckedAt) &&
      patch.lastCheckedAt >= 0) next.lastCheckedAt = patch.lastCheckedAt
  const ignored = patch?.ignoredVersion
  if (typeof ignored === 'string' && ignored.length <= 128 && (!ignored || parseSemver(ignored))) {
    next.ignoredVersion = ignored.trim().replace(/^v/, '')
  }
  return next
}

export function registerUpdateIpc(atomicWrite: (path: string, data: string) => Promise<void>) {
  const file = join(app.getPath('userData'), 'update-prefs.json')
  async function readPrefs() {
    try {
      return mergePrefs(defaults, JSON.parse(await readFile(file, 'utf8')))
    } catch {
      return defaults
    }
  }
  // Serialize read/modify/write so a completed check cannot undo a checkbox change.
  let pending = Promise.resolve()
  const getPrefs = () => pending.then(readPrefs)
  function setPrefs(patch: Partial<UpdatePrefs>) {
    const result = getPrefs().then(async (current) => {
      const next = mergePrefs(current, patch)
      await atomicWrite(file, JSON.stringify(next, null, 2))
      return next
    })
    pending = result.then(() => {}, () => {})
    return result
  }

  async function checkForUpdates(manual: boolean): Promise<UpdateCheckResult> {
    const currentVersion = app.getVersion()
    const prefs = await getPrefs()
    if (!manual && !shouldAutoCheck(prefs, Date.now())) {
      return { status: 'skipped', currentVersion, checkedAt: Date.now() }
    }
    const base = (process.env.YMIND_UPDATE_BASE_URL || UPDATE_REPO_URL).replace(/\/+$/, '')
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 10000)
    try {
      const response = await fetch(base + '/releases/latest', {
        redirect: 'follow',
        headers: { 'User-Agent': 'Ymind/' + currentVersion },
        signal: controller.signal
      })
      if (!response.ok) throw new Error('Release unavailable')
      const html = await response.text()
      const tag = extractLatestTagFromUrl(response.url) ??
        extractLatestTagFromUrl(html.match(/\/releases\/tag\/v[\w.+-]+/)?.[0] ?? '')
      if (!tag) throw new Error('Missing release tag')
      const latestVersion = tag.replace(/^v/, '')
      const checkedAt = Date.now()
      const saved = await setPrefs({ lastCheckedAt: checkedAt })
      const result = { currentVersion, latestVersion, checkedAt }
      const releaseUrl = base + '/releases/tag/' + tag
      if (compareSemver(latestVersion, currentVersion) <= 0) {
        return { ...result, status: 'up-to-date', releaseUrl }
      }
      if (!manual && (!saved.autoCheck || saved.ignoredVersion === latestVersion)) {
        return { ...result, status: 'skipped' }
      }
      const asset = pickDownloadAsset(base, latestVersion, process.platform, process.arch, tag)
      return {
        ...result, status: 'update-available', releaseUrl,
        downloadUrl: asset.url, downloadLabel: asset.label, notes: extractReleaseNotesFromHtml(html)
      }
    } catch {
      return {
        status: 'error', currentVersion, checkedAt: Date.now(),
        message: '无法连接到 GitHub 检查更新，请检查网络或稍后重试'
      }
    } finally {
      clearTimeout(timer)
    }
  }

  ipcMain.handle('updates:get', getPrefs)
  ipcMain.handle('updates:set', (_, patch) => setPrefs(patch))
  ipcMain.handle('updates:check', (_, manual) => checkForUpdates(manual === true))
}
