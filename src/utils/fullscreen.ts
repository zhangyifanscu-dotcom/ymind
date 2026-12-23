/**
 * Ask the desktop shell to enter or leave native window fullscreen.
 * Falls back to the browser Fullscreen API; every failure (no bridge, headless
 * browser, missing user gesture, restricted iframe) is swallowed so callers
 * can toggle the in-app mode regardless of whether fullscreen is available.
 */
export async function setFullScreen(flag: boolean): Promise<boolean> {
  const want = Boolean(flag)
  const api = window.electronAPI
  if (api?.setFullScreen) {
    try {
      return Boolean(await api.setFullScreen(want))
    } catch {
      // The native bridge failed: still try the browser API below.
    }
  }
  try {
    if (want) await document.documentElement.requestFullscreen()
    else await document.exitFullscreen()
  } catch {
    // Headless or restricted environments may reject this request.
  }
  return Boolean(document.fullscreenElement)
}
