import type { TopicData } from '../model'

/** Shared XML helpers for the Office XML and OPML exporters. */
export const XML_DECLARATION = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'

/**
 * Drop characters that are not legal in XML 1.0 (control characters, lone
 * surrogates and the two non-characters) so user text can never corrupt a part.
 */
export function cleanXml(value: unknown): string {
  const text = String(value ?? '')
  let out = ''
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = text.charCodeAt(i + 1)
      if (next >= 0xdc00 && next <= 0xdfff) {
        out += text[i] + text[i + 1]
        i++
      } else out += '\ufffd'
    } else if (code >= 0xdc00 && code <= 0xdfff) out += '\ufffd'
    else if (
      code === 0x9 ||
      code === 0xa ||
      code === 0xd ||
      (code >= 0x20 && code <= 0xd7ff) ||
      (code >= 0xe000 && code <= 0xfffd && code !== 0xfffe && code !== 0xffff)
    )
      out += text[i]
  }
  return out
}

/** Escape text for an XML text node. Newlines stay as real newlines. */
export function escapeXmlText(value: unknown): string {
  return cleanXml(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/**
 * Escape an XML attribute value, including quotes and whitespace that an XML
 * parser would otherwise normalize (newlines -> &#10;, tabs -> &#9;).
 */
export function escapeXmlAttribute(value: unknown): string {
  return cleanXml(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
    .replace(/\r\n|\r|\n/g, '&#10;')
    .replace(/\t/g, '&#9;')
}

export function summariesOf(data: TopicData) {
  const value = data.generalization
  if (!value) return []
  return (Array.isArray(value) ? value : [value]).filter((summary) => summary && summary.text)
}

export function formattedTags(data: TopicData): string {
  if (!Array.isArray(data.tag)) return ''
  return data.tag
    .map((tag) => cleanXml(tag).replace(/\r\n|\r|\n/g, ' ').trim())
    .filter(Boolean)
    .map((tag) => '[' + tag + ']')
    .join(' ')
}
