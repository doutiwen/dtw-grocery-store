// 表格数据 → pdfmake table body 格式转换工具
//
// 支持的配置（通过 config 对象传入，config.columns 为核心）：
//  - columns[].align           列对齐：'left' | 'center' | 'right'
//  - columns[].isRowHeader     首列作为行标题（加粗）
//  - columns[].rowSpan         该列该单元格纵向合并行数（数据层可直接传）
//  - columns[].colSpan         该列该单元格横向合并列数
//  - columns[].headerStyle     表头单元格额外 pdfmake style
//  - columns[].cellStyle       普通单元格额外 pdfmake style
//  - layout: 'minimal' | 'grid' | 'none' | pdfmakeLayoutObj
//  - fillColorHeader / fillColorEven / fillColorOdd  斑马纹颜色
//  - fontSizeHeader / fontSizeBody
//  - emptyRows                 空数据时填充的空行数（默认 3）
//  - margin                    整体外边距
//  - htmlTableWidth            运行时参数：HTML 表格实际宽度(px)，用于把配置里的像素列宽换算成 PDF 的 pt
//  - contentWidth              运行时参数：PDF 内容区宽度(pt)，同上
//
// 数据行可以写成以下两种格式之一：
//   { colKey1: val1, colKey2: val2, ... }                              普通对象
//   { colKey1: { value, rowSpan?, colSpan? }, colKey2: val2, ... }     带合并信息

/**
 * pdfmake layout 预设：极简表格（只有表头灰底 + 斑马纹 + 上下粗线）
 */
const LAYOUT_MINIMAL = {
  hLineWidth: (i, node) => {
    if (i === 0 || i === node.table.body.length) return 0.8
    if (i === 1) return 0.6
    return 0.3
  },
  vLineWidth: () => 0,
  hLineColor: () => '#dcdfe6',
  paddingTop: () => 3,
  paddingBottom: () => 3,
}

/**
 * pdfmake layout 预设：完整网格
 */
const LAYOUT_GRID = {
  hLineWidth: () => 0.5,
  vLineWidth: () => 0.5,
  hLineColor: () => '#dcdfe6',
  vLineColor: () => '#dcdfe6',
  paddingTop: () => 4,
  paddingBottom: () => 4,
}

/**
 * 无任何边框
 */
const LAYOUT_NONE = {
  hLineWidth: () => 0,
  vLineWidth: () => 0,
  paddingTop: () => 3,
  paddingBottom: () => 3,
}

/**
 * 将前端表格数据转换为 pdfmake 的 table content
 *
 * @param {Object} params
 * @param {Array}  params.columns       - 列配置 [{ key, label, width?, align?, isRowHeader?, headerStyle?, cellStyle? }]
 * @param {Array}  params.rows          - 数据行（见文件头部注释的两种格式）
 * @param {Object} [params.style]       - 额外 style
 * @param {Object} [params.options]     - 表格级别选项
 * @returns {Object} pdfmake table 对象
 */
export function convertToPdfTable({ columns, rows, style = {}, options = {} }) {
  if (!columns || !columns.length) {
    return { text: '（表格缺少列配置）', style: 'body', margin: [0, 8] }
  }

  const {
    layout = 'minimal',
    fillColorHeader = '#f5f7fa',
    fillColorEven = null,
    fillColorOdd = '#fafafa',
    fontSizeHeader = 10,
    fontSizeBody = 10,
    emptyRows = 3,
    margin = [0, 8, 0, 8],
  } = options

  // ====== 表头行 ======
  const headerRow = columns.map(col => ({
    text: col.label,
    bold: true,
    fillColor: fillColorHeader,
    fontSize: fontSizeHeader,
    alignment: col.align || 'center',
    margin: [4, 4, 4, 4],
    ...(col.headerStyle || {}),
  }))

  // ====== 数据行 ======
  // 空数据也保留表头，并填充 emptyRows 行空行
  const rows_or_empty =
    !rows || !rows.length
      ? Array.from({ length: emptyRows }, () => ({ __empty: true }))
      : rows

  // body：二维数组，pdfmake 里 rowSpan/colSpan 的占位位置必须是空字符串，
  // 所以先用 null 占位 → 最后统一替换成 '' 或跳过
  const bodyRows = rows_or_empty.map((row, rowIdx) => {
    const isEmptyRow = row && row.__empty
    return columns.map((col, colIdx) => {
      // 合并单元格：pdfmake 要求源 cell 写 rowSpan/colSpan，占位 cell 必须是空字符串
      // 这里我们让每行都先正常生成 cell，后续再做一次 pass 把被合并覆盖的 cell 替换成 ''
      let raw = isEmptyRow ? '' : row[col.key]
      let rowSpan = 1
      let colSpan = 1

      // 支持数据层直接传 { value, rowSpan, colSpan }
      if (raw && typeof raw === 'object' && !Array.isArray(raw) && 'value' in raw) {
        rowSpan = raw.rowSpan || 1
        colSpan = raw.colSpan || 1
        raw = raw.value
      }

      const row_header_bold = col.isRowHeader === true
      const alignment = col.align || (col.isRowHeader ? 'left' : 'left')

      const cell = {
        text: formatCell(raw),
        fontSize: fontSizeBody,
        alignment,
        margin: [4, 3, 4, 3],
        // 斑马纹：合并单元格的源 cell 用自身所在行的颜色，占位 cell 后面会被替换成 ''，所以这里统一按 rowIdx 算
        fillColor: rowIdx % 2 === 1 ? fillColorOdd : fillColorEven,
        bold: row_header_bold ? true : undefined,
        ...(col.cellStyle || {}),
      }

      // 合并属性只在大于 1 时才写进 pdfmake
      if (rowSpan > 1) cell.rowSpan = rowSpan
      if (colSpan > 1) cell.colSpan = colSpan

      return cell
    })
  })

  // ====== 处理合并单元格的占位 cell ======
  // 构建一个占位标记矩阵：mark[row][col] = true 表示这个位置被上方/左方 cell 覆盖，应写 ''
  const totalRows = bodyRows.length
  const totalCols = columns.length
  const occupied = Array.from({ length: totalRows }, () => new Array(totalCols).fill(false))

  for (let r = 0; r < totalRows; r++) {
    for (let c = 0; c < totalCols; c++) {
      const cell = bodyRows[r][c]
      const rs = cell.rowSpan || 1
      const cs = cell.colSpan || 1
      if (rs > 1 || cs > 1) {
        for (let dr = 0; dr < rs; dr++) {
          for (let dc = 0; dc < cs; dc++) {
            if (dr === 0 && dc === 0) continue // 源 cell 自己
            if (r + dr < totalRows && c + dc < totalCols) {
              occupied[r + dr][c + dc] = true
            }
          }
        }
      }
    }
  }

  const finalBodyRows = bodyRows.map((row, r) =>
    row.map((cell, c) => (occupied[r][c] ? '' : cell))
  )

  // ====== 列宽 ======
  // 配置里的数值宽度是按 HTML 预览（el-table-column 的 width，单位 px）手调的，
  // 而 pdfmake 的数值宽度单位是 pt、参照的是 PDF 内容区宽度（A4 下约 511pt）。
  // 直接透传会让固定列的相对占比被放大约 1.7 倍，把未声明宽度的 '*' 列挤到很窄，
  // 所以这里按「PDF 内容区宽度 / HTML 表格实际宽度」等比换算，保证两边列宽比例一致。
  // 参照宽度由调用方在导出时测量/传入；缺失或为 0 时保持原值，避免除零和 NaN。
  const html_table_width = Number(options.htmlTableWidth)
  const content_width = Number(options.contentWidth)
  const can_scale = html_table_width > 0 && content_width > 0

  // 表头单元格左右 margin 各 4pt，估算表头不换行所需的宽时需要算进去
  const HEADER_PADDING_PT = 8
  // 表头字号与上面 headerRow 使用的 fontSizeHeader 保持一致
  const header_font_size = Number(fontSizeHeader) || 10

  /**
   * 粗估一段文字在指定字号下的渲染宽度（pt）
   * 中文/全角字符按 1 个字号宽，ASCII 按约 0.55 个字号宽——没有字体度量时保守取大，
   * 宁可估宽一点，也不会让表头因为估窄了而换行
   * @param {string} text - 文字内容
   * @param {number} font_size - 字号（pt）
   * @returns {number} 估算宽度（pt）
   */
  const estimate_text_width = (text, font_size) => {
    let em_count = 0
    for (const char of String(text ?? '')) {
      em_count += char.charCodeAt(0) > 0xff ? 1 : 0.55
    }
    return em_count * font_size
  }

  /**
   * 换算单列宽度
   * 数值（含数字字符串）→ 按比例换算成 pt；'*' / 'auto' / '20%' 等关键字交给 pdfmake 自行解释
   * 换算后若放不下表头文字，则按表头所需宽度放宽，避免固定列被压得换行
   * @param {Object} col - 列配置
   * @returns {number|string} pdfmake widths 数组项
   */
  const resolve_width = (col) => {
    const width = col.width
    if (width === undefined || width === null || width === '') return 'auto'
    const numeric = typeof width === 'number' ? width : Number(width)
    if (!Number.isFinite(numeric)) return width
    if (!can_scale) return numeric
    // 保留两位小数，避免 pdfmake 内部浮点误差带来的列宽抖动
    const scaled = Math.round((numeric / html_table_width) * content_width * 100) / 100
    const header_width = estimate_text_width(col.label, header_font_size) + HEADER_PADDING_PT
    return Math.max(scaled, Math.round(header_width * 100) / 100)
  }

  const widths = columns.map(col => resolve_width(col))

  // ====== layout ======
  let resolvedLayout
  if (layout === 'grid') resolvedLayout = LAYOUT_GRID
  else if (layout === 'none') resolvedLayout = LAYOUT_NONE
  else if (layout === 'minimal' || !layout) resolvedLayout = LAYOUT_MINIMAL
  else if (typeof layout === 'object') resolvedLayout = layout
  else resolvedLayout = LAYOUT_MINIMAL

  return {
    table: {
      headerRows: 1,
      widths,
      body: [headerRow, ...finalBodyRows],
    },
    layout: resolvedLayout,
    margin,
    ...style,
  }
}

/**
 * 格式化单元格值
 */
function formatCell(value) {
  if (value === null || value === undefined) return ''
  if (typeof value === 'number') return value.toLocaleString()
  return String(value)
}

export default { convertToPdfTable }
