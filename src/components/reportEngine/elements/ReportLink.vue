<template>
  <!-- 超链接元素：HTML 端只显示链接文字（点击新窗口打开），PDF 端文字后附括号包裹的地址 -->
  <div
    class="report-link"
    :class="[`text-${config.textStyle || 'body'}`, { 'report-inline': config.inline }]"
  >
    <a
      :href="config.url"
      target="_blank"
      rel="noopener noreferrer"
      class="link-text"
    >{{ displayText }}</a>
  </div>
</template>

<script setup>
/**
 * ReportLink —— 超链接内容元素
 *
 * 功能：
 *  - HTML：渲染为 <a target="_blank">，只显示 config.text，不显示 URL
 *  - PDF：文字本身可点击（link 属性），并在文字后追加「（URL）」方便纸面上看到地址
 *
 * 配置项：
 *  - text: 显示文字
 *  - url: 链接地址
 *  - textStyle: 文字样式名（对齐 pdfmake styles）
 *  - pdfMargin: PDF 外边距
 */
import { computed } from 'vue'

const props = defineProps({
  config: { type: Object, required: true },
})

// 显示文字（允许通过 template 做动态插值，但 link 一般是静态文字）
const displayText = computed(() => props.config.text ?? props.config.url ?? '')

// ====== PDF 导出接口 ======
defineExpose({
  toPdf() {
    const text = displayText.value
    const url = props.config.url
    // run 数组：文字部分带 link（可点击），括号里的地址用浅灰色以便区分
    const run = [
      { text, link: url, decoration: 'underline' },
      { text: `（${url}）`, color: '#909399' },
    ]
    return {
      text: run,
      style: props.config.pdfStyle || props.config.textStyle || 'body',
      margin: props.config.pdfMargin || [0, 4, 0, 4],
    }
  },
})
</script>

<style scoped>
.report-link {
  line-height: 1.6;
  color: #303133;
  margin: 4px 0;
}
.report-link.report-inline {
  display: inline;
  margin: 0;
}
.text-body { font-size: 14px; }
.text-subtitle { font-size: 13px; font-weight: 500; color: #606266; }
.text-caption { font-size: 12px; color: #909399; font-style: italic; }
.text-sectionSubtitle { font-size: 15px; font-weight: 600; color: #303133; }
.text-subBlockTitle { font-size: 14px; font-weight: 600; color: #303133; }

.link-text {
  color: #409eff;
  text-decoration: underline;
  cursor: pointer;
}
.link-text:hover {
  color: #337ecc;
}
</style>
