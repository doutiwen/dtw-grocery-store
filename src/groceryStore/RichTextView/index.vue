<template>
  <!--
    以下 v-html 注入的是经 DOMPurify 净化的白名单 HTML，不含脚本/事件属性等可执行内容，故豁免：
      - vue/no-v-html：本组件即"安全渲染富文本"用途本身；
      - vue/no-v-text-v-html-on-component：as 仅允许传原生标签（div/span/article 等），不存在覆盖 Vue 组件内容的问题。
  -->
  <!-- eslint-disable vue/no-v-html, vue/no-v-text-v-html-on-component -->
  <component
    :is="as"
    class="rich-text-view"
    :class="{ 'rich-text-view--empty': !safeContent, 'rich-text-view--plain': !basicStyle }"
    v-html="renderContent"
  ></component>
  <!-- eslint-enable vue/no-v-html, vue/no-v-text-v-html-on-component -->
</template>

<script setup>
  /**
   * RichTextView 安全富文本渲染组件
   *
   * 【组件功能】
   * 使用 DOMPurify 对富文本 HTML 进行白名单净化后再渲染，替代裸 v-html 的使用，
   * 在保留后台编辑器（wangEditor）产出内容样式的同时，剥离其中的脚本、事件属性、
   * javascript: 协议等可执行危险内容，防止存储型/反射型 XSS。
   *
   * 【安全说明】
   * 1. DOMPurify 默认白名单会剔除 <script>、on* 事件属性，并拦截 javascript: 等危险协议；
   *    同时默认放行 style/class 属性，因此 wangEditor 输出的颜色、背景、字号等内联格式得以保留。
   * 2. 组件额外通过 FORBID_TAGS 显式禁止 style/script/iframe/表单控件等标签（库默认已处理，
   *    此处为版本无关的显式兜底，防止未来依赖升级改变默认行为）。
   * 3. 占位文案（emptyText）按纯文本转义后注入，即使传入了带标签的字符串也不会被当作 HTML 执行。
   * 4. 若业务确需放开某项默认限制（如允许 <iframe> 内嵌页面），请显式传入 purifyOptions 覆盖，
   *    并自行评估对应风险。
   *
   * 【Props 属性】
   * | 属性名         | 类型   | 默认值   | 说明 |
   * |----------------|--------|----------|------|
   * | content        | String | ''       | 需要渲染的原始富文本 HTML 字符串 |
   * | as             | String | 'div'    | 渲染成的根元素标签（如 div / span / article） |
   * | emptyText      | String | ''       | 内容为空（或净化后为空）时展示的占位文案，空字符串则不展示 |
   * | basicStyle     | Boolean| true     | 是否启用内置基础排版样式（字号/行距/图片自适应等） |
   * | purifyOptions  | Object | null     | 自定义 DOMPurify 配置，与内置默认配置浅合并后覆盖同名项 |
   *
   * 【使用示例】
   * <template>
   *   <!-- 基础用法：安全渲染后台富文本内容 -->
   *   <RichTextView :content="detail.context" />
   *
   *   <!-- 空内容展示占位文案 -->
   *   <RichTextView content="" empty-text="暂无内容" />
   *
   *   <!-- 自定义根标签 / 关闭内置样式，交由页面自身样式控制 -->
   *   <RichTextView as="article" :basic-style="false" :content="article.content" />
   *
   *   <!-- 自定义净化配置（仅当业务确需放开默认限制时使用） -->
   *   <RichTextView
   *     :content="html"
   *     :purify-options="{ FORBID_TAGS: ['script', 'style'] }"
   *   />
   * </template>
   *
   * 【对比裸 v-html】
   * 原写法存在 XSS 风险，且需在各页面加 eslint-disable 注释：
   *   <!-- eslint-disable-next-line vue/no-v-html -->
   *   <div v-html="detail.context || '暂无内容'"></div>
   * 替换为本组件后风险消除，使用方式一致：
   *   <RichTextView :content="detail.context" empty-text="暂无内容" />
   */

  import DOMPurify from 'dompurify';

  /**
   * 定义组件属性
   */
  const props = defineProps({
    /**
     * 需要渲染的原始富文本 HTML
     */
    content: {
      type: String,
      default: '',
    },
    /**
     * 渲染成的根元素标签
     */
    as: {
      type: String,
      default: 'div',
    },
    /**
     * 内容为空（或净化后为空）时的占位文案
     */
    emptyText: {
      type: String,
      default: '',
    },
    /**
     * 是否启用内置基础排版样式
     */
    basicStyle: {
      type: Boolean,
      default: true,
    },
    /**
     * 自定义 DOMPurify 配置（与内置默认配置浅合并，同名配置项以传入为准）
     */
    purifyOptions: {
      type: Object,
      default: null,
    },
  });

  /**
   * 内置 DOMPurify 净化配置
   * DOMPurify 默认已：剔除 script、on* 事件属性、拦截 javascript: 等危险协议、放行 style/class；
   * 此处 FORBID_TAGS 为显式兜底，禁止即使库默认也可能随版本变化放行的"可执行/高风险"标签，
   * 防止未来依赖升级改变默认白名单行为。
   */
  const DEFAULT_PURIFY_OPTIONS = {
    FORBID_TAGS: [
      'style',
      'script',
      'iframe',
      'object',
      'embed',
      'form',
      'input',
      'select',
      'textarea',
      'button',
      'link',
      'meta',
      'base',
      'noscript',
      'noembed',
      'frameset',
      'frame',
    ],
  };

  /**
   * 转义 HTML 特殊字符（用于占位文案，确保其仅作为纯文本展示）
   * @param {String} str - 原始字符串
   * @returns {String} 转义后的字符串
   */
  const escapeHtml = (str = '') =>
    String(str).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    })[ch]);

  /**
   * 净化后的安全 HTML（仅用于判断内容是否为空）
   */
  const safeContent = computed(() => {
    const raw = typeof props.content === 'string' ? props.content : '';
    if (!raw) {
      return '';
    }
    const options = { ...DEFAULT_PURIFY_OPTIONS, ...(props.purifyOptions || {}) };
    return DOMPurify.sanitize(raw, options).trim();
  });

  /**
   * 最终注入 v-html 的内容：
   * - 有安全内容时注入净化后的 HTML；
   * - 为空时注入转义后的占位纯文本（无占位文案则为空）。
   */
  const renderContent = computed(() =>
    safeContent.value ? safeContent.value : escapeHtml(props.emptyText),
  );
</script>

<style lang="scss" scoped>
  /*
   * 富文本基础排版：仅作用于本组件渲染的富文本内容（需 :deep() 穿透到 v-html 生成的节点）。
   * basic-style 为 false 时组件会带上 rich-text-view--plain 类，以下规则整体失效，排版完全交由调用方。
   */
  .rich-text-view:not(.rich-text-view--plain) {
    font-size: 14px;
    line-height: 1.9;
    color: #333;
    word-break: break-word;
    overflow-wrap: anywhere;

    // 空内容占位文案置灰
    &.rich-text-view--empty {
      color: #999;
    }

    :deep(img) {
      max-width: 100%;
      height: auto;
      vertical-align: middle;
    }

    :deep(p) {
      margin: 0.4em 0;
    }

    :deep(table) {
      max-width: 100%;
      border-collapse: collapse;
    }

    :deep(td),
    :deep(th) {
      border: 1px solid #dcdfe6;
      padding: 4px 8px;
    }

    :deep(a) {
      color: #1f4e79;
      text-decoration: underline;
    }
  }
</style>
