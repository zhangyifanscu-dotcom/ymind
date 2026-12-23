import { useEffect, useRef, useState } from 'react'
import type { UpdateCheckResult } from '../../electron/api'

export type AvailableUpdate = Extract<UpdateCheckResult, { status: 'update-available' }>

interface Props {
  update: AvailableUpdate
  onClose: () => void
}

function openLink(url: string) {
  if (window.electronAPI) window.electronAPI.openLink(url)
  else window.open(url, '_blank', 'noopener,noreferrer')
}

function IgnoreButton({ update, onClose }: Props) {
  const [failed, setFailed] = useState(false)
  async function ignore() {
    try {
      await window.electronAPI!.setUpdatePrefs({ ignoredVersion: update.latestVersion })
      onClose()
    } catch {
      setFailed(true)
    }
  }
  return (
    <button className="about-btn" onClick={ignore}>
      {failed ? '保存失败，重试' : '忽略此版本'}
    </button>
  )
}

export function UpdateBanner(props: Props & { onDetails: () => void }) {
  return (
    <aside className="update-banner" aria-label="版本更新">
      <strong role="status">发现新版本 Ymind v{props.update.latestVersion}</strong>
      <button className="about-btn primary" onClick={props.onDetails}>查看详情</button>
      <button className="about-btn" onClick={props.onClose}>稍后提醒</button>
      <IgnoreButton {...props} />
    </aside>
  )
}

export function UpdateModal({ update, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])

  return (
    <dialog ref={dialog} className="about-modal update-modal" aria-labelledby="update-title"
      onCancel={onClose}>
      <img className="about-logo" src="./mark.svg" alt="Ymind" />
      <h2 id="update-title">发现新版本</h2>
      <p>当前版本 v{update.currentVersion} → 最新版本 v{update.latestVersion}</p>
      {update.notes && <div className="update-notes">{update.notes}</div>}
      <div className="update-actions">
        {update.downloadUrl !== update.releaseUrl && (
          <button className="about-btn primary" title={update.downloadUrl}
            onClick={() => openLink(update.downloadUrl)}>下载安装包</button>
        )}
        <button className="about-btn" onClick={() => openLink(update.releaseUrl)}>前往发布页</button>
        <IgnoreButton update={update} onClose={onClose} />
        <button className="about-btn" onClick={onClose}>稍后提醒</button>
      </div>
    </dialog>
  )
}
