<template>
  <div class="contract-sort-container">
    <!-- 仿 el-table 的纯表格结构：统一表头 + 按固定类型顺序渲染的数据块 -->
    <div class="sort-table">
      <!-- 表头：列顺序与下方数据块保持一致（类型 | 序号 | 名称），共用同一套 .cell 列宽保证纵向对齐 -->
      <div class="sort-table__header">
        <div class="cell cell-type">合同段类型</div>
        <div class="cell cell-no">序号</div>
        <div class="cell cell-name">合同段名称</div>
      </div>

      <!--
        建设单位：项目业主，固定一行、不参与排序，因此刻意不套 draggable ——
        没有 Sortable 实例，拖拽在结构上就不存在，不需要再靠 group / move 之类的运行时开关去拦。

        放在最上方是因为它代表项目本身，其余合同段类型都挂在它下面。
        数据由父组件通过 buildSection 传入，没传则整行不渲染。
      -->
      <div
        v-if="buildSection"
        class="type-block"
      >
        <div class="cell cell-type">建设单位</div>

        <div class="type-block__body">
          <!-- 序号写死为 1：该类型固定只有一行，不参与排序，序号不会变化 -->
          <div class="table-row is-static">
            <div class="cell cell-no">1</div>

            <div class="cell cell-name">
              {{ buildSection.sectionName }}
            </div>
          </div>
        </div>
      </div>

      <!--
        下列四种可排序的合同段类型各自渲染为独立的数据块，块内是独立的 Draggable 容器，且都不配置 group 属性：
        SortableJS 只允许拖拽到 group.name 相同的容器，不配置 group 时目标容器
        的 group.name 为 undefined，其 checkPut 恒返回 false，因此跨类型拖拽在
        结构上就不可能发生，而同一类型内部的排序完全不受影响。

        补充：本版本也可以给 draggable 传 :move 守卫（move 是已声明的 prop，
        组件内部的 onDragMove 会调用它）。但 :move 只能拦截落点，改变不了光标 ——
        无论守卫返回什么，SortableJS 的 _globalDragOver 都会在每次 dragover 后
        无条件把 dropEffect 置回 'move'，禁止光标必须另行覆盖（见 onDocumentDragOver）。

        此处刻意不设置 handle：整行任意位置都可发起拖拽，不再保留独立的操作柄列。
      -->
      <div
        v-for="group in groups"
        :key="group.key"
        class="type-block"
      >
        <!-- 类型格：块的固定首列，纵向跨满整块高度，是真正的合并单元格（不是靠隐藏行线拼出来的） -->
        <div class="cell cell-type">{{ group.label }}</div>

        <div class="type-block__body">
          <draggable
            v-if="group.items.length"
            v-model="group.items"
            ghost-class="ghost-style"
            chosen-class="chosen-style"
            :animation="200"
            @start="onDragStart(group.key)"
            @end="onDragEnd"
          >
            <!-- 默认插槽：v2.3.0 仅渲染 default 插槽，不支持 item 作用域插槽，故用 v-for 直接渲染列表项 -->
            <div
              v-for="(element, index) in group.items"
              :key="element.id"
              class="table-row"
              :data-type="group.key"
            >
              <!-- 序号列由渲染顺序推导，拖拽后自动重排，无需在数据中维护 -->
              <div class="cell cell-no">{{ index + 1 }}</div>

              <div class="cell cell-name">
                {{ element.sectionName }}
              </div>
            </div>
          </draggable>

          <!-- 固定结构下该类型可能一条数据都没有，用占位行撑出块高并给出提示 -->
          <div
            v-else
            class="table-row is-empty"
          >
            <div class="cell cell-no"></div>
            <div class="cell cell-name">暂无数据</div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { ref, watch, onBeforeUnmount } from 'vue';
  // vue-draggable-next@2.3.0 只有具名导出，没有 default 导出，必须用具名导入并重命名为 draggable
  import { VueDraggableNext as draggable } from 'vue-draggable-next';

  /*
   * 单条合同段记录。
   * 各类型的字段并不完全一致（如设计合同段多一个 sectionType），且后端还可能追加字段，
   * 因此这里用索引签名兜住未知字段 —— 拖拽只调整顺序、不改动对象本身，
   * 原有字段会在排序结果里原样带回。
   */
  interface SectionItem {
    id: string;
    projectId?: string;
    sectionName: string;
    [key: string]: unknown;
  }

  // 后端接口返回的合同段数据：四个固定类型各对应一个数组
  interface SectionData {
    designSectionList?: SectionItem[];
    constructSectionList?: SectionItem[];
    superSectionList?: SectionItem[];
    testSectionList?: SectionItem[];
  }

  /*
   * 提交给后端的单条变更记录：只带 id 与调整后的次序，不带 sectionName 等字段 ——
   * 这些行只是换了位置，其余内容后端手上本来就有，回传过去纯属冗余。
   */
  interface SectionOrderItem {
    id: string;
    sectionOrder: number;
  }

  /*
   * 变更结果：项目 id + 四个类型各自的变更行列表。
   * 某一类型的所有行位置都没动时，对应值为空数组（键仍然保留，免得调用方还要判空）。
   */
  interface SectionOrderResult {
    projectId: string;
    designSectionList: SectionOrderItem[];
    constructSectionList: SectionOrderItem[];
    superSectionList: SectionOrderItem[];
    testSectionList: SectionOrderItem[];
  }

  /*
   * 合同段类型固定为四种，且顺序固定（设计-施工-监理-试验）。
   * 注意 key 是后端接口的字段名，label 是界面展示的类型名，两者不同，不可混用：
   * 接口字段名用于取数、比对与还原结果，label 只用于渲染表格里的类型列。
   */
  const SECTION_TYPES: { key: keyof SectionData; label: string }[] = [
    { key: 'designSectionList', label: '设计' },
    { key: 'constructSectionList', label: '施工' },
    { key: 'superSectionList', label: '监理' },
    { key: 'testSectionList', label: '试验' },
  ];

  // --- 1. 组件入参 ---
  /*
   * 组件对外契约：业务数据全部由父组件传入，组件自身不请求接口、也不内置 mock，
   * 只负责「归类 → 按固定结构渲染 → 组内排序 → 吐出变更结果」这一段。
   */
  interface Props {
    /*
     * 后端接口返回的合同段数据，四个类型各一个数组，结构与接口返回一致，父组件直接透传即可。
     * 缺某个类型（接口没返回）按空数组处理，该类型仍会占一个固定数据块。
     */
    sectionData?: SectionData;

    /*
     * 建设单位：固定单行、纯展示、不参与排序；不传则不渲染这一行。
     *
     * 单独作一个 prop 而不是塞进 sectionData，是因为它不属于 SECTION_TYPES 那种
     * 「一组可排序的同类型记录」—— 只有一个对象、且永远不会有第二条，
     * 混进分组结构反而要在模板里为它单开一条不可拖拽的分支。
     */
    buildSection?: SectionItem | null;
  }

  // sectionData 给空对象兜底，免得父组件没传时组件内部到处判空
  const props = withDefaults(defineProps<Props>(), {
    sectionData: () => ({}),
    buildSection: null,
  });

  // --- 2. 数据处理逻辑 ---
  // 渲染与拖拽以分组结构为准：拖拽只能在组内进行，所以每组必须持有自己的独立数组
  const groups = ref<{ key: keyof SectionData; label: string; items: SectionItem[] }[]>([]);

  /*
   * 初始次序快照：行 id -> 它在自己类型内的原始下标。
   *
   * 用 id 而不是下标做键 —— 拖拽只调整数组顺序、不改动对象本身，id 是唯一稳定的标识。
   * 快照只在 processData 时建立一次，之后所有拖拽结果都与它比对，
   * 因此它代表的是「进入页面时后端给的顺序」，也就是判断某一行有没有动过的基准。
   */
  const originalIndexMap = new Map<string, number>();

  /**
   * 按当前 groups 重建初始次序快照（只在初始化时调用一次）。
   *
   * @returns {void}
   */
  const captureOriginalOrder = () => {
    originalIndexMap.clear();

    groups.value.forEach(({ items }) => {
      items.forEach((item, index) => {
        originalIndexMap.set(item.id, index);
      });
    });
  };

  /*
   * 按 SECTION_TYPES 的固定顺序铺出四个数据块，且不做任何过滤 ——
   * 这是「固定结构」的关键：某个类型没有数据时依然占一个块（由占位行撑出高度），
   * 类型格位置不会随数据多少而变化。接口没返回的类型按空数组处理。
   */
  const processData = () => {
    groups.value = SECTION_TYPES.map(({ key, label }) => ({
      key,
      label,
      // 直接引用父组件传入的数组，避免无谓拷贝；拖拽时组件会整体替换掉 group.items，
      // 不会就地修改 props.sectionData，因此下面的还原逻辑必须读 groups 而不是它
      items: props.sectionData[key] ?? [],
    }));

    // 铺完分组立刻记录初始次序，作为后续比对「这一行有没有动过」的基准
    captureOriginalOrder();
  };

  /**
   * 取项目 id：所有合同段行都带同一个 projectId，取任意一条即可；
   * 四个类型都为空时回退到建设单位的 projectId。
   *
   * @returns {string} 项目 id，取不到时为空串
   */
  const resolveProjectId = () => {
    const firstItem = groups.value.flatMap(({ items }) => items)[0];

    return firstItem?.projectId ?? props.buildSection?.projectId ?? '';
  };

  /**
   * 取本次拖拽产生的顺序变更，供父组件在提交前调用（详见文末 defineExpose）。
   *
   * 只输出「位置真的变了」的行：与进入页面时的初始次序逐一比对，下标没动的行不进结果 ——
   * 它们本来就是对的，提交过去只是冗余流量。因此某次拖拽只影响了少数几行时，
   * 结果里就只有那几行，而不是整个列表。
   *
   * sectionOrder 是类型内序号（每种类型从 1 开始独立编号），不是整表全局序号：
   * 后端拿到的本来就是按类型分开的四个数组，各数组自成一套次序即可，
   * 也不必回答「建设单位算不算第一行」这种没有意义的问题。
   *
   * 建设单位不在结果里：它纯展示、不可拖动，次序恒定，没有可提交的内容。
   *
   * @returns {SectionOrderResult} projectId + 四个类型的变更行列表（无变更时为空数组）
   */
  const getSectionOrderResult = (): SectionOrderResult => {
    const result: SectionOrderResult = {
      projectId: resolveProjectId(),
      designSectionList: [],
      constructSectionList: [],
      superSectionList: [],
      testSectionList: [],
    };

    groups.value.forEach(({ key, items }) => {
      result[key] = items.reduce<SectionOrderItem[]>((changed, item, index) => {
        // 快照存的是 0 起下标，对外报出的 sectionOrder 从 1 起，比较时注意口径一致
        if (originalIndexMap.get(item.id) !== index) {
          changed.push({ id: item.id, sectionOrder: index + 1 });
        }

        return changed;
      }, []);
    });

    return result;
  };

  // --- 3. 拖拽事件 ---
  // 当前正在被拖拽的行所属的合同段类型（存的是接口字段名）；为 null 表示没有进行中的拖拽
  let draggingType: string | null = null;

  // 上一次被标记为「非法落点」的行；指针移开时需要清掉它的红色提示
  let forbiddenRow: HTMLElement | null = null;

  // 切换非法落点高亮：仅在目标变化时读写 class，避免每次 dragover 都触碰 DOM
  const setForbiddenRow = (row: HTMLElement | null) => {
    if (forbiddenRow === row) return;
    forbiddenRow?.classList.remove('is-forbidden');
    row?.classList.add('is-forbidden');
    forbiddenRow = row;
  };

  /**
   * 全局 dragover：指针悬停在「其它合同段类型」的行上时，把 dropEffect 置为 'none'
   * 让浏览器绘制禁止光标，同时把该行标红强化提示。
   *
   * 必须绑在 document 的冒泡阶段。SortableJS 把 dragover 绑在每个容器根元素上，
   * 其 handleEvent 在调用 _onDragOver 判定之后，还会无条件执行 _globalDragOver，
   * 后者会把 dropEffect 强制置为 'move' 并 preventDefault。只有在它之后执行
   * （即事件冒泡到 document）才可能覆盖掉这个结果。
   *
   * 关于光标颜色：原生拖拽的光标由操作系统绘制，拖拽期间 CSS 的 cursor 不生效，
   * 因此禁止光标无法改成红色，只能用行的红色高亮来表达同一语义。
   */
  const onDocumentDragOver = (evt: DragEvent) => {
    if (!draggingType || !evt.dataTransfer) return;

    // 指针可能落在行的子单元格上，用 closest 向上找到所属行
    const row = (evt.target as HTMLElement | null)?.closest?.('.table-row') as HTMLElement | null;
    if (!row) {
      // 落在行与行之间的空隙上，不属于悬停某一行
      setForbiddenRow(null);
      return;
    }

    if (row.dataset.type !== draggingType) {
      // 类型不同即为非法落点：置为 none 让浏览器显示禁止光标，并把该行标红。
      // 空类型的占位行没有 data-type，因此同样会被判为非法落点，这正是期望行为。
      evt.dataTransfer.dropEffect = 'none';
      setForbiddenRow(row);
    } else {
      // 回到同类型的行上，撤掉红色提示
      setForbiddenRow(null);
    }
  };

  /*
   * 拖拽开始：记下被拖拽行所属的类型，并挂上全局 dragover 监听。
   *
   * 类型由模板直接传入（每个 draggable 实例只对应一种合同段类型），而不是从事件里取 ——
   * 注意 start 事件的 evt.item 在此版本中取不到被拖拽的行：_dispatchEvent 派发 start 时
   * 没有传 targetEl，导致 evt.item 回退成了容器根元素（targetEl || rootEl），
   * 若用 evt.item.dataset.type 会得到 undefined，禁止光标将静默失效。
   */
  const onDragStart = (type: string) => {
    draggingType = type;
    document.addEventListener('dragover', onDocumentDragOver);
  };

  // 拖拽结束：清理拖拽状态、红色提示与监听
  const onDragEnd = (evt: any) => {
    draggingType = null;
    setForbiddenRow(null);
    document.removeEventListener('dragover', onDocumentDragOver);
    console.log('拖拽结束', evt);
    // 结果不在这里自动输出：改由父组件在需要提交时调用 getSectionOrderResult()，
    // 一次拖拽不再往控制台喷日志，提交时机也交回给调用方决定
  };

  /*
   * 对外暴露的方法：父组件通过 ref 调用。
   *
   *   <contract-section-drag-sort ref="sectionSortRef" />
   *   const sectionSortRef = ref();
   *   const payload = sectionSortRef.value.getSectionOrderResult();
   */
  defineExpose({ getSectionOrderResult });

  // 兜底：组件在拖拽过程中被销毁时移除监听、清掉高亮，避免残留在 document / DOM 上
  onBeforeUnmount(() => {
    setForbiddenRow(null);
    document.removeEventListener('dragover', onDocumentDragOver);
  });

  /*
   * 数据来自 props，可能在组件挂载之后才由父组件异步取回，所以不能只在 setup 里跑一次；
   * immediate 让「初始就有数据」和「数据后到」两种情况走同一条路径。
   *
   * 只监听对象引用、不开启 deep：父组件换一份数据时整体替换对象即可触发重建，
   * 这也正是「新数据 = 新基准」的语义 —— 重新取数意味着初始次序快照要一并重置。
   */
  watch(() => props.sectionData, processData, { immediate: true });
</script>

<style scoped lang="scss">
  .contract-sort-container {
    padding: 20px;
  }

  /* 表格容器：外边框 + 圆角，对齐 el-table 默认观感 */
  .sort-table {
    border: 1px solid var(--el-table-border-color, #ebeef5);
    border-radius: 4px;
    overflow: hidden;
    background: #fff;
  }

  /* 表头：与 el-table 表头同色同字重。拉伸理由同下方 .table-row */
  .sort-table__header {
    display: flex;
    align-items: stretch;
    background-color: var(--el-table-header-bg-color, #fafafa);
    color: var(--el-text-color-secondary, #909399);
    font-weight: 500;
  }

  /*
   * 数据块：固定四块（设计/施工/监理/试验），顺序由 SECTION_TYPES 决定。
   * align-items: stretch 让类型格拉伸到整块高度，真正的单元格合并由此成立 ——
   * 类型格是独立于行的一个元素，因此行与行之间的分隔线不会横穿它。
   */
  .type-block {
    display: flex;
    align-items: stretch;
  }

  /* 类型格：块的首列，内容纵向居中 */
  .type-block > .cell-type {
    display: flex;
    align-items: center;
  }

  /* 行区：承载可拖拽的行。min-width: 0 允许其收缩，否则长名称会把列宽撑开 */
  .type-block__body {
    flex: 1;
    min-width: 0;
  }

  /*
   * 最后一个数据块的类型格不画下边框，避免与容器下边框重叠成双线。
   * 注意这里用 CSS 的 :last-child 判断末行，而不是在模板里算行索引 ——
   * 空类型的占位行不在 draggable 内、拿不到索引，用选择器才能一并覆盖。
   */
  .type-block:last-child > .cell-type {
    border-bottom: none;
  }

  /*
   * 数据行：hover 高亮与 el-table 一致；整行可拖拽，故光标全程为移动手势。
   *
   * align-items 用 stretch（flex 的默认值）而不是 center —— 每个单元格的下边框
   * 就是该列在这一行处的横线，只有各格都撑满行高，横线才会落在同一条水平线上。
   * 用 center 时，内容比同行其它格矮的单元格会被垂直居中、下边框随之上浮，
   * 横线便在列与列之间错开（空类型占位行里内容为空的序号格就是这种情形）。
   *
   * 做到这一步还不完整：撑满行高只保证「格与格」对齐，行本身还必须与类型格等高。
   * 类型格的高度来自 .cell 的 12px 纵向内边距，占位行若比它矮，整块高度就会由类型格
   * 撑起来，于是横线在类型列右侧错位、序号格的右边框也提前收尾（都比整块矮一截）。
   * 根因是名称格的纵向内边距被写成了 0，详见下方 .cell-name。
   *
   * 文字自身的纵向位置不受影响：.cell 是普通块级盒，撑满行高后文字仍由自身 padding 定位。
   */
  .table-row {
    display: flex;
    align-items: stretch;
    background-color: #fff;
    color: var(--el-text-color-regular, #606266);
    cursor: move; /* 整行任意位置均可发起拖拽，用光标提示可拖动 */
    transition: background-color 0.3s;

    &:hover {
      background-color: var(--el-fill-color-light, #f5f7fa);
    }
  }

  /* 不可拖拽的行（建设单位的固定行）与空类型的占位行：光标不提示可拖动 */
  .table-row.is-static,
  .table-row.is-empty {
    cursor: default;
  }

  /* 空类型的占位行：文字用弱化色，与真实数据区分开 */
  .table-row.is-empty {
    .cell-name {
      color: var(--el-text-color-placeholder, #a8abb2);
    }
  }

  /*
   * 非法落点提示：原生拖拽光标由系统绘制、无法着色，故用行的红色高亮承担「此处不可放置」的提示。
   * 左侧 2px 红条用 inset 阴影实现，不占用列宽、不影响列对齐。
   */
  .table-row.is-forbidden {
    background-color: var(--el-color-danger-light-9, #fef0f0);
    box-shadow: inset 2px 0 0 var(--el-color-danger, #f56c6c);

    /* 覆盖 .table-row:hover 的灰底，拖拽悬停时红色不被 hover 效果盖掉 */
    &:hover {
      background-color: var(--el-color-danger-light-9, #fef0f0);
    }
  }

  /*
   * 单元格通用样式：单行省略号，防止长名称撑破列宽。
   * 边框画在单元格上而不是行容器上，这样才能像 el-table 的 border 模式那样在列之间画出竖线。
   * 表头、类型格与数据行共用本样式，因此几者的网格线天然对齐。
   */
  .cell {
    padding: 12px 0;
    font-size: 14px;
    line-height: 1.4;
    box-sizing: border-box;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    border-bottom: 1px solid var(--el-table-border-color, #ebeef5);
    border-right: 1px solid var(--el-table-border-color, #ebeef5);

    /* 最后一列不画右侧竖线，避免与容器右边框贴合成双线 */
    &:last-child {
      border-right: none;
    }
  }

  .cell-type {
    width: 120px;
    flex: none;
    padding-left: 10px;
  }

  .cell-no {
    width: 55px;
    flex: none;
    text-align: center;
    color: var(--el-text-color-secondary, #909399);
  }

  /*
   * 名称列占据剩余宽度。
   *
   * 左右内边距单独写、纵向沿用 .cell 的 12px：这里若用 padding 简写把纵向写成 0，
   * 名称格就比其它两格矮 24px —— 表头里它撑不满行高（文字贴顶，看着没垂直居中），
   * 空类型占位行里则让整块高度改由类型格决定，横线错位（详见 .table-row）。
   */
  .cell-name {
    flex: 1;
    min-width: 0; /* flex 子项允许收缩，否则 text-overflow 不生效 */
    padding-left: 10px;
    padding-right: 10px;
  }

  /* 整表最后一行去掉下边框，避免与容器下边框重叠成双线（含空类型的占位行） */
  .type-block:last-child .table-row:last-child .cell {
    border-bottom: none;
  }

  /* 拖拽时的样式类 */
  .ghost-style {
    opacity: 0.5;
    background: #c8ebfb;
  }

  .chosen-style {
    background-color: #ecf5ff;
  }
</style>
