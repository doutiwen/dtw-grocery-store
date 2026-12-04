<template>
  <!-- RichTextView 功能演示：富文本安全渲染 -->
  <div class="demo_page">
    <el-alert
      type="info"
      :closable="false"
      show-icon
      title="RichTextView：先用 DOMPurify 按白名单净化 HTML 再渲染，替代裸 v-html。下面的示例内容里埋了脚本、事件属性、javascript: 协议、iframe 等危险片段，渲染结果中都会被剥离。"
    />

    <el-card shadow="never">
      <template #header>
        <span class="card_title">安全渲染</span>
      </template>

      <div class="split">
        <div class="split_item">
          <div class="split_title">原始 HTML（含危险片段）</div>
          <pre class="demo_code">{{ dirtyHtml }}</pre>
        </div>
        <div class="split_item">
          <div class="split_title">组件渲染结果</div>
          <div class="render_box">
            <RichTextView :content="dirtyHtml" />
          </div>
        </div>
      </div>
    </el-card>

    <el-card shadow="never">
      <template #header>
        <span class="card_title">空内容占位</span>
      </template>

      <div class="value_line">content 为空（或净化后为空）时展示 emptyText，占位文案按纯文本转义后注入。</div>
      <div class="render_box">
        <RichTextView
          content=""
          empty-text="暂无内容"
        />
      </div>
    </el-card>

    <el-card shadow="never">
      <template #header>
        <span class="card_title">关闭内置排版样式</span>
      </template>

      <div class="value_line">
        basic-style 为 false 时组件不注入字号/行距/表格样式，排版完全交给调用方（下方为页面自定义样式）。
      </div>
      <div class="render_box custom_style">
        <RichTextView
          :content="plainHtml"
          :basic-style="false"
          as="article"
        />
      </div>
    </el-card>

    <el-card shadow="never">
      <template #header>
        <span class="card_title">用法</span>
      </template>
      <pre class="demo_code">{{ usage }}</pre>
    </el-card>
  </div>
</template>

<script setup>
  import RichTextView from '@/groceryStore/RichTextView/index.vue';

  // 原始内容：既有需要保留的排版标签，也有各类可执行/高风险片段
  const dirtyHtml = `<h3>项目概况</h3>
<p style="color: #c0392b">本段保留 <b>加粗</b>、<i>斜体</i> 与 <a href="https://example.com">正常链接</a>。</p>
<ul><li>列表项一</li><li>列表项二</li></ul>
<p>以下内容会被净化：</p>
<script>alert('xss')<\/script>
<img src="x" onerror="alert('xss')">
<a href="javascript:alert('xss')">javascript 协议链接</a>
<iframe src="https://example.com"></iframe>
<style>body { display: none; }</style>`;

  // 无内置样式时用于验证排版由外部控制的内容
  const plainHtml = `<h4>自定义排版示例</h4>
<p>这一段没有任何内置字号与行距，样式来自本页 <b>custom_style</b> 作用域。</p>
<table><tr><th>项目</th><th>数值</th></tr><tr><td>合同段</td><td>3</td></tr></table>`;

  const usage = `// 组件路径：src/groceryStore/RichTextView/index.vue
import RichTextView from '@/groceryStore/RichTextView/index.vue';

// properties
//   content       String  富文本 HTML
//   as            String  根元素标签，默认 'div'
//   emptyText     String  内容为空时的占位文案
//   basicStyle    Boolean 是否启用内置排版样式，默认 true
//   purifyOptions Object  自定义 DOMPurify 配置，与内置配置浅合并

<RichTextView :content="detail.context" empty-text="暂无内容" />`;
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

  .split {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
  }

  .split_item {
    min-width: 0;
  }

  .split_title {
    margin-bottom: 8px;
    font-size: 13px;
    font-weight: 600;
    color: var(--el-text-color-regular);
  }

  .render_box {
    padding: 12px;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 4px;
    overflow: auto;
  }

  /* 关闭内置样式后的自定义排版 */
  .custom_style {
    font-size: 13px;
    line-height: 2;
    color: var(--el-color-primary);

    :deep(table) {
      width: 100%;
      border-collapse: collapse;
    }

    :deep(td),
    :deep(th) {
      padding: 4px 8px;
      border: 1px dashed var(--el-border-color);
    }
  }

  .value_line {
    margin-bottom: 8px;
    font-size: 13px;
    line-height: 1.7;
    color: var(--el-text-color-secondary);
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
