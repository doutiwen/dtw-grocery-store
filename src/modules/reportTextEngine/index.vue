<template>
  <!-- ReportTextEngine 功能演示：配置驱动的报告文段生成 -->
  <div class="demo_page">
    <el-alert
      type="info"
      :closable="false"
      show-icon
      title="ReportTextEngine：配置驱动的文段生成器。初始化时传入 spec（字段转换 + 章节配置），调用 renderChapters(facts) 得到各章节文本，render(facts) 得到整篇文本。纯 JS 实现，无第三方依赖。"
    />

    <el-card shadow="never">
      <template #header>
        <span class="card_title">业务数据（修改后结果实时重算）</span>
      </template>

      <el-form
        label-width="110px"
        class="data_form"
      >
        <el-form-item label="车牌号">
          <el-input
            v-model="facts.plate"
            class="data_control"
          />
        </el-form-item>
        <el-form-item label="行驶里程(km)">
          <el-input-number
            v-model="facts.totalKm"
            :min="0"
            :step="10"
          />
        </el-form-item>
        <el-form-item label="行驶时长(min)">
          <el-input-number
            v-model="facts.driveMinutes"
            :min="0"
            :step="10"
          />
        </el-form-item>
      </el-form>

      <div class="sub_title">停车记录（list 章节的数据来源）</div>
      <el-table
        :data="facts.stopList"
        border
        size="small"
        class="stop_table"
      >
        <el-table-column
          label="开始时间"
          width="200"
        >
          <template #default="{ row }">
            {{ ReportTextEngine.formatTime(row.beginTime) }}
          </template>
        </el-table-column>
        <el-table-column label="停车时长(分钟)">
          <template #default="{ row }">
            <el-input-number
              v-model="row.minutes"
              :min="0"
              :max="600"
              size="small"
            />
          </template>
        </el-table-column>
        <el-table-column
          label="操作"
          width="90"
        >
          <template #default="{ $index }">
            <el-button
              link
              type="danger"
              @click="removeStop($index)"
            >
              删除
            </el-button>
          </template>
        </el-table-column>
      </el-table>
      <el-button
        class="add_btn"
        @click="addStop"
      >
        添加停车记录
      </el-button>
    </el-card>

    <el-card
      v-for="item in chapterList"
      :key="item.key"
      shadow="never"
    >
      <template #header>
        <span class="card_title">{{ item.title }}</span>
      </template>
      <div class="chapter_text">{{ chapters[item.key] || '（当前条件未命中，输出为空）' }}</div>
    </el-card>

    <el-card shadow="never">
      <template #header>
        <span class="card_title">render(facts) 整篇文本</span>
      </template>
      <pre class="demo_code">{{ fullText }}</pre>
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
  import ReportTextEngine from '@/groceryStore/reportTextEngine/index.js';

  // 原始业务数据：spec 里的 condition / expr / sourceExpr 都直接读它
  const facts = reactive({
    plate: '京A12345',
    totalKm: 386.5,
    driveMinutes: 320,
    stopList: [
      { beginTime: new Date('2026-12-04 09:20:00').getTime(), minutes: 25 },
      { beginTime: new Date('2026-12-04 12:05:00').getTime(), minutes: 85 },
      { beginTime: new Date('2026-12-04 15:40:00').getTime(), minutes: 5 },
    ],
  });

  /*
   * spec 结构：
   *   fieldTransforms  先把原始数据加工成模板可用的字段（如平均时速）
   *   chapters         三类章节：
   *                    branch   条件分支，命中第一条即输出
   *                    fragment 条件片段，命中的片段按分隔符拼接
   *                    list     遍历数组，逐项套用 itemSnippet
   */
  const spec = {
    fieldTransforms: [
      { outputKey: 'plateText', expr: (f) => f.plate || '未登记' },
      {
        outputKey: 'avgSpeed',
        expr: (f) => (f.driveMinutes > 0 ? Number((f.totalKm / (f.driveMinutes / 60)).toFixed(1)) : 0),
      },
      { outputKey: 'totalKmText', expr: (f) => ReportTextEngine.fixed1(f.totalKm) },
    ],
    chapters: [
      {
        chapterKey: 'overview',
        type: 'branch',
        branchConfig: {
          branches: [
            {
              condition: (f) => f.avgSpeed >= 80,
              template: '车辆 {{plateText}} 全程 {{totalKmText}} 公里，平均时速 {{avgSpeed}} km/h，整体行驶节奏偏快。',
            },
            {
              condition: (f) => f.avgSpeed >= 40,
              template: '车辆 {{plateText}} 全程 {{totalKmText}} 公里，平均时速 {{avgSpeed}} km/h，行驶节奏平稳。',
            },
            {
              condition: () => true,
              template: '车辆 {{plateText}} 全程 {{totalKmText}} 公里，平均时速 {{avgSpeed}} km/h，行驶节奏偏慢。',
            },
          ],
        },
      },
      {
        chapterKey: 'alerts',
        type: 'fragment',
        fragmentConfig: {
          separator: '；',
          fragments: [
            { condition: (f) => f.stopList.some((s) => s.minutes >= 60), snippet: '存在超过 1 小时的长时间停放' },
            { condition: (f) => f.stopList.length > 3, snippet: '停车次数较多（{{stopList.length}} 次）' },
            { condition: (f) => f.totalKm > 500, snippet: '单日里程超过 500 公里' },
          ],
        },
      },
      {
        chapterKey: 'stops',
        type: 'list',
        listConfig: {
          sourceExpr: (f) => f.stopList,
          itemSnippet: '{{formatTime(beginTime)}} 停车 {{minutes}} 分钟（{{getStopDescByMin(minutes)}}）',
          itemSeparator: '\n',
          emptyText: '本次行程没有停车记录。',
        },
      },
    ],
  };

  // 引擎实例：spec 不变时复用即可
  const engine = new ReportTextEngine(spec);

  // 章节标题仅用于展示，与 spec 中的 chapterKey 一一对应
  const chapterList = [
    { key: 'overview', title: '一、整体评价（branch 分支）' },
    { key: 'alerts', title: '二、异常提示（fragment 片段）' },
    { key: 'stops', title: '三、停车明细（list 列表）' },
  ];

  const chapters = computed(() => engine.renderChapters(facts));
  const fullText = computed(() => engine.render(facts));

  const addStop = () => {
    facts.stopList.push({ beginTime: Date.now(), minutes: 30 });
  };

  const removeStop = (index) => {
    facts.stopList.splice(index, 1);
  };

  const usage = `// 文件路径：src/groceryStore/reportTextEngine/index.js（默认导出类，非组件）
import ReportTextEngine from '@/groceryStore/reportTextEngine/index.js';

const engine = new ReportTextEngine({
  fieldTransforms: [{ outputKey: 'avgSpeed', expr: (f) => f.totalKm / (f.driveMinutes / 60) }],
  chapters: [
    { chapterKey: 'overview', type: 'branch', branchConfig: { branches: [{ condition: () => true, template: '平均时速 {{avgSpeed}}' }] } },
  ],
});

engine.renderChapters(facts);        // { overview: '平均时速 72.5' }
engine.render(facts);                // 整篇文本，空章节自动忽略
engine.getValue('overview', facts);  // 单个章节文本

// 模板占位符支持：{{ 字段 }}、{{ formatTime(beginTime) }}、{{ fixed1(km) }}、{{ getStopDescByMin(min) }}`;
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

  .data_form {
    max-width: 460px;
  }

  .data_control {
    width: 100%;
  }

  .sub_title {
    margin: 4px 0 8px;
    font-size: 13px;
    font-weight: 600;
    color: var(--el-text-color-regular);
  }

  .stop_table {
    max-width: 640px;
  }

  .add_btn {
    margin-top: 12px;
  }

  .chapter_text {
    font-size: 14px;
    line-height: 1.9;
    white-space: pre-wrap;
    color: var(--el-text-color-primary);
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
