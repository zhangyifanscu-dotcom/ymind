import { useLayoutEffect, useRef } from 'react'
import { Trash2, TriangleAlert } from 'lucide-react'

export type ConfirmMode = 'discard' | 'close' | 'delete'
export type Decision = 'cancel' | 'save' | 'discard' | 'delete'
type Props = {
  mode: ConfirmMode
  name: string
  onDecision: (result: Decision) => void
}

export function ConfirmModal({ mode, name, onDecision }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const deleting = mode === 'delete'
  const closing = mode === 'close'
  const Icon = deleting ? Trash2 : TriangleAlert

  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    dialog.querySelector<HTMLButtonElement>('.confirm-cancel')!.focus()
    function key(event: KeyboardEvent) {
      event.stopImmediatePropagation()
      if (event.key === 'Escape') {
        event.preventDefault()
        onDecision('cancel')
      } else if (event.key === 'Tab') {
        event.preventDefault()
        const buttons = Array.from(dialog.querySelectorAll('button'))
        const index = buttons.findIndex((button) => button === document.activeElement)
        buttons[(index + (event.shiftKey ? -1 : 1) + buttons.length) % buttons.length].focus()
      }
    }
    window.addEventListener('keydown', key, true)
    return () => {
      window.removeEventListener('keydown', key, true)
      dialog.close()
    }
  }, [onDecision])

  return (
    <dialog
      ref={ref}
      className="confirm-modal"
      role="alertdialog"
      aria-labelledby="confirm-title"
      aria-describedby="confirm-description"
      onMouseDown={(event) => event.stopPropagation()}
      onCancel={(event) => {
        event.preventDefault()
        onDecision('cancel')
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onDecision('cancel')
      }}
    >
      <div className="confirm-card">
        <span className={'confirm-icon' + (deleting ? ' danger' : '')}>
          <Icon size={25} aria-hidden="true" />
        </span>
        <h2 id="confirm-title">
          {deleting ? '确定删除「' + name + '」吗？' : '保存对「' + name + '」的更改吗？'}
        </h2>
        <p id="confirm-description">
          {deleting ? '删除后该画布及其所有主题将无法通过撤销恢复。' : '如果不保存，你最近的修改将会丢失。'}
        </p>
        <div className="confirm-actions">
          {!deleting && (
            <button className="confirm-discard" onClick={() => onDecision('discard')}>
              {closing ? '不保存' : '放弃改动'}
            </button>
          )}
          <button className="confirm-cancel" onClick={() => onDecision('cancel')}>取消</button>
          <button className="confirm-primary" onClick={() => onDecision(deleting ? 'delete' : 'save')}>
            {deleting ? '删除画布' : closing ? '保存并退出' : '保存并继续'}
          </button>
        </div>
      </div>
    </dialog>
  )
}
