// ECharts 图表截图工具
// 创建临时离屏实例 → setOption（强制 animation:false）→ getDataURL → dispose

import * as echarts from 'echarts'

/**
 * 将 ECharts option 渲染为 JPEG base64
 * 使用离屏 canvas，不依赖页面 DOM 中已有的实例
 *
 * @param {Object} option - ECharts option
 * @param {Object} [opts]
 * @param {number} [opts.width=800]   - 画布宽度（像素）
 * @param {number} [opts.height=400]  - 画布高度（像素）
 * @param {number} [opts.pixelRatio=2]- 输出像素比（影响清晰度）
 * @returns {string} data:image/jpeg;base64,...
 */
export function captureChart(option, opts = {}) {
  const { width = 800, height = 400, pixelRatio = 2 } = opts

  // 创建离屏 canvas（visibility:hidden 让它在渲染树里但不可见，display:none 会导致 ECharts 无法布局）
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  canvas.style.cssText = 'position:fixed;left:-9999px;top:0;visibility:hidden;'
  document.body.appendChild(canvas)

  try {
    const chart = echarts.init(canvas)
    chart.setOption({ ...option, animation: false, animationDuration: 0 })
    // setOption 后 canvas 已按初始化尺寸布局，无需再 resize（resize 会触发一次多余重绘）
    // JPEG 编码比 PNG 快且体积更小，白底下 quality 0.9 视觉差异可忽略
    const imageData = chart.getDataURL({ type: 'jpeg', quality: 0.9, pixelRatio, backgroundColor: '#ffffff' })
    chart.dispose()
    return imageData
  } finally {
    if (canvas.parentNode) canvas.parentNode.removeChild(canvas)
  }
}

export default { captureChart }
