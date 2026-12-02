/**
 * PDF 清晰度相关工具
 *
 * 统一提供：
 *  - 页面几何信息（页面尺寸 / 内容区宽高，单位 pt）
 *  - 目标 DPI 的解析（元素配置 > 报告级配置 > 元素类型默认值）
 *  - pt / DPI → 像素、栅格倍数的换算
 *
 * 设计原则：
 *  - 引擎只负责把 ctx（页面几何 + 报告级默认 DPI）传给元素
 *  - 具体用多大倍数、走矢量还是栅格，由各内容元素自行决定
 */

// 常用页面尺寸（单位 pt），pdfmake 默认 A4
const PAGE_SIZE_PRESETS = {
  A4: [595.28, 841.89],
  A5: [419.53, 595.28],
  LETTER: [612, 792],
  LEGAL: [612, 1008],
}

// 与 pdfExporter 中的默认页边距保持一致 [左, 上, 右, 下]
const DEFAULT_MARGINS = [40, 60, 40, 60]

// 默认目标 DPI：不是矢量元素时的兜底值
export const DEFAULT_DPI = 200

/**
 * 归一化 pageSize：支持 'A4' / 'A4 landscape' / [w, h] / { width, height }
 */
function normalize_page_size(page_size) {
  if (Array.isArray(page_size) && page_size.length === 2) {
    return [Number(page_size[0]) || 595.28, Number(page_size[1]) || 841.89]
  }
  if (page_size && typeof page_size === 'object') {
    return [Number(page_size.width) || 595.28, Number(page_size.height) || 841.89]
  }
  if (typeof page_size === 'string') {
    const parts = page_size.toUpperCase().split(/\s+/)
    const preset = PAGE_SIZE_PRESETS[parts[0]]
    if (preset) {
      // 横向：交换宽高
      return parts.includes('LANDSCAPE') ? [preset[1], preset[0]] : preset
    }
  }
  return PAGE_SIZE_PRESETS.A4
}

/**
 * 归一化 pageMargins：支持数字 / [上下, 左右] / [左, 上, 右, 下]
 */
function normalize_margins(margins) {
  if (typeof margins === 'number') return [margins, margins, margins, margins]
  if (Array.isArray(margins)) {
    if (margins.length === 4) return margins.map((v) => Number(v) || 0)
    if (margins.length === 2) {
      const [vertical, horizontal] = margins.map((v) => Number(v) || 0)
      return [horizontal, vertical, horizontal, vertical]
    }
  }
  return DEFAULT_MARGINS
}

/**
 * 解析页面几何信息
 * @param {Object} pdfmake_config 报告顶层 pdfmakeConfig
 * @returns {{ pageWidth, pageHeight, contentWidth, contentHeight }} 单位均为 pt
 */
export function resolvePageMetrics(pdfmake_config = {}) {
  const [page_width, page_height] = normalize_page_size(pdfmake_config.pageSize)
  const [left, top, right, bottom] = normalize_margins(pdfmake_config.pageMargins)
  return {
    pageWidth: page_width,
    pageHeight: page_height,
    contentWidth: page_width - left - right,
    contentHeight: page_height - top - bottom,
  }
}

/**
 * 解析元素最终使用的目标 DPI
 * 优先级：元素配置 pdfDpi > 报告级 ctx.defaultDpi > 元素类型默认值
 *
 * @param {Object} element_config 元素配置
 * @param {Object} ctx            引擎传入的渲染上下文
 * @param {number} type_default   元素类型自身的默认 DPI
 */
export function resolveTargetDpi(element_config, ctx, type_default = DEFAULT_DPI) {
  const own = Number(element_config?.pdfDpi)
  if (own > 0) return own
  const report = Number(ctx?.defaultDpi)
  if (report > 0) return report
  return type_default
}

/**
 * 按「放置宽度 + 目标 DPI」计算需要的像素数
 * 公式：像素 = 宽度(pt) / 72 × DPI
 */
export function pixelsForWidth(width_pt, dpi) {
  const width = Number(width_pt) > 0 ? Number(width_pt) : 0
  const target = Number(dpi) > 0 ? Number(dpi) : DEFAULT_DPI
  return Math.max(1, Math.round((width / 72) * target))
}

/**
 * 计算栅格化倍数（用于 SVG → canvas 这类按源尺寸缩放的元素）
 * @param {Object} opts
 * @param {number} opts.width_pt      PDF 中的放置宽度（pt）
 * @param {number} opts.dpi           目标 DPI
 * @param {number} opts.source_width  源元素宽度（如 SVG viewBox 宽度）
 */
export function rasterScaleFor({ width_pt, dpi, source_width }) {
  const source = Number(source_width) > 0 ? Number(source_width) : 0
  if (!source) return 2
  const needed = pixelsForWidth(width_pt, dpi)
  // 至少 1 倍，避免小于原尺寸时丢清晰度
  return Math.max(1, needed / source)
}

export default {
  DEFAULT_DPI,
  resolvePageMetrics,
  resolveTargetDpi,
  pixelsForWidth,
  rasterScaleFor,
}
