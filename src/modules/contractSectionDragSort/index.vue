<template>
  <!-- ContractSectionDragSort 功能演示：合同段分组拖拽排序 -->
  <div class="demo_page">
    <el-alert
      type="info"
      :closable="false"
      show-icon
      title="ContractSectionDragSort：按合同段类型分块渲染，块内可拖拽调整顺序，跨类型拖拽被禁止（目标行红色高亮）。数据全部由父组件传入，通过 ref 调用 getSectionOrderResult() 取回变更。"
    />

    <el-card shadow="never">
      <template #header>
        <span class="card_title">拖拽排序</span>
      </template>

      <div class="toolbar">
        <el-button
          type="primary"
          @click="showResult"
        >
          获取排序结果
        </el-button>
        <el-button @click="resetData">重置数据</el-button>
      </div>

      <!-- buildSection：建设单位，固定一行、不参与排序；sectionData：四种可排序类型 -->
      <ContractSectionDragSort
        ref="sortRef"
        :section-data="sectionData"
        :build-section="buildSection"
      />
    </el-card>

    <el-card
      v-if="resultText"
      shadow="never"
    >
      <template #header>
        <span class="card_title">getSectionOrderResult() 输出</span>
      </template>
      <div class="value_line">只返回位置发生变化的行为空数组表示该类型顺序未变动。</div>
      <pre class="demo_code">{{ resultText }}</pre>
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
  import ContractSectionDragSort from '@/groceryStore/ContractSectionDragSort/index.vue';

  // 建设单位：固定展示在表格最上方，不参与排序
  const buildSection = {
    id: 'build-1',
    projectId: 'P2024001',
    sectionName: '示例高速公路建设项目',
  };

  // 四种合同段类型各一份数据；试验类故意留空，用于展示空类型占位块
  const createSectionData = () => ({
    designSectionList: [
      { id: 'design-1', projectId: 'P2024001', sectionName: '第一设计合同段' },
      { id: 'design-2', projectId: 'P2024001', sectionName: '第二设计合同段' },
    ],
    constructSectionList: [
      { id: 'construct-1', projectId: 'P2024001', sectionName: '第一施工合同段' },
      { id: 'construct-2', projectId: 'P2024001', sectionName: '第二施工合同段' },
      { id: 'construct-3', projectId: 'P2024001', sectionName: '第三施工合同段' },
    ],
    superSectionList: [
      { id: 'super-1', projectId: 'P2024001', sectionName: '第一监理合同段' },
      { id: 'super-2', projectId: 'P2024001', sectionName: '第二监理合同段' },
    ],
    testSectionList: [],
  });

  const sectionData = ref(createSectionData());
  const sortRef = ref(null);
  const resultText = ref('');

  // 读取变更结果：父组件在提交前调用即可，组件自身不关注提交时机
  const showResult = () => {
    const result = sortRef.value?.getSectionOrderResult() ?? {};
    resultText.value = JSON.stringify(result, null, 2);
  };

  // 重置为初始顺序：整体替换对象会重建组件内部的分组与初始次序快照
  const resetData = () => {
    sectionData.value = createSectionData();
    resultText.value = '';
  };

  const usage = `// 组件路径：src/groceryStore/ContractSectionDragSort/index.vue
import ContractSectionDragSort from '@/groceryStore/ContractSectionDragSort/index.vue';

// properties
//   sectionData   Object  四种类型各一个数组：designSectionList / constructSectionList /
//                         superSectionList / testSectionList，缺省类型按空数组处理
//   buildSection  Object  建设单位，固定单行展示、不参与排序，不传则不渲染该行
// expose
//   getSectionOrderResult()  返回 { projectId, 各类型的 [{ id, sectionOrder }] }

<ContractSectionDragSort
  ref="sortRef"
  :section-data="sectionData"
  :build-section="buildSection"
/>

// 提交前取变更：
const payload = sortRef.value.getSectionOrderResult();`;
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

  .value_line {
    margin-bottom: 8px;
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
