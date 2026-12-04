<template>
  <!-- SelectableTextarea 说明页：组件依赖本项目已删除的 @common 目录，无法直接渲染 -->
  <div class="demo_page">
    <el-alert
      type="warning"
      :closable="false"
      show-icon
      title="SelectableTextarea 依赖 @common/components/AdvModal 与 @common/components/AdvRecordsManager（内部弹窗 + 记录列表），当前项目未提供该目录，直接引入会导致构建失败，因此本页以文档形式展示用法。"
    />

    <el-card shadow="never">
      <template #header>
        <span class="card_title">组件能力</span>
      </template>
      <ul class="bullet_list">
        <li>左侧多行文本域（只读展示选中结果），右侧「选择」按钮打开记录列表弹窗。</li>
        <li>弹窗内为多选表格，确定后把选中行的 displayField 按 separator 拼接写入文本域。</li>
        <li>文本域通过属性透传与父组件 v-model 双向绑定；选中行列表通过 select 事件抛出。</li>
        <li>未选中任何行时确定按钮禁用；每次打开弹窗都会清空上一轮选中。</li>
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
          width="170"
        />
        <el-table-column
          prop="type"
          label="类型"
          width="120"
        />
        <el-table-column
          prop="default"
          label="默认值"
          width="150"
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
        <span class="card_title">recordListConfig 说明</span>
      </template>
      <div class="value_line">
        该配置直接透传给 AdvRecordsManager，本组件只强制 showPagination: false 并固定批量勾选模式，
        因此只需提供表格的列定义与数据来源（与项目内其它记录列表页保持一致）。
      </div>
      <pre class="demo_code">{{ configSample }}</pre>
    </el-card>
  </div>
</template>

<script setup>
  // 仅为文档展示，未真正引入组件（依赖缺失见页面顶部说明）
  const propsList = [
    { name: 'recordListConfig', type: 'Object', default: '必填', desc: '传给 AdvRecordsManager 的记录列表配置' },
    { name: 'buttonLabel', type: 'String', default: "'选择施工单位'", desc: '按钮文案，同时作为弹窗标题' },
    { name: 'displayField', type: 'String', default: "'unit'", desc: '选中行中被拼接进文本域的字段名' },
    { name: 'separator', type: 'String', default: "'、'", desc: '多个选中值的连接符' },
    { name: 'disabled', type: 'Boolean', default: 'false', desc: '禁用文本域与选择按钮' },
  ];

  const usage = `// 组件路径：src/groceryStore/SelectableTextarea/index.vue
import SelectableTextarea from '@/groceryStore/SelectableTextarea/index.vue';

// v-model 绑定选中结果文本；select 事件拿到完整选中行
<SelectableTextarea
  v-model="form.constructUnits"
  :record-list-config="recordListConfig"
  button-label="选择施工单位"
  display-field="unit"
  separator="、"
  @select="handleSelect"
/>

const handleSelect = (rows) => {
  // rows 为弹窗表格中勾选的全部行
  form.constructUnitIds = rows.map((row) => row.id);
};`;

  const configSample = `const recordListConfig = {
  // 由记录列表组件使用的表格列与数据接口配置
  columns: [
    { prop: 'unit', label: '单位名称' },
    { prop: 'creditCode', label: '统一社会信用代码' },
    { prop: 'contact', label: '联系人' },
  ],
  api: (params) => request.get('/api/construct-unit/list', { params }),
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
