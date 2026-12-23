import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import MindMap, { type MapNode } from 'simple-mind-map'
import Drag from 'simple-mind-map/src/plugins/Drag.js'
import Select from 'simple-mind-map/src/plugins/Select.js'
import Export from 'simple-mind-map/src/plugins/Export.js'
import OuterFrame from 'simple-mind-map/src/plugins/OuterFrame.js'
import AssociativeLine from 'simple-mind-map/src/plugins/AssociativeLine.js'
import Search from 'simple-mind-map/src/plugins/Search.js'
import MiniMap from 'simple-mind-map/src/plugins/MiniMap.js'
import RainbowLines from 'simple-mind-map/src/plugins/RainbowLines.js'
import KeyboardNavigation from 'simple-mind-map/src/plugins/KeyboardNavigation.js'
import Icons from 'simple-mind-map/src/svg/icons.js'
import { themes, type Topic, type SheetData, type FloatingTopic } from '../model'

// 0.14.0-fix.3 queues hit testing for 100 ms. A fast click or Esc can finish
// the connection and clear creatingStartNode before that callback executes.
class SafeAssociativeLine extends AssociativeLine {
  override checkOverlapNode(x: number, y: number) {
    if (this.isCreatingLine && this.creatingStartNode) super.checkOverlapNode(x, y)
  }
}
for (const plugin of [
  Drag,
  Select,
  Export,
  OuterFrame,
  SafeAssociativeLine,
  Search,
  MiniMap,
  RainbowLines,
  KeyboardNavigation
]) {
  MindMap.usePlugin(plugin)
}

const colors = {
  red: '#f05353',
  orange: '#fa923b',
  yellow: '#f5b72c',
  green: '#25af89',
  blue: '#4285ef',
  purple: '#9863db'
}
const iconList = ['flag', 'star'].map((type) => ({
  type,
  name: type,
  list: Object.entries(colors).map(([name, fill]) => ({
    name,
    icon:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path stroke-linejoin="round" stroke="' +
      fill +
      '" stroke-width="2" fill="' +
      fill +
      '" d="' +
      (type === 'star'
        ? 'M12 2L15 9L22 10L17 15L18 22L12 18L6 22L7 15L2 10L9 9Z'
        : 'M5 22V4Q9 1 13 4T21 4V15Q17 18 13 15T5 15') +
      '"/></svg>'
  }))
}))
iconList.push({
  type: 'progress',
  name: '完成',
  list: [
    {
      name: '9',
      icon: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="#20ac7f"/><path d="M6 12l4 4 8-9" fill="none" stroke="white" stroke-width="2.4"/></svg>'
    }
  ]
})
export const markerGroups = [
  ['优先级', ...Array.from({ length: 6 }, (_, i) => 'priority_' + (i + 1))],
  ['进度', ...[1, 2, 3, 5, 7, 9].map((i) => 'progress_' + i)],
  ['旗帜', ...Object.keys(colors).map((c) => 'flag_' + c)],
  ['星标', ...Object.keys(colors).map((c) => 'star_' + c)]
]
export const markerSrc = (name: string) =>
  'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(Icons.getNodeIconListIcon(name, iconList))

function themeConfig(sheet: SheetData) {
  const theme = themes[sheet.theme]
  const dark = sheet.theme === 'dark'
  const fontFamily = 'Microsoft YaHei UI, Microsoft YaHei, PingFang SC, sans-serif'
  return {
    backgroundColor: sheet.background || theme.bg,
    lineStyle: sheet.line || 'curve',
    lineWidth: 2.5,
    lineRadius: 8,
    rootLineStartPositionKeepSameInCurve: true,
    iconSize: 17,
    generalizationLineColor: theme.colors[0],
    associativeLineColor: dark ? '#b2c6ff' : '#6c7ea2',
    root: {
      fontFamily,
      fillColor: theme.root,
      color: '#ffffff',
      fontSize: 24,
      borderRadius: 14,
      paddingX: 27,
      paddingY: 17
    },
    second: {
      fontFamily,
      fillColor: theme.colors[0],
      color: '#ffffff',
      fontSize: 17,
      fontWeight: 'bold',
      borderWidth: 0,
      borderRadius: 9,
      paddingX: 18,
      paddingY: 10,
      marginX: 85,
      marginY: 44
    },
    node: {
      fontFamily,
      fontSize: 15,
      color: dark ? '#eef3ff' : '#354057',
      paddingX: 10,
      paddingY: 6,
      marginX: 46,
      marginY: 10
    },
    generalization: { fontFamily, borderColor: theme.colors[0], color: theme.root, borderRadius: 7 }
  }
}
function openLink(url: string) {
  if (!/^https?:\/\//i.test(url)) return
  if (window.electronAPI) window.electronAPI.openLink(url)
  else window.open(url, '_blank', 'noopener,noreferrer')
}

const SVG_NS = 'http://www.w3.org/2000/svg'
interface NodeBadge {
  key: string
  text: string
  bg: string
  width: number
  title: string
}
/**
 * Plain-text editing stays untouched: the small fx / voice / paperclip chips are
 * decorative SVG children of the node group, redrawn after every node render and
 * picked up by the exporter because it clones the live SVG.
 */
function drawNodeBadges(map: MindMap) {
  const visit = (node: MapNode) => {
    const group = node.group?.node
    const data = node.getData()
    const badges: NodeBadge[] = []
    if (data.formula) badges.push({ key: 'formula', text: 'fx', bg: '#6E56CF', width: 25, title: '数学公式：' + data.formula })
    if (data.audio) badges.push({ key: 'audio', text: '\u266a', bg: '#0E9F86', width: 23, title: '语音备注：' + data.audio.name })
    const files = data.attachments?.length || 0
    if (files)
      badges.push({
        key: 'attachment',
        text: '\uD83D\uDCCE' + (files > 1 ? String(files) : ''),
        bg: '#2E6FD0',
        width: files > 1 ? 36 : 24,
        title: '文件附件：' + files + ' 个'
      })
    if (group && group instanceof Element) {
      const existing = Array.from(group.children).filter((el) => el.classList.contains('ymind-node-badge')) as SVGElement[]
      for (const el of existing) {
        if (!badges.some((badge) => badge.key === el.getAttribute('data-badge'))) el.remove()
      }
      if (badges.length) {
        const gap = 3
        let cursor = node.width - 2 - badges.reduce((sum, badge) => sum + badge.width, 0) - gap * (badges.length - 1)
        for (const badge of badges) {
          if (existing.some((el) => el.getAttribute('data-badge') === badge.key && el.getAttribute('data-left') === String(cursor))) {
            cursor += badge.width + gap
            continue
          }
          for (const el of existing) if (el.getAttribute('data-badge') === badge.key) el.remove()
          const g = document.createElementNS(SVG_NS, 'g')
          g.setAttribute('class', 'ymind-node-badge')
          g.setAttribute('data-badge', badge.key)
          g.setAttribute('data-left', String(cursor))
          g.setAttribute('transform', 'translate(' + cursor.toFixed(1) + ' -11)')
          g.setAttribute('pointer-events', 'none')
          const title = document.createElementNS(SVG_NS, 'title')
          title.textContent = badge.title
          g.appendChild(title)
          const rect = document.createElementNS(SVG_NS, 'rect')
          rect.setAttribute('width', String(badge.width))
          rect.setAttribute('height', '17')
          rect.setAttribute('rx', '8.5')
          rect.setAttribute('fill', badge.bg)
          rect.setAttribute('stroke', '#ffffff')
          rect.setAttribute('stroke-width', '1.5')
          g.appendChild(rect)
          const text = document.createElementNS(SVG_NS, 'text')
          text.setAttribute('x', String(badge.width / 2))
          text.setAttribute('y', '9')
          text.setAttribute('text-anchor', 'middle')
          text.setAttribute('dominant-baseline', 'central')
          text.setAttribute('font-family', 'Segoe UI, Microsoft YaHei, Arial, sans-serif')
          text.setAttribute('font-size', '10.5')
          text.setAttribute('font-weight', '700')
          text.setAttribute('fill', '#ffffff')
          text.textContent = badge.text
          g.appendChild(text)
          group.appendChild(g)
          cursor += badge.width + gap
        }
      }
    }
    node.children?.forEach(visit)
  }
  if (map.renderer.root) visit(map.renderer.root)
}

interface ViewportTransform {
  scale: number
  x: number
  y: number
}
const identityTransform: ViewportTransform = { scale: 1, x: 0, y: 0 }

/** Read the live pan/zoom matrix simple-mind-map applies to its draw layer. */
function liveViewport(map: MindMap | undefined): ViewportTransform {
  try {
    const tr = map?.view.getTransformData().transform
    if (!tr) return identityTransform
    const scale = tr.scaleX ?? tr.a ?? 1
    return {
      scale: Number.isFinite(scale) && scale > 0 ? scale : 1,
      x: tr.translateX ?? tr.e ?? 0,
      y: tr.translateY ?? tr.f ?? 0
    }
  } catch {
    return identityTransform
  }
}

interface FloatingChipProps {
  topic: FloatingTopic
  x: number
  y: number
  selected: boolean
  editing: boolean
  dragging: boolean
  onStartEdit: () => void
  onEndEdit: () => void
  onChangeText: (text: string) => void
  onCancelEdit: (original: string) => void
  onPointerDown: (event: React.PointerEvent<HTMLDivElement>) => void
  onPointerMove: (event: React.PointerEvent<HTMLDivElement>) => void
  onPointerUp: (event: React.PointerEvent<HTMLDivElement>) => void
  onPointerCancel: (event: React.PointerEvent<HTMLDivElement>) => void
  onContextMenu: (event: React.MouseEvent<HTMLDivElement>) => void
}

function FloatingTopicChip(props: FloatingChipProps) {
  const { topic, x, y, selected, editing, dragging } = props
  const input = useRef<HTMLInputElement>(null)
  const original = useRef(topic.text)
  const wasEditing = useRef(false)
  // Capture the pre-edit text once, so Escape can restore it after live syncing.
  useLayoutEffect(() => {
    if (editing && !wasEditing.current) original.current = topic.text
    wasEditing.current = editing
  }, [editing]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!editing) return
    const el = input.current
    if (!el) return
    el.focus({ preventScroll: true })
    el.select()
  }, [editing])
  const style: React.CSSProperties = { left: x, top: y }
  if (topic.fillColor) style.background = topic.fillColor
  if (topic.color) style.color = topic.color
  return (
    <div
      className={
        'floating-topic' +
        (selected ? ' active' : '') +
        (editing ? ' editing' : '') +
        (dragging ? ' dragging' : '')
      }
      data-floating-uid={topic.uid}
      data-floating-text={topic.text}
      style={style}
      tabIndex={0}
      aria-label={'自由主题：' + topic.text}
      onPointerDown={props.onPointerDown}
      onPointerMove={props.onPointerMove}
      onPointerUp={props.onPointerUp}
      onPointerCancel={props.onPointerCancel}
      onDoubleClick={(event) => {
        event.stopPropagation()
        if (editing) return
        props.onStartEdit()
      }}
      onKeyDown={(event) => {
        if (editing) return
        if (event.key === 'Enter' || event.key === 'F2') {
          event.preventDefault()
          event.stopPropagation()
          props.onStartEdit()
        }
      }}
      onContextMenu={props.onContextMenu}
    >
      {editing ? (
        <input
          ref={input}
          className="floating-topic-input"
          value={topic.text}
          aria-label="自由主题文字"
          spellCheck={false}
          style={{ width: Math.max(72, Math.min(300, topic.text.length * 15 + 28)) }}
          onChange={(event) => props.onChangeText(event.target.value)}
          onBlur={() => props.onEndEdit()}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return
            if (event.key === 'Enter') {
              event.preventDefault()
              event.stopPropagation()
              props.onEndEdit()
            } else if (event.key === 'Escape') {
              event.preventDefault()
              event.stopPropagation()
              props.onCancelEdit(original.current)
            } else if (event.key === 'Backspace' || event.key === 'Delete') {
              event.stopPropagation()
            }
          }}
        />
      ) : (
        <span className="floating-topic-text">{topic.text}</span>
      )}
    </div>
  )
}

interface CanvasProps {
  sheet: SheetData
  mini: boolean
  onReady: (map: MindMap) => void
  onChange: (data: Topic) => void
  onSelection: (nodes: MapNode[]) => void
  onHistory: (undo: boolean, redo: boolean) => void
  onZoom: (scale: number) => void
  onNote: () => void
  onContextMenu: (event: { clientX: number; clientY: number }, node?: MapNode, floatingUid?: string) => void
  floatingSelectedUid: string | null
  floatingEditingUid: string | null
  onFloatingSelect: (uid: string | null) => void
  onFloatingEdit: (uid: string | null) => void
  onFloatingCreate: (x: number, y: number) => void
  onFloatingUpdate: (uid: string, patch: Partial<FloatingTopic>) => void
}
export function MindMapCanvas(props: CanvasProps) {
  const { sheet, mini } = props
  const host = useRef<HTMLDivElement>(null)
  const latest = useRef(props)
  latest.current = props
  const instance = useRef<MindMap>()
  const [preview, setPreview] = useState<{ url: string; box: React.CSSProperties }>()
  const fitNext = useRef(true)
  const previous = useRef(sheet)
  // Pan/zoom of simple-mind-map's draw layer, mirrored onto the floating overlay.
  const [viewport, setViewport] = useState<ViewportTransform>(identityTransform)
  const viewportRef = useRef(viewport)
  viewportRef.current = viewport
  const drag = useRef<{
    pointerId: number
    uid: string
    startClientX: number
    startClientY: number
    startX: number
    startY: number
    moved: boolean
  } | null>(null)
  const [dragPos, setDragPos] = useState<{ uid: string; x: number; y: number } | null>(null)
  const dragPosRef = useRef<{ uid: string; x: number; y: number } | null>(null)
  useLayoutEffect(() => {
    const el = host.current!
    const map = new MindMap({
      el,
      layout: sheet.layout,
      data: structuredClone(sheet.root),
      themeConfig: themeConfig(sheet),
      mousewheelAction: 'zoom',
      scaleRatio: 0.1,
      fitPadding: 36,
      enableShortcutOnlyWhenMouseInSvg: false,
      defaultInsertSecondLevelNodeText: '分支主题',
      defaultInsertBelowSecondLevelNodeText: '子主题',
      addHistoryOnInit: false,
      addHistoryTime: 20,
      maxHistoryCount: 120,
      hoverRectColor: '#5288ed',
      hoverRectRadius: 8,
      iconList,
      customHyperlinkJump: openLink,
      rainbowLinesConfig: { open: true, colorsList: themes[sheet.theme].colors },
      enableAutoEnterTextEditWhenKeydown: true,
      beforeShortcutRun: (key: string, nodes: MapNode[]) => {
        // A selected floating topic owns Enter/Tab until it is deselected.
        if (latest.current.floatingSelectedUid && ['Tab', 'Enter'].includes(key)) return true
        if (
          (!nodes.length || (key === 'Enter' && nodes[0].isRoot)) &&
          ['Tab', 'Enter'].includes(key) &&
          !map.renderer.textEdit.isShowTextEdit()
        ) {
          map.renderer.root?.active()
          map.execCommand('INSERT_CHILD_NODE')
          return true
        }
      }
    })
    map.command.originAddHistory()
    instance.current = map
    latest.current.onReady(map)
    const syncViewport = () => {
      if (instance.current !== map) return
      const next = liveViewport(map)
      viewportRef.current = next
      setViewport((old) =>
        old.scale === next.scale && old.x === next.x && old.y === next.y ? old : next
      )
    }
    map.on('view_data_change', syncViewport)
    map.on('scale', syncViewport)
    map.on('translate', syncViewport)
    syncViewport()
    let frame = 0
    const rendered = () => {
      // A slow render from a map instance that was already replaced or destroyed
      // must not schedule a fit against its detached SVG.
      if (instance.current !== map) return
      if (map.renderer.root) drawNodeBadges(map)
      const palette = themes[latest.current.sheet.theme].colors
      // Match branch shapes to RainbowLines without baking the current palette into saved node styles.
      map.renderer.root?.children.forEach((node, i) => {
        if (!node.getData().fillColor) node.shapeNode?.fill(palette[i % palette.length])
      })
      if (fitNext.current && map.renderer.root) {
        fitNext.current = false
        cancelAnimationFrame(frame)
        frame = requestAnimationFrame(() => {
          if (instance.current === map && map.renderer.root) map.view.fit()
        })
      }
    }
    map.on('node_tree_render_end', rendered)
    map.on('node_tree_render_end', syncViewport)
    map.on('node_active', (_, nodes: MapNode[]) => {
      latest.current.onSelection([...nodes])
      // Clicking a mind-map node hands selection back to the tree.
      if (nodes.length) latest.current.onFloatingSelect(null)
    })
    // Any click inside the map's SVG (a node or the blank backdrop) deselects a chip.
    map.on('draw_click', () => {
      if (latest.current.floatingSelectedUid) latest.current.onFloatingSelect(null)
    })
    map.on('node_note_click', (node: MapNode) => {
      node.active()
      latest.current.onNote()
    })
    // The library activates the node itself before emitting this event.
    map.on('node_contextmenu', (event: MouseEvent, node: MapNode) => {
      if (instance.current === map) latest.current.onContextMenu(event, node)
    })
    // The library emits an empty payload on undo/redo at a history boundary.
    map.on('data_change', (root?: Topic) => {
      if (instance.current === map && root?.data) latest.current.onChange(root)
    })
    map.on('back_forward', (index: number, length: number) => {
      if (instance.current === map) latest.current.onHistory(index > 0, index + 1 < length)
    })
    map.on('scale', (value: number) => latest.current.onZoom(Math.round(value * 100)))
    const observer = new ResizeObserver(() => {
      if (instance.current !== map || !el.clientWidth || !el.clientHeight) return
      fitNext.current = true
      map.resize()
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        if (instance.current !== map || !map.renderer.root) return
        fitNext.current = false
        map.view.fit()
        // A freshly mounted map may have rendered before the listener existed.
        drawNodeBadges(map)
      })
    })
    observer.observe(el)
    // Cover the case where the map was already rendered by the constructor.
    const initialBadges = requestAnimationFrame(() => {
      if (instance.current === map && map.renderer.root?.group?.node) drawNodeBadges(map)
    })
    return () => {
      cancelAnimationFrame(frame)
      cancelAnimationFrame(initialBadges)
      observer.disconnect()
      instance.current = undefined
      map.destroy()
    }
  }, [])
  useLayoutEffect(() => {
    const map = instance.current!
    const old = previous.current
    previous.current = sheet
    if (old.layout !== sheet.layout) {
      fitNext.current = true
      map.setLayout(sheet.layout)
    }
    if (old.theme !== sheet.theme || old.background !== sheet.background || old.line !== sheet.line) {
      map.opt.rainbowLinesConfig.colorsList = themes[sheet.theme].colors
      map.setThemeConfig(themeConfig(sheet))
    }
  }, [sheet.layout, sheet.theme, sheet.background, sheet.line])
  useLayoutEffect(() => {
    if (!mini) return
    const map = instance.current!
    let frame = 0
    const draw = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        if (!map.renderer.root) return
        const result = map.miniMap.calculationMiniMap(180, 116)
        setPreview({
          url: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(result.svgHTML),
          box: result.viewBoxStyle
        })
      })
    }
    map.on('node_tree_render_end', draw)
    map.on('view_data_change', draw)
    draw()
    return () => {
      map.off('node_tree_render_end', draw)
      map.off('view_data_change', draw)
      cancelAnimationFrame(frame)
    }
  }, [mini])
  function beginFloatingDrag(event: React.PointerEvent<HTMLDivElement>, topic: FloatingTopic) {
    if (event.button !== 0) return
    if ((event.target as Element).closest('input, textarea')) return
    event.stopPropagation()
    latest.current.onFloatingSelect(topic.uid)
    const el = event.currentTarget
    try {
      el.focus({ preventScroll: true })
    } catch {}
    drag.current = {
      pointerId: event.pointerId,
      uid: topic.uid,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startX: topic.x,
      startY: topic.y,
      moved: false
    }
    try {
      el.setPointerCapture(event.pointerId)
    } catch {}
  }
  function moveFloatingDrag(event: React.PointerEvent<HTMLDivElement>) {
    const current = drag.current
    if (!current || current.pointerId !== event.pointerId) return
    const dx = event.clientX - current.startClientX
    const dy = event.clientY - current.startClientY
    if (!current.moved) {
      if (Math.hypot(dx, dy) < 3) return
      current.moved = true
    }
    const scale = viewportRef.current.scale || 1
    const next = {
      uid: current.uid,
      x: current.startX + dx / scale,
      y: current.startY + dy / scale
    }
    dragPosRef.current = next
    setDragPos(next)
  }
  function endFloatingDrag(event: React.PointerEvent<HTMLDivElement>, commit: boolean) {
    const current = drag.current
    if (!current || current.pointerId !== event.pointerId) return
    drag.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    const pos = dragPosRef.current
    dragPosRef.current = null
    setDragPos(null)
    if (!commit || !current.moved || !pos || pos.uid !== current.uid) return
    latest.current.onFloatingUpdate(current.uid, { x: Math.round(pos.x), y: Math.round(pos.y) })
  }
  function floatingContextMenu(event: React.MouseEvent<HTMLDivElement>, topic: FloatingTopic) {
    // Keep the browser's text menu inside the inline editor.
    if ((event.target as Element).closest('input, textarea')) return
    event.preventDefault()
    event.stopPropagation()
    latest.current.onFloatingSelect(topic.uid)
    latest.current.onContextMenu(event, undefined, topic.uid)
  }
  function stageDoubleClick(event: React.MouseEvent<HTMLDivElement>) {
    const root = host.current
    if (!root) return
    // Only the map's own SVG backdrop is blank canvas. Nodes, outer frames,
    // associative lines, connector paths and expand buttons are all SVG
    // descendants, so they never match this exact-target check.
    const svg = Array.from(root.children).find((el) => el.tagName.toLowerCase() === 'svg')
    if (!svg || event.target !== svg) return
    const transform = liveViewport(instance.current)
    const rect = root.getBoundingClientRect()
    const x = (event.clientX - rect.left - transform.x) / transform.scale
    const y = (event.clientY - rect.top - transform.y) / transform.scale
    if (!Number.isFinite(x) || !Number.isFinite(y)) return
    event.preventDefault()
    latest.current.onFloatingCreate(x, y)
  }
  return (
    <div
      className="stage"
      onDoubleClick={stageDoubleClick}
      onContextMenu={(event) => {
        // Keep the native menu inside simple-mind-map's own text editor, where
        // cut/copy/paste of plain text is expected; elsewhere the app owns it.
        const target = event.target as Element
        if (target.closest('input, textarea, [contenteditable="true"]')) return
        event.preventDefault()
        latest.current.onContextMenu(event)
      }}
    >
      <div className="canvas" ref={host} />
      <div
        className="floating-layer"
        data-floating-scale={viewport.scale}
        style={{
          transform: 'translate(' + viewport.x + 'px, ' + viewport.y + 'px) scale(' + viewport.scale + ')'
        }}
      >
        {(sheet.floatingTopics ?? []).map((ft) => {
          const live = dragPos && dragPos.uid === ft.uid ? dragPos : ft
          return (
            <FloatingTopicChip
              key={ft.uid}
              topic={ft}
              x={live.x}
              y={live.y}
              selected={props.floatingSelectedUid === ft.uid}
              editing={props.floatingEditingUid === ft.uid}
              dragging={!!dragPos && dragPos.uid === ft.uid}
              onStartEdit={() => latest.current.onFloatingEdit(ft.uid)}
              onEndEdit={() => {
                if (latest.current.floatingEditingUid === ft.uid) latest.current.onFloatingEdit(null)
              }}
              onChangeText={(text) => latest.current.onFloatingUpdate(ft.uid, { text })}
              onCancelEdit={(text) => {
                latest.current.onFloatingUpdate(ft.uid, { text })
                latest.current.onFloatingEdit(null)
              }}
              onPointerDown={(event) => beginFloatingDrag(event, ft)}
              onPointerMove={moveFloatingDrag}
              onPointerUp={(event) => endFloatingDrag(event, true)}
              onPointerCancel={(event) => endFloatingDrag(event, false)}
              onContextMenu={(event) => floatingContextMenu(event, ft)}
            />
          )
        })}
      </div>
      {mini && preview && (
        <div
          className="mini"
          title="拖动小地图移动视图"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            instance.current?.miniMap.onViewBoxMousedown(e.nativeEvent)
          }}
          onPointerMove={(e) => instance.current?.miniMap.onViewBoxMousemove(e.nativeEvent)}
          onLostPointerCapture={() => instance.current?.miniMap.onMouseup()}
        >
          <img src={preview.url} draggable={false} />
          <i style={preview.box} />
        </div>
      )}
    </div>
  )
}
