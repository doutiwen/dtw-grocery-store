<template>
  <!-- SafeWangeditor 功能演示：带 XSS 防护的富文本编辑器 -->
  <div class="demo_page">
    <el-alert
      type="info"
      :closable="false"
      show-icon
      title="SafeWangeditor：wangEditor 的 XSS 防护封装。粘贴/拖入的 HTML 先净化再插入，setData / getData 进出各净化一次；组件不做双向绑定，通过 ref 调用方法读写。"
    />

    <el-card shadow="never">
      <template #header>
        <span class="card_title">编辑器</span>
      </template>

      <div class="toolbar">
        <el-button
          type="primary"
          @click="fillDemo"
        >
          回填示例内容
        </el-button>
        <el-button @click="readData">读取内容</el-button>
        <el-button @click="clearData">清空</el-button>
      </div>

      <SafeWangeditor ref="editorRef" />
    </el-card>

    <el-card shadow="never">
      <template #header>
        <span class="card_title">getData() 输出</span>
      </template>

      <!-- 用 div 而非 <pre>：prettier 会把 <pre> 的闭合 > 换行，与 eslint 冲突 -->
      <div
        v-if="output"
        class="demo_code"
      >
        {{ output }}
      </div>
      <el-empty
        v-else
        description="点击「读取内容」获取净化后的 HTML"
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
  import SafeWangeditor from '@/groceryStore/SafeWangeditor/index.vue';

  const editorRef = ref(null);
  const output = ref('');

  // 示例内容：演示 setData 回填（传入内容同样会先净化）
  const fillDemo = () => {
    editorRef.value?.setData(
      '<h2>安全富文本编辑器</h2><p>可以尝试从其它页面复制带 <b>样式</b> 的内容粘贴进来，入口处会先做净化。</p><p>提交前调用 getData() 取值，脏数据不会被带出组件。</p>'
    );
  };

  // 编辑器未就绪时 getData 返回空串
  const readData = () => {
    output.value = editorRef.value?.getData() ?? '';
  };

  const clearData = () => {
    editorRef.value?.setData('');
    output.value = '';
  };

  const usage = `// 组件路径：src/groceryStore/SafeWangeditor/index.vue
import SafeWangeditor from '@/groceryStore/SafeWangeditor/index.vue';

// 组件不接收 v-model、不抛 change 事件，按需通过 ref 调用：
//   setData(html)  回填 / 重置内容（编辑器未创建时自动暂存，创建后补写）
//   getData()      读取净化后的 HTML（未就绪返回空串，空内容为 <p><br></p>）

<SafeWangeditor ref="editorRef" />

editorRef.value.setData(detail.context); // 回填
const html = editorRef.value.getData();  // 提交前取值

// 展示端请配合 RichTextView 渲染，不要用裸 v-html`;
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
    gap: 12px;
    margin-bottom: 12px;
  }

  .demo_code {
    margin: 0;
    padding: 12px;
    overflow: auto;
    max-height: 260px;
    font-size: 12px;
    line-height: 1.7;
    white-space: pre-wrap;
    word-break: break-all;
    background: var(--el-fill-color-light);
    border-radius: 4px;
  }
</style>
