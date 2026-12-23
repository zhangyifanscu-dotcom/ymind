import { useEffect, useRef, useState } from 'react'
import { Check, Copy, GraduationCap, MessageCircle, User, X } from 'lucide-react'

/** Injected at build time from package.json, so it always matches the installers. */
export const ABOUT_VERSION = 'v' + __APP_VERSION__
export const WECHAT_ID = 'zhangyifan5045'

/**
 * Copy text to the system clipboard. The async Clipboard API is tried first;
 * older browsers (or a denied permission) fall back to the classic hidden
 * textarea + execCommand('copy') path.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // NotAllowedError (unfocused window / denied permission) → legacy fallback.
  }
  try {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.top = '0'
    area.style.left = '-9999px'
    area.style.opacity = '0'
    document.body.appendChild(area)
    const previous = document.activeElement as HTMLElement | null
    area.focus({ preventScroll: true })
    area.select()
    area.setSelectionRange(0, text.length)
    const ok = document.execCommand('copy')
    area.remove()
    previous?.focus?.({ preventScroll: true })
    return ok
  } catch {
    return false
  }
}

interface Props {
  onCheckUpdates: () => void
  checking: boolean
  updateStatus: string
  onClose: () => void
  /** Switch directly to the Quick-Start Tutorial without leaving a modal behind. */
  onOpenOnboarding: () => void
}

/** The in-app "关于软件" dialog, also reachable from the macOS app menu. */
export function AboutModal({ onClose, onOpenOnboarding, onCheckUpdates, checking, updateStatus }: Props) {
  const [autoCheck, setAutoCheck] = useState<boolean>()
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    window.electronAPI?.getUpdatePrefs()
      .then((prefs) => setAutoCheck(prefs.autoCheck))
      .catch(() => setToast('读取更新设置失败'))
  }, [])

  async function toggleAutoCheck(value: boolean) {
    setSaving(true)
    try {
      const prefs = await window.electronAPI!.setUpdatePrefs({ autoCheck: value })
      setAutoCheck(prefs.autoCheck)
    } catch {
      setToast('保存更新设置失败')
    } finally {
      setSaving(false)
    }
  }
  const [toast, setToast] = useState('')
  const dialogRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => {
    dialogRef.current?.focus({ preventScroll: true })
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(''), 3200)
    return () => window.clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (event.isComposing) return
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        closeRef.current()
        return
      }
      if (event.key !== 'Tab') return
      const root = dialogRef.current
      if (!root) return
      const nodes = Array.from(
        root.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
        )
      ).filter((element) => element.offsetParent !== null)
      if (!nodes.length) return
      const first = nodes[0]
      const lastNode = nodes[nodes.length - 1]
      const active = document.activeElement as HTMLElement | null
      if (!active || !root.contains(active)) {
        event.preventDefault()
        first.focus()
      } else if (event.shiftKey && active === first) {
        event.preventDefault()
        lastNode.focus()
      } else if (!event.shiftKey && active === lastNode) {
        event.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])

  async function copyWechat() {
    const ok = await copyTextToClipboard(WECHAT_ID)
    setToast(ok ? '已复制微信号：' + WECHAT_ID : '复制失败，请手动复制微信号：' + WECHAT_ID)
  }

  return (
    <div
      className="about-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        className="about-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="about-title"
        ref={dialogRef}
        tabIndex={-1}
      >
        <button
          type="button"
          className="about-close"
          aria-label="关闭关于软件"
          title="关闭 (Esc)"
          onClick={onClose}
        >
          <X size={18} />
        </button>

        <img className="about-logo" src="./mark.svg" alt="Ymind" />
        <div className="about-heading">
          <h2 id="about-title">Ymind</h2>
          <span className="about-version">{ABOUT_VERSION}</span>
        </div>
        <p className="about-subtitle">跨平台多画布思维导图桌面软件</p>

        <dl className="about-facts">
          <div className="about-fact">
            <dt>
              <User size={14} aria-hidden />
              作者
            </dt>
            <dd>Yifan Zhang &amp; Gemini Neon</dd>
          </div>
          <div className="about-fact">
            <dt>
              <MessageCircle size={14} aria-hidden />
              联系方式
            </dt>
            <dd>
              <span className="about-wechat">微信号：{WECHAT_ID}</span>
              <button type="button" className="about-copy" onClick={() => void copyWechat()}>
                <Copy size={13} aria-hidden />
                复制微信号
              </button>
            </dd>
          </div>
        </dl>

        {window.electronAPI && (
          <>
            <div className="update-settings">
              <label>
                <input type="checkbox" checked={autoCheck ?? false}
                  disabled={saving || autoCheck === undefined}
                  onChange={(event) => void toggleAutoCheck(event.target.checked)} />
                启动时自动检查更新
              </label>
              <button className="about-btn" disabled={checking} onClick={onCheckUpdates}>
                {checking ? '正在检查…' : '检查更新'}
              </button>
            </div>
            {updateStatus && <p role="status">{updateStatus}</p>}
          </>
        )}
        {toast && (
          <div className="about-toast" role="status">
            <Check size={14} aria-hidden />
            {toast}
          </div>
        )}

        <div className="about-footer">
          <button type="button" className="about-btn" onClick={onOpenOnboarding}>
            <GraduationCap size={15} aria-hidden />
            快速上手教程
          </button>
          <button type="button" className="about-btn primary" onClick={onClose}>
            关闭
          </button>
        </div>
      </div>
    </div>
  )
}
