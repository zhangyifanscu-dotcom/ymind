import { newSheet, topic, uid, type SheetData, type Topic, type TopicData, type Workbook } from '../model'

// Markdown -> Ymind workbook.
//
// The parser is deliberately small but handles the Markdown that matters for
// outlines: ATX headings, nested bullet/ordered lists (spaces or tabs),
// blockquotes as notes, inline links, #tags, `**概要**` summaries and `---`
// separated sheets. It also reads the format produced by exportMarkdown().

type InlineResult = { text: string; hyperlink?: string }
type LinkMatch = { label: string; url: string; end: number }

const HEADING = /^ {0,3}(#{1,6})[ \t]+(.*)$/
const LIST = /^([ \t]*)(?:[-*+]|\d+[.)])[ \t]+(.*)$/
const QUOTE = /^([ \t]*)>[ \t]?(.*)$/
const FENCE = /^ {0,3}(`{3,}|~{3,})/
const RULE = /^ {0,3}(?:(?:\*[ \t]*){3,}|(?:_[ \t]*){3,}|(?:-[ \t]*){3,})$/
const SUMMARY = /^(?:\*\*概要\*\*|__概要__)[ \t]*(.*)$/

function isPunctuation(ch: string) {
  const c = ch.charCodeAt(0)
  return (c >= 33 && c <= 47) || (c >= 58 && c <= 64) || (c >= 91 && c <= 96) || (c >= 123 && c <= 126)
}
function isWord(ch: string | undefined) {
  return !!ch && /[\p{L}\p{N}]/u.test(ch)
}
function tidy(text: string) {
  return text.replace(/\s+/g, ' ').trim()
}
function indentation(prefix: string) {
  let column = 0
  for (const ch of prefix) column = ch === '\t' ? column + 4 - (column % 4) : column + 1
  return column
}

/** Remove Markdown backslash escapes for ASCII punctuation (e.g. `\*`, `\[`, `\_`). */
export function unescapeMarkdown(text: string) {
  let out = ''
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\\' && i + 1 < text.length && isPunctuation(text[i + 1])) {
      out += text[++i]
    } else out += text[i]
  }
  return out
}

function safeUrl(raw: string) {
  const url = unescapeMarkdown(raw.trim()).replace(/^<|>$/g, '')
  return /^https?:\/\/[^\s]+$/i.test(url) ? url : undefined
}

/** Match `[label](destination "title")` starting at `[`. */
function matchLink(source: string, start: number): LinkMatch | null {
  let depth = 0
  let i = start
  for (; i < source.length; i++) {
    if (source[i] === '\\') {
      i++
      continue
    }
    if (source[i] === '[') depth++
    else if (source[i] === ']' && --depth === 0) break
  }
  if (depth !== 0 || source[i] !== ']' || source[i + 1] !== '(') return null
  const label = source.slice(start + 1, i)
  i += 2
  while (i < source.length && /\s/.test(source[i])) i++
  let url: string
  if (source[i] === '<') {
    const close = source.indexOf('>', i + 1)
    if (close < 0) return null
    url = source.slice(i + 1, close)
    i = close + 1
  } else {
    const begin = i
    let parens = 0
    while (i < source.length) {
      const ch = source[i]
      if (ch === '\\') {
        i += 2
        continue
      }
      if (ch === '(') parens++
      else if (ch === ')') {
        if (parens === 0) break
        parens--
      } else if (/\s/.test(ch)) break
      i++
    }
    url = source.slice(begin, i)
  }
  while (i < source.length && /\s/.test(source[i])) i++
  if (source[i] === '"' || source[i] === "'" || source[i] === '(') {
    const closer = source[i] === '(' ? ')' : source[i]
    const close = source.indexOf(closer, i + 1)
    if (close < 0) return null
    i = close + 1
    while (i < source.length && /\s/.test(source[i])) i++
  }
  if (source[i] !== ')') return null
  return { label, url: unescapeMarkdown(url), end: i + 1 }
}

/** Find the closing emphasis marker, skipping escapes and longer marker runs. */
function findMarker(source: string, from: number, char: '*' | '_' | '~', double: boolean) {
  let i = from
  while (i < source.length) {
    const ch = source[i]
    if (ch === '\\') {
      i += 2
      continue
    }
    if (ch === char) {
      let run = 1
      while (source[i + run] === char) run++
      if (double) {
        if (run >= 2) {
          const at = run > 2 ? i + run - 2 : i
          if (char !== '_' || !isWord(source[i + run])) return at
        }
      } else if (run === 1) {
        if (char !== '_' || !isWord(source[i + 1])) return i
      }
      i += run
      continue
    }
    i++
  }
  return -1
}

function parseInline(source: string): InlineResult {
  let text = ''
  let hyperlink: string | undefined
  const add = (result: InlineResult) => {
    text += result.text
    if (!hyperlink && result.hyperlink) hyperlink = result.hyperlink
  }
  let i = 0
  while (i < source.length) {
    const c = source[i]
    if (c === '\\') {
      if (i + 1 < source.length && isPunctuation(source[i + 1])) {
        text += source[i + 1]
        i += 2
      } else {
        text += c
        i++
      }
      continue
    }
    if (c === '`') {
      let run = 1
      while (source[i + run] === '`') run++
      const close = source.indexOf('`'.repeat(run), i + run)
      if (close < 0) {
        text += c
        i++
        continue
      }
      let code = source.slice(i + run, close)
      if (code.length > 1 && code.startsWith(' ') && code.endsWith(' ') && code.trim()) code = code.slice(1, -1)
      text += code
      i = close + run
      continue
    }
    if (c === '[' || (c === '!' && source[i + 1] === '[')) {
      const link = matchLink(source, c === '!' ? i + 1 : i)
      if (link) {
        add(parseInline(link.label))
        const url = safeUrl(link.url)
        if (url && !hyperlink) hyperlink = url
        i = link.end
        continue
      }
      text += c
      i++
      continue
    }
    if (c === '<') {
      const rest = source.slice(i)
      const auto = /^<((?:https?:\/\/|mailto:)[^\s<>]+)>/i.exec(rest)
      if (auto) {
        if (!hyperlink && /^https?:\/\//i.test(auto[1])) hyperlink = auto[1]
        text += auto[1]
        i += auto[0].length
        continue
      }
      const tag = /^<\/?[a-zA-Z][^<>]*>/.exec(rest)
      if (tag) {
        i += tag[0].length
        continue
      }
      text += c
      i++
      continue
    }
    if (c === '*' || c === '_' || c === '~') {
      const double = source[i + 1] === c
      if (c === '~' && !double) {
        text += c
        i++
        continue
      }
      const marker = double ? c + c : c
      const canOpen = c !== '_' || !isWord(source[i - 1])
      if (canOpen) {
        const close = findMarker(source, i + marker.length, c, double)
        if (close > i + marker.length - 1) {
          add(parseInline(source.slice(i + marker.length, close)))
          i = close + marker.length
          continue
        }
      }
      text += c
      i++
      continue
    }
    text += c
    i++
  }
  return { text: tidy(text), hyperlink }
}

/** Strip inline Markdown, hyperlinks and trailing/standalone #tags from a topic line. */
function parseTitle(source: string): Pick<TopicData, 'text' | 'hyperlink' | 'tag'> {
  const tags: string[] = []
  const body = source.replace(/(^|\s)#((?:\\#|[^\s#])+)/g, (_, lead: string, tag: string) => {
    const value = parseInline(tag).text
    if (value) tags.push(value)
    return lead
  })
  const parsed = parseInline(body)
  if (!parsed.text && tags.length)
    return { text: '#' + tags.join(' #'), hyperlink: parsed.hyperlink }
  return {
    text: parsed.text,
    hyperlink: parsed.hyperlink,
    tag: tags.length ? [...new Set(tags)] : undefined
  }
}

function splitSections(source: string): string[][] {
  const sections: string[][] = [[]]
  let fence: { char: string; length: number } | null = null
  for (const line of source.split('\n')) {
    const marker = FENCE.exec(line)
    if (marker) {
      const char = marker[1][0]
      if (!fence) fence = { char, length: marker[1].length }
      else if (fence.char === char && marker[1].length >= fence.length && /^ {0,3}[`~]+[ \t]*$/.test(line))
        fence = null
    }
    if (!fence && /^\s{0,3}-{3,}[ \t]*$/.test(line)) {
      sections.push([])
      continue
    }
    sections[sections.length - 1].push(line)
  }
  return sections
}

function parseSection(lines: string[], fallbackTitle: string, sectionIndex: number): SheetData {
  const headingStack: { level: number; node: Topic }[] = []
  const listStack: { indent: number; node: Topic }[] = []
  const pending: Topic[] = []
  const pendingNotes: string[] = []
  let headingRoot: Topic | undefined
  let headingLevel = 0
  let headingCount = 0
  let candidate: Topic | undefined
  let currentHeading: Topic | undefined
  let lastNode: Topic | undefined
  let continuation: Topic | undefined
  let paragraph: string[] = []
  let paragraphIndent = 0
  let paragraphTarget: Topic | undefined

  const make = (raw: string): Topic => {
    const parsed = parseTitle(raw)
    const data: TopicData = { uid: uid(), text: parsed.text }
    if (parsed.hyperlink) data.hyperlink = parsed.hyperlink
    if (parsed.tag) data.tag = parsed.tag
    return { data, children: [] }
  }
  function flushParagraph() {
    if (!paragraph.length) return
    const text = parseInline(paragraph.join(' ')).text
    const target = paragraphTarget
    const indent = paragraphIndent
    paragraph = []
    paragraphTarget = undefined
    if (!text) return
    if (target) {
      target.data.text = (target.data.text + ' ' + text).trim()
      lastNode = target
      return
    }
    const node: Topic = { data: { uid: uid(), text }, children: [] }
    if (indent > 0) {
      const holder = [...listStack].reverse().find((entry) => entry.indent < indent)
      if (holder) holder.node.children.push(node)
      else if (currentHeading) currentHeading.children.push(node)
      else pending.push(node)
    } else if (currentHeading) currentHeading.children.push(node)
    else pending.push(node)
    lastNode = node
  }

  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) {
      flushParagraph()
      continuation = undefined
      i++
      continue
    }
    const fence = FENCE.exec(line)
    if (fence) {
      flushParagraph()
      continuation = undefined
      const char = fence[1][0]
      const length = fence[1].length
      const code: string[] = []
      i++
      while (i < lines.length) {
        const closing = FENCE.exec(lines[i])
        if (closing && closing[1][0] === char && closing[1].length >= length && /^ {0,3}[`~]+[ \t]*$/.test(lines[i])) {
          i++
          break
        }
        code.push(lines[i])
        i++
      }
      const text = code.join('\n').trim()
      if (text) {
        const node: Topic = { data: { uid: uid(), text }, children: [] }
        const indent = indentation((/^[ \t]*/.exec(line) ?? [''])[0])
        const holder = indent > 0 ? [...listStack].reverse().find((entry) => entry.indent < indent) : undefined
        if (holder) holder.node.children.push(node)
        else if (currentHeading) currentHeading.children.push(node)
        else pending.push(node)
        lastNode = node
      }
      continue
    }
    const heading = HEADING.exec(line)
    if (heading) {
      flushParagraph()
      continuation = undefined
      const level = heading[1].length
      const raw = heading[2].trim().replace(/[ \t]+#+[ \t]*$/, '')
      // Headings keep their inline text verbatim: `# 画布 #1` is a title, not a tag.
      const parsed = parseInline(raw)
      const node: Topic = { data: { uid: uid(), text: parsed.text }, children: [] }
      if (parsed.hyperlink) node.data.hyperlink = parsed.hyperlink
      while (headingStack.length && headingStack[headingStack.length - 1].level >= level) headingStack.pop()
      const parent = headingStack[headingStack.length - 1]?.node
      if (parent) parent.children.push(node)
      else if (!headingRoot) {
        headingRoot = node
        headingLevel = level
      } else headingRoot.children.push(node)
      headingStack.push({ level, node })
      headingCount++
      listStack.length = 0
      currentHeading = node
      lastNode = node
      i++
      continue
    }
    if (RULE.test(line)) {
      flushParagraph()
      continuation = undefined
      i++
      continue
    }
    const quote = QUOTE.exec(line)
    if (quote) {
      flushParagraph()
      continuation = undefined
      const indent = indentation(quote[1])
      const text = parseInline(quote[2]).text
      let target: Topic | undefined
      for (let k = listStack.length - 1; k >= 0; k--) {
        if (listStack[k].indent < indent) {
          target = listStack[k].node
          break
        }
      }
      if (!target) target = lastNode ?? currentHeading
      if (!target) pendingNotes.push(text)
      else target.data.note = target.data.note ? target.data.note + '\n' + text : text
      i++
      continue
    }
    const item = LIST.exec(line)
    if (item) {
      flushParagraph()
      continuation = undefined
      const indent = indentation(item[1])
      const raw = item[2].trim()
      while (listStack.length && listStack[listStack.length - 1].indent >= indent) listStack.pop()
      const parent = listStack[listStack.length - 1]?.node ?? currentHeading
      const summary = SUMMARY.exec(raw)
      if (summary && parent) {
        const text = parseInline(summary[1]).text
        parent.data.generalization = [...[parent.data.generalization ?? []].flat(), { text }]
        i++
        continue
      }
      const node = make(raw)
      if (parent) {
        parent.children.push(node)
        if (!listStack.length && parent === headingRoot && headingCount === 1) candidate = node
      } else pending.push(node)
      listStack.push({ indent, node })
      lastNode = node
      continuation = node
      i++
      continue
    }
    if (!paragraph.length) {
      paragraphIndent = indentation((/^[ \t]*/.exec(line) ?? [''])[0])
      paragraphTarget = continuation
    }
    paragraph.push(line.trim())
    i++
  }
  flushParagraph()

  const fallback = (sectionIndex === 0 ? fallbackTitle.trim() : '') || '画布 ' + (sectionIndex + 1)
  let root: Topic
  let sheetTitle: string
  const ownFormat =
    !!headingRoot &&
    headingCount === 1 &&
    headingLevel === 1 &&
    headingRoot.children.length === 1 &&
    candidate === headingRoot.children[0] &&
    !headingRoot.data.note &&
    !headingRoot.data.generalization &&
    pending.length === 0 &&
    pendingNotes.length === 0
  if (headingRoot) {
    for (const item of pending) headingRoot.children.push(item)
    if (ownFormat) {
      sheetTitle = headingRoot.data.text
      root = headingRoot.children[0]
    } else {
      root = headingRoot
      sheetTitle = headingRoot.data.text || fallback
    }
  } else if (pending.length === 1) {
    root = pending[0]
    sheetTitle = sectionIndex === 0 && fallbackTitle.trim() ? fallback : root.data.text || fallback
  } else if (pending.length > 1) {
    root = topic(fallback)
    root.children = pending
    sheetTitle = fallback
  } else {
    root = topic(sectionIndex === 0 && fallbackTitle.trim() ? fallbackTitle.trim() : '中心主题')
    sheetTitle = fallback
  }
  if (pendingNotes.length) {
    const note = pendingNotes.join('\n')
    root.data.note = root.data.note ? root.data.note + '\n' + note : note
  }
  const sheet = newSheet(sectionIndex + 1)
  sheet.title = sheetTitle || fallback
  sheet.root = root
  return sheet
}

/** Import Markdown as a fresh workbook. Always returns at least one sheet. */
export function importMarkdown(content: string, fallbackTitle?: string): Workbook {
  const source = String(content ?? '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
  const title = fallbackTitle?.trim() ?? ''
  const sections = splitSections(source).filter((lines) => lines.some((line) => line.trim()))
  if (!sections.length) {
    const sheet = newSheet(1)
    if (title) {
      sheet.title = title
      sheet.root = topic(title)
    }
    return { sheets: [sheet] }
  }
  return { sheets: sections.map((lines, index) => parseSection(lines, title, index)) }
}
