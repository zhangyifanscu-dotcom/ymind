import { describe, expect, it } from 'vitest'
import { stickerCategories, stickers, stickersOf } from '../src/utils/stickers'

const NAMES = {
  办公计划: ['火箭', '靶心', '灯泡', '日历', '奖杯', '趋势图', '清单', '闹钟'],
  协作创意: ['团队', '大脑创意', '演示板', '喇叭', '握手', '盾牌', '齿轮', '定位'],
  状态标记: ['火焰', '星光', '皇冠', '爱心', '点赞', '警示', '指南针', '书签']
}

const decodeSvg = (dataUrl: string) => Buffer.from(dataUrl.split(',')[1], 'base64').toString('utf8')

describe('sticker library', () => {
  it('ships 24 unique stickers across exactly three categories', () => {
    expect(stickers).toHaveLength(24)
    expect(stickerCategories).toEqual(['办公计划', '协作创意', '状态标记'])
    expect(new Set(stickers.map((sticker) => sticker.id)).size).toBe(24)
    for (const category of stickerCategories) expect(stickersOf(category)).toHaveLength(8)
    for (const sticker of stickers) expect(stickerCategories).toContain(sticker.category)
  })

  it('covers every requested sticker name in its category', () => {
    for (const category of stickerCategories) {
      expect(stickersOf(category).map((sticker) => sticker.name)).toEqual(NAMES[category])
    }
  })

  it('provides valid base64 SVG data URLs, never inline or executable SVG', () => {
    for (const sticker of stickers) {
      expect(sticker.dataUrl, sticker.id).toMatch(/^data:image\/svg\+xml;base64,[A-Za-z0-9+/]+=*$/)
      const svg = decodeSvg(sticker.dataUrl)
      expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"')).toBe(true)
      expect(svg.endsWith('</svg>')).toBe(true)
      expect(svg).toBe(sticker.svg)
      // Non-ASCII text would break btoa; the artwork itself must stay ASCII.
      expect(/^[\x00-\x7f]*$/.test(svg)).toBe(true)
      expect(svg).not.toMatch(/<script|<foreignObject|\son[a-z]+\s*=|javascript:/i)
      expect(svg).not.toMatch(/href=|url\(/)
      // Each illustration carries real colour and geometry, not just the backdrop.
      expect(svg.match(/<(path|circle|rect|ellipse)\b/g)!.length).toBeGreaterThan(3)
      expect(svg).toMatch(/fill="#[0-9A-F]{6}"/i)
      expect(svg).toContain('stroke="#23304A"')
    }
  })

  it('exposes a square intrinsic size suitable for imageSize', () => {
    for (const sticker of stickers) {
      expect(sticker.width).toBeGreaterThan(0)
      expect(sticker.height).toBeGreaterThan(0)
      expect(sticker.width).toBe(sticker.height)
    }
  })
})
