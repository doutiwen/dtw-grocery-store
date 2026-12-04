<template>
  <!-- ReportEngine 说明页：缺少中文字体资源，无法直接引入渲染 -->
  <div class="demo_page">
    <el-alert
      type="warning"
      :closable="false"
      show-icon
      title="ReportEngine 的字体注册模块通过 ?url 静态引入 @/assets/fonts/report-cn.ttf（pdfmake 中文字体子集），当前项目没有该文件，构建期无法解析，因此本页不直接渲染引擎。补齐字体文件后即可按下方示例接入；echarts、pdfmake 依赖已安装。"
    />

    <el-card shadow="never">
      <template #header>
        <span class="card_title">模块结构</span>
      </template>
      <ul class="bullet_list">
        <li>index.vue：引擎壳，按「章节 → 元素」渲染、收集元素 ref、触发 PDF 导出，并生成左侧目录锚点。</li>
        <li>elements/：ReportText（文字/模板插值）、ReportTable（表格）、ReportChart（ECharts 图表）、ReportLink（超链接）、ReportMap（中国地图）。</li>
        <li>utils/：resolveSource（统一数据源解析）、dataFetcher（缓存 + 并发去重）、chartCapture / tableConverter / pdfQuality（导出辅助）。</li>
        <li>pdfExporter.js：遍历元素调用 toPdf()，组装 pdfmake docDefinition 并下载。</li>
        <li>configs/fonts.js：加载并注册中文字体，预览挂载后自动预热。</li>
      </ul>
    </el-card>

    <el-card shadow="never">
      <template #header>
        <span class="card_title">用法</span>
      </template>
      <pre class="demo_code">{{ usage }}</pre>
    </el-card>

    <el-card shadow="never">
      <template #header>
        <span class="card_title">配置示例</span>
      </template>
      <pre class="demo_code">{{ configSample }}</pre>
    </el-card>

    <el-card shadow="never">
      <template #header>
        <span class="card_title">元素类型与主要配置</span>
      </template>
      <el-table
        :data="elementList"
        border
        size="small"
      >
        <el-table-column
          prop="type"
          label="type"
          width="90"
        />
        <el-table-column
          prop="desc"
          label="说明"
          width="220"
        />
        <el-table-column
          prop="config"
          label="主要配置项"
          min-width="320"
        />
      </el-table>
    </el-card>

    <el-card shadow="never">
      <template #header>
        <span class="card_title">数据源与导出说明</span>
      </template>
      <ul class="bullet_list">
        <li>
          元素的 dataSource 支持：同步对象 / 数组、同步函数、async 函数、Promise，由 resolveSource 统一解析，
          loading 与错误提示由元素自身处理。
        </li>
        <li>
          需要缓存或并发去重时，可用 utils/dataFetcher.js 的 createCachedFetcher 包一层原始取数方法，
          支持 TTL、clearCache、invalidate。
        </li>
        <li>
          导出前会自动注册中文字体（幂等），并给每个元素传 pdf_ctx（页面宽高、内容区尺寸、目标 DPI），
          图表默认按 300 DPI 截图。
        </li>
        <li>
          章节默认每章另起一页（chapterPageBreak 默认为 'before'），可用 section.pdfmakeConfig.pageBreak 覆盖；
          封面只在 PDF 中出现，HTML 端仅挂载用于取 ref。
        </li>
      </ul>
    </el-card>
  </div>
</template>

<script setup>
  // 仅为文档展示，未真正引入引擎（字体缺失见页面顶部说明）
  const elementList = [
    { type: 'text', desc: '文字段落，支持模板插值与 URL 识别', config: 'text / template + data / dataSource、textStyle、asHtml、pdfFirstLineIndent' },
    { type: 'table', desc: 'Element Plus 表格，导出当前排序后的数据', config: 'columns[{ key, label, width, align, sortable, formatter }]、layout、emptyRows、fontSizeHeader / fontSizeBody' },
    { type: 'chart', desc: 'ECharts 图表，导出时离屏截图', config: 'echartsOption、optionBuilder(data, baseOption)、dataSource、title、height、pdfWidth / pdfHeight' },
    { type: 'link', desc: '超链接，PDF 中文字可点击并附地址', config: 'text、url、textStyle、pdfMargin' },
    { type: 'map', desc: '中国地图，按省份数值分级着色', config: 'dataSource（{ 省名: 数值 } 或 [{ name, value }]）、title、dataStep、levelColors、showLegend、pdfVector' },
  ];

  const usage = `// 组件路径：src/groceryStore/reportEngine/index.vue
import ReportEngine from '@/groceryStore/reportEngine/index.vue';

// properties
//   config  Object  报告配置：{ fileName, cover?, chapters, pdfmakeConfig?, chapterPageBreak?, pdfDpi? }
// expose
//   handleExport(options)  导出 PDF，options.onChapter 可用于更新导出进度

<ReportEngine ref="reportRef" :config="reportConfig" />

const handleExportPdf = () => {
  reportRef.value.handleExport({
    onChapter: ({ index, total, name, isCover }) => {
      console.log(isCover ? '正在导出封面' : \`正在导出 (\${index + 1}/\${total})：\${name}\`);
    },
  });
};`;

  const configSample = `const reportConfig = {
  fileName: '项目报告.pdf',
  // 封面只在 PDF 中出现（HTML 端隐藏挂载用于取 ref）
  cover: {
    name: '示例高速公路项目报告',
    elements: [{ type: 'text', config: { text: '编制单位：示例建设集团', textStyle: 'body' } }],
  },
  chapters: [
    {
      name: '一、项目概况',
      elements: [
        {
          type: 'text',
          config: {
            template: '项目名称为 {{ projectName }}，建设单位为 {{ owner }}。',
            dataSource: () => fetchOverview(), // 同步对象 / 函数 / async / Promise 均可
          },
        },
        {
          type: 'table',
          config: {
            columns: [
              { key: 'name', label: '合同段' },
              { key: 'amount', label: '金额（万元）', align: 'right', sortable: true },
            ],
            dataSource: () => fetchSections(),
          },
        },
        {
          type: 'chart',
          config: {
            title: '各合同段金额',
            height: 320,
            echartsOption: {
              xAxis: { type: 'category', data: [] },
              yAxis: { type: 'value' },
              series: [{ type: 'bar', data: [] }],
            },
            dataSource: () => fetchChartData(), // { xAxis: [...], series: [...] } 形式可自动注入
          },
        },
        { type: 'link', config: { text: '查看完整清单', url: 'https://example.com/list' } },
      ],
    },
  ],
  chapterPageBreak: 'before',
};`;
</script>

<style lang="scss" scoped>
  /* 演示页统一布局 */
  .demo_page {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 12px 16px 32px;
  }

  .card_title {
    font-size: 15px;
    font-weight: 600;
  }

  .bullet_list {
    margin: 0;
    padding-left: 20px;
    font-size: 13px;
    line-height: 2;
    color: var(--el-text-color-regular);
  }

  .demo_code {
    margin: 0;
    padding: 12px;
    overflow: auto;
    font-size: 12px;
    line-height: 1.7;
    white-space: pre-wrap;
    word-break: break-all;
    background: var(--el-fill-color-light);
    border-radius: 4px;
  }
</style>
