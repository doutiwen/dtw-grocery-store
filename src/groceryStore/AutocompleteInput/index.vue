<template>
  <div
    class="custom-input-wrapper"
    ref="containerRef"
    :class="{ 'is-focus': isFocus, 'is-disabled': disabled }"
  >
    <!-- 1. 核心输入区域 (Flex 布局) -->
    <div class="input-content">
      <!-- 左侧：输入框 -->
      <el-input
        ref="inputRef"
        :model-value="modelValue"
        :disabled="disabled"
        v-bind="$attrs"
        class="custom-input"
        @update:model-value="handleInput"
        @focus="handleFocus"
        @blur="handleBlur"
      />

      <!-- 右侧：下拉触发按钮 (垂直居中) -->
      <div
        class="trigger-area"
        :class="{ 'is-disabled': disabled }"
        @click.stop="toggleDropdown"
      >
        <el-icon
          class="trigger-icon"
          :class="{ 'rotate-180': dropdownVisible }"
        >
          <ArrowDown />
        </el-icon>
      </div>
    </div>

    <!-- 2. 下拉菜单 (从上到下弹出) -->
    <transition name="smooth-dropdown">
      <div
        class="dropdown-menu"
        v-show="dropdownVisible"
      >
        <el-scrollbar>
          <ul>
            <li
              v-for="(option, index) in options"
              :key="index"
              class="dropdown-item"
              @mousedown.prevent="selectOption(option)"
            >
              {{ option }}
            </li>
            <li
              v-if="!options || options.length === 0"
              class="dropdown-item disabled"
            >
              暂无选项
            </li>
          </ul>
        </el-scrollbar>
      </div>
    </transition>
  </div>
</template>

<script setup>
  import { ref, nextTick, onMounted, onUnmounted, watch } from 'vue';
  import { ArrowDown } from '@element-plus/icons-vue';

  // Props 定义
  const props = defineProps({
    modelValue: {
      type: String,
    },
    options: {
      type: Array,
      default: () => [],
    },
    disabled: {
      type: Boolean,
      default: false,
    },
  });

  const emit = defineEmits(['update:modelValue']);

  // 状态管理
  const inputRef = ref(null);
  const containerRef = ref(null);
  const isFocus = ref(false);
  const dropdownVisible = ref(false);

  // 事件处理
  const handleInput = (val) => {
    emit('update:modelValue', val);
  };

  // 聚焦时自动展开下拉框
  const handleFocus = () => {
    if (props.disabled) return;
    isFocus.value = true;
    dropdownVisible.value = true;
  };

  const toggleDropdown = () => {
    if (props.disabled) return;
    dropdownVisible.value = !dropdownVisible.value;
    if (dropdownVisible.value) {
      isFocus.value = true;
    }
  };

  const selectOption = (text) => {
    if (props.disabled) return;
    emit('update:modelValue', text);
    dropdownVisible.value = false;
    nextTick(() => inputRef.value?.focus());
  };

  const handleBlur = () => {
    isFocus.value = false;
    dropdownVisible.value = false;
  };

  // disabled 时强制关闭下拉框并取消聚焦状态
  watch(
    () => props.disabled,
    (val) => {
      if (val) {
        dropdownVisible.value = false;
        isFocus.value = false;
      }
    }
  );

  // 点击外部关闭下拉框
  const handleClickOutside = (event) => {
    if (containerRef.value && !containerRef.value.contains(event.target)) {
      dropdownVisible.value = false;
      isFocus.value = false;
    }
  };

  onMounted(() => document.addEventListener('click', handleClickOutside));
  onUnmounted(() => document.removeEventListener('click', handleClickOutside));
</script>

<style lang="scss" scoped>
  /* 变量定义 */
  $border-color: #dcdfe6;
  $border-color-hover: #c0c4cc;
  $primary-color: #409eff;
  $text-color: #606266;
  $bg-color: #ffffff;

  .custom-input-wrapper {
    position: relative;
    width: 100%;

    /* 模拟 el-input__wrapper 的外观 */
    .input-content {
      display: flex;
      align-items: stretch;
      background-color: $bg-color;
      border: 1px solid $border-color;
      border-radius: 4px;
      transition: all 0.2s cubic-bezier(0.645, 0.045, 0.355, 1);
      box-sizing: border-box;
      min-height: 32px;

      &:hover {
        border-color: $border-color-hover;
      }

      &.is-focus,
      &:has(.custom-input:focus-within) {
        border-color: $primary-color;
        box-shadow: 0 0 0 1px $primary-color inset;
      }
    }

    &.is-disabled .input-content {
      background-color: #f5f7fa;
      border-color: #e4e7ed;
      cursor: not-allowed;

      &:hover {
        border-color: #e4e7ed;
      }
    }

    /* 左侧输入框样式重置 */
    .custom-input {
      flex: 1;

      :deep(.el-input__wrapper) {
        padding: 0 11px;
        border: none;
        box-shadow: none;
        background-color: transparent;
        border-radius: 0;

        &:focus,
        &:focus-within {
          box-shadow: none;
        }
      }

      :deep(.el-input__inner) {
        height: 30px;
        line-height: 30px;
      }
    }

    /* 右侧触发区域 */
    .trigger-area {
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      color: #909399;
      border-left: 1px solid #ebeef5;
      width: 36px;

      &:hover {
        color: $primary-color;
      }

      &.is-disabled {
        cursor: not-allowed;
        color: #c0c4cc;

        &:hover {
          color: #c0c4cc;
        }
      }

      .trigger-icon {
        font-size: 14px;
        transition: transform 0.3s;

        &.rotate-180 {
          transform: rotate(180deg);
        }
      }
    }

    /* =========================================
     下拉菜单样式 (从上到下弹出)
     ========================================= */
    .dropdown-menu {
      position: absolute;
      top: 100%; /* 紧贴父容器底部 */
      left: 0; /* 左侧对齐 */
      width: 100%; /* 宽度与输入框一致 */
      margin-top: 4px; /* 与输入框保持 4px 的间距 */

      padding: 6px 0;
      background-color: $bg-color;
      border: 1px solid $border-color-hover;
      border-radius: 4px;
      box-shadow: 0 2px 12px 0 rgba(0, 0, 0, 0.1);
      z-index: 1000;
      list-style: none;
      height: 100px;
      overflow-y: auto;
      box-sizing: border-box;

      .dropdown-item {
        padding: 0 15px;
        line-height: 34px;
        font-size: 14px;
        color: $text-color;
        cursor: pointer;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;

        &:hover {
          background-color: #ecf5ff;
          color: $primary-color;
        }

        &.disabled {
          color: #c0c4cc;
          cursor: not-allowed;
          &:hover {
            background-color: transparent;
            color: #c0c4cc;
          }
        }
      }
    }
  }

  .smooth-dropdown-enter-active,
  .smooth-dropdown-leave-active {
    opacity: 1;
    transform: scaleY(1);
    transition:
      transform 0.25s ease,
      opacity 0.25s ease;
    transform-origin: center top;
  }

  .smooth-dropdown-enter-from,
  .smooth-dropdown-leave-to {
    opacity: 0;
    transform: scaleY(0.85);
    transform-origin: center top;
  }
</style>
<style lang="scss">
  .el-form-item.is-error .input-content {
    border-color: #f56c6c;
  }
</style>
