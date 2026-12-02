<template>
  <div
    class="safe-wangeditor"
    @dragstart.capture="handleDragStart"
    @dragend.capture="handleDragEnd"
    @drop.capture="handleDrop"
  >
    <Toolbar
      class="toolbar"
      :editor="editorRef"
      :defaultConfig="toolbarConfig"
      mode="default"
    />
    <Editor
      class="editor"
      :defaultConfig="editorConfig"
      mode="default"
      @onCreated="handleCreated"
      @customPaste="handleCustomPaste"
    />
  </div>
</template>
<script setup>
  import '@wangeditor/editor/dist/css/style.css';
  import { Editor, Toolbar } from '@wangeditor/editor-for-vue';
  import { sanitizeRichText } from './sanitize.js';

  /**
   * 富文本编辑器（XSS 防护版）
   *
   * 【安全策略】入口净化 + 出口净化双保险，任一层被绕过仍有下一层兜底：
   *   1. 粘贴：走 <Editor @customPaste>，text/html 内容经 DOMPurify 净化后再插入；
   *   2. 拖拽：在 capture 阶段拦截 drop（wangEditor v5 没有 customDrop 钩子，
   *      其原生 drop 处理是 editor.insertData(dataTransfer)，会原样插入外部 HTML）；
   *   3. 读写：setData / getData 进出各净化一次，脏数据不会被带出组件。
   * 注意：编辑器只能降低"注入进编辑器"的风险，展示端请统一使用 RichTextView 渲染，
   *      不要用裸 v-html 输出本组件产出的内容。
   *
   * 【对外方法】本组件不做数据双向绑定，也不对外抛 change 事件，按需通过 ref 调用：
   *   - setData(html)：回填 / 重置内容（编辑器尚未创建时自动暂存，创建后补写）
   *   - getData()    ：读取净化后的内容（编辑器未就绪时返回空串，空内容为 <p><br></p>）
   * 用法示例：
   *   <SafeWangeditor ref="editorRef" />
   *   editorRef.value.setData(detail.context);  // 打开表单/回填时
   *   const html = editorRef.value.getData();   // 提交前取值
   */

  /**
   * 富文本编辑器工具栏配置
   */
  const toolbarConfig = {
    // 自定义工具栏配置，包含所有常用功能
    toolbarKeys: [
      'headerSelect', // 标题
      'fontSize', // 字号
      'fontFamily', // 字体
      'bold', // 加粗
      'italic', // 斜体
      'underline', // 下划线
      'through', // 删除线
      'sub', // 下标
      'sup', // 上标
      'color', // 文字颜色
      'bgColor', // 背景色
      'clearStyle', // 清除样式
      '|', // 分隔线
      'justifyLeft', // 左对齐
      'justifyCenter', // 居中对齐
      'justifyRight', // 右对齐
      'justifyJustify', // 两端对齐
      '|',
      'bulletedList', // 无序列表
      'numberedList', // 有序列表
      'todo', // 待办列表
      '|',
      'insertLink', // 插入链接
      'insertImage', // 插入图片
      'insertTable', // 插入表格
      'codeBlock', // 代码块
      'divider', // 分割线
      '|',
      'undo', // 撤销
      'redo', // 重做
    ],
  };

  /**
   * 富文本编辑器配置
   *
   * ⚠️ 严禁在本对象里配置 customPaste / onCreated / onChange / onFocus 等钩子：
   * @wangeditor/editor-for-vue 会用自己的实现覆盖同名配置，并在检测到用户传了这些钩子时
   * 直接 throw（"请使用 '@customPaste' 事件"）。粘贴拦截必须挂 <Editor @customPaste>。
   */
  const editorConfig = {
    placeholder: '请输入内容...',
  };

  /**
   * 编辑器实例
   */
  const editorRef = shallowRef(null);

  /**
   * 编辑器创建前的 setData 暂存值
   * 抽屉 / 弹窗内容为懒渲染，调用方可能在编辑器挂载前就调用 setData，此处兜底避免内容丢失
   */
  let pendingData = null;

  /**
   * 写入编辑器内容（已净化的 HTML）
   * @param {Object} editor - wangEditor 实例
   * @param {String} safeHtml - 净化后的 HTML
   */
  const writeData = (editor, safeHtml) => {
    // 内容一致时不重复 setHtml，避免无谓地重置光标位置
    if (editor.getHtml() === safeHtml) return;
    editor.setHtml(safeHtml);
  };

  /**
   * 编辑器创建完成回调
   * @param {Object} editor - wangEditor 实例
   */
  const handleCreated = (editor) => {
    editorRef.value = editor;
    // 补写编辑器就绪前暂存的内容
    if (pendingData !== null) {
      const safeHtml = pendingData;
      pendingData = null;
      writeData(editor, safeHtml);
    }
  };

  /**
   * 粘贴拦截（净化后插入）
   *
   * @wangeditor/editor-for-vue 的约定：必须同步调用 callback 告知处理结果，否则视为未处理；
   * 底层 wangEditor 只在回调收到 false 时才阻止默认粘贴（返回 true 会走编辑器默认逻辑，
   * 即未净化的 HTML 直接进正文）。
   *
   * @param {Object} editor - wangEditor 实例
   * @param {ClipboardEvent} event - 粘贴事件
   * @param {Function} callback - 结果回调，false = 已自行处理
   */
  const handleCustomPaste = (editor, event, callback) => {
    const html = event.clipboardData?.getData('text/html');
    // 纯文本 / 无 HTML 的粘贴交给编辑器默认处理
    if (!html) {
      callback(true);
      return;
    }
    editor.dangerouslyInsertHtml(sanitizeRichText(html));
    callback(false);
  };

  /**
   * 是否为编辑器内部拖拽（移动自身文本 / 图片）
   * 内部拖拽由编辑器自行处理（删除原位置 + 插入新位置），不能拦截，否则会变成"复制"
   */
  let isInternalDrag = false;

  const handleDragStart = () => {
    isInternalDrag = true;
  };

  const handleDragEnd = () => {
    isInternalDrag = false;
  };

  /**
   * 拖拽插入拦截（净化后插入）
   *
   * wangEditor v5 的 drop 处理为 editor.insertData(dataTransfer)，会原样插入拖入的 HTML，
   * 且没有 customDrop 配置项可挂钩，只能在 capture 阶段先于编辑器拦下事件：
   * stopPropagation 阻断编辑器自身的 drop 处理，再自行插入净化后的内容。
   *
   * 已知取舍：插入位置为当前光标处，而非鼠标释放处（编辑器原逻辑会按释放坐标定位）。
   *
   * @param {DragEvent} event - 拖放事件
   */
  const handleDrop = (event) => {
    // 编辑器内部拖拽不拦截
    if (isInternalDrag) return;
    const html = event.dataTransfer?.getData('text/html');
    // 纯文本 / 文件拖入交给编辑器默认处理
    if (!html) return;
    event.preventDefault();
    event.stopPropagation();
    editorRef.value?.dangerouslyInsertHtml(sanitizeRichText(html));
  };

  /**
   * 回填 / 重置编辑器内容（对外方法）
   * @param {String} rawHtml - 原始 HTML（可为空字符串）
   */
  function setData(rawHtml) {
    const safeHtml = sanitizeRichText(rawHtml);
    const editor = editorRef.value;
    // 编辑器尚未创建：暂存，待 handleCreated 时补写
    if (editor == null) {
      pendingData = safeHtml;
      return;
    }
    pendingData = null;
    writeData(editor, safeHtml);
  }

  /**
   * 读取编辑器内容（对外方法）
   * @returns {String} 净化后的 HTML；编辑器未就绪时返回空串
   */
  function getData() {
    const editor = editorRef.value;
    if (editor == null) return '';
    return sanitizeRichText(editor.getHtml());
  }

  onUnmounted(() => {
    if (editorRef.value) {
      editorRef.value.destroy();
      editorRef.value = null;
    }
  });

  defineExpose({ setData, getData });
</script>
<style lang="scss" scoped>
  .safe-wangeditor {
    border: 1px solid #ccc;
    border-radius: 4px;

    .toolbar {
      border-bottom: 1px solid #ccc;
    }

    .editor {
      height: 300px;
      overflow-y: hidden;
    }
  }
</style>
