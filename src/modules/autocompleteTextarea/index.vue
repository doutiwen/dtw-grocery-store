<template>
  <!-- AutocompleteTextarea 功能演示：多行输入 + 下拉候选 -->
  <div class="demo_page">
    <el-alert
      type="info"
      :closable="false"
      show-icon
      title="AutocompleteTextarea：与 AutocompleteInput 用法一致，内部换成 el-textarea（固定 6 行）。选中候选后整段文本被替换。"
    />

    <el-card shadow="never">
      <template #header>
        <span class="card_title">基础用法</span>
      </template>

      <div class="field">
        <span class="field_label">验收意见</span>
        <AutocompleteTextarea
          v-model="remark"
          :options="remarkOptions"
          placeholder="请选择常用意见或自行输入"
          class="field_control"
        />
      </div>

      <div class="value_line">当前值：{{ remark === '' ? '（空）' : remark }}</div>
    </el-card>

    <el-card shadow="never">
      <template #header>
        <span class="card_title">禁用状态 / 空候选</span>
      </template>

      <div class="field">
        <span class="field_label">禁用状态</span>
        <AutocompleteTextarea
          v-model="remark"
          :options="remarkOptions"
          disabled
          class="field_control"
        />
      </div>

      <div class="field">
        <span class="field_label">空候选</span>
        <AutocompleteTextarea
          v-model="emptyValue"
          :options="[]"
          placeholder="展开后展示暂无选项"
          class="field_control"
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
  import AutocompleteTextarea from '@/groceryStore/AutocompleteTextarea/index.vue';

  // 常用意见候选：与输入框版本共用同一套 props 约定
  const remark = ref('');
  const emptyValue = ref('');
  const remarkOptions = [
    '资料齐全，同意验收。',
    '资料基本齐全，请补充第三方检测报告后重新报验。',
    '现场整改完成后同意验收。',
    '不同意验收，请按整改通知单逐项整改。',
  ];

  const usage = `// 组件路径：src/groceryStore/AutocompleteTextarea/index.vue
import AutocompleteTextarea from '@/groceryStore/AutocompleteTextarea/index.vue';

// properties
//   modelValue  String  文本内容（v-model）
//   options     Array   候选项，字符串数组
//   disabled    Boolean 禁用后不可输入、不可展开
// 文本域行数固定为 6，其余属性透传给内部 el-input(type=textarea)

<AutocompleteTextarea v-model="remark" :options="remarkOptions" placeholder="请选择常用意见" />`;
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

  .field {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    margin-bottom: 12px;
  }

  .field_label {
    flex: none;
    width: 96px;
    font-size: 13px;
    line-height: 32px;
    color: var(--el-text-color-regular);
  }

  .field_control {
    max-width: 360px;
  }

  .value_line {
    font-size: 13px;
    line-height: 1.6;
    color: var(--el-text-color-secondary);
  }

  .demo_code {
    margin: 0;
    padding: 12px;
    overflow: auto;
    font-size: 12px;
    line-height: 1.7;
    background: var(--el-fill-color-light);
    border-radius: 4px;
  }
</style>
