<template>
  <!-- DataDetail 说明页：组件依赖本项目已删除的 @common 目录，无法直接渲染 -->
  <div class="demo_page">
    <el-alert
      type="warning"
      :closable="false"
      show-icon
      title="DataDetail 依赖 @common（utils/common 的 WatchManager、getVarType，utils/index 的 urlPublicKey，dict/staticCache、dict/dictionaryCache、dict/async），当前项目未提供该目录，直接引入会导致构建失败，因此本页以文档形式展示用法。补齐 @common 后即可按下方示例接入。"
    />

    <el-card shadow="never">
      <template #header>
        <span class="card_title">组件能力</span>
      </template>
      <ul class="bullet_list">
        <li>网格化展示数据详情：gridCols / gridRows 直接写 CSS grid 模板，支持字段级跨列跨行。</li>
        <li>数据来源二选一：data 直接传对象，或 api 传请求方法（返回 Promise&lt;数据对象&gt;）。</li>
        <li>字段级展示转换：get 做同步格式化，dict 做「值 → 文案」字典转换，watch 可派生展示值。</li>
        <li>按字段 key 声明具名插槽即可自定义渲染（type: 'custom' 会直接把插槽内容替换整个值区域）。</li>
        <li>数组值纵向排列；label 命中「身份证 / 手机号 / 电话」或显式 encrypt 时自动解密展示。</li>
        <li>空值统一走 emptyText（字段级 emptyText 优先）。</li>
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
        <span class="card_title">组件属性</span>
      </template>
      <el-table
        :data="propsList"
        border
        size="small"
      >
        <el-table-column
          prop="name"
          label="属性"
          width="140"
        />
        <el-table-column
          prop="type"
          label="类型"
          width="140"
        />
        <el-table-column
          prop="default"
          label="默认值"
          width="180"
        />
        <el-table-column
          prop="desc"
          label="说明"
          min-width="260"
        />
      </el-table>
    </el-card>

    <el-card shadow="never">
      <template #header>
        <span class="card_title">dataDesc 字段配置</span>
      </template>
      <el-table
        :data="descList"
        border
        size="small"
      >
        <el-table-column
          prop="name"
          label="字段"
          width="120"
        />
        <el-table-column
          prop="desc"
          label="说明"
          min-width="320"
        />
      </el-table>
    </el-card>

    <el-card shadow="never">
      <template #header>
        <span class="card_title">配置示例</span>
      </template>
      <pre class="demo_code">{{ descSample }}</pre>
    </el-card>
  </div>
</template>

<script setup>
  // 仅为文档展示，未真正引入组件（依赖缺失见页面顶部说明）
  const propsList = [
    { name: 'data', type: 'Object', default: '—', desc: '直接传入的数据对象，传入后跳过请求' },
    { name: 'api', type: 'Function', default: '—', desc: '请求方法，返回 Promise<数据对象>，与 data 二选一' },
    { name: 'dataDesc', type: 'Array', default: '必填', desc: '字段描述数组，决定渲染哪些字段、如何展示' },
    { name: 'gridCols', type: 'String', default: "'1fr 1fr'", desc: 'grid-template-columns 值' },
    { name: 'gridRows', type: 'String', default: "'auto'", desc: 'grid-template-rows 值' },
    { name: 'labelWidth', type: 'String', default: "'120px'", desc: '标签列宽度' },
    { name: 'gap', type: 'String', default: "'20px'", desc: '网格单元间距' },
    { name: 'emptyText', type: 'String', default: "'--'", desc: '空值占位文本，字段级 emptyText 可覆盖' },
  ];

  const descList = [
    { name: 'key', desc: '数据字段名，同时作为具名插槽名' },
    { name: 'label', desc: '展示的标签文本；缺省时该字段只显示值并独占一行' },
    { name: 'type', desc: "'normal' | 'textarea' | 'select' | 'custom'" },
    { name: 'unit', desc: '单位文本（字符串）或图标组件' },
    { name: 'class', desc: '追加到该网格项上的额外 class' },
    { name: 'grid', desc: "跨列跨行：{ col, row }，如 col: 2 表示 span-2，row: '1 / 5' 表示行定位" },
    { name: 'emptyText', desc: '字段级空值占位文本' },
    { name: 'encrypt', desc: '是否在展示前解密（label 命中敏感关键字时自动开启）' },
    { name: 'get', desc: '(value, item) => any，展示前的同步转换（格式化、拼接等）' },
    { name: 'dict', desc: "{ type: 'static' | 'async', name }，按字典做值到文案的转换" },
    { name: 'watch', desc: '派生展示值：{ keys, handle }、表达式字符串或标准 watch 数组' },
    { name: 'options / attrs', desc: "type: 'select' 时的选项（数组/函数/异步）与透传给 el-select 的属性" },
  ];

  const usage = `// 组件路径：src/groceryStore/DataDetail/index.vue
import DataDetail from '@/groceryStore/DataDetail/index.vue';

<DataDetail
  :data="detail"
  :data-desc="dataDesc"
  grid-cols="1fr 1fr 1fr"
  label-width="120px"
  empty-text="--"
>
  <!-- 按字段 key 声明具名插槽，可自定义显示内容 -->
  <template #attachment="{ value }">
    <a v-for="file in value" :key="file.url" :href="file.url">{{ file.name }}</a>
  </template>
</DataDetail>`;

  const descSample = `const dataDesc = [
  { key: 'projectName', label: '项目名称', grid: { col: 2 } },
  { key: 'contractNo', label: '合同编号' },
  { key: 'amount', label: '合同金额', unit: '万元', get: (v) => v && Number(v).toFixed(2) },
  { key: 'status', label: '状态', type: 'select', options: [
    { label: '草稿', value: 0 },
    { label: '已生效', value: 1 },
  ] },
  { key: 'owner', label: '建设单位', dict: { type: 'async', name: 'COMPANY' } },
  { key: 'address', label: '项目地址', type: 'textarea', grid: { col: 2 } },
  { key: 'contactPhone', label: '联系电话' }, // label 命中关键字，自动解密
  { key: 'attachment', label: '附件' },        // 配合具名插槽自定义渲染
];`;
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
