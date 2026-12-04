<template>
  <div class="ai-demo">
    <header class="ai-demo-header">
      <div class="title-wrap">
        <h1>AI 报告生成 · 可行性验证</h1>
        <span class="tip">
          浏览器内本地模型（WebLLM + WebGPU）· 仅做语言组织，数字必须来自事实层
        </span>
      </div>
      <router-link
        class="back"
        to="/index"
      >
        返回首页
      </router-link>
    </header>

    <main class="ai-demo-main">
      <!-- 左栏：环境、模型、数据 -->
      <div class="scroll-col">
        <section class="panel">
          <h2>01 环境自检</h2>
          <div class="row">
            <select v-model="modelId">
              <option value="Qwen2.5-0.5B-Instruct-q4f16_1-MLC">
                Qwen2.5-0.5B（最快，质量最弱）
              </option>
              <option value="Qwen2.5-1.5B-Instruct-q4f16_1-MLC">Qwen2.5-1.5B（推荐先测）</option>
              <option value="Qwen2.5-3B-Instruct-q4f16_1-MLC">Qwen2.5-3B（质量更好，更慢）</option>
            </select>
          </div>
          <div class="row">
            <select v-model="sourceMode">
              <option value="mirror">下载源：hf-mirror + jsDelivr（推荐）</option>
              <option value="ghproxy">下载源：hf-mirror + ghfast.top（备用）</option>
              <option value="official">下载源：官方（需能访问 HuggingFace / GitHub）</option>
            </select>
          </div>
          <div class="row">
            <button
              class="primary"
              :disabled="loading"
              @click="loadModel"
            >
              加载模型
            </button>
            <button @click="resetData">重置数据</button>
          </div>
          <progress
            v-if="loading"
            :value="progress"
            max="1"
          ></progress>
          <div
            class="status"
            :class="statusType"
          >
            {{ statusText }}
            <span
              v-if="loading"
              class="elapsed"
            >
              已等待 {{ elapsed }}s
            </span>
          </div>
          <div class="hint">{{ envText }}</div>
          <div
            v-if="sourceInfo"
            class="hint"
          >
            下载源：{{ sourceInfo }}
          </div>
        </section>

        <section class="panel">
          <h2>02 输入数据（可直接改数字）</h2>
          <textarea
            v-model="rawText"
            spellcheck="false"
          ></textarea>
          <div class="hint">默认填入 mockReportData.js，修改后基线会实时重算。</div>
        </section>
      </div>

      <!-- 右栏：输出对比 -->
      <div class="scroll-col">
        <section class="panel">
          <h2>03 运行</h2>
          <div class="row">
            <button
              class="primary"
              :disabled="!ready || generating"
              @click="generate"
            >
              生成分析结论
            </button>
            <button
              :disabled="!generating"
              @click="stopGenerate"
            >
              停止
            </button>
            <button @click="showPrompt = !showPrompt">查看提示词</button>
            <button @click="showRaw = !showRaw">查看模型原文</button>
          </div>
          <div class="metrics">
            <div class="metric">
              <b>{{ mFirst }}</b>
              <span>首字延迟</span>
            </div>
            <div class="metric">
              <b>{{ mTotal }}</b>
              <span>总耗时</span>
            </div>
            <div class="metric">
              <b>{{ mSpeed }}</b>
              <span>估算速度</span>
            </div>
            <div class="metric">
              <b>{{ mChars }}</b>
              <span>输出字数</span>
            </div>
          </div>
          <div
            class="out"
            :class="{ empty: !aiText }"
          >
            {{ aiText || '尚未生成。' }}
          </div>
          <!-- 用 div 而非 <pre>：prettier 对空白敏感的 pre 会把闭合标签的 > 换行，与 eslint 冲突 -->
          <div
            v-if="showRaw"
            class="prompt"
          >
            {{ rawModelText || '尚未生成' }}
          </div>
          <div
            v-if="showPrompt"
            class="prompt"
          >
            {{ promptText }}
          </div>
        </section>

        <section class="panel">
          <h2>04 模板引擎基线（现有实现，用于对比）</h2>
          <div class="out base">{{ baselineText }}</div>
        </section>
      </div>
    </main>
  </div>
</template>

<script setup>
  import { computed, onMounted, ref } from 'vue';
  import ReportTextEngine from './reportTextEngine.js';
  import reportText from './reportConfig.js';
  import mockReportData from './mockReportData.js';

  /** 原始数据文本，允许现场改数字 */
  const rawText = ref(JSON.stringify(mockReportData, null, 2));

  /** 模型选择与运行状态 */
  const modelId = ref('Qwen2.5-1.5B-Instruct-q4f16_1-MLC');
  /** 下载源预设：国内网络下 HuggingFace 与 raw.githubusercontent 均不可达 */
  const sourceMode = ref('mirror');
  const loading = ref(false);
  const ready = ref(false);
  const generating = ref(false);
  const progress = ref(0);
  const elapsed = ref(0);
  const statusText = ref('等待加载');
  const statusType = ref('');
  const envText = ref('');
  const sourceInfo = ref('');

  /** 输出内容与指标 */
  const aiText = ref('');
  const promptText = ref('');
  const showPrompt = ref(false);
  const rawModelText = ref('');
  const showRaw = ref(false);
  const mFirst = ref('—');
  const mTotal = ref('—');
  const mSpeed = ref('—');
  const mChars = ref('—');

  /** WebLLM 引擎实例：不做响应式，避免 Proxy 包住大对象 */
  let engine = null;

  /** 提示词：只让模型写“总结 + 每段停车点评”，其余正文由文本引擎生成 */
  const SYSTEM_PROMPT = [
    '你是一名车辆行驶安全分析师。只输出下面两部分内容，不要前言、结尾，也不要 Markdown 符号（不要 **、#、-）。',
    '',
    '【总结】',
    '用 100-130 字概括本次行程：统计时段、累计里程、累计行驶时长、累计停车时长、最高车速，',
    '以及事实中实际存在的风险类型（疲劳驾驶、超速、夜间行驶、数据中断）。不存在的风险一律不要提。',
    '',
    '【逐段点评】',
    '按事实中“停车分段”的顺序，每段输出一行，格式为“序号. 点评”，序号与事实中的序号一致。',
    '每行 20-40 字，说明该段停车的时长特点、所处时段，以及它对整体行程的影响，不要臆测具体地点或原因。',
    '“停车段数”是几，就必须输出几行，不得多写、少写或合并。',
    '',
    '硬性规则：',
    '1. 所有数字必须原样取自事实 JSON，禁止新增、换算或四舍五入；',
    '2. 禁止提及事实中不存在的告警类型、地点、人员或原因；',
    '3. 除【总结】和【逐段点评】两部分外，不要输出任何其他内容。',
  ].join('\n');

  /** 模板引擎基线：数据一改就重算 */
  const baselineText = computed(() => {
    try {
      return reportText.render(JSON.parse(rawText.value));
    } catch (e) {
      return `数据解析失败：${e.message}`;
    }
  });

  /** 把原始数据整理成给模型看的小 JSON（事实层，只给模型需要的那部分） */
  function buildFacts(raw) {
    const fmt = ReportTextEngine.formatTime;
    const meta = raw.meta || {};
    const stat = raw.stat || {};
    const stops = Array.isArray(raw.stopList) ? raw.stopList : [];
    const maxStop = stops.length
      ? stops.reduce((a, b) => (a.durationMin > b.durationMin ? a : b), stops[0])
      : null;
    const num = (v) => Number(v ?? 0).toFixed(1);
    // 用中点小时判断该段停车是否处于夜间（22:00 ~ 次日 05:00）
    const isNight = (s, e) => {
      const h = new Date((s + e) / 2).getHours();
      return h >= 22 || h < 5 ? '是' : '否';
    };

    return {
      车牌: meta.plate || '未知',
      开始时间: fmt(meta.startTime),
      结束时间: fmt(meta.endTime),
      累计里程_公里: num(stat.totalDistanceKm),
      累计行驶时长_分钟: num(stat.totalDriveMin),
      累计停车时长_分钟: num(stat.totalStopMin),
      最高车速_kmh: num(stat.maxSpeed),
      停车段数: stops.length,
      停车分段: stops.map((s, index) => ({
        序号: index + 1,
        开始: fmt(s.startTime),
        结束: fmt(s.endTime),
        时长_分钟: num(s.durationMin),
        是否夜间: isNight(s.startTime, s.endTime),
      })),
      最长停车段: maxStop
        ? {
            开始: fmt(maxStop.startTime),
            结束: fmt(maxStop.endTime),
            时长_分钟: num(maxStop.durationMin),
            时长_分钟_取整: String(Math.round(maxStop.durationMin)),
          }
        : '无',
      告警统计: {
        超速_次: (raw.overSpeedList || []).length,
        疲劳驾驶_次: (raw.fatigueList || []).length,
        夜间行驶_条: (raw.nightDriveList || []).length,
        数据中断_段: (raw.gapAbnormalList || []).length,
      },
    };
  }

  /** 解析模型输出：【总结】+【逐段点评】 */
  function parseModelOutput(text) {
    const [head, tail] = text.split('【逐段点评】');
    const summary = (head || '').replace('【总结】', '').trim();
    const comments = (tail || '')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => line.replace(/^[-*]?\s*\d+\s*[.、)．]\s*/, '').trim())
      .filter(Boolean);
    return { summary, comments };
  }

  /** 引擎拼装：结构、汇总、停车明细、告警结论都来自文本引擎，模型只插入总结与点评 */
  function assembleReport(raw, summary, comments) {
    const chapters = reportText.renderChapters(raw);
    const stops = Array.isArray(raw.stopList) ? raw.stopList : [];

    // 分隔符取自 reportConfig，避免两处硬编码不一致
    const stopChapter = reportText.spec?.chapters?.find((c) => c.chapterKey === 'stopItemList');
    const sep = stopChapter?.listConfig?.itemSeparator ?? '\n——————\n';

    const blocks = chapters.stopItemList ? chapters.stopItemList.split(sep) : [];
    const stopSection = stops.length
      ? blocks.map((block, i) => (comments[i] ? `${block}\n小结：${comments[i]}` : block)).join(sep)
      : chapters.stopItemList;

    return [
      summary || chapters.overview, // 模型总结解析失败时回退引擎概述
      chapters.mainDrivePeriod,
      chapters.mileageSummary,
      stopSection,
      chapters.stopSummaryFragment,
      chapters.safetySummary,
      chapters.finalRemark,
    ]
      .filter((section) => section && section.trim())
      .join('\n');
  }

  /** 环境自检：WebGPU 与 GPU 信息 */
  async function checkEnv() {
    const chrome = navigator.userAgent.match(/Chrome\/(\d+)/);
    const firefox = navigator.userAgent.match(/Firefox\/(\d+)/);
    const parts = [];
    if (chrome) parts.push(`Chromium ${chrome[1]}`);
    else if (firefox) parts.push(`Firefox ${firefox[1]}`);
    else parts.push('未知内核');
    parts.push(`WebGPU：${navigator.gpu ? '支持' : '不支持'}`);

    try {
      const adapter = navigator.gpu && (await navigator.gpu.requestAdapter());
      const info = adapter && adapter.info;
      if (info && (info.vendor || info.architecture)) {
        parts.push(`GPU：${[info.vendor, info.architecture].filter(Boolean).join(' / ')}`);
      } else if (adapter) {
        parts.push('GPU：已获取适配器');
      }
    } catch (e) {
      parts.push('GPU：适配器获取失败');
    }
    envText.value = parts.join(' · ');
  }

  /**
   * 下载源预设
   * - 权重：预置地址是 huggingface.co，国内不通
   * - 模型库 wasm：预置地址是 raw.githubusercontent.com，国内不通
   */
  const SOURCE_PRESETS = {
    mirror: { hf: 'https://hf-mirror.com', lib: 'jsdelivr', label: 'hf-mirror + jsDelivr' },
    ghproxy: { hf: 'https://hf-mirror.com', lib: 'ghfast', label: 'hf-mirror + ghfast.top' },
    official: { hf: 'https://huggingface.co', lib: 'raw', label: '官方源' },
  };

  /** raw.githubusercontent.com/<owner>/<repo>/<ref>/<path> → jsDelivr 的 GitHub 镜像 */
  function toJsdelivr(url) {
    const m = url.match(/^https:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/([^/]+)\/(.+)$/);
    return m ? `https://cdn.jsdelivr.net/gh/${m[1]}/${m[2]}@${m[3]}/${m[4]}` : url;
  }

  /** raw.githubusercontent.com → ghfast.top 代理 */
  function toGhProxy(url) {
    return `https://ghfast.top/${url}`;
  }

  /** 按预设重写权重与模型库地址，并把最终使用的域名回显到界面 */
  function buildAppConfig(webllm) {
    const preset = SOURCE_PRESETS[sourceMode.value];
    const base = webllm.prebuiltAppConfig;
    const modelList = base.model_list.map((m) => ({
      ...m,
      model:
        typeof m.model === 'string'
          ? m.model.replace('https://huggingface.co', preset.hf)
          : m.model,
      model_lib:
        preset.lib === 'jsdelivr'
          ? toJsdelivr(m.model_lib)
          : preset.lib === 'ghfast'
            ? toGhProxy(m.model_lib)
            : m.model_lib,
    }));

    const record = modelList.find((m) => m.model_id === modelId.value);
    sourceInfo.value = record
      ? `${preset.label}｜权重 ${new URL(record.model).host}｜模型库 ${new URL(record.model_lib).host}`
      : preset.label;

    return { ...base, model_list: modelList };
  }

  /** web-llm 运行时本身约 6MB，CDN 不通时换备用地址 */
  const RUNTIME_CDN = [
    'https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.89/+esm',
    'https://esm.run/@mlc-ai/web-llm',
  ];

  async function importWebLLM() {
    let lastErr;
    for (const url of RUNTIME_CDN) {
      try {
        return await import(/* @vite-ignore */ url);
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr;
  }

  /** 加载模型（首次会下载 1~2GB 权重） */
  async function loadModel() {
    if (!navigator.gpu) {
      setStatus(
        '当前浏览器不支持 WebGPU，无法运行本地模型（需 Chromium 113+ 且开启硬件加速）',
        'err'
      );
      return;
    }
    loading.value = true;
    ready.value = false;
    progress.value = 0;
    elapsed.value = 0;
    const startedAt = Date.now();
    // 下载/编译期间定时刷新等待秒数，进度条不动时也能判断是否还活着
    const timer = setInterval(() => {
      elapsed.value = Math.round((Date.now() - startedAt) / 1000);
    }, 500);

    try {
      setStatus('正在加载 WebLLM 运行时（约 6MB，首次较慢）…');
      const webllm = await importWebLLM();

      const appConfig = buildAppConfig(webllm);
      setStatus('运行时就绪，开始下载模型…');

      engine = await webllm.CreateMLCEngine(modelId.value, {
        appConfig,
        initProgressCallback: (report) => {
          progress.value = report.progress || 0;
          setStatus(report.text || '加载中…');
        },
      });

      ready.value = true;
      setStatus(`模型就绪：${modelId.value}`, 'ok');
    } catch (e) {
      setStatus(`加载失败：${e?.message || e}`, 'err');
    } finally {
      clearInterval(timer);
      loading.value = false;
    }
  }

  /** 生成分析文本（流式输出，实时统计耗时） */
  async function generate() {
    if (!engine || generating.value) return;

    let raw;
    try {
      raw = JSON.parse(rawText.value);
    } catch (e) {
      setStatus(`数据不是合法 JSON：${e.message}`, 'err');
      return;
    }

    const facts = buildFacts(raw);
    const stopCount = facts.停车段数;
    const userPrompt = `事实数据（JSON）：\n${JSON.stringify(facts, null, 2)}\n\n请按要求输出【总结】与【逐段点评】。`;
    promptText.value = `【system】\n${SYSTEM_PROMPT}\n\n【user】\n${userPrompt}`;

    generating.value = true;
    aiText.value = '';
    rawModelText.value = '';
    mFirst.value = '…';
    mTotal.value = '…';
    mSpeed.value = '…';
    mChars.value = '…';
    setStatus('生成中…');

    const t0 = performance.now();
    let firstAt = 0;
    let text = '';

    try {
      const stream = await engine.chat.completions.create({
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: userPrompt },
        ],
        temperature: 0, // 温度置零，便于观察同输入下的稳定性
        max_tokens: 600, // 只要“总结 + 每段一句话”，不需要长输出
        stream: true,
      });

      for await (const chunk of stream) {
        const delta = chunk.choices?.[0]?.delta?.content || '';
        if (!delta) continue;
        if (!firstAt) {
          firstAt = performance.now();
          mFirst.value = `${((firstAt - t0) / 1000).toFixed(2)} s`;
        }
        text += delta;
        aiText.value = text; // 生成过程中先展示模型原始输出
      }

      const total = (performance.now() - t0) / 1000;
      // 中文按 1 字≈1 token 粗估，只看量级
      const estTokens =
        (text.match(/[\u4e00-\u9fa5]/g) || []).length + Math.ceil(text.length * 0.1);

      // 解析模型输出后，交给文本引擎拼装成完整报告
      const { summary, comments } = parseModelOutput(text);
      rawModelText.value = text;
      aiText.value = assembleReport(raw, summary, comments);

      mTotal.value = `${total.toFixed(2)} s`;
      mChars.value = `${text.length} 字`; // 模型实际输出字数（决定耗时）
      mSpeed.value = total > 0 ? `${(estTokens / total).toFixed(1)} tok/s` : '—';
      const missParts = [];
      if (!summary) missParts.push('总结未解析');
      if (comments.length < stopCount) missParts.push(`点评 ${comments.length}/${stopCount} 段`);
      setStatus(
        missParts.length
          ? `生成完成，但存在缺失：${missParts.join('，')}（已用引擎文案回退）`
          : `生成完成：总结 1 段 + 点评 ${comments.length} 段，共 ${text.length} 字`,
        missParts.length ? 'err' : 'ok'
      );
    } catch (e) {
      setStatus(`生成失败：${e?.message || e}`, 'err');
      if (!text) aiText.value = '（无输出）';
    } finally {
      generating.value = false;
    }
  }

  /** 中断当前生成 */
  function stopGenerate() {
    if (engine) engine.interruptGenerate();
  }

  /** 恢复成 mock 数据 */
  function resetData() {
    rawText.value = JSON.stringify(mockReportData, null, 2);
    setStatus('已重置为 mockReportData');
  }

  function setStatus(msg, type = '') {
    statusText.value = msg;
    statusType.value = type;
  }

  onMounted(checkEnv);
</script>

<style scoped>
  /* 演示页样式：仅用于本机验证 */
  .ai-demo {
    --panel: #fff;
    --panel-2: #f5f6f8;
    --line: #e4e7ed;
    --muted: #8b93a3;
    --brand: #0f9d58;
    /* 固定为一屏高，页面自身不滚动，交给左右两列内部滚动 */
    height: 100vh;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    padding: 16px 24px;
    background: #f2f3f5;
    color: #1f2430;
    font-size: 14px;
    line-height: 1.6;
  }
  .ai-demo,
  .ai-demo * {
    box-sizing: border-box;
  }
  .ai-demo-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
    flex: none;
    margin-bottom: 16px;
  }
  .ai-demo-header h1 {
    font-size: 17px;
    margin: 0;
    font-weight: 600;
  }
  .ai-demo-header .tip {
    display: block;
    color: var(--muted);
    font-size: 12px;
  }
  .ai-demo-header .back {
    color: var(--brand);
    text-decoration: none;
    font-size: 13px;
  }
  .ai-demo-main {
    display: grid;
    grid-template-columns: 380px 1fr;
    gap: 16px;
    align-items: start;
    flex: 1;
    min-height: 0; /* 让 grid 子项能在 flex 容器内收缩，否则内部滚动不生效 */
    overflow: hidden;
  }
  /* 左/右两列各自的滚动区 */
  .scroll-col {
    height: 100%;
    overflow-y: auto;
    padding-right: 6px;
  }
  .panel {
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 10px;
    padding: 16px;
    margin-bottom: 16px;
  }
  .panel h2 {
    font-size: 13px;
    font-weight: 600;
    margin: 0 0 12px;
    color: var(--muted);
    letter-spacing: 0.04em;
  }
  .row {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    margin-bottom: 12px;
  }
  select,
  textarea,
  button {
    font: inherit;
    color: inherit;
    background: var(--panel-2);
    border: 1px solid var(--line);
    border-radius: 6px;
  }
  select {
    padding: 6px 8px;
    flex: 1;
    min-width: 150px;
  }
  textarea {
    width: 100%;
    height: 300px;
    padding: 10px;
    font:
      12px/1.5 ui-monospace,
      Consolas,
      monospace;
    resize: vertical;
  }
  button {
    padding: 6px 14px;
    cursor: pointer;
  }
  button:hover:not(:disabled) {
    border-color: var(--brand);
    color: var(--brand);
  }
  button.primary {
    background: var(--brand);
    border-color: var(--brand);
    color: #fff;
    font-weight: 600;
  }
  button:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  progress {
    width: 100%;
    height: 6px;
  }
  .status {
    font-size: 12px;
    color: var(--muted);
    margin-top: 8px;
    min-height: 18px;
    word-break: break-all;
  }
  .status .elapsed {
    margin-left: 8px;
    color: #b0b6c3;
    font-variant-numeric: tabular-nums;
  }
  .status.err {
    color: #e8463a;
  }
  .status.ok {
    color: var(--brand);
  }
  .hint {
    font-size: 12px;
    color: var(--muted);
    margin-top: 8px;
  }
  .metrics {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    margin-bottom: 12px;
  }
  .metric {
    background: var(--panel-2);
    border: 1px solid var(--line);
    border-radius: 6px;
    padding: 6px 12px;
    min-width: 110px;
  }
  .metric b {
    display: block;
    font-size: 16px;
    font-weight: 600;
  }
  .metric span {
    font-size: 11px;
    color: var(--muted);
  }
  .out {
    white-space: pre-wrap;
    word-break: break-word;
    background: var(--panel-2);
    border: 1px solid var(--line);
    border-radius: 6px;
    padding: 12px;
    min-height: 220px;
    /* 长文本在框内滚动，避免把下方“模板基线”挤出可视区 */
    max-height: 38vh;
    overflow-y: auto;
    font-size: 13.5px;
    line-height: 1.85;
  }
  .out.empty {
    color: var(--muted);
  }
  .out.base {
    font-size: 13px;
  }
  .prompt {
    white-space: pre-wrap;
    font:
      12px/1.6 ui-monospace,
      Consolas,
      monospace;
    color: var(--muted);
    background: var(--panel-2);
    border: 1px solid var(--line);
    border-radius: 6px;
    padding: 10px;
    max-height: 220px;
    overflow: auto;
    /* 原先 <pre> 自带 12px 下边距，换 div 后这里补回来 */
    margin: 8px 0 12px;
  }
  @media (max-width: 1100px) {
    /* 窄屏改回整页滚动，避免内容被固定高度裁掉 */
    .ai-demo {
      height: auto;
      overflow: visible;
    }
    .ai-demo-main {
      grid-template-columns: 1fr;
      overflow: visible;
    }
    .scroll-col {
      height: auto;
      overflow: visible;
      padding-right: 0;
    }
    .out {
      max-height: none;
    }
  }
</style>
