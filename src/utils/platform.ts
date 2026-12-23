/**
 * Platform-aware keyboard-shortcut labels. Windows keeps its familiar
 * "Ctrl+S" wording; macOS menus conventionally use the ⌘/⇧ glyphs.
 */
export interface NavigatorPlatformLike {
  platform?: string
  userAgent?: string
}

/** Detect macOS from the renderer's navigator (an explicit env is handy in tests). */
export function isMac(
  env: NavigatorPlatformLike | undefined = typeof navigator === 'undefined' ? undefined : navigator
): boolean {
  if (!env) return false
  if (/mac/i.test(env.platform || '')) return true
  return /macintosh|mac os x/i.test(env.userAgent || '')
}

const MAC_MODIFIERS: Record<string, string> = {
  ctrl: '⌘',
  control: '⌘',
  cmd: '⌘',
  command: '⌘',
  meta: '⌘',
  shift: '⇧',
  alt: '⌥',
  option: '⌥'
}
// Apple's canonical display order for modifier glyphs.
const MAC_MODIFIER_ORDER = ['⌃', '⌥', '⇧', '⌘']

function macKey(key: string) {
  const lower = key.toLowerCase()
  if (lower === 'delete' || lower === 'backspace') return '⌫'
  return key
}

/**
 * Convert a shortcut label (tooltips, menus and key hints) for macOS.
 * `Ctrl+...` is the app's portable spelling for the primary modifier and maps
 * to ⌘ on macOS. Single keys such as `Delete` map to their Apple glyph.
 * On any other platform (or with an explicit `mac = false`) the label is
 * returned unchanged.
 */
export function formatShortcut(shortcut: string, mac: boolean = isMac()): string {
  if (!mac || !shortcut) return shortcut
  const label = shortcut.trim()
  if (!label) return shortcut

  // Compact labels such as "Ctrl N" (used by menu rows) keep their spacing.
  if (!label.includes('+')) {
    return label
      .split(/\s+/)
      .map((token) => MAC_MODIFIERS[token.toLowerCase()] ?? macKey(token))
      .join(' ')
  }

  const parts = label
    .split('+')
    .map((part) => part.trim())
    .filter(Boolean)
  if (parts.length < 2) return macKey(parts[0] ?? label)
  const key = macKey(parts.pop() as string)
  const modifiers: string[] = []
  for (const part of parts) {
    const symbol = MAC_MODIFIERS[part.toLowerCase()]
    if (symbol && !modifiers.includes(symbol)) modifiers.push(symbol)
  }
  if (modifiers.length === 0) return parts.concat(key).join('+')
  return MAC_MODIFIER_ORDER.filter((symbol) => modifiers.includes(symbol)).join('') + key
}
