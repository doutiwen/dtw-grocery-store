<template>
  <!-- 图表元素：ECharts 渲染 + 导出时截图 -->
  <div class="report-chart">
    <!-- 图表标题 -->
    <div v-if="config.title" class="chart-title">{{ config.title }}</div>
    <!-- 图表容器始终保留在 DOM 中，避免取数时被卸载导致 ECharts 实例指向已移除节点 -->
    <div class="chart-wrapper">
      <div
        ref="chartRef"
        class="chart-container"
        :style="{ height: containerHeight }"
      ></div>
      <!-- 加载/错误状态用遮罩层，不破坏图表容器 -->
      <div v-if="loading || error" class="chart-mask">
        <span :class="error ? 'chart-error' : 'chart-loading'">{{ error || '加载中...' }}</span>
      </div>
    </div>
  </div>
</template>

<script setup>
/**
 * ReportChart —— ECharts 图表内容元素
 *
 * 功能：
 *  - 数据源取数（通过 inject('reportFetcher')）
 *  - 根据 config.echartsOption 模板 + 数据，构建最终 option
 *  - ECharts 实例渲染，自带交互（tooltip、dataZoom 等）
 *
 * PDF 导出：
 *  - toPdf() 用离屏 canvas + 无动画临时实例截图
 *  - 返回 { image: base64, width }
 *
 * 配置扩展：
 *  - height           HTML 端容器高度（px），默认 320
 *  - pdfHeight        PDF 端显式高度（pt），不传则 pdfmake 按 aspect ratio 自动推导
 *  - pdfWidth / pdfImageWidth
 */
import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import * as echarts from 'echarts'
import { captureChart } from '../utils/chartCapture.js'
import { resolveTargetDpi, pixelsForWidth } from '../utils/pdfQuality.js'
import { resolveSource } from '../utils/resolveSource.js'

const props = defineProps({
  config: { type: Object, required: true },
})

// ====== 容器高度 ======
const containerHeight = computed(() => {
  const h = props.config.height
  if (typeof h === 'number') return `${h}px`
  if (typeof h === 'string') return h
  return '320px'
})

// ====== DOM 引用 ======
const chartRef = ref(null)
let chartInstance = null

// ====== 数据获取 ======
// 统一数据源解析：config.dataSource 可以是同步对象 / 数组 / async 函数 / Promise
// 具体形态由 config 构建时决定（引擎壳不感知数据层）
const loading = ref(false)
const error = ref(null)
const fetchedData = ref(null)

// ====== 构建最终的 ECharts option ======
const finalOption = computed(() => {
  const baseOption = props.config.echartsOption || {}

  if (props.config.dataSource && fetchedData.value !== null) {
    // 有动态数据：用 config.optionBuilder 或简单的 series 数据注入
    if (typeof props.config.optionBuilder === 'function') {
      return props.config.optionBuilder(fetchedData.value, baseOption)
    }
    return injectDataIntoOption(baseOption, fetchedData.value)
  }

  return baseOption
})

/**
 * 默认的数据注入逻辑：把 fetchedData 塞进 series
 * 支持三种格式：
 *  1. 纯数组 [10,20,30]                       → 替换第一个 series.data
 *  2. { xAxis: [...], yAxis: [...], series: [数组...] }  → xAxis/yAxis 合并；series 优先按 name 匹配，其次按索引
 *  3. { [seriesName]: [10,20,30], xAxis: [...] }  → series 按 name 直接匹配
 */
function injectDataIntoOption(option, data) {
  const merged = JSON.parse(JSON.stringify(option))

  if (Array.isArray(data)) {
    // 纯数组 → 只替换第一组 series.data
    if (merged.series?.[0]) {
      merged.series[0].data = data
    }
    return merged
  }

  if (!data || typeof data !== 'object') return merged

  // xAxis 合并
  if (data.xAxis && merged.xAxis) {
    if (Array.isArray(merged.xAxis)) {
      merged.xAxis[0].data = data.xAxis
    } else {
      merged.xAxis.data = data.xAxis
    }
  }
  // yAxis 合并
  if (data.yAxis && merged.yAxis) {
    if (Array.isArray(merged.yAxis)) {
      merged.yAxis.forEach((ya, i) => {
        if (Array.isArray(data.yAxis) && data.yAxis[i] !== undefined) {
          ya.data = data.yAxis[i]
        }
      })
    } else if (Array.isArray(data.yAxis)) {
      merged.yAxis.data = data.yAxis[0]
    }
  }

  // series 合并 —— 优先按 series[i].name 匹配 data 的 key
  // 例：echartsOption.series=[{ name:'车辆总数', data:[] },{ name:'里程总数', data:[] }]
  //     fetcher 返回 { xAxis:[], series:[[...],[...]] } 或 { xAxis:[], '车辆总数':[...], '里程总数':[...] }
  if (merged.series && merged.series.length) {
    // 数据里如果有 series 数组 → 按 name 优先，其次按索引
    if (Array.isArray(data.series)) {
      merged.series.forEach((target, i) => {
        // 先找 name 匹配的
        const namedMatch = data.series.find((s) =>
          s && typeof s === 'object' && s.__seriesName && s.__seriesName === target.name
        )
        if (namedMatch) {
          target.data = namedMatch
        } else if (data.series[i] !== undefined) {
          target.data = data.series[i]
        }
      })
    } else {
      // 数据里没有 series 数组，尝试按 key（=series name）匹配
      merged.series.forEach((target) => {
        if (target.name && data[target.name] !== undefined) {
          target.data = data[target.name]
        }
      })
    }
  }

  return merged
}

// ====== 渲染 ECharts ======
function renderChart() {
  if (!chartRef.value) return

  if (chartInstance && chartInstance.getDom() !== chartRef.value) {
    chartInstance.dispose()
    chartInstance = null
  }

  if (!chartInstance) {
    chartInstance = echarts.init(chartRef.value)
  }
  chartInstance.setOption(finalOption.value, true)
}

// ====== 生命周期 ======
onMounted(async () => {
  await nextTick()
  renderChart()

  if (props.config.dataSource) {
    loading.value = true
    try {
      // resolveSource 统一处理：同步对象/数组、async 函数、Promise 都能直接传
      fetchedData.value = await resolveSource(props.config.dataSource)
      await nextTick()
      renderChart()
    } catch (err) {
      error.value = err?.message || '数据获取失败'
    } finally {
      loading.value = false
    }
  }
})

// finalOption 是 computed，依赖变化时会返回新对象，浅监听即可；
// 避免 deep 每次遍历大体积 option 造成额外开销
watch(finalOption, () => {
  if (chartInstance) renderChart()
})

window.addEventListener('resize', () => chartInstance?.resize())

onBeforeUnmount(() => {
  chartInstance?.dispose()
  chartInstance = null
  window.removeEventListener('resize', () => chartInstance?.resize())
})

// ====== PDF 导出接口 ======
defineExpose({
  /**
   * 图表清晰度策略：固定走栅格（矢量转换对中文标签/渐变不友好），默认 300 DPI
   *
   * @param {Object} ctx 引擎传入的渲染上下文
   */
  toPdf(ctx) {
    try {
      const dpi = resolveTargetDpi(props.config, ctx, 300)
      const width_pt =
        Number(props.config.pdfWidth) ||
        Number(props.config.pdfImageWidth) ||
        ctx?.contentWidth ||
        500

      const target_px = pixelsForWidth(width_pt, dpi)

      let imageData = null
      if (chartInstance) {
        // 截图前停掉未结束的动画，避免捕获到动画中间帧
        chartInstance.getZr()?.animation?.stop?.()
        const css_width = chartInstance.getWidth() || 0
        const pixel_ratio = css_width > 0 ? Math.max(1, target_px / css_width) : 2
        // 改用 JPEG：编码比 PNG 快、体积更小，pdfmake 侧 base64 解码也更省时；
        // 图表底色为白色，quality 0.9 下文字与线条的视觉差异可忽略
        imageData = chartInstance.getDataURL({
          type: 'jpeg',
          quality: 0.9,
          pixelRatio: pixel_ratio,
          backgroundColor: '#ffffff',
        })
      }

      if (!imageData || imageData.length < 100) {
        const base_width = (chartInstance && chartInstance.getWidth()) || 400
        const base_height =
          (chartInstance && chartInstance.getHeight()) || Math.round(base_width * 0.5)
        imageData = captureChart(finalOption.value, {
          width: base_width,
          height: base_height,
          pixelRatio: Math.max(1, target_px / base_width),
        })
      }

      const result = {
        image: imageData,
        width: width_pt,
        margin: props.config.pdfMargin || [0, 12, 0, 12],
      }
      // 显式 pdfHeight：pdfmake 按 pt 推算高度；不传则 pdfmake 按 image 实际像素比例自动推
      if (props.config.pdfHeight) {
        result.height = props.config.pdfHeight
      }
      return result
    } catch (err) {
      console.error('[ReportChart.toPdf] 截图失败:', err)
      return { text: '[图表导出失败: ' + err.message + ']', color: 'red' }
    }
  },
})
</script>

<style scoped>
.report-chart {
  margin: 12px 0;
}
.chart-title {
  font-size: 14px;
  font-weight: 500;
  color: #303133;
  margin-bottom: 8px;
}
.chart-wrapper {
  position: relative;
}
.chart-container {
  width: 100%;
  height: 320px;
}
.chart-mask {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(255, 255, 255, 0.85);
}
.chart-loading, .chart-error {
  padding: 32px;
  text-align: center;
  color: #909399;
}
.chart-error { color: #f56c6c; }
</style>
