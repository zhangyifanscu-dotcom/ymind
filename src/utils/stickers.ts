/**
 * Original flat-vector sticker illustrations for mind map topics.
 * Every artwork is authored inline as a 96x96 SVG, wrapped in a soft rounded
 * square so it stays crisp on light and dark canvases. The SVG source is pure
 * ASCII, so `btoa` can encode it to a data URL without losing characters.
 */

export const stickerCategories = ['办公计划', '协作创意', '状态标记'] as const
export type StickerCategory = (typeof stickerCategories)[number]

export interface Sticker {
  id: string
  name: string
  category: StickerCategory
  svg: string
  dataUrl: string
  /** Intrinsic size in CSS pixels, ready for `imageSize` on a topic. */
  width: number
  height: number
}

export const STICKER_WIDTH = 72
export const STICKER_HEIGHT = 72

const INK = '#23304A'
const OUT = `stroke="${INK}" stroke-width="3.2" stroke-linejoin="round" stroke-linecap="round"`
const THIN = `stroke="${INK}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"`

function gear(cx: number, cy: number, r: number, teeth: number, fill: string, hole: string): string {
  const toothW = Math.max(6, r * 0.52).toFixed(1)
  const toothH = Math.max(7, r * 0.5).toFixed(1)
  let out = `<g transform="translate(${cx} ${cy})">`
  for (let i = 0; i < teeth; i++) {
    out += `<rect x="${-Number(toothW) / 2}" y="${-(r + Number(toothH) - 2)}" width="${toothW}" height="${Number(toothH) + 4}" rx="2" fill="${fill}" stroke="${INK}" stroke-width="2.6" transform="rotate(${(360 / teeth) * i})"/>`
  }
  out += `<circle r="${r}" fill="${fill}" stroke="${INK}" stroke-width="3.2"/>`
  out += `<circle r="${(r * 0.4).toFixed(1)}" fill="${hole}" stroke="${INK}" stroke-width="3"/>`
  out += '</g>'
  return out
}

function make(id: string, name: string, category: StickerCategory, bg: string, art: string): Sticker {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" width="96" height="96">' +
    `<rect x="3" y="3" width="90" height="90" rx="26" fill="${bg}"/>` +
    `<rect x="5.5" y="5.5" width="85" height="85" rx="24" fill="none" stroke="#ffffff" stroke-opacity="0.55" stroke-width="2"/>` +
    art +
    '</svg>'
  return {
    id,
    name,
    category,
    svg,
    dataUrl: 'data:image/svg+xml;base64,' + btoa(svg),
    width: STICKER_WIDTH,
    height: STICKER_HEIGHT
  }
}

const OFFICE: Sticker[] = [
  make(
    'rocket',
    '火箭',
    '办公计划',
    '#E6F0FF',
    [
      `<path d="M48 58c-2 8-9 11-11 19 3 6 7 6 11 1 4 5 8 5 11-1-2-8-9-11-11-19z" fill="#FFB23E" ${OUT}/>`,
      `<path d="M34 47c-8 4-12 12-12 23 6-1 11-4 15-8z" fill="#FF9F43" ${OUT}/>`,
      `<path d="M62 47c8 4 12 12 12 23-6-1-11-4-15-8z" fill="#FF9F43" ${OUT}/>`,
      `<path d="M48 14c10 9 15 22 15 37v13H33V51c0-15 5-28 15-37z" fill="#FFFFFF" ${OUT}/>`,
      `<path d="M33 55h30v6H33z" fill="#9B6BFF" ${THIN}/>`,
      `<path d="M48 14c5.5 5 9.6 11.5 12 19H36c2.4-7.5 6.5-14 12-19z" fill="#FF6B57" ${OUT}/>`,
      `<circle cx="48" cy="43" r="7.5" fill="#7CC6FF" ${OUT}/>`,
      `<circle cx="45.4" cy="40.4" r="2.1" fill="#FFFFFF"/>`,
      `<path d="M78 12l1.5 3.8 3.8 1.5-3.8 1.5-1.5 3.8-1.5-3.8-3.8-1.5 3.8-1.5z" fill="#FFD24C"/>`,
      `<path d="M17 54l1.2 3 3 1.2-3 1.2-1.2 3-1.2-3-3-1.2 3-1.2z" fill="#9B6BFF"/>`
    ].join('')
  ),
  make(
    'target',
    '靶心',
    '办公计划',
    '#FFEDE6',
    [
      `<circle cx="45" cy="52" r="32" fill="#FF6B57" ${OUT}/>`,
      `<circle cx="45" cy="52" r="23" fill="#FFFFFF" ${OUT}/>`,
      `<circle cx="45" cy="52" r="14" fill="#FF6B57" ${OUT}/>`,
      `<circle cx="45" cy="52" r="5.5" fill="#FFD24C" ${THIN}/>`,
      `<path d="M82 15L51 46" stroke="${INK}" stroke-width="4.2" stroke-linecap="round"/>`,
      `<path d="M72 25l10-10 4-4-2 12-8 8z" fill="#FFD24C" ${OUT}/>`,
      `<path d="M51 44l10 2-2 10-8-6z" fill="#4D96FF" ${THIN}/>`
    ].join('')
  ),
  make(
    'bulb',
    '灯泡',
    '办公计划',
    '#FFF5D6',
    [
      `<path d="M18 33l-6-6M78 33l6-6M48 11V4" fill="none" stroke="#FFB23E" stroke-width="3.4" stroke-linecap="round"/>`,
      `<path d="M48 16c-13 0-23 10-23 23 0 8 4 14 9 19 2 2 3 4 3 7h22c0-3 1-5 3-7 5-5 9-11 9-19 0-13-10-23-23-23z" fill="#FFD24C" ${OUT}/>`,
      `<path d="M35 36c2-7 7-11 13-12" fill="none" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round"/>`,
      `<path d="M43 49c0-6 10-6 10 0" fill="none" ${THIN}/>`,
      `<rect x="39" y="65" width="18" height="6" rx="3" fill="#C6D0E2" ${THIN}/>`,
      `<rect x="41" y="72" width="14" height="5" rx="2.5" fill="#A9B5CA" ${THIN}/>`,
      `<path d="M44 78h8l-1.6 5h-4.8z" fill="#8E9AAE" ${THIN}/>`
    ].join('')
  ),
  make(
    'calendar',
    '日历',
    '办公计划',
    '#E4F7F0',
    [
      `<rect x="20" y="24" width="56" height="54" rx="10" fill="#FFFFFF" ${OUT}/>`,
      `<path d="M20 35c0-6 4-11 10-11h36c6 0 10 5 10 11v7H20z" fill="#2EC4B6"/>`,
      `<rect x="20" y="24" width="56" height="54" rx="10" fill="none" ${OUT}/>`,
      `<path d="M20 42h56" stroke="${INK}" stroke-width="3"/>`,
      `<path d="M34 15v15M62 15v15" stroke="${INK}" stroke-width="4.6" stroke-linecap="round"/>`,
      `<g fill="#B9C6DA"><rect x="30" y="51" width="6" height="6" rx="2"/><rect x="43" y="51" width="6" height="6" rx="2"/><rect x="56" y="51" width="6" height="6" rx="2"/><rect x="69" y="51" width="6" height="6" rx="2"/><rect x="30" y="61" width="6" height="6" rx="2"/><rect x="43" y="61" width="6" height="6" rx="2"/><rect x="69" y="61" width="6" height="6" rx="2"/><rect x="30" y="71" width="6" height="6" rx="2"/><rect x="43" y="71" width="6" height="6" rx="2"/><rect x="56" y="71" width="6" height="6" rx="2"/><rect x="69" y="71" width="6" height="6" rx="2"/></g>`,
      `<rect x="55" y="60" width="15" height="14" rx="4" fill="#FF6B57"/>`,
      `<path d="M59.5 67l3.2 3.2 5.4-6.4" fill="none" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`
    ].join('')
  ),
  make(
    'trophy',
    '奖杯',
    '办公计划',
    '#FFF0D8',
    [
      `<path d="M33 22H21c0 11 4 18 13 20M63 22h12c0 11-4 18-13 20" fill="none" ${OUT}/>`,
      `<rect x="45" y="55" width="6" height="15" rx="3" fill="#FF9F43" ${THIN}/>`,
      `<path d="M32 20h32v17c0 12-7 21-16 24-9-3-16-12-16-24z" fill="#FFC53D" ${OUT}/>`,
      `<rect x="31" y="69" width="34" height="9" rx="4" fill="#FF9F43" ${OUT}/>`,
      `<path d="M48 29l3.6 7.4 8.2.9-6.1 5.7 1.7 8.1L48 47l-7.4 4.1 1.7-8.1-6.1-5.7 8.2-.9z" fill="#FFFFFF" ${THIN}/>`,
      `<path d="M35 27c1 10 4 17 9 21" fill="none" stroke="#FFFFFF" stroke-opacity="0.6" stroke-width="2.6" stroke-linecap="round"/>`
    ].join('')
  ),
  make(
    'trend',
    '趋势图',
    '办公计划',
    '#E8F2FF',
    [
      `<rect x="17" y="19" width="62" height="58" rx="11" fill="#FFFFFF" ${OUT}/>`,
      `<path d="M27 66h42" stroke="#C6D2E4" stroke-width="2.6" stroke-linecap="round"/>`,
      `<rect x="28" y="50" width="9" height="14" rx="3" fill="#7CC6FF"/>`,
      `<rect x="43" y="43" width="9" height="21" rx="3" fill="#4D96FF"/>`,
      `<rect x="58" y="36" width="9" height="28" rx="3" fill="#9B6BFF"/>`,
      `<path d="M28 43l15-10 10 5 14-15" fill="none" stroke="#FF6B57" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>`,
      `<path d="M60 22l8 1-1 8" fill="none" stroke="#FF6B57" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>`,
      `<circle cx="43" cy="33" r="2.8" fill="#FF6B57"/>`
    ].join('')
  ),
  make(
    'checklist',
    '清单',
    '办公计划',
    '#EFECFF',
    [
      `<rect x="23" y="18" width="50" height="62" rx="9" fill="#FFFFFF" ${OUT}/>`,
      `<rect x="36" y="11" width="24" height="14" rx="6" fill="#9B6BFF" ${OUT}/>`,
      `<circle cx="36" cy="42" r="6.5" fill="#43C47A" ${THIN}/>`,
      `<path d="M32.8 42l2.4 2.4 4-4.6" fill="none" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`,
      `<path d="M48 42h17M48 48h11" stroke="${INK}" stroke-width="3" stroke-linecap="round" opacity="0.7"/>`,
      `<circle cx="36" cy="58" r="6.5" fill="#43C47A" ${THIN}/>`,
      `<path d="M32.8 58l2.4 2.4 4-4.6" fill="none" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`,
      `<path d="M48 58h17M48 64h11" stroke="${INK}" stroke-width="3" stroke-linecap="round" opacity="0.7"/>`,
      `<circle cx="36" cy="71" r="6.2" fill="#FFFFFF" stroke="#B9C6DA" stroke-width="2.6"/>`,
      `<path d="M48 70h17M48 75h9" stroke="#C6D2E4" stroke-width="3" stroke-linecap="round"/>`
    ].join('')
  ),
  make(
    'alarm',
    '闹钟',
    '办公计划',
    '#FFECF2',
    [
      `<circle cx="27" cy="25" r="9.5" fill="#FF7EB6" ${OUT}/>`,
      `<circle cx="69" cy="25" r="9.5" fill="#FF7EB6" ${OUT}/>`,
      `<path d="M48 18v-6M42 13h12M28 73l-6 8M68 73l6 8" fill="none" stroke="${INK}" stroke-width="3.6" stroke-linecap="round"/>`,
      `<circle cx="48" cy="51" r="26" fill="#FFFFFF" ${OUT}/>`,
      `<circle cx="48" cy="51" r="20" fill="#FFD9E6"/>`,
      `<path d="M48 38v13l9 6" fill="none" stroke="${INK}" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>`,
      `<circle cx="48" cy="51" r="3" fill="${INK}"/>`
    ].join('')
  )
]

const COLLAB: Sticker[] = [
  make(
    'team',
    '团队',
    '协作创意',
    '#E4F4FF',
    [
      `<circle cx="26" cy="41" r="9" fill="#FFD9B3" ${OUT}/>`,
      `<circle cx="70" cy="41" r="9" fill="#FFD9B3" ${OUT}/>`,
      `<path d="M10 77c0-13 6-22 16-22s16 9 16 22z" fill="#FFB23E" ${OUT}/>`,
      `<path d="M54 77c0-13 6-22 16-22s16 9 16 22z" fill="#2EC4B6" ${OUT}/>`,
      `<path d="M26 78c0-15 9-25 22-25s22 10 22 25z" fill="#4D96FF" ${OUT}/>`,
      `<circle cx="48" cy="34" r="11.5" fill="#FFD9B3" ${OUT}/>`,
      `<path d="M37 31c2-7 6-11 11-11s9 4 11 11" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>`
    ].join('')
  ),
  make(
    'brain',
    '大脑创意',
    '协作创意',
    '#F3EBFF',
    [
      `<path d="M45 25c-4-6-13-7-18-2-7 0-13 5-13 12-6 4-7 13-1 18-1 8 6 14 14 12 4 6 13 7 18 2z" fill="#FF9ED2" ${OUT}/>`,
      `<path d="M51 25c4-6 13-7 18-2 7 0 13 5 13 12 6 4 7 13 1 18 1 8-6 14-14 12-4 6-13 7-18 2z" fill="#FF9ED2" ${OUT}/>`,
      `<path d="M30 39c4-3 8-3 11 0M26 51c4-3 9-3 13 0M32 62c4-3 8-3 11 0" fill="none" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="round"/>`,
      `<path d="M66 39c-4-3-8-3-11 0M70 51c-4-3-9-3-13 0M64 62c-4-3-8-3-11 0" fill="none" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="round"/>`,
      `<path d="M79 11l1.8 4.6 4.6 1.8-4.6 1.8-1.8 4.6-1.8-4.6-4.6-1.8 4.6-1.8z" fill="#FFD24C" ${THIN}/>`,
      `<path d="M15 17l1.2 3 3 1.2-3 1.2-1.2 3-1.2-3-3-1.2 3-1.2z" fill="#9B6BFF"/>`
    ].join('')
  ),
  make(
    'board',
    '演示板',
    '协作创意',
    '#E2F6F2',
    [
      `<path d="M48 61v10M48 71l-12 9M48 71l12 9" fill="none" ${OUT}/>`,
      `<rect x="15" y="19" width="66" height="44" rx="7" fill="#FFFFFF" ${OUT}/>`,
      `<rect x="24" y="27" width="19" height="4" rx="2" fill="#C6D2E4"/>`,
      `<rect x="23" y="41" width="9" height="14" rx="2.6" fill="#2EC4B6"/>`,
      `<rect x="36" y="33" width="9" height="22" rx="2.6" fill="#4D96FF"/>`,
      `<rect x="49" y="28" width="9" height="27" rx="2.6" fill="#9B6BFF"/>`,
      `<circle cx="69" cy="40" r="8" fill="#FFD24C" ${THIN}/>`,
      `<path d="M69 40l5.4-5.4" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/>`
    ].join('')
  ),
  make(
    'megaphone',
    '喇叭',
    '协作创意',
    '#FFF0E2',
    [
      `<path d="M23 41v14c0 3 2 5 5 5h6l28 16V20L34 36h-6c-3 0-5 2-5 5z" fill="#FF9F43" ${OUT}/>`,
      `<path d="M33 60l4 16c.6 3 3 5 6 5h4c3 0 5-3 4-6l-5-12z" fill="#4D96FF" ${OUT}/>`,
      `<ellipse cx="62" cy="47.5" rx="5" ry="27.5" fill="#FFD24C" ${OUT}/>`,
      `<path d="M74 36c4 7 4 18 0 25M81 30c7 11 7 26 0 37" fill="none" stroke="#FF6B57" stroke-width="3.4" stroke-linecap="round"/>`,
      `<path d="M30 36c11 6 22 10 32 11" fill="none" stroke="#FFFFFF" stroke-opacity="0.45" stroke-width="2.6" stroke-linecap="round"/>`
    ].join('')
  ),
  make(
    'handshake',
    '握手',
    '协作创意',
    '#FFF1D9',
    [
      `<g transform="rotate(-20 25 52)"><rect x="5" y="41" width="28" height="20" rx="10" fill="#4D96FF" ${OUT}/></g>`,
      `<g transform="rotate(20 71 52)"><rect x="63" y="41" width="28" height="20" rx="10" fill="#FF6B57" ${OUT}/></g>`,
      `<rect x="29" y="35" width="38" height="28" rx="13" fill="#FFD1A3" ${OUT}/>`,
      `<path d="M41 42v13M50 41v15M59 43v11" fill="none" ${THIN}/>`,
      `<path d="M40 34c0-5 4-8 9-7l11 4c4 2 5 6 3 9" fill="#FFE0BC" ${OUT}/>`,
      `<path d="M16 29l1.5 3.8 3.8 1.5-3.8 1.5-1.5 3.8-1.5-3.8-3.8-1.5 3.8-1.5z" fill="#FFD24C"/>`
    ].join('')
  ),
  make(
    'shield',
    '盾牌',
    '协作创意',
    '#E6F0FF',
    [
      `<path d="M48 12l27 9v22c0 18-11 30-27 38-16-8-27-20-27-38V21z" fill="#4D96FF" ${OUT}/>`,
      `<path d="M48 21l19 6v16c0 13-8 22-19 28-11-6-19-15-19-28V27z" fill="#7CC6FF"/>`,
      `<path d="M37 46l8 8 15-18" fill="none" stroke="#FFFFFF" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`,
      `<path d="M27 30l7-5" fill="none" stroke="#FFFFFF" stroke-opacity="0.6" stroke-width="3" stroke-linecap="round"/>`
    ].join('')
  ),
  make(
    'gears',
    '齿轮',
    '协作创意',
    '#EDF0F8',
    [
      gear(41, 42, 17, 8, '#4D96FF', '#EDF0F8'),
      gear(69, 68, 12, 6, '#FFB23E', '#EDF0F8'),
      `<circle cx="74" cy="22" r="4" fill="#9B6BFF"/>`
    ].join('')
  ),
  make(
    'pin',
    '定位',
    '协作创意',
    '#FFEBED',
    [
      `<ellipse cx="48" cy="83" rx="18" ry="4" fill="${INK}" opacity="0.12"/>`,
      `<path d="M48 12c-14 0-25 11-25 25 0 18 25 45 25 45s25-27 25-45c0-14-11-25-25-25z" fill="#FF6B57" ${OUT}/>`,
      `<circle cx="48" cy="37" r="10.5" fill="#FFFFFF" ${OUT}/>`,
      `<circle cx="48" cy="37" r="3.6" fill="#FF6B57"/>`,
      `<path d="M35 24c3-4 7-6 11-6" fill="none" stroke="#FFFFFF" stroke-opacity="0.6" stroke-width="3" stroke-linecap="round"/>`
    ].join('')
  )
]

const STATUS: Sticker[] = [
  make(
    'flame',
    '火焰',
    '状态标记',
    '#FFEFE2',
    [
      `<path d="M50 12c4 11 16 17 16 34 0 16-10 29-22 29S22 62 22 47c0-9 5-15 10-21 1 6 3 10 7 12 0-11 4-19 11-26z" fill="#FF7A45" ${OUT}/>`,
      `<path d="M48 40c2 7 9 11 9 19 0 7-5 12-11 12s-11-5-11-12c0-5 3-9 6-12 0 3 2 5 4 7 0-5 1-9 3-14z" fill="#FFD24C" ${THIN}/>`
    ].join('')
  ),
  make(
    'sparkle',
    '星光',
    '状态标记',
    '#FFF6D8',
    [
      `<path d="M40 15c3 14 8 19 22 22-14 3-19 8-22 22-3-14-8-19-22-22 14-3 19-8 22-22z" fill="#FFC53D" ${OUT}/>`,
      `<path d="M69 51c2 7 4 9 11 11-7 2-9 4-11 11-2-7-4-9-11-11 7-2 9-4 11-11z" fill="#FF7EB6" ${THIN}/>`,
      `<path d="M76 17l1.4 3.6 3.6 1.4-3.6 1.4-1.4 3.6-1.4-3.6-3.6-1.4 3.6-1.4z" fill="#4D96FF"/>`,
      `<circle cx="20" cy="69" r="3.4" fill="#9B6BFF"/>`
    ].join('')
  ),
  make(
    'crown',
    '皇冠',
    '状态标记',
    '#FFF2D4',
    [
      `<path d="M20 64l-6-33 19 15 15-24 15 24 19-15-6 33z" fill="#FFC53D" ${OUT}/>`,
      `<rect x="21" y="63" width="54" height="11" rx="5.5" fill="#FF9F43" ${OUT}/>`,
      `<circle cx="15" cy="30" r="5.5" fill="#FF6B57" ${THIN}/>`,
      `<circle cx="48" cy="21" r="6.5" fill="#FF6B57" ${THIN}/>`,
      `<circle cx="81" cy="30" r="5.5" fill="#FF6B57" ${THIN}/>`,
      `<circle cx="33" cy="68.5" r="2.6" fill="#4D96FF"/><circle cx="48" cy="68.5" r="3" fill="#FF6B57"/><circle cx="63" cy="68.5" r="2.6" fill="#2EC4B6"/>`
    ].join('')
  ),
  make(
    'heart',
    '爱心',
    '状态标记',
    '#FFE8EE',
    [
      `<path d="M48 78S16 58 16 37c0-11 8-19 18-19 7 0 12 4 14 9 2-5 7-9 14-9 10 0 18 8 18 19 0 21-32 41-32 41z" fill="#FF6B8B" ${OUT}/>`,
      `<path d="M28 34c1-5 4-8 8-9" fill="none" stroke="#FFFFFF" stroke-width="3.2" stroke-linecap="round"/>`,
      `<path d="M70 24l1.2 3 3 1.2-3 1.2-1.2 3-1.2-3-3-1.2 3-1.2z" fill="#FFD24C"/>`
    ].join('')
  ),
  make(
    'like',
    '点赞',
    '状态标记',
    '#E6F5FF',
    [
      `<path d="M34 40l6-16c2-6 6-10 11-9 4 1 6 5 4 10l-3 12h15c5 0 9 4 8 9l-4 15c-1 5-5 8-10 8H34z" fill="#FFD24C" ${OUT}/>`,
      `<rect x="16" y="39" width="19" height="33" rx="6" fill="#4D96FF" ${OUT}/>`,
      `<path d="M47 39v3M49 50h17M47 61h16" fill="none" ${THIN} opacity="0.55"/>`,
      `<path d="M24 46v6" fill="none" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round"/>`
    ].join('')
  ),
  make(
    'warning',
    '警示',
    '状态标记',
    '#FFF2D2',
    [
      `<path d="M48 15l33 56c3 5-1 11-7 11H22c-6 0-10-6-7-11z" fill="#FFC53D" ${OUT}/>`,
      `<path d="M48 35v20" fill="none" stroke="${INK}" stroke-width="5" stroke-linecap="round"/>`,
      `<circle cx="48" cy="66" r="3.3" fill="${INK}"/>`,
      `<path d="M32 71l4-7" fill="none" stroke="#FFFFFF" stroke-opacity="0.5" stroke-width="2.6" stroke-linecap="round"/>`
    ].join('')
  ),
  make(
    'compass',
    '指南针',
    '状态标记',
    '#E5F1FF',
    [
      `<circle cx="48" cy="15" r="4.5" fill="none" stroke="${INK}" stroke-width="3"/>`,
      `<circle cx="48" cy="50" r="33" fill="#4D96FF" ${OUT}/>`,
      `<circle cx="48" cy="50" r="25" fill="#FFFFFF" stroke="${INK}" stroke-width="2.8"/>`,
      `<path d="M48 27v4M48 69v4M25 50h4M67 50h4" fill="none" stroke="${INK}" stroke-width="2.8" stroke-linecap="round"/>`,
      `<path d="M48 31l8 19-8-4z" fill="#FF6B57" ${THIN}/>`,
      `<path d="M48 69l-8-19 8 4z" fill="#9FB4D8" ${THIN}/>`,
      `<circle cx="48" cy="50" r="3.4" fill="${INK}"/>`
    ].join('')
  ),
  make(
    'bookmark',
    '书签',
    '状态标记',
    '#F1EAFF',
    [
      `<path d="M29 15h38c3.3 0 6 2.7 6 6v59L48 65 23 80V21c0-3.3 2.7-6 6-6z" fill="#9B6BFF" ${OUT}/>`,
      `<path d="M48 30l4.2 8.6 9.4 1.3-6.8 6.6 1.6 9.4-8.4-4.4-8.4 4.4 1.6-9.4-6.8-6.6 9.4-1.3z" fill="#FFD24C" ${THIN}/>`,
      `<path d="M31 24v40" fill="none" stroke="#FFFFFF" stroke-opacity="0.5" stroke-width="3" stroke-linecap="round"/>`
    ].join('')
  )
]

export const stickers: Sticker[] = [...OFFICE, ...COLLAB, ...STATUS]

export function stickersOf(category: StickerCategory): Sticker[] {
  return stickers.filter((sticker) => sticker.category === category)
}

export function findSticker(id: string): Sticker | undefined {
  return stickers.find((sticker) => sticker.id === id)
}
