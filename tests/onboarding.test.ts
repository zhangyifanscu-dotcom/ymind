import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ONBOARDING_STORAGE_KEY,
  ONBOARDING_STEPS,
  getOnboardingSeen,
  onboardingItemText,
  onboardingStepText,
  onboardingStepsFor,
  readOnboardingSeen,
  setOnboardingSeen,
  writeOnboardingSeen
} from '../src/utils/onboarding'

/** Minimal in-memory Storage used to exercise the browser fallback. */
function memoryStorage() {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, String(value))
    },
    removeItem: (key: string) => {
      data.delete(key)
    }
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('Quick-Start tutorial content', () => {
  it('has exactly four steps with the required titles', () => {
    expect(ONBOARDING_STEPS).toHaveLength(4)
    expect(ONBOARDING_STEPS.map((step) => step.id)).toEqual(['basics', 'layouts', 'focus', 'export'])
    expect(ONBOARDING_STEPS.map((step) => step.title)).toEqual([
      '欢迎使用 Ymind · 3 秒上手核心操作',
      '多布局、18 套热门模板与富媒体',
      '专注全屏、演说模式与 AI 助手',
      '多格式导出、打印与自动备份'
    ])
  })

  it('covers every core shortcut and gesture from the first card', () => {
    const items = ONBOARDING_STEPS[0].items.map(onboardingItemText)
    expect(items).toEqual([
      'Tab 插入子主题',
      'Enter 插入同级主题',
      '双击空白画布 创建自由主题',
      '右键 打开快捷菜单',
      'Ctrl+Z / Ctrl+Y 撤销重做'
    ])
  })

  it('mentions the layout, template, media and sticker features', () => {
    const text = onboardingStepText(ONBOARDING_STEPS[1])
    for (const keyword of [
      '7 种专业导图结构',
      '模板库',
      '18 套热门模板',
      '个人模板',
      'LaTeX 数学公式',
      '语音备注',
      '文件附件',
      '24 款矢量贴纸'
    ])
      expect(text, keyword).toContain(keyword)
  })

  it('mentions focus mode, presentation mode, every AI provider and Ollama', () => {
    const text = onboardingStepText(ONBOARDING_STEPS[2])
    for (const keyword of [
      'F11',
      '专注全屏编辑',
      'F5',
      '幻灯片演说',
      'AI 助手',
      'DeepSeek',
      '通义千问',
      'OpenAI',
      'Kimi',
      'Ollama',
      '免费离线',
      '一键生成导图',
      '扩展节点'
    ])
      expect(text, keyword).toContain(keyword)
  })

  it('mentions every export format, Xmind double-click, printing and auto backup', () => {
    const text = onboardingStepText(ONBOARDING_STEPS[3])
    for (const keyword of [
      '.xmind',
      '双击打开',
      'PDF',
      'Word',
      'Excel',
      'PNG',
      'SVG',
      'Markdown',
      'OPML',
      'Ctrl+P',
      '直接打印',
      '自动备份'
    ])
      expect(text, keyword).toContain(keyword)
  })
})

describe('platform-aware tutorial shortcuts', () => {
  it('keeps Ctrl spelling on Windows/Linux', () => {
    const steps = onboardingStepsFor(false)
    expect(onboardingItemText(steps[0].items[0])).toBe('Tab 插入子主题')
    expect(steps[0].items[0].segments[0]).toEqual({ kind: 'keycap', text: 'Tab' })
    expect(onboardingItemText(steps[0].items[4])).toBe('Ctrl+Z / Ctrl+Y 撤销重做')
    expect(steps[0].items[4].segments[0]).toEqual({ kind: 'keycap', text: 'Ctrl+Z' })
    expect(onboardingItemText(steps[3].items[2])).toBe('Ctrl+P 直接打印当前导图')
  })

  it('formats Ctrl shortcuts into macOS glyphs inside tutorial items', () => {
    const steps = onboardingStepsFor(true)
    expect(onboardingItemText(steps[0].items[4])).toBe('⌘Z / ⌘Y 撤销重做')
    expect(steps[0].items[4].segments[0]).toEqual({ kind: 'keycap', text: '⌘Z' })
    expect(onboardingItemText(steps[3].items[2])).toBe('⌘P 直接打印当前导图')
    expect(steps[3].items[2].segments[0]).toEqual({ kind: 'keycap', text: '⌘P' })
    // Non-modifier keys are unchanged and plain text segments are untouched.
    expect(steps[0].items[0].segments[0]).toEqual({ kind: 'keycap', text: 'Tab' })
    expect(steps[2].items[0].segments[0]).toEqual({ kind: 'keycap', text: 'F11' })
    expect(steps[2].items[1].segments[0]).toEqual({ kind: 'keycap', text: 'F5' })
    expect(steps[0].items[2].segments[0]).toEqual({ kind: 'keycap', text: '双击空白画布' })
    expect(onboardingStepText(steps[1])).toBe(onboardingStepText(ONBOARDING_STEPS[1]))
    // No portable "Ctrl" labels leak through on macOS.
    for (const step of steps) expect(onboardingStepText(step)).not.toContain('Ctrl')
  })

  it('does not mutate the portable step definitions', () => {
    onboardingStepsFor(true)
    expect(onboardingItemText(ONBOARDING_STEPS[0].items[4])).toBe('Ctrl+Z / Ctrl+Y 撤销重做')
  })
})

describe('browser onboarding persistence fallback', () => {
  it('round-trips the seen flag through localStorage under ymind:onboarding-seen', () => {
    const storage = memoryStorage()
    expect(ONBOARDING_STORAGE_KEY).toBe('ymind:onboarding-seen')
    expect(readOnboardingSeen(storage)).toBe(false)
    writeOnboardingSeen(true, storage)
    expect(storage.data.get('ymind:onboarding-seen')).toBe('true')
    expect(readOnboardingSeen(storage)).toBe(true)
    writeOnboardingSeen(false, storage)
    expect(readOnboardingSeen(storage)).toBe(false)
    expect(storage.data.has('ymind:onboarding-seen')).toBe(false)
  })

  it('uses the ambient localStorage when no storage is injected', () => {
    const storage = memoryStorage()
    vi.stubGlobal('localStorage', storage)
    expect(readOnboardingSeen()).toBe(false)
    writeOnboardingSeen(true)
    expect(storage.data.get(ONBOARDING_STORAGE_KEY)).toBe('true')
    expect(readOnboardingSeen()).toBe(true)
  })

  it('treats missing, malformed or unavailable storage as not seen', () => {
    const storage = memoryStorage()
    storage.setItem(ONBOARDING_STORAGE_KEY, 'yes')
    expect(readOnboardingSeen(storage)).toBe(false)
    expect(readOnboardingSeen(null)).toBe(false)
    const broken = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
      removeItem: () => {
        throw new Error('blocked')
      }
    }
    expect(readOnboardingSeen(broken)).toBe(false)
    expect(() => writeOnboardingSeen(true, broken)).not.toThrow()
  })

  it('async helpers fall back to localStorage with no Electron bridge', async () => {
    const storage = memoryStorage()
    vi.stubGlobal('localStorage', storage)
    await expect(getOnboardingSeen()).resolves.toBe(false)
    await setOnboardingSeen(true)
    expect(storage.data.get(ONBOARDING_STORAGE_KEY)).toBe('true')
    await expect(getOnboardingSeen()).resolves.toBe(true)
    await setOnboardingSeen(false)
    await expect(getOnboardingSeen()).resolves.toBe(false)
  })
})

describe('Electron onboarding IPC helpers', () => {
  it('prefers the Electron bridge when it is present', async () => {
    const storage = memoryStorage()
    storage.setItem(ONBOARDING_STORAGE_KEY, 'false')
    const api = {
      getOnboardingSeen: vi.fn(async () => true),
      setOnboardingSeen: vi.fn(async () => {})
    }
    vi.stubGlobal('window', { electronAPI: api })
    vi.stubGlobal('localStorage', storage)
    await expect(getOnboardingSeen()).resolves.toBe(true)
    await setOnboardingSeen(true)
    expect(api.getOnboardingSeen).toHaveBeenCalledTimes(1)
    expect(api.setOnboardingSeen).toHaveBeenCalledWith(true)
    expect(storage.data.get(ONBOARDING_STORAGE_KEY)).toBe('false')
  })

  it('falls back to localStorage when an IPC call fails', async () => {
    const storage = memoryStorage()
    const api = {
      getOnboardingSeen: vi.fn(async () => {
        throw new Error('channel unavailable')
      }),
      setOnboardingSeen: vi.fn(async () => {
        throw new Error('channel unavailable')
      })
    }
    vi.stubGlobal('window', { electronAPI: api })
    vi.stubGlobal('localStorage', storage)
    await expect(getOnboardingSeen()).resolves.toBe(false)
    await setOnboardingSeen(true)
    expect(storage.data.get(ONBOARDING_STORAGE_KEY)).toBe('true')
    expect(api.setOnboardingSeen).toHaveBeenCalledWith(true)
  })
})
