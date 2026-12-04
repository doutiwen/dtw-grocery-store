<template>
  <!-- AutocompleteInput 功能演示：可输入 + 下拉候选 -->
  <div class="demo_page">
    <el-alert
      type="info"
      :closable="false"
      show-icon
      title="AutocompleteInput：基于 el-input 的可输入下拉框。聚焦或点击右侧箭头展开候选，选中后回填 v-model，点击组件外部自动收起。"
    />

    <el-card shadow="never">
      <template #header>
        <span class="card_title">基础用法</span>
      </template>

      <div class="field">
        <span class="field_label">常用城市</span>
        <AutocompleteInput
          v-model="city"
          :options="cityOptions"
          placeholder="请选择或直接输入"
          class="field_control"
        />
      </div>

      <div class="value_line">当前值：{{ city === '' ? '（空）' : city }}</div>
    </el-card>

    <el-card shadow="never">
      <template #header>
        <span class="card_title">禁用 / 空候选 / 表单校验错误态</span>
      </template>

      <div class="field">
        <span class="field_label">禁用状态</span>
        <AutocompleteInput
          v-model="city"
          :options="cityOptions"
          disabled
          class="field_control"
        />
      </div>

      <div class="field">
        <span class="field_label">空候选</span>
        <AutocompleteInput
          v-model="noOptionValue"
          :options="[]"
          placeholder="展开后展示暂无选项"
          class="field_control"
        />
      </div>

      <!-- 组件内置了 .el-form-item.is-error 的红色边框样式，放进 el-form 即可看到错误态 -->
      <el-form
        ref="formRef"
        :model="form"
        :rules="rules"
        label-width="96px"
      >
        <el-form-item
          label="合同编号"
          prop="code"
        >
          <AutocompleteInput
            v-model="form.code"
            :options="codeOptions"
            placeholder="点击下方按钮触发表单校验"
            class="field_control"
          />
        </el-form-item>
        <el-form-item>
          <el-button
            type="primary"
            @click="submitForm"
          >
            触发校验
          </el-button>
          <el-button @click="resetForm">重置</el-button>
        </el-form-item>
      </el-form>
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
  import AutocompleteInput from '@/groceryStore/AutocompleteInput/index.vue';

  // 基础用法：选项为字符串数组，选中后直接回填
  const city = ref('');
  const noOptionValue = ref('');
  const cityOptions = ['北京', '上海', '广州', '深圳', '杭州', '成都'];

  // 表单校验演示：必填规则触发后展示组件自带错误边框
  const formRef = ref(null);
  const form = reactive({ code: '' });
  const rules = {
    code: [{ required: true, message: '请填写合同编号', trigger: 'change' }],
  };
  const codeOptions = ['HT-2024-001', 'HT-2024-002', 'HT-2024-003'];

  const submitForm = () => {
    // validate 失败会 reject，这里吞掉异常，错误信息已由表单展示
    formRef.value?.validate().catch(() => {});
  };

  const resetForm = () => {
    form.code = '';
    formRef.value?.clearValidate();
  };

  const usage = `// 组件路径：src/groceryStore/AutocompleteInput/index.vue
import AutocompleteInput from '@/groceryStore/AutocompleteInput/index.vue';

// properties
//   modelValue  String  选中的文本（v-model）
//   options     Array   候选项，字符串数组
//   disabled    Boolean 禁用后不可输入、不可展开
// 其余属性（placeholder、clearable、size 等）透传给内部 el-input

<AutocompleteInput v-model="city" :options="cityOptions" placeholder="请选择或直接输入" />`;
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
