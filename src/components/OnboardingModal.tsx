import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Download,
  LayoutTemplate,
  Presentation,
  Rocket,
  X,
  type LucideIcon
} from 'lucide-react'
import { onboardingStepsFor, type OnboardingStepId } from '../utils/onboarding'

const STEP_ICONS: Record<OnboardingStepId, LucideIcon> = {
  basics: Rocket,
  layouts: LayoutTemplate,
  focus: Presentation,
  export: Download
}

interface Props {
  /** Called for every dismissal path: skip, finish, Esc, the X and the backdrop. */
  onClose: () => void
}

/**
 * First-run Quick-Start Tutorial: a four-card walkthrough of Ymind's core
 * features. Shortcut labels are rendered through `formatShortcut` so macOS
 * shows ⌘/⇧ glyphs just like the toolbar tooltips do.
 */
export function OnboardingModal({ onClose }: Props) {
  const steps = useMemo(() => onboardingStepsFor(), [])
  const [step, setStep] = useState(0)
  const dialogRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  const current = steps[Math.min(step, steps.length - 1)]
  const last = step >= steps.length - 1
  const Icon = STEP_ICONS[current.id]

  useEffect(() => {
    dialogRef.current?.focus({ preventScroll: true })
  }, [])

  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 })
  }, [step])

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

  return (
    <div
      className="ob-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        className="ob-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="onboarding-title"
        ref={dialogRef}
        tabIndex={-1}
      >
        <div className="ob-head">
          <span className="ob-logo" aria-hidden>
            <img src="./mark.svg" alt="" />
          </span>
          <div className="ob-head-copy">
            <span className="ob-product">Ymind · 快速上手教程</span>
            <p>4 步了解核心功能 · 约 1 分钟</p>
          </div>
          <button
            type="button"
            className="ob-close"
            aria-label="关闭教程"
            title="关闭 (Esc)"
            onClick={onClose}
          >
            <X size={19} />
          </button>
        </div>

        <div className="ob-body" ref={bodyRef}>
          <div className="ob-step-meta">
            <span className="ob-kicker">第 {step + 1} 步 · {current.kicker}</span>
          </div>
          <div className="ob-hero">
            <span className="ob-art" aria-hidden>
              <Icon size={28} strokeWidth={1.9} />
            </span>
            <div className="ob-copy">
              <h2 className="ob-title" id="onboarding-title" aria-live="polite">
                {current.title}
              </h2>
              <p className="ob-summary">{current.summary}</p>
            </div>
          </div>

          <ul className="ob-list">
            {current.items.map((entry, index) => (
              <li className="ob-item" key={step + ':' + index}>
                <span className="ob-check" aria-hidden>
                  <Check size={13} strokeWidth={2.4} />
                </span>
                <span className="ob-item-text">
                  {entry.segments.map((segment, part) =>
                    segment.kind === 'keycap' ? (
                      <kbd className="ob-key" key={part}>
                        {segment.text}
                      </kbd>
                    ) : (
                      <span key={part}>{segment.text}</span>
                    )
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="ob-foot">
          <div className="ob-progress">
            <div className="ob-dots">
              {steps.map((item, index) => (
                <button
                  type="button"
                  key={item.id}
                  className={
                    'ob-dot' +
                    (index === step ? ' active' : '') +
                    (index < step ? ' done' : '')
                  }
                  aria-label={'第 ' + (index + 1) + ' 步：' + item.label}
                  aria-current={index === step ? 'step' : undefined}
                  title={item.label}
                  onClick={() => setStep(index)}
                />
              ))}
            </div>
            <span className="ob-counter" aria-live="polite">
              {step + 1} / {steps.length}
            </span>
          </div>
          <div className="ob-actions">
            <button type="button" className="ob-skip" onClick={onClose}>
              跳过教程
            </button>
            <button
              type="button"
              className="ob-btn"
              disabled={step === 0}
              onClick={() => setStep((value) => Math.max(0, value - 1))}
            >
              <ArrowLeft size={15} aria-hidden />
              上一步
            </button>
            {last ? (
              <button type="button" className="ob-btn primary" onClick={onClose}>
                开始使用 Ymind
              </button>
            ) : (
              <button
                type="button"
                className="ob-btn primary"
                onClick={() => setStep((value) => Math.min(steps.length - 1, value + 1))}
              >
                下一步
                <ArrowRight size={15} aria-hidden />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
