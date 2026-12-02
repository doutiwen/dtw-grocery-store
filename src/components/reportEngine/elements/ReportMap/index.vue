<template>
  <div
    class="china_map_wrapper"
    :style="{ '--map-hover-fill': cfg.hover_fill }"
  >
    <!-- 地图标题（HTML 专属，不进入 PDF） -->
    <div
      v-if="cfg.title"
      class="map_title"
    >
      {{ cfg.title }}
    </div>

    <!-- 地图上方：居中、动态展示当前省份数据（hover 时显示，离开隐藏）
         该区域仅用于 HTML 交互，导出 PDF 时只栅格化下方 <svg>，因此不会包含进去 -->
    <div class="data_display">
      <!-- 取数中 / 取数失败时优先提示 -->
      <span
        v-if="loading"
        class="data_tip"
      >加载中...</span>
      <span
        v-else-if="error"
        class="data_tip data_tip_error"
      >{{ error }}</span>
      <span
        v-else-if="hovered_name"
        class="data_text"
      >
        <span class="data_name">{{ hovered_name }}</span>
        <span class="data_value">{{ hovered_value }}</span>
      </span>
    </div>

    <!-- 地图本体：ref 用于导出 PDF 时序列化栅格化 -->
    <svg
      ref="svg_ref"
      class="china_map_svg"
      viewBox="0 0 569 343"
      preserveAspectRatio="xMidYMid meet"
    >
      <rect
        class="map_background"
        :fill="cfg.background"
        width="569"
        height="343"
      />

      <!-- 省份数据用 v-for 循环渲染，每个 path 挂上 hover 事件 -->
      <path
        v-for="(province, index) in provinces"
        :key="province.name + index"
        :d="province.d"
        class="region_path"
        :class="{ region_hovered: hovered_name === province.name }"
        :fill="province.fill_color"
        :stroke="cfg.stroke_color"
        vector-effect="non-scaling-stroke"
        @mouseenter="handle_enter(province, $event)"
        @mousemove="handle_move($event)"
        @mouseleave="handle_leave"
        @click="handle_click(province)"
      />
    </svg>

    <!-- 分级色标说明：优先使用接口返回的比例尺区间，缺失时按 data_step / level_colors 计算（HTML 专属） -->
    <div
      class="legend_bar"
      v-if="cfg.show_legend"
    >
      <span class="legend_item">
        <span
          class="legend_swatch legend_base"
          :style="{ background: cfg.fill }"
        ></span>
        <span class="legend_label">无数据</span>
      </span>
      <span
        v-for="(item, index) in legend_items"
        :key="index"
        class="legend_item"
      >
        <span
          class="legend_swatch"
          :style="{ background: item.color }"
        ></span>
        <span class="legend_label">{{ item.label }}</span>
      </span>
    </div>
  </div>
</template>

<script setup>
  import { ref, computed, onMounted } from 'vue';
  import { provinces as base_provinces } from './provinces_data.js';
  import { resolveTargetDpi, rasterScaleFor } from '../../utils/pdfQuality.js';
  import { resolveSource } from '../../utils/resolveSource.js';

  /**
   * 地图内容元素（SVG 版）
   *
   * HTML：用 svg + path 绘制中国地图，hover 显示省份数据，点击可下钻
   * PDF：优先以矢量方式嵌入（pdfmake 的 svg 节点），任意缩放都清晰；
   *      矢量输出失败时才降级为 PNG 栅格（默认 200 DPI）
   *      hover 数据展示区不在 svg 内，天然不进 PDF
   *
   * 配置（props.config）：
   *   title         标题（HTML 专属）
   *   dataSource    数据源，形状：{ 省份名: 数值 } 或 [{ name, value }]
   *                 也支持同时返回比例尺：{ ranges: [{ range, ratio }] }（如 mileage.mileageDist）
   *   fill          无数据兜底色
   *   hoverFill     hover 高亮色
   *   strokeColor   省界描边色
   *   backgroundColor 地图背景色
   *   showLegend    是否显示分级色标
   *   dataStep      数值分级步长（接口未返回比例尺区间时的兜底）
   *   levelColors   分级颜色数组（长度即级别数）
   *   pdfWidth      导出 PDF 时地图宽度（pt）
   *   pdfVector     是否优先矢量输出（默认 true）
   *   pdfDpi        降级栅格时的目标 DPI（默认 200）
   *   pdfMargin     PDF 中地图外边距
   */
  const props = defineProps({
    config: { type: Object, required: true },
  });

  // 默认六级配色：项目主色 #3b82f6 的蓝色带，浅 -> 深
  // 色带整体收在浅-中区间，避免最深一级压过暗导致省界（深灰蓝）失去对比
  // 六级对应 mileageDist 的 6 个里程区间；接口档位更多时按末色兜底
  const DEFAULT_LEVEL_COLORS = ['#e8f2fe', '#c7e0fd', '#9cc4f8', '#6aa6f2', '#3b82f6', '#2563eb'];

  // ====== 配置归一化（统一在这里补默认值） ======
  const cfg = computed(() => {
    const c = props.config || {};
    return {
      title: c.title || '',
      fill: c.fill || '#e4e7ed',
      hover_fill: c.hoverFill || '#f59e0b',
      stroke_color: c.strokeColor || '#324157',
      background: c.backgroundColor || '#f5f7fa',
      show_legend: c.showLegend !== false,
      data_step: Number(c.dataStep) > 0 ? Number(c.dataStep) : 1000,
      level_colors:
        Array.isArray(c.levelColors) && c.levelColors.length
          ? c.levelColors
          : DEFAULT_LEVEL_COLORS,
      pdf_width: Number(c.pdfWidth) > 0 ? Number(c.pdfWidth) : 480,
      pdf_vector: c.pdfVector !== false,
      pdf_scale: Number(c.pdfScale) > 0 ? Number(c.pdfScale) : 0,
      pdf_margin: c.pdfMargin || [0, 12, 0, 12],
    };
  });

  // ====== 数据获取 ======
  // 统一数据源解析：config.dataSource 可以是同步对象 / 数组 / async 函数 / Promise
  // 具体形态由 config 构建时决定（引擎壳不感知数据层）
  const loading = ref(false);
  const error = ref(null);
  // 省份名 -> 数值 的映射（已归一化）
  const data_map = ref({});
  // 比例尺区间（来自 mileage.mileageDist），有值时图例与分级都改用接口区间
  const range_list = ref([]);

  // provinces_data.js 里的省份简称集合，用于校验/归一化外部数据
  const base_names = new Set(base_provinces.map((p) => p.name));

  /**
   * 把接口返回的多种形状统一成 { 省份名: 数值 }
   * 支持：{ 浙江: 5200 } / [{ name, value }] / { list: [...] } / { data: [...] }
   */
  function normalize_data_map(raw) {
    if (!raw) return {};
    let payload = raw;
    // 数组形态可能被包在 list / data / items 里
    if (!Array.isArray(raw) && typeof raw === 'object') {
      const arr = raw.list || raw.data || raw.items;
      if (Array.isArray(arr)) payload = arr;
    }

    const map = {};
    if (Array.isArray(payload)) {
      payload.forEach((item) => {
        if (!item || typeof item !== 'object') return;
        const name = resolve_province_name(
          item.name ?? item.province ?? item.region ?? item.label
        );
        if (!name) return;
        // value 兜底增加 mileage 字段，兼容 section.mapData 的 { province, mileage } 结构
        const value = Number(item.value ?? item.count ?? item.num ?? item.total ?? item.mileage ?? 0);
        map[name] = Number.isFinite(value) ? value : 0;
      });
      return map;
    }

    Object.keys(payload).forEach((key) => {
      const name = resolve_province_name(key);
      if (!name) return;
      const value = Number(payload[key]);
      map[name] = Number.isFinite(value) ? value : 0;
    });
    return map;
  }

  /**
   * 从接口返回中提取比例尺区间
   * 支持 { ranges: [{ range, ratio }] } / { mileageDist: [...] } / 纯字符串数组
   */
  function normalize_ranges(raw) {
    if (!raw) return [];
    const list = Array.isArray(raw) ? raw : raw.ranges || raw.mileageDist;
    if (!Array.isArray(list)) return [];
    return list
      .map((item) =>
        typeof item === 'string'
          ? { range: item, ratio: null }
          : { range: item?.range ?? item?.label ?? '', ratio: item?.ratio ?? null }
      )
      // 省级数据数组没有 range 字段，会被这里过滤掉
      .filter((item) => item.range);
  }

  /**
   * 省份名归一化：把「浙江省 / 广西壮族自治区 / 香港特别行政区」等全称
   * 转成 provinces_data.js 中使用的简称
   */
  function resolve_province_name(raw_name) {
    if (raw_name === null || raw_name === undefined) return null;
    const name = String(raw_name).trim();
    if (base_names.has(name)) return name;
    const stripped = name.replace(
      /(省|市|特别行政区|壮族自治区|回族自治区|维吾尔自治区|自治区)$/,
      ''
    );
    return base_names.has(stripped) ? stripped : null;
  }

  onMounted(async () => {
    if (!props.config?.dataSource) return;

    loading.value = true;
    try {
      // resolveSource 统一处理：同步对象/数组、async 函数、Promise 都能直接传
      const raw = await resolveSource(props.config.dataSource);
      data_map.value = normalize_data_map(raw);
      // 比例尺优先取接口返回的里程区间，缺失时回退到 dataStep 计算
      range_list.value = normalize_ranges(raw);
    } catch (err) {
      error.value = err?.message || '数据获取失败';
    } finally {
      loading.value = false;
    }
  });

  // 每个省份：名称、路径、实际数值、分级、填充色（随数据/配置响应式更新）
  const provinces = computed(() =>
    base_provinces.map((item) => {
      const raw = data_map.value[item.name] ?? item.data ?? 0;
      const value = typeof raw === 'number' && Number.isFinite(raw) ? raw : 0;
      const level = level_of(value);
      return {
        ...item,
        value,
        level,
        fill_color: level >= 0 ? cfg.value.level_colors[level] : cfg.value.fill,
      };
    })
  );

  // 解析区间文案的数值边界：'0-100KM' → [0,100]，'500KM以上' → [500,Infinity]
  function parse_range_bounds(text) {
    const nums = String(text || '').match(/\d+(\.\d+)?/g) || [];
    if (!nums.length) return [0, Infinity];
    if (nums.length === 1) {
      // 单值时按「以上/以下」判断方向，缺省按上限区间处理
      return /以上|>/.test(text) ? [Number(nums[0]), Infinity] : [0, Number(nums[0])];
    }
    return [Number(nums[0]), Number(nums[1])];
  }

  // 根据数据值计算分级索引：优先接口区间，缺失时回退 floor(value / step)
  function level_of(value) {
    if (!value || value <= 0) return -1; // 无数据 -> 用兜底底色
    if (range_list.value.length) {
      const index = range_list.value.findIndex((item) => {
        const [min, max] = parse_range_bounds(item.range);
        return value >= min && value < max;
      });
      // 超出最后一个区间时归入最高档；颜色不足时按末色兜底
      const fallback = Math.min(range_list.value.length - 1, cfg.value.level_colors.length - 1);
      return index >= 0 ? Math.min(index, cfg.value.level_colors.length - 1) : fallback;
    }
    const level = Math.floor(value / cfg.value.data_step);
    return Math.min(level, cfg.value.level_colors.length - 1);
  }

  const hovered_name = ref('');
  const hovered_value = ref(0);
  const mouse_pos = ref({ x: 0, y: 0 });

  // 生成分级色标第 index 级的区间文案
  // 接口提供比例尺区间时直接使用（如 0-100KM），否则按 dataStep 计算
  function level_label(index) {
    if (range_list.value.length) {
      return range_list.value[index]?.range || '';
    }
    const start = index * cfg.value.data_step;
    if (index >= cfg.value.level_colors.length - 1) {
      return `≥${start}`;
    }
    return `${start}-${(index + 1) * cfg.value.data_step - 1}`;
  }

  // 图例条目：接口有区间时按区间列出，否则按默认色带 + dataStep 生成
  const legend_items = computed(() => {
    if (range_list.value.length) {
      const colors = cfg.value.level_colors;
      return range_list.value.map((item, index) => ({
        label: item.range,
        color: colors[index] || colors[colors.length - 1],
      }));
    }
    return cfg.value.level_colors.map((color, index) => ({
      label: level_label(index),
      color,
    }));
  });

  // hover 进入事件：记录省份名与数据，供上方展示区显示
  function handle_enter(province, event) {
    hovered_name.value = province.name;
    hovered_value.value = province.value;
    mouse_pos.value = { x: event.clientX, y: event.clientY };
  }

  function handle_move(event) {
    mouse_pos.value = { x: event.clientX, y: event.clientY };
  }

  function handle_leave() {
    hovered_name.value = '';
    hovered_value.value = 0;
  }

  const emit = defineEmits(['hover', 'click']);

  function handle_click(province) {
    emit('click', province);
  }

  // ====== PDF 导出接口 ======

  // 地图 SVG 的 DOM 引用
  const svg_ref = ref(null);

  /**
   * 把 SVG 序列化成 PNG dataURL
   * 只克隆 <svg> 本身，因此上方的 hover 数据展示区不会进入 PDF
   */
  function rasterize_svg(svg_el, scale) {
    return new Promise((resolve, reject) => {
      if (!svg_el) {
        reject(new Error('地图 SVG 尚未渲染'));
        return;
      }

      // 深拷贝，避免修改页面上的真实 DOM
      const clone = svg_el.cloneNode(true);
      clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      // 去掉 hover 高亮类，避免把交互态带进 PDF
      clone.querySelectorAll('.region_hovered').forEach((el) => {
        el.classList.remove('region_hovered');
      });

      // 页面的 scoped CSS 不会随序列化走，把背景色等必要样式内联进 SVG
      const style_el = document.createElementNS('http://www.w3.org/2000/svg', 'style');
      style_el.textContent = `.map_background { fill: ${cfg.value.background}; } .region_path { cursor: default; }`;
      clone.insertBefore(style_el, clone.firstChild);

      // 按 viewBox 计算栅格尺寸，scale 越大越清晰
      const vb = (clone.getAttribute('viewBox') || '0 0 569 343').split(/\s+/).map(Number);
      const width = Math.max(1, Math.round(vb[2] * scale));
      const height = Math.max(1, Math.round(vb[3] * scale));

      const xml = new XMLSerializer().serializeToString(clone);
      const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);

      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        // 白底，避免 PDF 中透明区域显示异常
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => reject(new Error('地图 SVG 栅格化失败'));
      img.src = url;
    });
  }

  // 读取 SVG viewBox 宽度（地图源图坐标系宽度，默认 569）
  function read_viewbox_width(svg_el) {
    const vb = (svg_el?.getAttribute('viewBox') || '0 0 569 343').split(/\s+/).map(Number);
    return vb[2] > 0 ? vb[2] : 569;
  }

  /**
   * 构建用于 PDF 矢量嵌入的 SVG 字符串
   * - 只拼地图本体，hover 数据展示区/图例不会进入 PDF
   * - 背景色写成属性（矢量输出不依赖页面 CSS）
   * - 手工拼接替代 cloneNode + XMLSerializer：结构固定，省去 DOM 克隆与序列化开销，
   *   同时避免把 Vue 的 data-v-* 等无关属性带进 PDF；hover 态类名自然不会出现
   */
  function build_pdf_svg() {
    const c = cfg.value;
    const parts = [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 569 343" preserveAspectRatio="xMidYMid meet">',
      `<rect fill="${c.background}" width="569" height="343"/>`,
    ];
    // 每个省份一个 path，保留与 HTML 端一致的填充/描边行为
    provinces.value.forEach((province) => {
      parts.push(
        `<path d="${province.d}" fill="${province.fill_color}" stroke="${c.stroke_color}" vector-effect="non-scaling-stroke"/>`
      );
    });
    parts.push('</svg>');
    return parts.join('');
  }

  /**
   * 根据底色亮度选择文字颜色：深底用白字，浅底用深灰字
   */
  function text_color_for(color) {
    const matched = /^#([0-9a-fA-F]{6})$/.exec(color || '');
    if (!matched) return '#303133';
    const r = parseInt(matched[1].slice(0, 2), 16);
    const g = parseInt(matched[1].slice(2, 4), 16);
    const b = parseInt(matched[1].slice(4, 6), 16);
    // 加权亮度（人眼对绿色更敏感）
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return luminance < 0.6 ? '#ffffff' : '#303133';
  }

  /**
   * 构建 PDF 版图例数据，返回一个单行色带表格
   * 图例在 HTML 中是 svg 之外的 div，不会随地图图片进入 PDF，因此单独生成节点
   */
  function build_legend_pdf() {
    // 关闭图例时不输出
    if (!cfg.value.show_legend) return [];

    const cells = [{ label: '无数据', color: cfg.value.fill }];
    // 与 HTML 图例保持一致：优先使用接口返回的比例尺区间
    legend_items.value.forEach((item) => {
      cells.push({ label: item.label, color: item.color });
    });

    return [
      {
        table: {
          // 等分列宽，铺满内容区
          widths: cells.map(() => '*'),
          body: [
            cells.map((cell) => ({
              text: cell.label,
              fillColor: cell.color,
              color: text_color_for(cell.color),
              fontSize: 8,
              alignment: 'center',
              margin: [0, 4, 0, 4],
            })),
          ],
        },
        layout: 'noBorders',
        margin: [0, 6, 0, 0],
      },
    ];
  }

  defineExpose({
    provinces,
    hovered_name,
    hovered_value,
    /**
     * 导出 PDF：地图 + 图例色带
     * 清晰度策略（元素自行决定）：
     *   1. 优先矢量嵌入（pdfmake svg 节点）—— 任意缩放都清晰，体积也更小
     *   2. 矢量失败时降级为 PNG 栅格，按「放置宽度 × 目标 DPI」反算倍数（默认 200 DPI）
     *
     * @param {Object} ctx 引擎传入的渲染上下文（含 contentWidth / defaultDpi）
     */
    async toPdf(ctx) {
      const legend = build_legend_pdf();

      // 1. 矢量优先
      if (cfg.value.pdf_vector) {
        try {
          return [
            {
              svg: build_pdf_svg(),
              width: cfg.value.pdf_width,
              alignment: 'center',
              margin: cfg.value.pdf_margin,
            },
            // 图例单独以 pdfmake 表格呈现，保证归档文件里颜色含义可读
            ...legend,
          ];
        } catch (err) {
          console.error('[ReportMap.toPdf] 矢量输出失败，降级为栅格:', err);
        }
      }

      // 2. 降级：栅格化
      try {
        const dpi = resolveTargetDpi(props.config, ctx, 200);
        // 显式配置 pdfScale 时优先使用，否则按目标 DPI 反算
        const scale =
          cfg.value.pdf_scale ||
          rasterScaleFor({
            width_pt: cfg.value.pdf_width,
            dpi,
            source_width: read_viewbox_width(svg_ref.value),
          });
        const png_data = await rasterize_svg(svg_ref.value, scale);
        return [
          {
            image: png_data,
            width: cfg.value.pdf_width,
            alignment: 'center',
            margin: cfg.value.pdf_margin,
          },
          ...legend,
        ];
      } catch (err) {
        console.error('[ReportMap.toPdf] 地图截图失败:', err);
        return { text: '[地图导出失败: ' + err.message + ']', color: 'red' };
      }
    },
  });
</script>

<style lang="scss" scoped>
  .china_map_wrapper {
    position: relative;
    display: inline-block;
    width: 100%;
  }

  /* 地图标题（HTML 专属） */
  .map_title {
    font-size: 14px;
    font-weight: 500;
    color: #303133;
    margin-bottom: 8px;
  }

  /* 上方动态数据展示区：居中，固定高度避免地图跳动 */
  .data_display {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 44px;
    margin-bottom: 8px;
    border: 1px dashed #dcdfe6;
    border-radius: 8px;
    background: #f5f7fa;
    font-size: 16px;
    color: #303133;
  }

  .data_tip {
    font-size: 14px;
    color: #909399;
  }

  .data_tip_error {
    color: #f56c6c;
  }

  .data_text {
    display: inline-flex;
    align-items: baseline;
    gap: 10px;
  }

  .data_name {
    font-weight: 700;
    color: #303133;
  }

  .data_value {
    font-weight: 600;
    color: #3b82f6;
    font-variant-numeric: tabular-nums;
  }

  .china_map_svg {
    display: block;
    width: 100%;
    height: auto;
  }

  .map_background {
    fill: #f5f7fa;
  }

  .region_path {
    cursor: pointer;
    transition: fill 0.2s ease;
  }

  .region_path:hover {
    /* hover 高亮色通过 CSS 变量注入，避免在 style 中依赖 computed 解包 */
    fill: var(--map-hover-fill);
  }

  .region_hovered {
    filter: brightness(1.05) saturate(1.2);
  }

  /* 分级色标说明 */
  .legend_bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
    margin-top: 10px;
    font-size: 12px;
    color: #606266;
  }

  .legend_item {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  .legend_swatch {
    width: 12px;
    height: 12px;
    border-radius: 3px;
    flex-shrink: 0;
  }

  .legend_base {
    border: 1px solid #dcdfe6;
  }
</style>
