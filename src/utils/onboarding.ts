import { formatShortcut, isMac } from './platform'

/** localStorage key for the browser fallback (also the preload's fallback). */
export const ONBOARDING_STORAGE_KEY = 'ymind:onboarding-seen'
/** Where the Electron main process keeps the dismissed flag. */
export const ONBOARDING_FILE_NAME = 'onboarding.json'

export type OnboardingStepId = 'basics' | 'layouts' | 'focus' | 'export'

/** A line of tutorial copy: plain text, or a keycap that is formatted per platform. */
export type OnboardingSegment =
  | { kind: 'text'; text: string }
  | { kind: 'keycap'; text: string }

export interface OnboardingItem {
  segments: OnboardingSegment[]
}

export interface OnboardingStep {
  id: OnboardingStepId
  /** Short label used by the step dots' accessible names. */
  label: string
  kicker: string
  title: string
  summary: string
  items: OnboardingItem[]
}

const text = (value: string): OnboardingSegment => ({ kind: 'text', text: value })
const keycap = (value: string): OnboardingSegment => ({ kind: 'keycap', text: value })

function item(...segments: Array<string | OnboardingSegment>): OnboardingItem {
  return {
    segments: segments.map((segment) => (typeof segment === 'string' ? text(segment) : segment))
  }
}

/**
 * The four tutorial cards. Keycaps keep the portable `Ctrl+...` spelling from
 * the rest of the app; `onboardingStepsFor()` applies `formatShortcut` so macOS
 * shows ⌘ glyphs inside the tutorial exactly like the toolbar does.
 */
export const ONBOARDING_STEPS: OnboardingStep[] = [
  {
    id: 'basics',
    label: '核心操作',
    kicker: '核心操作',
    title: '欢迎使用 Ymind · 3 秒上手核心操作',
    summary: '记住这几个按键与手势，三秒就能画出第一张导图。',
    items: [
      item(keycap('Tab'), ' 插入子主题'),
      item(keycap('Enter'), ' 插入同级主题'),
      item(keycap('双击空白画布'), ' 创建自由主题'),
      item(keycap('右键'), ' 打开快捷菜单'),
      item(keycap('Ctrl+Z'), ' / ', keycap('Ctrl+Y'), ' 撤销重做')
    ]
  },
  {
    id: 'layouts',
    label: '布局与模板',
    kicker: '布局 · 模板 · 富媒体',
    title: '多布局、18 套热门模板与富媒体',
    summary: '从一个好结构开始，让灵感拥有更多表达方式。',
    items: [
      item('7 种专业导图结构：思维导图、逻辑图、组织图、鱼骨图与时间轴'),
      item('顶部「模板库」一键套用 18 套热门模板，也可以把当前画布保存为个人模板'),
      item('支持 LaTeX 数学公式、语音备注与文件附件'),
      item('24 款矢量贴纸，随手点缀每个节点')
    ]
  },
  {
    id: 'focus',
    label: '专注与 AI',
    kicker: '专注 · 演说 · AI 助手',
    title: '专注全屏、演说模式与 AI 助手',
    summary: '把注意力留给内容，把繁琐交给 AI。',
    items: [
      item(keycap('F11'), ' 专注全屏编辑，沉浸梳理每一个分支'),
      item(keycap('F5'), ' 一键生成幻灯片演说'),
      item('「AI 助手」支持 DeepSeek / 通义千问 / OpenAI / Kimi'),
      item('也支持免费离线本地 Ollama，一键生成导图与扩展节点')
    ]
  },
  {
    id: 'export',
    label: '导出与备份',
    kicker: '导出 · 打印 · 备份',
    title: '多格式导出、打印与自动备份',
    summary: '作品随时带走，灵感不再丢失。',
    items: [
      item('原生兼容 .xmind，支持双击打开'),
      item('支持导出 PDF / Word / Excel / PNG / SVG / Markdown / OPML'),
      item(keycap('Ctrl+P'), ' 直接打印当前导图'),
      item('编辑自动备份，意外退出也能恢复')
    ]
  }
]

/** Return a copy of the tutorial with every keycap formatted for the platform. */
export function onboardingStepsFor(mac: boolean = isMac()): OnboardingStep[] {
  return ONBOARDING_STEPS.map((step) => ({
    ...step,
    items: step.items.map((entry) => ({
      segments: entry.segments.map((segment) =>
        segment.kind === 'keycap'
          ? { kind: 'keycap' as const, text: formatShortcut(segment.text, mac) }
          : segment
      )
    }))
  }))
}

/** The visible text of one tutorial line, used by tests and aria labels. */
export function onboardingItemText(entry: OnboardingItem): string {
  return entry.segments.map((segment) => segment.text).join('')
}

/** All visible text of a step (title, summary and each tutorial line). */
export function onboardingStepText(step: OnboardingStep): string {
  return [step.title, step.summary, ...step.items.map(onboardingItemText)].join('\n')
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function browserStorage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    // Storage can throw when the embedding context blocks cookies/storage.
    return null
  }
}

/**
 * Browser fallback for the "tutorial dismissed" flag. It never throws: a
 * blocked or full localStorage simply means the app treats the tutorial as
 * unseen and offers it again on the next launch.
 */
export function readOnboardingSeen(storage?: StorageLike | null): boolean {
  try {
    const store = storage === undefined ? browserStorage() : storage
    return store?.getItem(ONBOARDING_STORAGE_KEY) === 'true'
  } catch {
    return false
  }
}

export function writeOnboardingSeen(seen: boolean, storage?: StorageLike | null): void {
  try {
    const store = storage === undefined ? browserStorage() : storage
    if (!store) return
    if (seen) store.setItem(ONBOARDING_STORAGE_KEY, 'true')
    else store.removeItem(ONBOARDING_STORAGE_KEY)
  } catch {
    // Quota / blocked storage: degrade gracefully instead of breaking the UI.
  }
}

function electronApi() {
  return typeof window === 'undefined' ? undefined : window.electronAPI
}

/** Electron reads `onboarding.json`; browsers fall back to localStorage. */
export async function getOnboardingSeen(): Promise<boolean> {
  const api = electronApi()
  if (api && typeof api.getOnboardingSeen === 'function') {
    try {
      return await api.getOnboardingSeen()
    } catch {
      // An unavailable IPC channel degrades to the browser fallback.
    }
  }
  return readOnboardingSeen()
}

// Serialise writes so a quick close/reopen cannot let an older "seen" write
// overtake the newest state in either storage backend.
let writeQueue: Promise<void> = Promise.resolve()

/** Persist the dismissed flag through Electron IPC, with localStorage fallback. */
export function setOnboardingSeen(seen: boolean): Promise<void> {
  const api = electronApi()
  const run = writeQueue.then(async () => {
    if (api && typeof api.setOnboardingSeen === 'function') {
      try {
        await api.setOnboardingSeen(seen)
        return
      } catch {
        // Fall through to the browser fallback when IPC is unavailable.
      }
    }
    writeOnboardingSeen(seen)
  })
  writeQueue = run.catch(() => undefined)
  return run
}
