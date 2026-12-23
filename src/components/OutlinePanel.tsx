import { useState, useEffect } from 'react'
import { ChevronDown, ChevronUp, ChevronRight, Search, X } from 'lucide-react'
import type MindMap from 'simple-mind-map'
import type { Topic } from '../model'

export function OutlinePanel({
  root,
  active,
  select,
  close
}: {
  root: Topic
  active?: string
  select: (id: string) => void
  close: () => void
}) {
  const [filter, set] = useState('')
  const [hidden, toggle] = useState<string[]>([])
  const term = filter.trim().toLowerCase()
  function render(t: Topic, depth: number): React.ReactNode {
    const { uid, text } = t.data
    const shown = term || !hidden.includes(uid)
    const rows = shown ? t.children.map((c) => render(c, depth + 1)).filter(Boolean) : []
    if (term && !text.toLowerCase().includes(term) && !rows.length) return null
    return (
      <div key={uid}>
        <div
          className={'outline-item ' + (uid === active ? 'on' : '')}
          style={{ paddingLeft: depth * 14 + 5 }}
        >
          {t.children.length ? (
            <button
              title="展开或收起"
              onClick={() => toggle(shown ? [...hidden, uid] : hidden.filter((x) => x !== uid))}
            >
              {shown ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>
          ) : (
            <i />
          )}
          <button title={text} onClick={() => select(uid)}>
            {text || '未命名主题'}
          </button>
        </div>
        {rows}
      </div>
    )
  }
  return (
    <aside className="outline">
      <h3>
        大纲
        <button onClick={close} title="关闭大纲">
          <X size={16} />
        </button>
      </h3>
      <label className="filter">
        <Search size={15} />
        <input placeholder="筛选主题" value={filter} onChange={(e) => set(e.target.value)} />
      </label>
      <div className="scroll">{render(root, 0) || <div className="empty">没有匹配的主题</div>}</div>
    </aside>
  )
}
export function SearchBar({ map, close }: { map: MindMap; close: () => void }) {
  const [query, set] = useState('')
  const [{ currentIndex, total }, info] = useState({ currentIndex: -1, total: 0 })
  useEffect(() => {
    map.on('search_info_change', info)
    return () => {
      map.off('search_info_change', info)
      map.search.endSearch()
    }
  }, [map])
  const jump = (n: number) => {
    if (total) map.search.jump((currentIndex + n + total) % total)
  }
  return (
    <div className="search">
      <Search size={16} />
      <input
        autoFocus
        placeholder="搜索主题"
        value={query}
        onChange={(e) => {
          const q = e.target.value
          set(q)
          if (q) map.search.search(q)
          else map.search.endSearch()
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') jump(e.shiftKey ? -1 : 1)
          if (e.key === 'Escape') close()
        }}
      />
      <span>
        {total ? currentIndex + 1 : 0}/{total}
      </span>
      <button title="上一个" onClick={() => jump(-1)}>
        <ChevronUp size={16} />
      </button>
      <button title="下一个" onClick={() => jump(1)}>
        <ChevronDown size={16} />
      </button>
      <button title="关闭搜索" onClick={close}>
        <X size={16} />
      </button>
    </div>
  )
}
