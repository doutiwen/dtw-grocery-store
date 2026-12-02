﻿<template>
  <!-- 表格元素：支持排序/筛选的 Element Plus Table -->
  <div class="report-table" :class="{ 'table-grid': isGridLayout }">
    <template v-if="loading">
      <div class="table-loading">加载中...</div>
    </template>
    <template v-else-if="error">
      <div class="table-error">{{ error }}</div>
    </template>
    <template v-else>
      <el-table
        ref="tableRef"
        :data="filteredSortedData"
        :border="isGridLayout"
        stripe
        :default-sort="defaultSort"
        :span-method="mergedSpanMethod"
        @sort-change="handleSortChange"
        style="width: 100%"
      >
        <el-table-column
          v-for="col in config.columns"
          :key="col.key"
          :prop="col.key"
          :label="col.label"
          :width="col.width"
          :min-width="col.minWidth || 120"
          :sortable="col.sortable ? 'custom' : false"
          :align="col.align || (col.isRowHeader ? 'left' : 'left')"
        >
          <template #default="{ row, column }">
            <!-- Element Plus 的 span-method 返回 [0,0] 时会跳过占位 cell，
                 所以 template 里永远只会被"源 cell"调用，直接渲染 value 即可 -->
            <span v-if="col.formatter">{{ col.formatter(row, column) }}</span>
            <template v-else>
              <span v-if="isMergedCellValue(row[column.property])">
                {{ row[column.property].value }}
              </span>
              <span v-else>{{ row[column.property] }}</span>
            </template>
          </template>
        </el-table-column>
      </el-table>
    </template>
  </div>
</template>

<script setup>
/**
 * ReportTable —— 表格内容元素
 *
 * 功能：
 *  - 数据源取数（通过 inject('reportFetcher')）
 *  - Element Plus Table 渲染，支持排序（sortable: true）
 *  - 支持合并单元格（数据传 { value, rowSpan, colSpan }；HTML 端用 span-method 渲染）
 *  - toPdf() 输出 **当前排序/筛选后** 的数据到 pdfmake table
 *
 * 配置项扩展：
 *  - columns[].align         列对齐 'left' | 'center' | 'right'
 *  - columns[].isRowHeader   首列作为行标题（加粗）
 *  - columns[].width         列宽（单位 px，与 el-table-column 一致；导出时按表格实际宽度等比换算成 PDF 的 pt）
 *  - layout                  'minimal' | 'grid' | 'none'
 *  - emptyRows               空数据时填充的空行数（默认 3）
 *  - fontSizeHeader / fontSizeBody
 *  - margin                  pdfmake 外边距
 */
import { ref, computed, onMounted, watch } from 'vue'
import { convertToPdfTable } from '../utils/tableConverter.js'
import { resolveSource } from '../utils/resolveSource.js'

const props = defineProps({
  config: { type: Object, required: true },
})

// ====== 表格实例 ======
// 导出 PDF 时需要读取表格的实际渲染宽度，作为列宽换算的参照
const tableRef = ref(null)

// ====== 数据获取 ======
// 统一数据源解析：config.dataSource 可以是同步对象 / 数组 / async 函数 / Promise
// 具体形态由 config 构建时决定（引擎壳不感知数据层）
const loading = ref(false)
const error = ref(null)
const rawData = ref([])

// ====== 排序状态 ======
const sortProp = ref(null)
const sortOrder = ref(null)

const defaultSort = computed(() => {
  const col = props.config.columns?.find(c => c.defaultSort)
  if (col) return { prop: col.key, order: col.defaultSort === 'desc' ? 'descending' : 'ascending' }
  // 没有默认排序时返回 undefined：传 null 会让 Element Plus 的 defaultSort 解构报错
  return undefined
})

const handleSortChange = ({ prop, order }) => {
  sortProp.value = prop
  sortOrder.value = order
}

// ====== 辅助：判断某值是否是合并 cell 对象 { value, rowSpan?, colSpan? } ======
function isMergedCellValue(v) {
  return v && typeof v === 'object' && !Array.isArray(v) && 'value' in v
}

// 预计算 HTML 端的 span-method 返回值
const mergeMatrix = computed(() => {
  const rows = filteredSortedData.value
  const cols = props.config.columns || []
  const rowCount = rows.length
  const colCount = cols.length
  // covered[rowIdx][colIdx] = true 表示这个位置被上方/左方 cell 覆盖
  const covered = Array.from({ length: rowCount }, () => new Array(colCount).fill(false))
  for (let r = 0; r < rowCount; r++) {
    for (let c = 0; c < colCount; c++) {
      const cell = rows[r]?.[cols[c].key]
      if (!isMergedCellValue(cell)) continue
      const rs = cell.rowSpan || 1
      const cs = cell.colSpan || 1
      for (let dr = 0; dr < rs; dr++) {
        for (let dc = 0; dc < cs; dc++) {
          if (dr === 0 && dc === 0) continue
          if (r + dr < rowCount && c + dc < colCount) covered[r + dr][c + dc] = true
        }
      }
    }
  }
  return { rows, cols, covered }
})

// HTML 端 span-method：被合并覆盖的 cell 返回 [0, 0] 让 Element Plus 跳过渲染
function mergedSpanMethod({ row, column, rowIndex, columnIndex } = {}) {
  if (!row || !column) return [1, 1]
  const key = column.property
  if (!key) return [1, 1]
  const cell = row[key]
  if (isMergedCellValue(cell)) {
    return [cell.rowSpan || 1, cell.colSpan || 1]
  }
  // 被覆盖位置
  const covered = mergeMatrix.value.covered
  if (covered[rowIndex] && covered[rowIndex][columnIndex]) return [0, 0]
  // 默认
  return [1, 1]
}

// 用于 template 里直接判断覆盖
function isCellCovered(row, prop) {
  if (!row || !prop) return false
  const { covered, rows, cols } = mergeMatrix.value
  if (!rows.length || !cols.length) return false
  const rowIdx = rows.indexOf(row)
  const colIdx = cols.findIndex(c => c.key === prop)
  if (rowIdx < 0 || colIdx < 0) return false
  return !!(covered[rowIdx] && covered[rowIdx][colIdx])
}

// 是否用 grid layout（HTML 端决定 :border 是否打开）
const isGridLayout = computed(() => props.config.layout === 'grid')

// ====== 当前排序后的数据（HTML 和 PDF 都用这个） ======
const filteredSortedData = computed(() => {
  let result = [...rawData.value]

  // 排序（合并 cell 对象用 value 字段参与排序）
  if (sortProp.value && sortOrder.value) {
    result.sort((a, b) => {
      const av = unwrapValue(a[sortProp.value])
      const bv = unwrapValue(b[sortProp.value])
      let cmp = 0
      if (typeof av === 'number' && typeof bv === 'number') {
        cmp = av - bv
      } else {
        cmp = String(av).localeCompare(String(bv))
      }
      return sortOrder.value === 'descending' ? -cmp : cmp
    })
  }

  return result
})

function unwrapValue(cell) {
  if (cell && typeof cell === 'object' && !Array.isArray(cell) && 'value' in cell) {
    return cell.value
  }
  return cell
}

// ====== 生命周期 ======
onMounted(async () => {
  // 优先使用 dataSource 配置（resolveSource 统一解析：同步对象/数组、async 函数、Promise 都能处理）
  // 没有 dataSource 时兜底用 config.data 静态数据
  const source = props.config.dataSource ?? props.config.data
  if (source === undefined || source === null) return

  loading.value = true
  try {
    const data = await resolveSource(source)
    rawData.value = Array.isArray(data) ? data : (data?.list || data?.rows || [])
  } catch (err) {
    error.value = err?.message || '数据获取失败'
  } finally {
    loading.value = false
  }
})

// ====== PDF 导出接口 ======

// 导出时表格不可见 / 尚未挂载会测到 0，回退到正文列默认宽度
// （.report-body 的 max-width 900px 减去左右各 16px padding）
const FALLBACK_TABLE_WIDTH_PX = 868

/**
 * 测量 HTML 表格的实际渲染宽度（px）
 * 作为 PDF 列宽换算的参照，保证「HTML 里多宽，PDF 里占比就多宽」
 * @returns {number} 表格宽度（px），测量失败时返回默认宽度
 */
function measureTableWidth() {
  const width = tableRef.value?.$el?.clientWidth || 0
  return width > 0 ? width : FALLBACK_TABLE_WIDTH_PX
}

defineExpose({
  toPdf(ctx = {}) {
    return convertToPdfTable({
      columns: props.config.columns,
      rows: filteredSortedData.value,
      options: {
        layout: props.config.layout || 'minimal',
        emptyRows: props.config.emptyRows ?? 3,
        fontSizeHeader: props.config.fontSizeHeader || 10,
        fontSizeBody: props.config.fontSizeBody || 10,
        margin: props.config.margin || [0, 8, 0, 8],
        fillColorHeader: props.config.fillColorHeader || '#f5f7fa',
        fillColorEven: props.config.fillColorEven ?? null,
        fillColorOdd: props.config.fillColorOdd || '#fafafa',
        // 列宽换算参照：HTML 表格实测宽度(px) 与 PDF 内容区宽度(pt)
        htmlTableWidth: measureTableWidth(),
        contentWidth: ctx.contentWidth,
      },
    })
  },
})
</script>

<style scoped>
.report-table {
  margin: 8px 0;
}
/* grid 表格让 border 真正显示出来 */
.table-grid :deep(.el-table) {
  --el-table-border-color: #dcdfe6;
}
.table-loading, .table-error {
  padding: 16px;
  text-align: center;
  color: #909399;
}
.table-error { color: #f56c6c; }
</style>
