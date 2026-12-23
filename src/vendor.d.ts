/** Injected by Vite's `define` from package.json `version`. */
declare const __APP_VERSION__: string

declare module 'simple-mind-map/src/plugins/AssociativeLine.js' {
  export default class AssociativeLine {
    isCreatingLine: boolean
    creatingStartNode: unknown
    checkOverlapNode(x: number, y: number): void
  }
}
declare module 'simple-mind-map/src/plugins/*.js' {
  const plugin: unknown
  export default plugin
}
declare module 'simple-mind-map/src/svg/icons.js' {
  export default class Icons {
    static getNodeIconListIcon(name: string, extra: unknown[]): string
  }
}
declare module 'simple-mind-map' {
  type Topic = import('./model').Topic
  type Data = import('./model').TopicData
  export interface MapNode {
    isRoot: boolean
    isGeneralization: boolean
    children: MapNode[]
    /** Raw tree node: children stay here even while the branch is folded. */
    nodeData?: { data?: Data; children?: unknown[] }
    width: number
    height: number
    group?: { node?: Element }
    shapeNode?: { fill(color: string): void; fill(): string }
    getStyle(key: string): any
    getData(): Data
    setStyles(style: Partial<Data>): void
    active(): void
  }
  export default class MindMap {
    static usePlugin(plugin: unknown): typeof MindMap
    constructor(options: Record<string, unknown>)
    on(event: string, handler: (...args: any[]) => void): void
    off(event: string, handler: (...args: any[]) => void): void
    destroy(): void
    resize(): void
    getData(): Topic
    /** Replace the tree in place (partial render), adding a history step. */
    updateData(data: Topic): void
    execCommand(name: string, ...args: unknown[]): void
    export(type: string, download: boolean, name: string): Promise<string>
    setThemeConfig(config: object): void
    setLayout(layout: string): void
    opt: { rainbowLinesConfig: { open: boolean; colorsList: string[] } }
    el: HTMLElement
    command: { history: string[]; activeHistoryIndex: number; originAddHistory(): void }
    renderer: {
      root: MapNode
      activeNodeList: MapNode[]
      setRootNodeCenter(): void
      copy(): void
      cut(): void
      paste(): Promise<void> | void
      textEdit: { hideEditTextBox(): void; isShowTextEdit(): boolean }
    }
    search: { search(text: string): void; endSearch(): void; jump(index: number): void }
    outerFrame: { addOuterFrame(): void }
    associativeLine: { createLineFromActiveNode(): void; isCreatingLine: boolean; cancelCreateLine(): void }
    view: {
      narrow(): void
      enlarge(): void
      setScale(scale: number): void
      fit(): void
      scale: number
      getTransformData(): {
        transform: {
          scaleX?: number
          scaleY?: number
          translateX?: number
          translateY?: number
          a?: number
          d?: number
          e?: number
          f?: number
        }
      }
    }
    miniMap: {
      calculationMiniMap(
        width: number,
        height: number
      ): { svgHTML: string; viewBoxStyle: Record<string, string> }
      onViewBoxMousedown(e: PointerEvent): void
      onViewBoxMousemove(e: PointerEvent): void
      onMouseup(): void
    }
  }
}
interface Window {
  electronAPI?: import('../electron/api').DesktopAPI
}
