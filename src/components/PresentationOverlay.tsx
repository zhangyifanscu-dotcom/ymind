import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  AudioLines,
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  ExternalLink,
  LayoutGrid,
  Maximize,
  Minimize,
  Moon,
  Paperclip,
  Sun,
  X
} from 'lucide-react'
import { themes, type SheetData } from '../model'
import { buildSlides, type PresentationSlide, type PresentationTopic } from '../utils/presentation'
import { markerSrc } from './MindMapCanvas'
import { renderFormulaHtml } from '../utils/formula'
import { formatBytes, formatDuration } from '../utils/media'

interface PresentationOverlayProps {
  sheet: SheetData
  fullscreen: boolean
  onToggleFullscreen: () => void
  onExit: () => void
}

const NAV_NEXT = ['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Spacebar', 'Enter']
const NAV_PREV = ['ArrowLeft', 'ArrowUp', 'PageUp']
const INTERACTIVE = 'button, a, input, select, textarea, [contenteditable="true"]'

function openExternal(url: string) {
  if (!/^https?:\/\//i.test(url)) return
  if (window.electronAPI) window.electronAPI.openLink(url)
  else window.open(url, '_blank', 'noopener,noreferrer')
}

function iconLabel(name: string) {
  const [type, value] = name.split('_')
  switch (type) {
    case 'priority':
      return `优先级 ${value}`
    case 'progress':
      return `进度 ${value}`
    case 'flag':
      return '旗帜'
    case 'star':
      return '星标'
    default:
      return name
  }
}

function Marker({ name }: { name: string }) {
  const src = markerSrc(name)
  const label = iconLabel(name)
  if (src.length < 60) return <span className="pres-tag">{label}</span>
  return <img className="pres-marker" src={src} alt={label} title={label} draggable={false} />
}

function NodeMeta({ icons, tags }: { icons: string[]; tags: string[] }) {
  if (!icons.length && !tags.length) return null
  return (
    <div className="pres-meta">
      {icons.map((icon, i) => (
        <Marker key={'icon-' + i + '-' + icon} name={icon} />
      ))}
      {tags.map((tag, i) => (
        <span className="pres-tag" key={'tag-' + i + '-' + tag}>
          {tag}
        </span>
      ))}
    </div>
  )
}

function FormulaView({ formula }: { formula: string }) {
  const rendered = useMemo(() => renderFormulaHtml(formula), [formula])
  if (rendered.error)
    return (
      <span className="pres-formula-error" title={rendered.error}>
        {formula}
      </span>
    )
  return <div className="pres-formula" dangerouslySetInnerHTML={{ __html: rendered.html }} />
}

/** Formula plus compact audio / attachment badges for a slide or card topic. */
function NodeExtras({
  node
}: {
  node: Pick<PresentationTopic, 'formula' | 'audio' | 'attachments'>
}) {
  const files = node.attachments || []
  if (!node.formula && !node.audio && !files.length) return null
  return (
    <div className="pres-extras">
      {node.formula && <FormulaView formula={node.formula} />}
      {node.audio && (
        <span className="pres-media" title={node.audio.name}>
          <AudioLines size={14} aria-hidden />
          语音备注
          <em>{node.audio.duration ? formatDuration(node.audio.duration) : node.audio.name}</em>
        </span>
      )}
      {files.map((file, index) => (
        <span className="pres-media pres-attachment" title={file.name} key={index}>
          <Paperclip size={14} aria-hidden />
          <span>{file.name}</span>
          <em>{formatBytes(file.size)}</em>
        </span>
      ))}
    </div>
  )
}

function NodeLink({ url, title }: { url?: string; title?: string }) {
  if (!url) return null
  return (
    <a
      className="pres-link"
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      title={url}
      onClick={(event) => {
        event.preventDefault()
        openExternal(url)
      }}
    >
      <ExternalLink size={14} aria-hidden />
      <span>{title || url}</span>
    </a>
  )
}

function Card({ node, index, color }: { node: PresentationTopic; index: number; color: string }) {
  const style = { '--card-accent': color } as CSSProperties
  return (
    <article className="pres-card" style={style}>
      <header className="pres-card-head">
        <span className="pres-card-num">{String(index + 1).padStart(2, '0')}</span>
        <h2>{node.text}</h2>
      </header>
      <NodeMeta icons={node.icons} tags={node.tags} />
      <NodeExtras node={node} />
      {node.image && (
        <figure className="pres-card-art">
          <img src={node.image} alt={node.imageTitle || node.text} loading="lazy" draggable={false} />
        </figure>
      )}
      {node.note && <p className="pres-card-note">{node.note}</p>}
      <NodeLink url={node.hyperlink} title={node.hyperlinkTitle || node.hyperlink} />
      {node.children.length > 0 && (
        <ul className="pres-sublist">
          {node.children.map((child, i) => (
            <li key={child.uid || i}>
              <i className="pres-subdot" aria-hidden />
              <div className="pres-subrow">
                <span className="pres-subtext">{child.text}</span>
                {(child.icons.length > 0 || child.tags.length > 0) && (
                  <span className="pres-submeta">
                    {child.icons.map((icon, k) => (
                      <Marker key={'sub-icon-' + k + '-' + icon} name={icon} />
                    ))}
                    {child.tags.map((tag, k) => (
                      <span className="pres-tag" key={'sub-tag-' + k + '-' + tag}>
                        {tag}
                      </span>
                    ))}
                  </span>
                )}
                {child.hidden > 0 && <span className="pres-more">+{child.hidden}</span>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {node.children.length === 0 && node.hidden > 0 && (
        <span className="pres-more">另有 {node.hidden} 个子主题</span>
      )}
      {node.detail && (
        <div className="pres-card-detail">
          <span>专题页</span>
          <ChevronRight size={14} aria-hidden />
        </div>
      )}
    </article>
  )
}

function Cover({ slide, palette }: { slide: PresentationSlide; palette: string[] }) {
  return (
    <>
      <div className="pres-cover-top">
        <div className="pres-cover-copy">
          <div className="pres-kicker">
            <span>{slide.sheetTitle}</span>
          </div>
          <h1 className="pres-cover-title">{slide.title}</h1>
          <NodeMeta icons={slide.icons} tags={slide.tags} />
          <NodeExtras node={slide} />
          {slide.note && <p className="pres-cover-note">{slide.note}</p>}
          <NodeLink url={slide.hyperlink} title={slide.hyperlinkTitle || slide.hyperlink} />
        </div>
        {slide.image && (
          <figure className="pres-cover-art">
            <img src={slide.image} alt={slide.imageTitle || slide.title} draggable={false} />
          </figure>
        )}
      </div>
      {slide.overview.length > 0 && (
        <section className="pres-cover-overview" aria-label="内容概览">
          <div className="pres-cover-overview-head">
            <span>内容概览</span>
            <em>{slide.overview.length} 个分支</em>
          </div>
          <div className="pres-overview-chips">
            {slide.overview.map((title, i) => (
              <span
                className="pres-overview-chip"
                key={i}
                style={{ '--chip-accent': palette[i % palette.length] ?? 'var(--pres-accent)' } as CSSProperties}
              >
                <b>{String(i + 1).padStart(2, '0')}</b>
                <span>{title}</span>
              </span>
            ))}
          </div>
        </section>
      )}
    </>
  )
}

function TopicSlide({ slide, palette }: { slide: PresentationSlide; palette: string[] }) {
  return (
    <>
      <nav className="pres-crumbs" aria-label="面包屑">
        {slide.breadcrumb.map((part, i) => (
          <Fragment key={i}>
            {i > 0 && <ChevronRight className="pres-crumb-sep" size={13} aria-hidden />}
            <span className={'pres-crumb' + (i === slide.breadcrumb.length - 1 ? ' is-current' : '')}>{part}</span>
          </Fragment>
        ))}
      </nav>
      <div className="pres-topic-top">
        <div className="pres-topic-copy">
          <div className="pres-kicker">
            <span>{slide.kind === 'detail' ? '专题深入' : '分支主题'}</span>
          </div>
          <h1 className="pres-title">{slide.title}</h1>
          <NodeMeta icons={slide.icons} tags={slide.tags} />
          <NodeExtras node={slide} />
        </div>
        {slide.image && (
          <figure className="pres-topic-art">
            <img src={slide.image} alt={slide.imageTitle || slide.title} draggable={false} />
          </figure>
        )}
      </div>
      {slide.note && (
        <div className="pres-note">
          <p>{slide.note}</p>
        </div>
      )}
      <NodeLink url={slide.hyperlink} title={slide.hyperlinkTitle || slide.hyperlink} />
      {slide.children.length > 0 ? (
        <div className="pres-cards">
          {slide.children.map((child, i) => (
            <Card
              key={child.uid || i}
              node={child}
              index={i}
              color={palette[i % palette.length] ?? 'var(--pres-accent)'}
            />
          ))}
        </div>
      ) : (
        <p className="pres-empty">这个主题没有更多子主题。</p>
      )}
    </>
  )
}

type Direction = 'next' | 'prev'

export function PresentationOverlay({ sheet, fullscreen, onToggleFullscreen, onExit }: PresentationOverlayProps) {
  const slides = useMemo(() => buildSlides(sheet), [sheet])
  const total = slides.length
  const [index, setIndex] = useState(0)
  const [grid, setGrid] = useState(false)
  const [dark, setDark] = useState(sheet.theme === 'dark')
  const [direction, setDirection] = useState<Direction>('next')
  const rootRef = useRef<HTMLDivElement>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  const palette = themes[sheet.theme].colors
  const accent = palette[0] ?? '#4385ee'
  const safeIndex = Math.min(index, total - 1)
  const slide = slides[safeIndex]
  const progress = ((safeIndex + 1) / total) * 100

  function go(target: number, dir?: Direction) {
    const next = Math.max(0, Math.min(total - 1, target))
    setDirection(dir ?? (next >= safeIndex ? 'next' : 'prev'))
    setIndex(next)
  }

  useEffect(() => {
    if (index > total - 1) setIndex(total - 1)
  }, [index, total])

  // The dialog owns focus so that keys never fall through to the editor behind it.
  useEffect(() => {
    rootRef.current?.focus({ preventScroll: true })
  }, [])

  // Bring the current thumbnail into view when the overview opens.
  useEffect(() => {
    if (!grid) return
    requestAnimationFrame(() => {
      gridRef.current?.querySelector<HTMLElement>('.pres-thumb.current')?.scrollIntoView({ block: 'nearest' })
    })
  }, [grid])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.isComposing || (e.target as Element)?.closest?.('.confirm-modal')) return
      // Stop every shortcut from reaching the editor (simple-mind-map listens on window).
      e.stopPropagation()
      const key = e.key
      if (e.altKey) return
      if (e.ctrlKey || e.metaKey) {
        // Keep copy / select-all usable, but swallow reload, save, find, print, etc.
        if (!['c', 'a'].includes(key.toLowerCase())) e.preventDefault()
        return
      }
      if (key === 'F5') {
        e.preventDefault()
        return
      }
      if (key === 'F11') {
        e.preventDefault()
        if (!e.repeat) onToggleFullscreen()
        return
      }
      if (e.repeat && (key === 'Escape' || key.toLowerCase() === 'g')) return

      const target = e.target as HTMLElement | null
      const onControl = !!target?.closest?.(INTERACTIVE)
      // Let a focused button, link or thumbnail handle Enter / Space natively.
      if (onControl && (key === 'Enter' || key === ' ' || key === 'Spacebar')) return

      if (NAV_NEXT.includes(key)) {
        e.preventDefault()
        go(safeIndex + 1, 'next')
      } else if (NAV_PREV.includes(key)) {
        e.preventDefault()
        go(safeIndex - 1, 'prev')
      } else if (key === 'Home') {
        e.preventDefault()
        go(0, 'prev')
      } else if (key === 'End') {
        e.preventDefault()
        go(total - 1, 'next')
      } else if (key === 'g' || key === 'G') {
        e.preventDefault()
        setGrid((value) => !value)
      } else if (key === 'Escape') {
        e.preventDefault()
        if (grid) setGrid(false)
        else onExit()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  })

  const vars = { '--pres-accent': accent } as CSSProperties

  return (
    <div
      ref={rootRef}
      tabIndex={-1}
      className={'presentation ' + (dark ? 'is-dark' : 'is-light')}
      style={vars}
      role="dialog"
      aria-modal="true"
      aria-label={'演说模式 · ' + sheet.title}
    >
      <header className="pres-top">
        <div className="pres-brand">
          <i aria-hidden />
          <span>{sheet.title}</span>
          <em>·</em>
          <strong>演说模式</strong>
        </div>
        <span className="pres-top-hint">F5 进入 · Esc 退出</span>
      </header>
      <div className="pres-body">
        {grid ? (
          <div className="pres-overview" ref={gridRef}>
            <div className="pres-overview-head">
              <h2>幻灯片概览</h2>
              <span>{total} 页 · 点击缩略图跳转</span>
            </div>
            <div className="pres-grid">
              {slides.map((item, i) => (
                <button
                  key={item.id}
                  type="button"
                  className={'pres-thumb' + (i === safeIndex ? ' current' : '')}
                  aria-current={i === safeIndex ? 'true' : undefined}
                  aria-label={`第 ${i + 1} 页：${item.title}`}
                  data-slide-index={i}
                  onClick={() => {
                    go(i)
                    setGrid(false)
                  }}
                >
                  <span className="pres-thumb-page">
                    <span className="pres-thumb-kind">
                      {item.kind === 'cover' ? '封面' : item.kind === 'detail' ? '专题' : '分支'}
                    </span>
                    <strong>{item.title}</strong>
                    <span className="pres-thumb-chips">
                      {(item.kind === 'cover' ? item.overview : item.children.map((child) => child.text))
                        .slice(0, 4)
                        .map((text, j) => (
                          <i key={j}>{text}</i>
                        ))}
                    </span>
                  </span>
                  <span className="pres-thumb-foot">
                    <b>{String(i + 1).padStart(2, '0')}</b>
                    <span>{item.kind === 'cover' ? item.sheetTitle : item.breadcrumb.slice(1).join(' › ')}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <article
            key={slide.id + ':' + safeIndex}
            className={'pres-slide pres-slide-' + slide.kind + (direction === 'prev' ? ' from-prev' : '')}
            data-slide-index={safeIndex}
            data-slide-kind={slide.kind}
            aria-label={`第 ${safeIndex + 1} 页，共 ${total} 页`}
          >
            {slide.kind === 'cover' ? (
              <Cover slide={slide} palette={palette} />
            ) : (
              <TopicSlide slide={slide} palette={palette} />
            )}
          </article>
        )}
      </div>
      <footer className="pres-foot">
        <div
          className="pres-controls"
          role="toolbar"
          aria-label="演说控制"
          onMouseDown={(e) => e.preventDefault()}
        >
          <button
            type="button"
            className="pres-ctrl"
            aria-label="上一页"
            title="上一页 (←)"
            disabled={safeIndex === 0}
            onClick={() => go(safeIndex - 1, 'prev')}
          >
            <ArrowLeft aria-hidden />
            <span>上一页</span>
          </button>
          <span className="pres-counter" aria-live="polite">
            {safeIndex + 1} / {total}
          </span>
          <button
            type="button"
            className="pres-ctrl"
            aria-label="下一页"
            title="下一页 (→)"
            disabled={safeIndex === total - 1}
            onClick={() => go(safeIndex + 1, 'next')}
          >
            <span>下一页</span>
            <ArrowRight aria-hidden />
          </button>
          <i className="pres-sep" aria-hidden />
          <button
            type="button"
            className={'pres-ctrl' + (grid ? ' is-on' : '')}
            aria-label="幻灯片概览"
            aria-pressed={grid}
            title="幻灯片概览 (G)"
            onClick={() => setGrid((value) => !value)}
          >
            <LayoutGrid aria-hidden />
            <span>概览</span>
            <kbd>G</kbd>
          </button>
          <button
            type="button"
            className="pres-ctrl"
            aria-label={dark ? '切换为浅色演说' : '切换为深色演说'}
            title={dark ? '浅色演说' : '深色演说'}
            onClick={() => setDark((value) => !value)}
          >
            {dark ? <Sun aria-hidden /> : <Moon aria-hidden />}
            <span>{dark ? '浅色演说' : '深色演说'}</span>
          </button>
          <button
            type="button"
            className="pres-ctrl"
            aria-label={fullscreen ? '退出全屏' : '进入全屏'}
            aria-pressed={fullscreen}
            title={fullscreen ? '退出全屏' : '进入全屏'}
            onClick={onToggleFullscreen}
          >
            {fullscreen ? <Minimize aria-hidden /> : <Maximize aria-hidden />}
            <span>{fullscreen ? '退出全屏' : '全屏'}</span>
          </button>
          <i className="pres-sep" aria-hidden />
          <button
            type="button"
            className="pres-ctrl pres-exit"
            aria-label="退出演说"
            title="退出演说 (Esc)"
            onClick={onExit}
          >
            <X aria-hidden />
            <span>退出</span>
            <kbd>Esc</kbd>
          </button>
        </div>
      </footer>
      <div
        className="pres-progress"
        role="progressbar"
        aria-label="演说进度"
        aria-valuemin={1}
        aria-valuemax={total}
        aria-valuenow={safeIndex + 1}
      >
        <i style={{ width: progress + '%' }} />
      </div>
    </div>
  )
}
