import { useEffect, useState } from 'react'
import {
  ArrowUpFromLine,
  Braces,
  ChevronDown,
  FileClock,
  FileJson,
  FilePlus2,
  Focus,
  FolderOpen,
  GitBranch,
  GraduationCap,
  Image,
  Info,
  Link2,
  ListTree,
  LayoutTemplate,
  Map as MapIcon,
  Mic,
  Network,
  PanelRight,
  Paperclip,
  Presentation,
  Printer,
  Redo2,
  RefreshCw,
  Save,
  SaveAll,
  Search,
  Shapes,
  Sigma,
  Smile,
  Sparkles,
  Spline,
  SquareDashed,
  Sticker,
  StickyNote,
  Tag,
  Trash2,
  Undo2,
  Workflow,
  type LucideIcon
} from 'lucide-react'
import { LayoutGrid, type Settings } from './InspectorPanel'
import { formats, type Format } from '../utils/files'
import type { SheetData } from '../model'
import type { RecentFile } from '../../electron/api'
import { formatShortcut } from '../utils/platform'

export type Insert =
  | 'child'
  | 'sibling'
  | 'summary'
  | 'frame'
  | 'relation'
  | 'note'
  | 'tag'
  | 'icon'
  | 'image'
  | 'hyperlink'
  | 'sticker'
  | 'formula'
  | 'audio'
  | 'attachment'
  | 'floating'
export type View = 'outline' | 'search' | 'inspector' | 'mini'
interface Props {
  title: string
  dirty: boolean
  sheet: SheetData
  settings: (patch: Settings) => void
  views: Record<View, boolean>
  toggle: (v: View) => void
  history: [boolean, boolean]
  command: (key: string) => void
  insert: (id: Insert) => void
  save: (format?: Format, as?: boolean) => void
  create: () => void
  open: () => void
  onPrint: () => void
  recent: RecentFile[]
  openRecent: (path: string) => void
  clearRecent: () => void
  onZen: () => void
  onPresent: () => void
  onTemplates: () => void
  onOnboarding: () => void
  onAbout: () => void
  onCheckUpdates: () => void
  aiOpen: boolean
  onAi: () => void
}
/** Directory part of a recent path, shortened from the middle when it is long. */
function shortenPath(path: string) {
  const dir = path.split(/[\\/]/).slice(0, -1).join(path.includes('\\') ? '\\' : '/')
  if (dir.length <= 34) return dir
  return dir.slice(0, 14) + '…' + dir.slice(-16)
}
const insertions: [Insert, string, LucideIcon, string?][] = [
  ['child', '子主题', GitBranch, 'Tab'],
  ['sibling', '同级主题', Workflow, 'Enter'],
  ['summary', '概要', Braces, 'Ctrl+G'],
  ['frame', '外框', SquareDashed],
  ['relation', '关联线', Spline],
  ['note', '备注', StickyNote],
  ['tag', '标签', Tag],
  ['icon', '图标', Smile],
  ['image', '图片', Image],
  ['hyperlink', '超链接', Link2],
  ['sticker', '贴纸', Sticker],
  ['formula', '公式', Sigma],
  ['audio', '语音', Mic],
  ['attachment', '附件', Paperclip],
  ['floating', '自由主题', Shapes]
]
const viewButtons: [View, string, LucideIcon][] = [
  ['outline', '大纲', ListTree],
  ['search', '搜索', Search],
  ['mini', '小地图', MapIcon],
  ['inspector', '格式', PanelRight]
]
export function Toolbar(p: Props) {
  const [menu, set] = useState('')
  const toggle = (id: string) => set(menu === id ? '' : id)
  useEffect(() => {
    if (!menu) return
    const outside = (e: MouseEvent) => {
      if (!(e.target as Element).closest('.popup')) set('')
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') set('')
    }
    document.addEventListener('mousedown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('mousedown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [menu])
  return (
    <header>
      <div className="top">
        <img className="brand" src="./mark.svg" alt="Ymind" />
        <div className="popup">
          <button className="title" title="文件菜单" onClick={() => toggle('file')}>
            <strong>
              {p.dirty ? '* ' : ''}
              {p.title}
            </strong>
            <ChevronDown size={15} />
          </button>
          {menu === 'file' && (
            <div className="menu file-menu" onClick={() => set('')}>
              <button onClick={p.create}>
                <FilePlus2 />
                新建<kbd>{formatShortcut('Ctrl N')}</kbd>
              </button>
              <button onClick={p.onTemplates}>
                <LayoutTemplate />
                从模板新建...
              </button>
              <button onClick={p.open}>
                <FolderOpen />
                打开<kbd>{formatShortcut('Ctrl O')}</kbd>
              </button>
              <button onClick={() => p.save()}>
                <Save />
                保存<kbd>{formatShortcut('Ctrl S')}</kbd>
              </button>
              <button onClick={() => p.save('xmind', true)}>
                <SaveAll />
                另存为 Xmind
              </button>
              <button onClick={() => p.save('json', true)}>
                <FileJson />
                另存为 JSON
              </button>
              <i className="menu-sep" />
              <button onClick={p.onPrint}>
                <Printer />
                打印<kbd>{formatShortcut('Ctrl P')}</kbd>
              </button>
              {p.recent.length > 0 && (
                <>
                  <i className="menu-sep" />
                  <div className="menu-title">最近打开</div>
                  {p.recent.map((file) => (
                    <button
                      key={file.path}
                      className="recent-file"
                      title={file.path}
                      onClick={() => p.openRecent(file.path)}
                    >
                      <FileClock />
                      <span className="recent-meta">
                        <span className="recent-name">{file.name}</span>
                        <span className="recent-path">{shortenPath(file.path)}</span>
                      </span>
                    </button>
                  ))}
                  <button className="recent-clear" onClick={p.clearRecent}>
                    <Trash2 />
                    清空记录
                  </button>
                </>
              )}
              <i className="menu-sep" />
              <button onClick={p.onOnboarding}>
                <GraduationCap />
                快速上手教程
              </button>
              {window.electronAPI && (
                <button onClick={p.onCheckUpdates}>
                  <RefreshCw />
                  检查更新
                </button>
              )}
              <button onClick={p.onAbout}>
                <Info />
                关于软件
              </button>
            </div>
          )}
        </div>
        <i className="divider" />
        <button title={'新建 (' + formatShortcut('Ctrl+N') + ')'} onClick={p.create}>
          <FilePlus2 />
        </button>
        <button title={'打开 (' + formatShortcut('Ctrl+O') + ')'} onClick={p.open}>
          <FolderOpen />
        </button>
        <button title={'保存 (' + formatShortcut('Ctrl+S') + ')'} onClick={() => p.save()}>
          <Save />
        </button>
        <div className="popup">
          <button title={'另存为 (' + formatShortcut('Ctrl+Shift+S') + ')'} onClick={() => toggle('as')}>
            <SaveAll />
          </button>
          {menu === 'as' && (
            <div className="menu" onClick={() => set('')}>
              <button onClick={() => p.save('xmind', true)}>
                <SaveAll />
                另存为 Xmind
              </button>
              <button onClick={() => p.save('json', true)}>
                <FileJson />
                另存为 JSON
              </button>
            </div>
          )}
        </div>
        <i className="divider" />
        <button
          title={'撤销 (' + formatShortcut('Ctrl+Z') + ')'}
          disabled={!p.history[0]}
          onClick={() => p.command('BACK')}
        >
          <Undo2 />
        </button>
        <button
          title={'重做 (' + formatShortcut('Ctrl+Y') + ')'}
          disabled={!p.history[1]}
          onClick={() => p.command('FORWARD')}
        >
          <Redo2 />
        </button>
        <span className="grow" />
        <button
          className="view templates-entry"
          title="模板库"
          onClick={p.onTemplates}
        >
          <LayoutTemplate />
          <span>模板库</span>
        </button>
        <button
          className={'view ai-entry' + (p.aiOpen ? ' on' : '')}
          title="AI 助手"
          onClick={p.onAi}
        >
          <Sparkles />
          <span>AI 助手</span>
        </button>
        <i className="divider" />
        {viewButtons.map(([id, label, Icon]) => (
          <button
            key={id}
            title={label}
            className={'view ' + (p.views[id] ? 'on' : '')}
            onClick={() => p.toggle(id)}
          >
            <Icon />
            <span>{label}</span>
          </button>
        ))}
        <button className="view zen-view" title="专注模式 (F11)" onClick={p.onZen}>
          <Focus />
          <span>专注</span>
        </button>
        <i className="divider" />
        <button className="present" title="演说模式 (F5)" onClick={p.onPresent}>
          <Presentation />
          <span>演说</span>
        </button>
        <div className="popup">
          <button className="primary" onClick={() => toggle('export')}>
            <ArrowUpFromLine />
            导出
            <ChevronDown size={13} />
          </button>
          {menu === 'export' && (
            <div className="menu right" onClick={() => set('')}>
              {(['xmind', 'png', 'svg', 'pdf', 'docx', 'xlsx', 'md', 'opml', 'json'] as Format[]).map((f) => (
                <button key={f} onClick={() => p.save(f)}>
                  {formats[f]}
                  <kbd>.{f}</kbd>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="tools">
        {insertions.map(([id, label, Icon, key], i) => (
          <div className="inline" key={id}>
            {[2, 5, 10].includes(i) && <i className="divider" />}
            <button
              title={label + (key ? ' (' + formatShortcut(key) + ')' : '')}
              onClick={() => p.insert(id)}
            >
              <Icon />
              {label}
            </button>
          </div>
        ))}
        <i className="divider" />
        <div className="popup">
          <button title="切换布局" onClick={() => toggle('layout')}>
            <Network />
            <span>
              布局
              <ChevronDown size={12} />
            </span>
          </button>
          {menu === 'layout' && (
            <div className="menu right layout-menu">
              <LayoutGrid
                sheet={p.sheet}
                change={(patch) => {
                  p.settings(patch)
                  set('')
                }}
              />
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
