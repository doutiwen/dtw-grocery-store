<template>
  <!-- 文字元素：纯文本渲染，支持静态文字、模板插值、首行缩进、超链接 -->
  <div
    class="report-text"
    :class="[
      `text-${config.textStyle || 'body'}`,
      { 'text-has-indent': showHtmlIndent, 'report-inline': config.inline },
    ]"
    :style="htmlIndentStyle"
  >
    <template v-if="loading">
      <span class="text-loading">加载中...</span>
    </template>
    <template v-else-if="error">
      <span class="text-error">{{ error }}</span>
    </template>
    <template v-else>
      <span
        v-if="asHtml"
        v-html="displayText"
      ></span>
      <span v-else>
        <!-- 识别 URL 自动转成 <a> 标签（HTML 端可点击） -->
        <template
          v-for="(seg, idx) in segments"
          :key="idx"
        >
          <a
            v-if="seg.isLink"
            :href="seg.text"
            target="_blank"
            rel="noopener noreferrer"
            class="text-link"
          >
            {{ seg.text }}
          </a>
          <template v-else>{{ seg.text }}</template>
        </template>
      </span>
    </template>
  </div>
</template>

<script setup>
  /**
   * ReportText —— 文字内容元素
   *
   * 功能：
   *  - 静态文字：config.text 直接显示
   *  - 模板插值：config.template 中用 {{ path }} 占位，path 支持对象属性与数组下标
   *  - 自动识别 URL 渲染成 <a>（HTML 端）/ { text, link }（PDF 端）
   *  - 首行缩进：config.pdfFirstLineIndent 开启；HTML 端自动对齐
   *  - asHtml 选项：允许渲染 HTML 字符串（仅 HTML 端生效）
   *
   * PDF 导出：
   *  - toPdf() 当 text 里有 URL 时返回 run 数组，link 项会带 pdfmake 的 link 属性
   */
  import { ref, computed, onMounted } from 'vue';
  import { resolveSource } from '../utils/resolveSource.js';

  const props = defineProps({
    config: { type: Object, required: true },
  });

  // ====== 数据获取 ======
  // 统一数据源解析：config.dataSource 可以是同步对象 / 数组 / async 函数 / Promise
  // 具体形态由 config 构建时决定（引擎壳不感知数据层）
  const loading = ref(false);
  const error = ref(null);
  const fetchedData = ref(null);

  // 模板插值的根上下文：优先取数结果，其次静态 config.data
  const templateContext = computed(() => {
    if (props.config.dataSource) return fetchedData.value ?? {};
    return props.config.data ?? {};
  });

  // 最终显示的文字
  const displayText = computed(() => {
    if (typeof props.config.template === 'string') {
      return renderTemplate(props.config.template, templateContext.value);
    }
    if (props.config.dataSource) {
      if (fetchedData.value === null || fetchedData.value === undefined) return '';
      return toDisplayString(fetchedData.value);
    }
    return props.config.text ?? '';
  });

  /**
   * 模板插值：把 {{ path }} 替换成上下文中的值
   */
  function renderTemplate(tpl, ctx) {
    return tpl.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (_, rawPath) => {
      const value = resolvePath(ctx, rawPath.trim());
      return toDisplayString(value);
    });
  }

  function resolvePath(root, path) {
    if (root === null || root === undefined) return undefined;
    const keys = path
      .replace(/\[(\d+)\]/g, '.$1')
      .split('.')
      .filter((k) => k !== '');
    let current = root;
    for (const key of keys) {
      if (current === null || current === undefined) return undefined;
      current = current[key];
    }
    return current;
  }

  function toDisplayString(value) {
    if (value === null || value === undefined) return '';
    if (typeof value === 'object') return JSON.stringify(value);
    return String(value);
  }

  // 是否按 HTML 渲染（不做 URL 识别，直接 v-html）
  const asHtml = computed(() => props.config.asHtml === true);

  // ====== 首行缩进 ======
  // pdfmake 无 firstLineIndent，用 margin-left 近似（中文字符约 11pt/字，2 字符 ≈ 22pt）
  const DEFAULT_INDENT_PT = 22;
  const pdfIndentPt = computed(() => {
    const v = props.config.pdfFirstLineIndent;
    if (v === true) return DEFAULT_INDENT_PT;
    if (typeof v === 'number') return v;
    return 0;
  });
  const showHtmlIndent = computed(() => pdfIndentPt.value > 0);
  const htmlIndentStyle = computed(() =>
    showHtmlIndent.value ? { marginLeft: `${pdfIndentPt.value}px` } : {}
  );

  // ====== URL 自动分段（HTML 端 + PDF 端共用） ======
  const URL_RE = /(https?:\/\/[^\s，,。.]+(?:\.[^\s，,。.]+)+[^\s，,。.]*)/g;

  /**
   * 把 displayText 切成普通文本 + URL 片段数组
   * 例："访问 https://a.b 详情" → [{text:'访问 '},{text:'https://a.b',isLink:true},{text:' 详情'}]
   */
  const segments = computed(() => {
    const txt = displayText.value || '';
    if (!txt.trim()) return [];
    const result = [];
    let lastIdx = 0;
    for (const m of txt.matchAll(URL_RE)) {
      if (m.index > lastIdx) result.push({ text: txt.slice(lastIdx, m.index) });
      result.push({ text: m[0], isLink: true });
      lastIdx = m.index + m[0].length;
    }
    if (lastIdx < txt.length) result.push({ text: txt.slice(lastIdx) });
    return result;
  });

  // ====== 生命周期 ======
  onMounted(async () => {
    if (!props.config.dataSource) return;

    loading.value = true;
    try {
      // resolveSource 统一处理：同步对象/数组、async 函数、Promise 都能直接传
      fetchedData.value = await resolveSource(props.config.dataSource);
    } catch (err) {
      error.value = err?.message || '数据获取失败';
    } finally {
      loading.value = false;
    }
  });

  // ====== PDF 导出接口 ======
  defineExpose({
    toPdf() {
      const pdfStyle = props.config.pdfStyle || props.config.textStyle || 'body';

      // 基本 margin：用户显式给的优先，否则按缩进情况合成
      const baseMargin = props.config.pdfMargin
        ? [...props.config.pdfMargin]
        : [pdfIndentPt.value, 4, 0, 4];
      // pdfmake 里 margin 顺序是 [left, top, right, bottom]，左缩进加到 left
      if (pdfIndentPt.value > 0 && !props.config.pdfMargin) {
        baseMargin[0] = pdfIndentPt.value;
      }

      // asHtml 模式：pdfmake 不支持 v-html，降级为纯文本
      if (asHtml.value) {
        return { text: displayText.value, style: pdfStyle, margin: baseMargin };
      }

      // 纯文本输出（超链接请使用独立的 ReportLink 元素，不在 text 内自动识别）
      return { text: displayText.value, style: pdfStyle, margin: baseMargin };
    },
  });
</script>

<style lang="scss" scoped>
  .report-text {
    line-height: 1.6;
    color: #303133;
    margin: 4px 0;
    /* 保留文案中的换行（如典型案例按 sortNo 拼接的多段内容），与 PDF 端换行表现一致 */
    white-space: pre-wrap;
  }
  /* inline 模式：让 text / link 元素在 HTML 端同一行排列（用于「文字 + 链接 + 文字」场景） */
  .report-text.report-inline {
    display: inline;
    margin: 0;
  }
  /* 基础样式（PDF style 会在 PDF 端覆盖；HTML 端只有这些） */
  .text-body {
    font-size: 14px;
  }
  .text-subtitle {
    font-size: 13px;
    font-weight: 500;
    color: #606266;
  }
  .text-sectionSubtitle {
    font-size: 14px;
    font-weight: 600;
    color: #303133;
  }
  .text-subBlockTitle {
    font-size: 13px;
    font-weight: 600;
    color: #303133;
  }
  .text-caption {
    font-size: 12px;
    color: #909399;
    font-style: italic;
  }
  .text-loading {
    color: #909399;
  }
  .text-error {
    color: #f56c6c;
  }
  .text-link {
    color: #409eff;
    text-decoration: underline;
    word-break: break-all;
  }
</style>
