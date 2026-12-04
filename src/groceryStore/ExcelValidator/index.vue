<template>
  <div class="excel_validator">
    <el-button
      type="primary"
      :loading="loading"
      @click="trigger_select"
    >
      <el-icon><Upload /></el-icon>
      <span style="margin-left: 4px">{{ button_text }}</span>
    </el-button>
    <input
      ref="file_input"
      type="file"
      accept=".xlsx,.xls"
      hidden
      @change="on_file_change"
    />

    <el-dialog
      v-model="dialog_visible"
      title="数据校验结果"
      width="520px"
      :close-on-click-modal="false"
      :before-close="handle_before_close"
    >
      <div class="error_summary">
        <div class="summary_line">共 {{ total_count }} 条数据，错误 {{ error_count }} 条</div>
        <div
          class="rule_line"
          v-for="(n, rule) in rule_stats"
          :key="rule"
        >
          {{ rule }}：{{ n }} 条
        </div>
        <div class="tip_line">下载错误行文件后，请勿增删列，仅修改数据单元格即可再次上传。</div>
      </div>

      <div class="action_section">
        <el-button
          type="success"
          @click="download_error_file"
        >
          <el-icon><Download /></el-icon>
          <span style="margin-left: 4px">下载错误行文件</span>
        </el-button>
        <el-button
          type="primary"
          :loading="loading"
          @click="trigger_reupload"
        >
          <el-icon><Refresh /></el-icon>
          <span style="margin-left: 4px">再次上传修改后文件</span>
        </el-button>
        <input
          ref="reupload_input"
          type="file"
          accept=".xlsx,.xls"
          hidden
          @change="on_reupload_change"
        />
      </div>
    </el-dialog>
  </div>
</template>

<script setup>
  // ============================================================
  // 实现思路
  // 1. 组件为一个按钮，点击触发隐藏 input[type=file] 选择 Excel
  // 2. 解析 Excel 后，将中文表头映射为 field（内部数据 key），worker 按 field 校验
  // 3. 行数 ≤1000 单线程，>1000 双线程均分，通过 Blob URL 内联 Worker（无构建依赖）
  // 4. unique 校验需全局判断，主线程先统计重复值行号集合，worker 只做行级匹配
  // 5. 校验不通过弹框：统计各规则失败条数 + 下载错误行文件（含错误原因、原始行号两列）
  // 6. 再次上传时只校验错误行，通过的并入 passed_rows，循环直至全部通过再 emit success
  // 7. 弹框关闭需二次确认，确认后清空本轮状态；错误行文件名附首次上传名 + 批次号
  // ============================================================
  import { ref } from 'vue';
  import { ElMessage, ElMessageBox } from 'element-plus';
  import { Upload, Download, Refresh } from '@element-plus/icons-vue';
  import * as XLSX from 'xlsx-js-style';

  // 配置示例：
  // :config="{
  //   columns: [
  //     { field: 'name',    label: '姓名',     rules: ['required'] },
  //     { field: 'phone',   label: '手机号',   rules: ['required', 'phone'] },
  //     { field: 'idCard',  label: '身份证号', rules: ['required', 'idCard', 'unique'] },
  //     { field: 'email',   label: '邮箱',     rules: ['email'] },
  //     { field: 'code',    label: '编号',     rules: [{ type: 'pattern', regex: '^A\\d{3}$', message: '编号需以A开头后跟3位数字' }] }
  //   ]
  // }"
  const props = defineProps({
    config: { type: Object, required: true },
    button_text: { type: String, default: '上传 Excel 校验' },
  });
  const emit = defineEmits(['success']);

  // UI 状态
  const file_input = ref(null);
  const reupload_input = ref(null);
  const loading = ref(false);
  const dialog_visible = ref(false);
  const total_count = ref(0);
  const error_count = ref(0);
  const rule_stats = ref({});

  // 业务数据（非响应式，内部维护）
  let headers = []; // 原始 Excel 表头（中文），用于下载错误行文件
  let passed_rows = new Map(); // 已通过行：key=原始行号, value=行对象
  let error_rows = []; // 当前错误行：[{ row, errors: { field: [msg] } }]
  let raw_file = null; // 首次上传的原始文件
  let batch_no = 1; // 当前校验轮次，用于错误行文件名
  let original_file_name = '数据'; // 首次上传文件名（不含扩展名）
  let header_map = {}; // Excel中文表头 -> field 映射

  // 触发文件选择
  function trigger_select() {
    file_input.value?.click();
  }
  function trigger_reupload() {
    reupload_input.value?.click();
  }

  // 首次上传
  async function on_file_change(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    raw_file = file;
    original_file_name = file.name.replace(/\.(xlsx|xls)$/i, '') || '数据';
    loading.value = true;
    try {
      const parsed = await parse_excel(file, false);
      headers = parsed.headers;
      passed_rows = new Map();
      error_rows = [];
      batch_no = 1;
      await run_validate(parsed.rows, true);
    } catch (err) {
      ElMessage.error('文件解析失败：' + err.message);
    } finally {
      loading.value = false;
    }
  }

  // 再次上传（修改后的错误行文件）
  async function on_reupload_change(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    loading.value = true;
    try {
      const parsed = await parse_excel(file, true);
      batch_no++;
      await run_validate(parsed.rows, false);
    } catch (err) {
      ElMessage.error('文件解析失败：' + err.message);
    } finally {
      loading.value = false;
    }
  }

  // 解析 Excel：首次建立中文表头→field 映射并转换行 key；再次上传去掉末尾两列辅助列
  async function parse_excel(file, is_reupload) {
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const json = XLSX.utils.sheet_to_json(ws, { defval: '', raw: false });
    if (!json.length) throw new Error('文件无数据行');

    const keys = Object.keys(json[0]);

    // 首次上传时建立中文表头 -> field 映射
    if (!is_reupload) {
      header_map = {};
      props.config.columns.forEach((col) => {
        const h = col.header || col.field;
        header_map[h] = col.field;
      });
    }

    // row 的 key 从中文表头转成 field
    const to_field_row = (r) => {
      const new_row = {};
      Object.keys(r).forEach((k) => {
        new_row[header_map[k] || k] = r[k];
      });
      return new_row;
    };

    if (!is_reupload) {
      headers = keys; // 保存原始中文表头，用于下载错误行文件
      const rows = json.map((r, i) => ({ ...to_field_row(r), __row_index__: i + 2 }));
      return { headers: keys, rows };
    }
    // 再次上传：末尾两列是辅助列
    const row_no_key = keys[keys.length - 1];
    const rows = json.map((r) => {
      const row_no = Number(r[row_no_key]);
      const clean = {};
      keys.slice(0, -2).forEach((k) => {
        clean[k] = r[k];
      });
      return { ...to_field_row(clean), __row_index__: row_no };
    });
    return { rows };
  }

  // 校验主入口：分片 → worker 并行校验 → 分离通过/错误行 → 全部通过则 emit success
  async function run_validate(rows, is_first) {
    // unique 需基于全量行（已通过 + 待校验）统计重复值集合
    const all_for_unique = is_first ? rows : [...passed_rows.values(), ...rows];
    const unique_map = build_unique_map(all_for_unique);

    // 分片：≤1000 一条，>1000 两条均分
    const shards = split_shards(rows);

    // worker 并行校验
    const results = await run_workers(shards, unique_map);

    // 分离通过 / 错误
    error_rows = [];
    results.forEach((res) => {
      const row = rows.find((r) => r.__row_index__ === res.row_index);
      if (Object.keys(res.errors).length === 0) {
        passed_rows.set(res.row_index, row);
      } else {
        error_rows.push({ row, errors: res.errors });
      }
    });

    total_count.value = is_first ? rows.length : passed_rows.size + error_rows.length;
    error_count.value = error_rows.length;
    rule_stats.value = calc_rule_stats(error_rows);

    if (error_rows.length === 0) {
      // 全部通过：按原始行号排序后组装
      const all = [...passed_rows.values()].sort((a, b) => a.__row_index__ - b.__row_index__);
      dialog_visible.value = false;
      const clean = all.map((r) => {
        const c = { ...r };
        delete c.__row_index__;
        return c;
      });
      emit('success', { rows: clean, headers, file: raw_file });
      reset_state();
    } else {
      dialog_visible.value = true;
    }
  }

  // 统计 unique 列：值 -> 出现该值的所有行号数组（仅保留出现多次的值），worker 据此提示与第几行重复
  function build_unique_map(all_rows) {
    const map = {};
    props.config.columns.forEach((col) => {
      if (!col.rules.includes('unique')) return;
      const row_map = {};
      all_rows.forEach((r) => {
        const v = String(r[col.field] ?? '').trim();
        if (!v) return;
        if (!row_map[v]) row_map[v] = [];
        row_map[v].push(r.__row_index__);
      });
      map[col.field] = Object.fromEntries(
        Object.entries(row_map).filter(([, nos]) => nos.length > 1)
      );
    });
    return map;
  }

  // 分片策略：≤1000 条单线程，>1000 条均分两片
  function split_shards(rows) {
    if (rows.length <= 1000) return [rows];
    const mid = Math.ceil(rows.length / 2);
    return [rows.slice(0, mid), rows.slice(mid)];
  }

  // 构造可序列化的列规则
  function serialize_columns() {
    return props.config.columns.map((c) => ({
      field: c.field,
      label: c.label,
      rules: c.rules.map((r) => {
        if (
          r === 'required' ||
          r === 'unique' ||
          r === 'phone' ||
          r === 'email' ||
          r === 'idCard' ||
          r === 'number'
        )
          return r;
        if (typeof r === 'object')
          return {
            type: 'pattern',
            regex: String(r.regex),
            message: r.message || c.label + '格式不正确',
          };
        return r;
      }),
    }));
  }

  // Web Worker 并行校验：每片一个 Worker，并行执行后合并结果
  // worker 文件通过 Vite 标准 new URL 语法加载，同目录下 validator.worker.js
  function run_workers(shards, unique_map) {
    const columns = serialize_columns();

    // Set 无法直接 postMessage，转数组
    const unique_map_transfer = {};
    Object.keys(unique_map).forEach((k) => {
      unique_map_transfer[k] = [...unique_map[k]];
    });

    // Vite 官方推荐的 Worker 文件加载方式
    const worker_url = new URL('./validator.worker.js', import.meta.url);

    const tasks = shards.map(
      (shard) =>
        new Promise((resolve, reject) => {
          const w = new Worker(worker_url);
          w.onmessage = (e) => {
            w.terminate();
            resolve(e.data);
          };
          w.onerror = (err) => {
            w.terminate();
            reject(err);
          };
          w.postMessage({ rows: shard, columns, uniqueMap: unique_map_transfer });
        })
    );

    return Promise.all(tasks).then((all) => all.flat());
  }

  // 按规则类型统计错误条数
  function calc_rule_stats(rows) {
    const stats = {};
    rows.forEach(({ errors }) => {
      Object.values(errors)
        .flat()
        .forEach((msg) => {
          let rule = '其他';
          if (msg.includes('必填')) rule = '必填项';
          else if (msg.includes('重复')) rule = '值唯一';
          else if (msg.includes('手机号')) rule = '手机号格式';
          else if (msg.includes('邮箱')) rule = '邮箱格式';
          else if (msg.includes('身份证')) rule = '身份证格式';
          else if (msg.includes('数字')) rule = '数字格式';
          else if (msg.includes('格式不正确')) rule = '自定义格式';
          stats[rule] = (stats[rule] || 0) + 1;
        });
    });
    return stats;
  }

  // 导出前统一处理：所有单元格强制文本类型（防长数字科学计数法）+ 自动折行（不改内容）
  function force_text_cells(ws) {
    const range = XLSX.utils.decode_range(ws['!ref']);
    for (let r = range.s.r; r <= range.e.r; r++) {
      for (let c = range.s.c; c <= range.e.c; c++) {
        const addr = XLSX.utils.encode_cell({ r, c });
        const cell = ws[addr];
        if (cell) {
          cell.v = String(cell.v ?? '');
          cell.t = 's';
          cell.z = '@';
          cell.s = Object.assign({}, cell.s, { alignment: { wrapText: true, vertical: 'top' } });
        }
      }
    }
  }

  // 下载错误行文件：原始中文表头 + 错误原因 + 原始行号；文件名附首次上传名 + 批次号
  function download_error_file() {
    const header_row = [...headers, '错误原因', '原始行号'];
    const aoa = [header_row];
    error_rows.forEach(({ row, errors }) => {
      const err_msg = Object.values(errors).flat().join('；');
      // row 的 key 是 field，headers 是中文表头，需通过 header_map 反查
      const data_cells = headers.map((h) => row[header_map[h] || h] ?? '');
      aoa.push([...data_cells, err_msg, String(row.__row_index__ ?? '')]);
    });

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = headers.map(() => ({ wch: 16 })).concat([{ wch: 36 }, { wch: 10 }]);
    force_text_cells(ws);

    // 表头加粗高亮
    const range = XLSX.utils.decode_range(ws['!ref']);
    for (let c = range.s.c; c <= range.e.c; c++) {
      const addr = XLSX.utils.encode_cell({ r: 0, c });
      if (ws[addr]) {
        ws[addr].s = Object.assign({}, ws[addr].s, {
          font: { bold: true },
          fill: { fgColor: { rgb: 'FFFFE699' } },
        });
      }
    }
    // 错误原因列标红
    const err_col = headers.length;
    for (let r = 1; r <= range.e.r; r++) {
      const addr = XLSX.utils.encode_cell({ r, c: err_col });
      if (ws[addr])
        ws[addr].s = Object.assign({}, ws[addr].s, { font: { color: { rgb: 'FFE60000' } } });
    }

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '错误行');
    XLSX.writeFile(wb, `${original_file_name}_错误行_批次${batch_no}.xlsx`);
  }

  // 关闭弹框前二次确认，确认则清空本轮状态（放弃修改），取消则留在弹框
  async function handle_before_close(done) {
    try {
      await ElMessageBox.confirm('关闭后将放弃本轮上传，已修改的数据不会保留，确认关闭？', '提示', {
        type: 'warning',
        confirmButtonText: '确认关闭',
        cancelButtonText: '继续修改',
      });
      reset_state();
      done();
    } catch (_) {
      /* 取消关闭 */
    }
  }

  // 清空本轮状态
  function reset_state() {
    headers = [];
    passed_rows = new Map();
    error_rows = [];
    raw_file = null;
    total_count.value = 0;
    error_count.value = 0;
    rule_stats.value = {};
    header_map = {};
  }
</script>

<style lang="scss" scoped>
  .excel_validator {
    display: inline-block;
  }
  .error_summary {
    font-size: 14px;
    color: #303133;
    line-height: 2;
  }
  .summary_line {
    font-weight: 600;
  }
  .rule_line {
    padding-left: 16px;
    color: #606266;
  }
  .tip_line {
    margin-top: 8px;
    font-size: 12px;
    color: #909399;
    line-height: 1.6;
  }
  .action_section {
    margin-top: 18px;
    display: flex;
    gap: 12px;
    justify-content: flex-end;
  }
</style>
