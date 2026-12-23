import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  BookmarkPlus,
  Check,
  FilePlus2,
  Layers,
  LayoutTemplate,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X
} from 'lucide-react'
import { DiagramIcon } from './InspectorPanel'
import { layouts, themes, type SheetData } from '../model'
import {
  countTemplateNodes,
  filterTemplates,
  templateCategories,
  templates as builtInTemplates,
  type Template,
  type TemplateCategory
} from '../utils/templates'
import type { CustomTemplate as CustomTemplateData } from '../utils/customTemplates'

export type GalleryTemplate = Template | CustomTemplateData

interface Props {
  /** The sheet currently on stage — shown in the "save as template" form. */
  sheet: SheetData
  customTemplates: CustomTemplateData[]
  onClose: () => void
  /** Replace the current workbook. Returns false when discarding was cancelled. */
  onUseTemplate: (template: GalleryTemplate) => Promise<boolean>
  /** Append the instantiated template as a new sheet and switch to it. */
  onInsertTemplate: (template: GalleryTemplate) => void
  onSaveCurrent: (
    name: string,
    description: string
  ) => Promise<{ ok: boolean; error?: string }>
  onDeleteCustom: (id: string) => Promise<{ ok: boolean; error?: string }>
}

const ALL_CATEGORIES: TemplateCategory[] = [...templateCategories]

const layoutOf = (template: GalleryTemplate) => layouts[template.layout]

function TemplateCard(props: {
  template: GalleryTemplate
  deleting: boolean
  onUse: (template: GalleryTemplate) => void
  onInsert: (template: GalleryTemplate) => void
  onDelete: (id: string) => void
}) {
  const { template, deleting } = props
  const theme = themes[template.theme]
  const dark = template.theme === 'dark'
  const count = countTemplateNodes(template.root)
  const isCustom = template.category === '我的模板'
  return (
    <article
      className={'tpl-card' + (dark ? ' is-dark' : '') + (isCustom ? ' is-custom' : '')}
      data-template-id={template.id}
      data-template-category={template.category}
      aria-label={template.name}
    >
      <div
        className="tpl-preview"
        style={{ background: theme.bg, color: dark ? '#e8efff' : theme.root }}
      >
        <span
          className="tpl-preview-glow"
          style={{ background: theme.colors[0] }}
          aria-hidden
        />
        <span className="tpl-preview-grid" aria-hidden />
        <div className="tpl-preview-top">
          <span className="tpl-layout-pill">
            <DiagramIcon id={template.layout} />
            <span>{layoutOf(template)}</span>
          </span>
          {isCustom && <span className="tpl-custom-badge">我的模板</span>}
        </div>
        <div className="tpl-preview-art" aria-hidden>
          <span className="tpl-preview-tile">
            <DiagramIcon id={template.layout} />
          </span>
        </div>
        <div className="tpl-preview-bottom">
          <div className="tpl-swatches" aria-label={theme.name + '配色'}>
            {theme.colors.map((color) => (
              <i key={color} style={{ background: color }} />
            ))}
            <i key={theme.root} style={{ background: theme.root }} />
          </div>
          <span className="tpl-nodes">
            <Layers size={12} aria-hidden />
            {count} 个节点
          </span>
        </div>
      </div>
      <div className="tpl-card-body">
        <h3>{template.name}</h3>
        <p>
          {template.description ||
            '从当前画布保存的自定义模板 · ' +
              new Date(('createdAt' in template && template.createdAt) || Date.now()).toLocaleDateString('zh-CN')}
        </p>
        <div className="tpl-tags">
          {template.tags.slice(0, 4).map((tag) => (
            <span key={tag} className="tpl-tag">
              {tag}
            </span>
          ))}
        </div>
      </div>
      <div className="tpl-card-actions">
        <button
          type="button"
          className="tpl-btn primary"
          title={'新建使用 · ' + template.name}
          onClick={() => props.onUse(template)}
        >
          <FilePlus2 size={14} aria-hidden />
          新建使用
        </button>
        <button
          type="button"
          className="tpl-btn"
          title={'插入画布 · ' + template.name}
          onClick={() => props.onInsert(template)}
        >
          <Plus size={14} aria-hidden />
          插入画布
        </button>
        {isCustom && (
          <button
            type="button"
            className="tpl-btn danger"
            title={'删除自定义模板 · ' + template.name}
            disabled={deleting}
            onClick={() => props.onDelete(template.id)}
          >
            <Trash2 size={14} aria-hidden />
            {deleting ? '删除中…' : '删除'}
          </button>
        )}
      </div>
    </article>
  )
}

/**
 * Xmind-style template gallery. Built-in popular templates and user templates
 * live side by side; search and category pills compose, and every card can
 * either replace the workbook or insert a new sheet tab.
 */
export function TemplateGalleryModal(props: Props) {
  const { sheet, customTemplates, onClose } = props
  const [category, setCategory] = useState<TemplateCategory>('全部')
  const [query, setQuery] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [flash, setFlash] = useState('')
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  const allTemplates = useMemo<GalleryTemplate[]>(
    () => [...builtInTemplates, ...customTemplates],
    [customTemplates]
  )
  const counts = useMemo(() => {
    const table = Object.fromEntries(ALL_CATEGORIES.map((key) => [key, 0])) as Record<
      TemplateCategory,
      number
    >
    for (const template of builtInTemplates) {
      table[template.category] += 1
      table['全部'] += 1
    }
    table['我的模板'] = customTemplates.length
    table['全部'] += customTemplates.length
    return table
  }, [customTemplates])
  const results = useMemo(
    () => filterTemplates(allTemplates, category, query),
    [allTemplates, category, query]
  )

  useEffect(() => {
    searchRef.current?.focus({ preventScroll: true })
  }, [])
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
      const last = nodes[nodes.length - 1]
      const active = document.activeElement as HTMLElement | null
      if (!active || !root.contains(active)) {
        event.preventDefault()
        first.focus()
      } else if (event.shiftKey && active === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && active === last) {
        event.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  useEffect(() => {
    if (!flash) return
    const timer = window.setTimeout(() => setFlash(''), 3600)
    return () => window.clearTimeout(timer)
  }, [flash])

  function openForm() {
    setName(sheet.title || '我的模板')
    setDescription('')
    setError('')
    setFlash('')
    setFormOpen(true)
  }
  function toggleForm() {
    if (formOpen) setFormOpen(false)
    else openForm()
  }
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (saving) return
    if (!name.trim()) {
      setError('请填写模板名称')
      return
    }
    setSaving(true)
    setError('')
    setFlash('')
    try {
      const result = await props.onSaveCurrent(name.trim(), description.trim())
      if (result.ok) {
        setFormOpen(false)
        setCategory('我的模板')
        setQuery('')
        setName('')
        setDescription('')
        setFlash('已保存到「我的模板」，下次可直接复用')
      } else setError(result.error || '保存失败，请重试')
    } catch (err) {
      setError((err as Error).message || '保存失败，请重试')
    } finally {
      setSaving(false)
    }
  }
  async function remove(id: string) {
    if (deletingId) return
    setDeletingId(id)
    setError('')
    setFlash('')
    try {
      const result = await props.onDeleteCustom(id)
      if (result.ok) setFlash('已删除自定义模板')
      else setError(result.error || '删除失败，请重试')
    } catch (err) {
      setError((err as Error).message || '删除失败，请重试')
    } finally {
      setDeletingId(null)
    }
  }
  function resetFilters() {
    setCategory('全部')
    setQuery('')
  }

  return (
    <div
      className="tpl-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        className="tpl-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tpl-modal-title"
        ref={dialogRef}
      >
        <header className="tpl-head">
          <div className="tpl-heading">
            <span className="tpl-logo" aria-hidden>
              <LayoutTemplate size={22} />
            </span>
            <div>
              <h2 id="tpl-modal-title">模板库</h2>
              <p>
                {builtInTemplates.length} 个精选热门模板 · 从一个好结构开始画
              </p>
            </div>
          </div>
          <label className="tpl-search">
            <Search size={17} aria-hidden />
            <input
              ref={searchRef}
              type="text"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索模板，如 SWOT、OKR、鱼骨图、读书笔记..."
              aria-label="搜索模板"
              spellCheck={false}
            />
            {query && (
              <button
                type="button"
                className="tpl-clear"
                aria-label="清空搜索"
                title="清空搜索"
                onClick={() => {
                  setQuery('')
                  searchRef.current?.focus()
                }}
              >
                <X size={14} />
              </button>
            )}
          </label>
          <div className="tpl-head-actions">
            <button
              type="button"
              className={'tpl-save-toggle' + (formOpen ? ' active' : '')}
              aria-expanded={formOpen}
              onClick={toggleForm}
            >
              <BookmarkPlus size={16} aria-hidden />
              将当前画布存为模板
            </button>
            <button
              type="button"
              className="tpl-close"
              aria-label="关闭模板库"
              title="关闭 (Esc)"
              onClick={onClose}
            >
              <X size={20} />
            </button>
          </div>
        </header>

        {formOpen && (
          <form className="tpl-save-panel" onSubmit={submit}>
            <div className="tpl-save-copy">
              <strong>
                <Sparkles size={15} aria-hidden />
                把当前画布存成模板
              </strong>
              <span>
                「{sheet.title}」· {layouts[sheet.layout]} · {countTemplateNodes(sheet.root)} 个节点
                · 语音备注和附件不会存入模板
              </span>
            </div>
            <label className="tpl-field tpl-field-name">
              <span>模板名称</span>
              <input
                type="text"
                value={name}
                maxLength={60}
                placeholder="给模板起个名字，如：我的周会纪要"
                aria-label="模板名称"
                spellCheck={false}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <label className="tpl-field tpl-field-desc">
              <span>模板描述（选填）</span>
              <textarea
                value={description}
                maxLength={240}
                rows={2}
                placeholder="一句话说明用途、适用场景或使用提示"
                aria-label="模板描述"
                onChange={(event) => setDescription(event.target.value)}
              />
            </label>
            <div className="tpl-save-actions">
              <button
                type="button"
                className="tpl-btn ghost"
                onClick={() => setFormOpen(false)}
              >
                取消
              </button>
              <button type="submit" className="tpl-btn primary" disabled={saving}>
                {saving ? '保存中…' : '保存到我的模板'}
              </button>
            </div>
          </form>
        )}

        {error && (
          <div className="tpl-error" role="alert">
            {error}
          </div>
        )}
        {flash && (
          <div className="tpl-flash" role="status">
            <Check size={15} aria-hidden />
            {flash}
          </div>
        )}

        <div className="tpl-filter" role="tablist" aria-label="模板分类">
          {templateCategories.map((item) => (
            <button
              key={item}
              type="button"
              role="tab"
              aria-selected={category === item}
              className={'tpl-pill' + (category === item ? ' on' : '') + (item === '我的模板' ? ' mine' : '')}
              onClick={() => setCategory(item)}
            >
              {item}
              <span className="tpl-pill-count">{counts[item]}</span>
            </button>
          ))}
          <span className="grow" />
          <span className="tpl-result-count" aria-live="polite">
            {query.trim() ? '找到 ' + results.length + ' 个模板' : counts[category] + ' 个模板'}
          </span>
        </div>

        <div className="tpl-body">
          {results.length > 0 ? (
            <div className="tpl-grid">
              {results.map((template) => (
                <TemplateCard
                  key={template.id}
                  template={template}
                  deleting={deletingId === template.id}
                  onUse={(item) => props.onUseTemplate(item)}
                  onInsert={(item) => props.onInsertTemplate(item)}
                  onDelete={remove}
                />
              ))}
            </div>
          ) : (
            <div className="tpl-empty">
              <span className="tpl-empty-art" aria-hidden>
                <Search size={26} />
              </span>
              <strong>
                {query.trim()
                  ? '没有找到匹配的模板'
                  : category === '我的模板'
                    ? '还没有自己的模板'
                    : '这个分类暂时没有模板'}
              </strong>
              <p>
                {query.trim()
                  ? '试试「SWOT」「OKR」「鱼骨图」「读书笔记」等关键词，或切换分类。'
                  : '把常画的导图存成模板，下次一键复用。'}
              </p>
              {category === '我的模板' && !query.trim() ? (
                <button type="button" className="tpl-btn primary" onClick={openForm}>
                  <BookmarkPlus size={14} aria-hidden />
                  立即保存当前画布
                </button>
              ) : (
                <button type="button" className="tpl-btn ghost" onClick={resetFilters}>
                  查看全部模板
                </button>
              )}
            </div>
          )}
        </div>

        <footer className="tpl-foot">
          <span className="tpl-foot-hint">
            <i className="tpl-foot-dot" aria-hidden />
            新建使用会替换当前工作簿；插入画布会保留当前内容并新增一个标签页
          </span>
          <span className="tpl-foot-keys">
            <kbd>Esc</kbd> 关闭
          </span>
        </footer>
      </div>
    </div>
  )
}
