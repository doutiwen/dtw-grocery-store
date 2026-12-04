<template>
  <div class="selectable-textarea-wrapper">
    <!-- 左侧：文本域 -->
    <el-input
      type="textarea"
      :show-word-limit="true"
      :rows="5"
      resize="none"
      :clearable="true"
      :disabled="disabled"
      v-bind="$attrs"
    />
    <!-- 右侧：操作按钮区域 -->
    <div class="action-area">
      <el-button
        type="primary"
        :disabled="disabled"
        @click="openSelectionModal"
      >
        <el-icon color="white"><Select /></el-icon>
        <span class="btn-text">{{ buttonLabel }}</span>
      </el-button>
    </div>

    <!-- AdvModal：选择列表弹窗 -->
    <AdvModal
      ref="advModalRef"
      :config="modalConfig"
    >
      <!-- 弹窗内容插槽：嵌入 AdvRecordsManager 表格列表 -->
      <template #modal-selectCompany-content>
        <AdvRecordsManager
          ref="advRecordsManagerRef"
          :recordListConfig="_recordListConfig"
          :toolBarConfig="toolBarConfig"
          @selectRows="selectRowsHandle"
        />
      </template>
    </AdvModal>
  </div>
</template>

<script setup>
  import AdvModal from '@common/components/AdvModal/index.js';
  import AdvRecordsManager from '@common/components/AdvRecordsManager/index.vue';

  const props = defineProps({
    recordListConfig: {
      type: Object,
      required: true,
    },
    buttonLabel: {
      type: String,
      default: '选择施工单位',
    },
    displayField: {
      type: String,
      default: 'unit',
    },
    separator: {
      type: String,
      default: '、',
    },
    disabled: {
      type: Boolean,
      default: false,
    },
  });

  const emit = defineEmits(['select']);
  const $attrs = useAttrs();

  const advModalRef = shallowRef(null);
  const advRecordsManagerRef = shallowRef(null);

  /** 当前批量选中的行列表（用于控制确定按钮禁用状态） */
  const currentSelectList = shallowRef([]);

  const _recordListConfig = computed(() => ({ ...props.recordListConfig, showPagination: false }));

  /**
   * 表格选中行变化回调（参考 AdvRecordsManagerSubPage 的 selectRows 用法）
   * @param {Array} selectedRows - 当前全部选中的行列表
   */
  function selectRowsHandle(selectedRows) {
    currentSelectList.value = selectedRows;
  }

  /**
   * 工具栏配置：固定批量勾选模式，保证表格多选
   */
  const toolBarConfig = {
    list: [],
    batchFixed: true,
  };

  /**
   * AdvModal 弹窗配置
   */
  const modalConfig = [
    {
      key: 'selectCompany',
      title: props.buttonLabel,
      okButton: {
        text: '确定',
        disabled: {
          watch: [
            currentSelectList,
            (n, o) => {
              if (n?.length > 0) {
                return false;
              } else {
                return true;
              }
            },
            {
              immediate: true,
            },
          ],
        },
        async fn() {
          const selectList = advRecordsManagerRef.value.getBatchSelectList() || [];
          if (selectList.length) {
            // 将选中项的 displayField 以分隔符拼接写入文本域
            const displayText = selectList
              .map((row) => row[props.displayField])
              .filter((value) => value != null && value !== '')
              .join(props.separator);
            $attrs['onUpdate:modelValue'](displayText);
            emit('select', selectList);
          }
          return { close: true };
        },
      },
    },
  ];

  /**
   * 打开选择弹窗
   */
  function openSelectionModal() {
    // 重新打开时清空选中记录，保证确定按钮初始为禁用状态
    currentSelectList.value = [];
    advModalRef.value?.openModal('selectCompany');
  }
</script>

<style lang="scss" scoped>
  .selectable-textarea-wrapper {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
  }

  .action-area {
    flex-shrink: 0;
    padding-top: 2px;
  }

  .btn-text {
    margin-left: 4px;
  }
</style>
