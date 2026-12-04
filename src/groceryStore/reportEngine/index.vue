<template>
  <div class="pdf-report-engine">
    <!-- 报告预览统一使用 Element Plus 滚动容器，锚点定位也基于它 -->
    <el-scrollbar
      ref="scrollbarRef"
      class="report-scrollbar"
    >
      <div class="report-body">
        <!-- 目录锚点：以章节名作为目录项，固定在内容区左侧留白处，随预览区滚动保持可见 -->
        <div
          v-if="chapterAnchors.length && scrollContainer"
          class="report-anchor"
        >
          <div class="report-anchor-panel">
            <div class="report-anchor-title">目录</div>
            <el-anchor
              direction="vertical"
              :container="scrollContainer"
              :offset="8"
            >
              <el-anchor-link
                v-for="item in chapterAnchors"
                :key="item.id"
                :href="`#${item.id}`"
                :title="item.name"
              />
            </el-anchor>
          </div>
        </div>

        <!-- 封面：仅在 DOM 中挂载以收集元素 ref（用于 PDF 导出），HTML 界面不展示 -->
        <div
          v-if="config.cover"
          class="report-cover-ref"
          aria-hidden="true"
        >
          <component
            v-for="(el, eIdx) in config.cover.elements"
            :is="resolveElementType(el.type)"
            :ref="(el) => registerElementRef(el, 'cover', eIdx)"
            :config="el.config"
            :key="`cover-${eIdx}`"
          />
        </div>

        <!-- 渲染章节和元素 -->
        <template
          v-for="(section, sIdx) in config.chapters"
          :key="sIdx"
        >
          <section
            :id="`report-chapter-${sIdx}`"
            class="report-section"
          >
            <!-- 章节标题（id 与左侧目录锚点对应） -->
            <h2 class="section-title">{{ section.name }}</h2>
            <!-- 章节内元素：动态组件（同步解析） -->
            <component
              v-for="(el, eIdx) in section.elements"
              :is="resolveElementType(el.type)"
              :ref="(el) => registerElementRef(el, sIdx, eIdx)"
              :config="el.config"
              :key="`${sIdx}-${eIdx}`"
            />
          </section>
        </template>
      </div>
    </el-scrollbar>
  </div>
</template>

<script setup>
  /**
   * 报告引擎壳组件（reportEngine 入口）
   *
   * 职责：
   *  1. 接收 PDFReportConfig（含完整章节定义和各元素的数据源配置）
   *  2. 按章节 → 元素 顺序动态渲染 Vue 组件
   *  3. 收集所有子元素 ref（用于导出时调 toPdf）
   *  4. 触发 exportPdf 流程
   *
   * 注意：引擎壳完全不感知数据层——config 中各元素的数据源配置（无论是同步数据、
   *  async 函数、还是外部 fetcher 引用），都由元素组件自己解析和处理。
   * 引擎壳只负责"渲染 + 收集 ref + 导出"三件事。
   */
  import { ref, shallowRef, computed, onMounted, nextTick } from 'vue';
  import { ElMessage } from 'element-plus';
  import { exportPdf } from './pdfExporter.js';
  import { resolveElementType } from './elementRegistry.js';
  import { warmupFonts } from './configs/fonts.js';

  const props = defineProps({
    /** 完整的报告配置（含章节、元素定义、各元素数据源配置） */
    config: { type: Object, required: true },
  });

  // ====== 目录锚点 ======
  // 章节标题即目录项，id 与 section 上绑定的 id 一致
  const chapterAnchors = computed(() =>
    (props.config.chapters || []).map((section, idx) => ({
      id: `report-chapter-${idx}`,
      name: section.name,
    }))
  );

  const scrollbarRef = ref(null);
  // el-scrollbar 的 wrap 元素才是实际滚动容器：锚点高亮与点击滚动都基于它
  const scrollContainer = ref(null);

  onMounted(async () => {
    // wrapRef 在 el-scrollbar 内部子组件挂载后才可用，nextTick 等子组件渲染完
    await nextTick();
    // 优先用 el-scrollbar 暴露的 wrapRef，拿不到则降级直接在 DOM 里找内部滚动层
    const wrap = scrollbarRef.value?.wrapRef || scrollbarRef.value?.$el?.querySelector?.('.el-scrollbar__wrap');
    scrollContainer.value = wrap || null;
    // 强制滚动到顶部：组件被 :key 重建后，重置新容器的位置
    // 优先用 el-scrollbar 公开 setScrollTop API（能正确更新内部状态），降级才直接操作 DOM
    if (scrollbarRef.value?.setScrollTop) {
      scrollbarRef.value.setScrollTop(0);
    } else if (scrollContainer.value) {
      scrollContainer.value.scrollTop = 0;
    }

    // 预览挂载后后台预热中文字体，把字体下载/转换从「点击导出」阶段挪走
    warmupFonts();
  });

  // ====== 收集所有元素 ref ======
  const elementRefs = shallowRef({});

  // sectionKey 为章节下标；封面使用 'cover' 前缀，避免与章节元素 ref 冲突
  const registerElementRef = (el, sectionKey, eIdx) => {
    const key = `${sectionKey}-${eIdx}`;
    if (el) {
      elementRefs.value[key] = el;
    } else {
      delete elementRefs.value[key];
    }
  };

  // ====== 导出 PDF ======
  const exporting = ref(false);

  /**
   * 导出 PDF
   * @param {Object} [options] 导出选项，透传给 exportPdf
   * @param {Function} [options.onChapter] 每个章节开始导出时的回调，用于外部更新进度提示
   */
  const handleExport = async (options = {}) => {
    if (exporting.value) return;
    exporting.value = true;
    try {
      await exportPdf(props.config, elementRefs.value, options);
      ElMessage.success('PDF 导出成功');
    } catch (err) {
      console.error('[ReportEngine] 导出 PDF 失败:', err);
      ElMessage.error(`导出失败: ${err.message}`);
    } finally {
      exporting.value = false;
    }
  };

  // 暴露导出方法和 scrollbarRef，方便外部（父组件）在重建后重置滚动位置
  defineExpose({ handleExport, elementRefs, scrollbarRef });
</script>

<style scoped>
  /* 引擎占满预览区高度，内部滚动完全交给 el-scrollbar */
  .pdf-report-engine {
    height: 100%;
  }

  .report-scrollbar {
    height: 100%;
  }

  /* 正文列保持原有 900px 居中与内边距 */
  .report-body {
    padding: 16px;
    max-width: 900px;
    margin: 0 auto;
    box-sizing: border-box;
  }

  .report-section {
    margin-bottom: 32px;
  }

  /* 封面仅用于导出取 ref，HTML 界面不展示 */
  .report-cover-ref {
    display: none;
  }

  /* 目录锚点：粘在预览区顶部，左移出正文列，落在内容区左侧留白处 */
  .report-anchor {
    position: sticky;
    top: 16px;
    /* 高度为 0，不占正文版面：面板整体溢出到正文列左侧留白处 */
    height: 0;
    width: 160px;
    /* 左移自身宽度 + 16px 间距，使目录贴着正文列左侧 */
    margin-left: -176px;
    z-index: 10;
  }

  .report-anchor-panel {
    padding: 10px 8px;
    background: #ffffff;
    border: 1px solid #ebeef5;
    border-radius: 8px;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.04);
  }

  .report-anchor-title {
    margin: 0 8px 6px;
    padding-bottom: 8px;
    border-bottom: 1px solid #ebeef5;
    font-size: 14px;
    font-weight: 600;
    color: #303133;
  }

  /* 章节名较长时缩小字号，避免目录过高或频繁换行 */
  .report-anchor :deep(.el-anchor__link) {
    font-size: 12px;
    line-height: 1.5;
  }

  /* 窄屏时左侧留白不足，隐藏目录避免遮挡正文 */
  @media (max-width: 1400px) {
    .report-anchor {
      display: none;
    }
  }

  .section-title {
    font-size: 20px;
    font-weight: 600;
    margin: 0 0 16px 0;
    padding-bottom: 8px;
    border-bottom: 2px solid #3b82f6;
    color: #303133;
  }
</style>
