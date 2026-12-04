// 内容元素组件注册中心
// key 为配置中的 type 枚举值，value 为对应的 Vue 组件
// 使用 Eager import（同步），因为元素类型有限且在引擎中核心使用

import ReportText from './elements/ReportText.vue'
import ReportTable from './elements/ReportTable.vue'
import ReportChart from './elements/ReportChart.vue'
import ReportLink from './elements/ReportLink.vue'
// ReportMap 是目录形式（index.vue + provinces_data.js），注意导入路径
import ReportMap from './elements/ReportMap/index.vue'

export const ELEMENT_REGISTRY = {
  text: ReportText,
  table: ReportTable,
  chart: ReportChart,
  link: ReportLink,
  map: ReportMap,
}

/**
 * 根据 type 枚举值获取对应的 Vue 组件
 * @param {string} type - 元素类型枚举值
 * @returns {Component} Vue 组件（同步）
 */
export function resolveElementType(type) {
  const component = ELEMENT_REGISTRY[type]
  if (!component) {
    throw new Error(
      `[ReportEngine] 未知元素类型: "${type}"，支持的类型: ${Object.keys(ELEMENT_REGISTRY).join(', ')}`
    )
  }
  return component
}

export const ELEMENT_TYPES = Object.keys(ELEMENT_REGISTRY)

export default { resolveElementType, ELEMENT_REGISTRY, ELEMENT_TYPES }
