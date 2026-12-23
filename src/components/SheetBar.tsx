import { useEffect, useRef, useState } from 'react'
import {
  ChevronDown,
  CloudCheck,
  Copy,
  Crosshair,
  Maximize,
  Minus,
  Network,
  Pencil,
  Plus,
  Trash2
} from 'lucide-react'
import type { SheetData } from '../model'
import { backupTime } from '../utils/recovery'
import type MindMap from 'simple-mind-map'

interface Props {
  sheets: SheetData[]
  index: number
  count: number
  scale: number
  map?: MindMap
  backedUpAt?: number
  select: (index: number) => void
  manage: (action: 'add' | 'copy' | 'delete' | 'rename', value?: string) => void
}
export function SheetBar({ sheets, index, count, scale, map, backedUpAt, select, manage }: Props) {
  const [menu, setMenu] = useState(false)
  const [name, setName] = useState<string>()
  const bar = useRef<HTMLDivElement>(null)
  const current = sheets[index]
  useEffect(() => {
    setName(undefined)
    setMenu(false)
    bar.current?.querySelector('.current')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [current.id])
  useEffect(() => {
    if (!menu) return
    const dismiss = (e: MouseEvent) => {
      if (!(e.target as Element).closest('.sheet-pop,.sheet-menu')) setMenu(false)
    }
    document.addEventListener('mousedown', dismiss)
    return () => document.removeEventListener('mousedown', dismiss)
  }, [menu])
  const rename = () => {
    setMenu(false)
    setName(current.title)
  }
  return (
    <footer>
      <div className="sheet-list" ref={bar}>
        {sheets.map((s, i) => (
          <div className={'sheet ' + (index === i ? 'current' : '')} key={s.id}>
            {index === i && name !== undefined ? (
              <input
                autoFocus
                value={name}
                onFocus={(e) => e.target.select()}
                onChange={(e) => setName(e.target.value)}
                onBlur={() => {
                  if (name.trim() && name.trim() !== s.title) manage('rename', name.trim())
                  setName(undefined)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur()
                  if (e.key === 'Escape') setName(undefined)
                }}
              />
            ) : (
              <button className="sheet-name" onClick={() => select(i)} onDoubleClick={rename} title={s.title}>
                {s.title}
              </button>
            )}
            {i === index && (
              <button className="sheet-menu" title="画布选项" onClick={() => setMenu(!menu)}>
                <ChevronDown size={14} />
              </button>
            )}
          </div>
        ))}
      </div>
      <button title="添加画布" onClick={() => manage('add')}>
        <Plus size={18} />
      </button>
      {menu && (
        <div className="menu sheet-pop">
          <button onClick={rename}>
            <Pencil />
            重命名
          </button>
          <button
            onClick={() => {
              setMenu(false)
              manage('copy')
            }}
          >
            <Copy />
            复制画布
          </button>
          <button
            disabled={sheets.length === 1}
            onClick={() => {
              setMenu(false)
              manage('delete')
            }}
          >
            <Trash2 />
            删除画布
          </button>
        </div>
      )}
      <span className="grow" />
      {backedUpAt != null && (
        <span className="autosave" title="已在本机自动备份，下次启动时可以恢复">
          <CloudCheck size={14} />
          已自动备份 {backupTime(backedUpAt)}
        </span>
      )}
      <span className="count">
        <Network size={15} />
        {count} 个主题
      </span>
      <i className="divider" />
      <button title="缩小" onClick={() => map?.view.narrow()}>
        <Minus size={16} />
      </button>
      <button className="percent" title="恢复 100%" onClick={() => map?.view.setScale(1)}>
        {scale}%
      </button>
      <button title="放大" onClick={() => map?.view.enlarge()}>
        <Plus size={16} />
      </button>
      <i className="divider" />
      <button title="适应画布" onClick={() => map?.view.fit()}>
        <Maximize size={16} />
        适应画布
      </button>
      <button title="居中" onClick={() => map?.renderer.setRootNodeCenter()}>
        <Crosshair size={17} />
        居中
      </button>
    </footer>
  )
}
