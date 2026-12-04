<template>
  <!-- ExcelValidator 功能演示：上传 Excel 校验 -->
  <div class="demo_page">
    <el-alert
      type="info"
      :closable="false"
      show-icon
      title="ExcelValidator：选择 Excel 后由 Web Worker 并行校验，全部通过时抛出 success；存在错误时弹窗汇总，并可下载错误行文件、修改后再次上传。"
    />

    <el-card shadow="never">
      <template #header>
        <span class="card_title">校验流程</span>
      </template>

      <div class="toolbar">
        <ExcelValidator
          :config="config"
          button-text="上传 Excel 校验"
          @success="handleSuccess"
        />
        <el-button plain @click="downloadSample">
          <el-icon><Download /></el-icon>
          <span class="btn_text">下载示例数据</span>
        </el-button>
      </div>

      <div class="value_line">
        示例文件共 3 行：第 2 行手机号位数不足、身份证号与第 3 行重复、编号格式错误；第 3 行姓名为空、邮箱格式错误。
        可先下载示例数据再原样上传，观察错误汇总与错误行文件下载。
      </div>
    </el-card>

    <el-card shadow="never">
      <template #header>
        <span class="card_title">校验规则配置</span>
      </template>

      <el-table
        :data="config.columns"
        border
        size="small"
      >
        <el-table-column
          prop="label"
          label="列名（Excel 表头）"
          width="160"
        />
        <el-table-column
          prop="field"
          label="字段名"
          width="140"
        />
        <el-table-column
          label="规则"
          min-width="220"
        >
          <template #default="{ row }">
            {{ formatRules(row.rules) }}
          </template>
        </el-table-column>
      </el-table>
    </el-card>

    <el-card shadow="never">
      <template #header>
        <span class="card_title">最近一次全部通过的数据</span>
      </template>

      <el-table
        v-if="successRows.length"
        :data="successRows"
        border
        size="small"
      >
        <el-table-column
          v-for="col in config.columns"
          :key="col.field"
          :prop="col.field"
          :label="col.label"
          min-width="140"
        />
      </el-table>
      <el-empty
        v-else
        description="尚无通过校验的数据"
        :image-size="80"
      />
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
  import * as XLSX from 'xlsx-js-style';
  import { Download } from '@element-plus/icons-vue';
  import { ElMessage } from 'element-plus';
  import ExcelValidator from '@/groceryStore/ExcelValidator/index.vue';

  // 列配置：rules 支持 required / unique / phone / email / idCard / number 与自定义 pattern
  const config = {
    columns: [
      { field: 'name', label: '姓名', header: '姓名', rules: ['required'] },
      { field: 'phone', label: '手机号', header: '手机号', rules: ['required', 'phone'] },
      { field: 'idCard', label: '身份证号', header: '身份证号', rules: ['required', 'idCard', 'unique'] },
      { field: 'email', label: '邮箱', header: '邮箱', rules: ['email'] },
      {
        field: 'code',
        label: '编号',
        header: '编号',
        rules: [{ type: 'pattern', regex: '^A\\d{3}$', message: '编号需以 A 开头后跟 3 位数字' }],
      },
    ],
  };

  const successRows = ref([]);

  // 校验全部通过后才会触发：payload = { rows, headers, file }
  const handleSuccess = (payload) => {
    successRows.value = payload.rows;
    ElMessage.success(`校验通过，共 ${payload.rows.length} 条数据`);
  };

  // 把规则配置转成可读文本
  const formatRules = (rules) =>
    rules
      .map((rule) => (typeof rule === 'string' ? rule : `pattern(${rule.regex})`))
      .join(' / ');

  // 生成一份带典型错误的示例 Excel，便于直接体验完整流程
  const downloadSample = () => {
    const aoa = [
      ['姓名', '手机号', '身份证号', '邮箱', '编号'],
      ['张三', '13800000001', '110101199001011234', 'zhangsan@example.com', 'A001'],
      ['李四', '1380000', '110101199001011234', 'lisi@example.com', 'B002'],
      ['', '13800000003', '110101199203031234', 'not-an-email', 'A003'],
    ];
    const worksheet = XLSX.utils.aoa_to_sheet(aoa);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, '数据');
    XLSX.writeFile(workbook, 'ExcelValidator示例数据.xlsx');
  };

  const usage = `// 组件路径：src/groceryStore/ExcelValidator/index.vue
import ExcelValidator from '@/groceryStore/ExcelValidator/index.vue';

// properties
//   config       Object  { columns: [{ field, label, header?, rules }] }
//                        rules: 'required' | 'unique' | 'phone' | 'email' | 'idCard' | 'number'
//                                | { type: 'pattern', regex, message }
//   button_text  String  按钮文案，默认「上传 Excel 校验」
// event
//   success  ({ rows, headers, file })  全部行校验通过后触发

<ExcelValidator :config="config" button-text="上传 Excel 校验" @success="handleSuccess" />`;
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

  .toolbar {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 12px;
  }

  .btn_text {
    margin-left: 4px;
  }

  .value_line {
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
    background: var(--el-fill-color-light);
    border-radius: 4px;
  }
</style>
