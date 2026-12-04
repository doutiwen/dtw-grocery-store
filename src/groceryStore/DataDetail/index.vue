<!--公共数据详情展示组件-->
<template>
  <div
    class="data-detail-container"
    :style="gridStyle"
    v-loading="loading"
  >
    <el-scrollbar>
      <div class="data-detail-grid">
        <div
          v-for="item in dataDesc"
          :key="item.key"
          class="grid-item"
          :class="[gridItemClass(item), item.class]"
          :style="gridItemStyle(item)"
        >
          <div
            v-if="item.label"
            class="label"
          >
            {{ item.label }}
          </div>
          <div
            class="value-box"
            :class="{
              'is-array': isArrayValue(detailDataState[item.key]),
              'is-select': item.type === 'select',
            }"
          >
            <template v-if="$slots[item.key]">
              <slot
                v-if="item.type === 'custom'"
                :name="item.key"
                :value="detailDataState[item.key]"
                :item="item"
              ></slot>
              <div
                v-else
                class="value-text slots"
              >
                <slot
                  :name="item.key"
                  :value="detailDataState[item.key]"
                  :item="item"
                ></slot>
              </div>
            </template>
            <template v-else>
              <template v-if="isArrayValue(detailDataState[item.key])">
                <div
                  v-for="(itemValue, index) in detailDataState[item.key]"
                  :key="index"
                  class="value-item"
                >
                  <div
                    class="value-text"
                    :title="getDisplayValue(item, itemValue)"
                  >
                    {{ getDisplayValue(item, itemValue) }}
                  </div>
                  <div
                    v-if="isStringUnit(item.unit)"
                    class="unit-text"
                  >
                    {{ item.unit }}
                  </div>
                  <el-icon
                    v-else-if="item.unit"
                    class="unit-icon"
                  >
                    <component :is="item.unit" />
                  </el-icon>
                </div>
              </template>
              <template v-else-if="item.type === 'select'">
                <el-select
                  :model-value="detailDataState[item.key]"
                  disabled
                  class="detail-select"
                  :placeholder="item.placeholder || '—'"
                  v-bind="item.attrs"
                >
                  <el-option
                    v-for="option in detailOptionsInfo[item.key] || []"
                    :key="option.value"
                    :label="option.label"
                    :value="option.value"
                    v-bind="option.optionAttrs || {}"
                  />
                </el-select>
              </template>
              <template v-else>
                <div
                  class="textarea-scrollbar"
                  v-if="item.type === 'textarea'"
                >
                  <el-scrollbar>
                    <div class="value-text">
                      {{ getDisplayValue(item, detailDataState[item.key]) }}
                    </div>
                  </el-scrollbar>
                </div>
                <template v-else>
                  <div
                    class="value-text"
                    :title="getDisplayValue(item, detailDataState[item.key])"
                  >
                    {{ getDisplayValue(item, detailDataState[item.key]) }}
                  </div>
                  <span
                    v-if="isStringUnit(item.unit)"
                    class="unit-text"
                  >
                    {{ item.unit }}
                  </span>
                  <el-icon
                    v-else-if="item.unit"
                    class="unit-icon"
                  >
                    <component :is="item.unit" />
                  </el-icon>
                </template>
              </template>
            </template>
          </div>
        </div>
      </div>
    </el-scrollbar>
  </div>
</template>

<script setup>
  import { ref, computed, reactive, watch, onUnmounted } from 'vue';
  import { WatchManager, getVarType } from '@common/utils/common';
  import { urlPublicKey } from '@common/utils/index';
  // 字典单例缓存（各应用 dict/static.js、dict/async.js 在模块加载时注册字典）
  import staticCache from '@common/dict/staticCache';
  import dictionaryCache from '@common/dict/dictionaryCache';
  // 异步字典 value -> label 转换器（兼容早期以字面值/code 作为 value 的历史数据）
  import { createAsyncLabelGetter } from '@common/dict/async';

  /**
   * dataDesc 元素说明
   * key       - 数据字段名
   * label     - 展示的标签文本（缺省时该字段只显示值，且值框独占一行）
   * type      - 'normal' | 'textarea' | 'select'
   * unit      - 单位文本(string) | 图标组件(Component)
   * class     - 追加到 grid-item 上的额外 class
   * grid.col  - 跨列数（对应 span-2 ~ span-6）
   * grid.row  - 跨行定位（如 '1 / 5'）
   * grid.column - 列定位（如 '4 / 5'）
   * encrypt   - true 时该字段值展示前用 urlPublicKey 解密（空值透传，解密失败原样返回）
   *             无需手动声明：label 含「身份证 / 手机号 / 电话」等敏感信息关键字时自动解密
   * emptyText - 字段级空值占位文本（缺省用组件级 emptyText prop，默认 '--'）
   * get       - (value, item) => any，展示前对源值做同步转换（如格式化、拼接），返回值按空值规则展示
   * dict      - 字典转换：{ type: 'static' | 'async', name: '字典名' }，展示前按字典做「值 -> label」转换；
   *             依托 get 实现（参考 AdvRecordsManager 的 createDictTransform）：
   *               static 同步读静态字典（@common/dict/staticCache）；
   *               async  先加载异步字典（@common/dict/dictionaryCache）再转换，加载完成前先展示源值；
   *             可与 get 叠加：先执行 get 得到待转换值，再做字典转换；未匹配到文案时原样展示
   *
   * 空值规则：默认内容渲染时，值为 undefined / null / '' 统一展示 emptyText；
   * 自定义插槽不受影响，slot 拿到的是原始值（便于各页面自行处理占位）。
   *
   * 【watch 字段值监听】动态派生展示值，参考 AdvForm（src/components/AdvForm/core/common/form.js）：
   * watch    - 支持三种写法：
   *   1) { keys: ['a','b', 'options(c)', 'selected(d)'], handle: ({ a, b, options_c, selected_d, formData, optionsInfo, currentSelectInfo }) => value, option?: {...} }
   *      keys 支持函数式引用：options(c) → c 的选项数组（局部名 options_c）；selected(d) → d 的当前选中项（局部名 selected_d）
   *      当 keys 对应字段值或引用指向的选项变化时，用 handle 的返回值作为本字段的展示值（覆盖原始值）
   *   2) 字符串表达式：如 '`${a}-${b}`'，自动提取变量名作为监听 key（仅限简单 JS 表达式）
   *   3) 数组 [source, callback, options?]：展开为 Vue watch 参数，source 需为响应式来源
   *      （getter/ref/computed），callback 可返回 Promise，其返回值作为本字段展示值
   *
   * 【type: 'select'】下拉框展示（只读，value-box 展示当前值的选项 label）
   * options - 下拉选项，支持多种形式：
   *   1) 静态数组：[{ label, value, optionAttrs? }]
   *   2) 同步函数：(formData) => options（数据加载后执行）
   *   3) 异步函数：async (formData) => options
   *   4) 动态选项：{ watch: { keys, handle, option } } 或 { watch: [source, callback, options?] }
   *      handle 返回数组则仅更新选项；返回 { value, options } 则同时更新展示值
   * attrs    - 透传给 el-select 的属性（如 placeholder、filterable 等）
   * 未提供对应命名插槽时，value-box 默认展示 value + unit
   */

  const props = defineProps({
    /** 请求方法，由调用方自行实现，返回 Promise<数据对象>（与 data 二选一） */
    api: {
      type: Function,
    },
    /** 直接传入的数据对象，传入后跳过请求直接展示（与 api 二选一） */
    data: {
      type: Object,
    },
    /** CSS grid-template-columns 值，通过 CSS 变量 --data-detail-grid-cols 注入 */
    gridCols: {
      type: String,
      default: '1fr 1fr',
    },
    /** CSS grid-template-rows 值，通过 CSS 变量 --data-detail-grid-rows 注入 */
    gridRows: {
      type: String,
      default: 'auto',
    },
    /** label 宽度，通过 CSS 变量 --data-detail-label-width 注入 */
    labelWidth: {
      type: String,
      default: '120px',
    },
    /** 网格单元与数组元素间距，通过 CSS 变量 --data-detail-gap 注入 */
    gap: {
      type: String,
      default: '20px',
    },
    /** 空值占位文本：值为 undefined / null / '' 时展示（字段级 emptyText 可覆盖；置 '' 可恢复空白展示） */
    emptyText: {
      type: String,
      default: '--',
    },
    /** 数据项描述数组，用于循环渲染 grid-item */
    dataDesc: {
      type: Array,
      required: true,
    },
  });

  const detailData = ref(null);
  const loading = ref(false);

  /** 解析后的展示数据：原始字段值 + watch 派生的值 */
  const detailDataState = reactive({});

  /** select 类型字段的选项数据（key -> options 数组） */
  const detailOptionsInfo = reactive({});

  /** 选项初始化 getter 列表（数据就绪后统一执行，供同步/异步 options 函数使用） */
  const dynamicOptionsGetters = [];

  /** watch 管理器：统一注册、销毁动态 watch */
  const watchManager = new WatchManager();

  /** CSS 变量注入 */
  const gridStyle = computed(() => ({
    '--data-detail-grid-cols': props.gridCols,
    '--data-detail-grid-rows': props.gridRows,
    '--data-detail-label-width': props.labelWidth,
    '--data-detail-gap': props.gap,
  }));

  /** 判断 unit 是否为纯字符串 */
  const isStringUnit = (unit) => typeof unit === 'string';

  /** 判断 value 是否为数组，数组值将纵向排列展示 */
  const isArrayValue = (value) => Array.isArray(value);

  /** 判断是否为需展示空值占位的值：undefined / null / '' */
  const isEmptyValue = (value) => value === undefined || value === null || value === '';

  /**
   * 计算字段默认内容的展示值：先执行字段展示转换（get / dict），再按空值规则统一展示 emptyText
   * （字段级 emptyText 优先于组件级 emptyText prop）；非空值原样返回
   * （0 / false 等"有意义"的值不会被替换）。
   * 仅在组件默认渲染（非自定义插槽）时使用，slot 仍拿到原始值以便页面自行处理占位。
   * @param {Object} item - dataDesc 项
   * @param {*} value - 字段原始值（数组字段为单个元素值）
   * @returns {*} 展示值（转换后为空值时为占位文本）
   */
  const getDisplayValue = (item, value) => {
    const displayValue = applyItemGet(item, value);
    return isEmptyValue(displayValue) ? (item?.emptyText ?? props.emptyText) : displayValue;
  };

  /**
   * 解密字段值（需解密的字段展示前调用，见 encryptKeys）
   * 空值（'' / null / undefined）及非字符串直接透传；
   * 解密失败时（如后端已直接返回明文）原样返回，避免展示流程中断。
   * @param {*} value 原始字段值
   * @returns {*} 解密后的明文，解密失败或无需解密时原样返回
   */
  const decryptFieldValue = (value) => {
    if (typeof value !== 'string' || !value) return value;
    try {
      return urlPublicKey(value);
    } catch (error) {
      return value;
    }
  };

  /** 敏感信息 label 关键字：label 命中即自动解密，无需在 dataDesc 中手动声明 encrypt */
  const AUTO_ENCRYPT_LABEL_KEYWORDS = ['身份证', '手机号', '电话'];

  /**
   * 判断字段是否需要解密展示：
   * 显式声明 encrypt: true，或 label 命中敏感信息关键字（如「身份证号」「联系电话」）。
   * label 命中但后端返回明文时不受影响——解密失败会被 decryptFieldValue 原样透传。
   */
  const isEncryptItem = (item) =>
    Boolean(item?.encrypt) ||
    (typeof item?.label === 'string' &&
      AUTO_ENCRYPT_LABEL_KEYWORDS.some((keyword) => item.label.includes(keyword)));

  /** 需解密的字段 key 集合（同步数据时对对应字段解密），含 encrypt: true 与敏感 label 自动命中的字段 */
  const encryptKeys = computed(
    () => new Set((props.dataDesc || []).filter(isEncryptItem).map((item) => item.key))
  );

  // ============ 展示值转换：get / dict（参考 AdvRecordsManager 的 createDictTransform） ============
  // 数据项配置 get 用于对源值做同步转换；dict 依托 get 实现「值 -> label」字典转换。
  // static 字典在注册时即就绪、同步读取（@common/dict/staticCache）；
  // async 字典需先加载（@common/dict/dictionaryCache），加载完成前先回退展示源值，
  // 加载完成后回填缓存并驱动重新渲染。

  /** 字典类型 -> 缓存注册名前缀（应用侧以 STATIC_ / ASYNC_ 前缀注册字典） */
  const DICT_TYPE_PREFIX = {
    static: 'STATIC_',
    async: 'ASYNC_',
  };

  /**
   * 解析字典在单例缓存中的注册名
   * 兼容「仅字典名」（如 'TITLE' → 'ASYNC_TITLE'）与「完整注册名」（如 'ASYNC_TITLE'）两种写法
   * @param {Object} dictConfig - dict 配置 { type, name }
   * @returns {string} 字典注册名；type/name 非法时返回空串
   */
  const resolveDictCacheName = (dictConfig) => {
    const type = String(dictConfig?.type || '').toLowerCase();
    const name = dictConfig?.name;
    const prefix = DICT_TYPE_PREFIX[type];
    if (!prefix || typeof name !== 'string' || !name) return '';
    return name.startsWith(prefix) ? name : `${prefix}${name}`;
  };

  /** 字段 key -> 展示转换函数（用户 get，或 dict 包裹后的 get） */
  const itemGetMap = new Map();

  /** 异步字典 label 缓存：`${dictName}|${value}` -> label（加载完成后回填，供渲染读取以驱动重渲染） */
  const asyncDictLabelCache = reactive({});

  /** 正在加载的异步字典缓存键集合（避免渲染期对同一 value 重复触发加载） */
  const asyncDictPendingKeys = new Set();

  /** 异步字典 label 获取器缓存（dictName -> getter），同一字典的 createAsyncLabelGetter 只创建一次 */
  const asyncLabelGetterMap = new Map();
  const getAsyncLabelGetter = (dictName) => {
    if (!asyncLabelGetterMap.has(dictName)) {
      asyncLabelGetterMap.set(dictName, createAsyncLabelGetter(dictName));
    }
    return asyncLabelGetterMap.get(dictName);
  };

  /**
   * 异步加载字典并把对应 value 的 label 回填到缓存
   * 加载完成后用 createAsyncLabelGetter 转换（兼容历史字面值/code）；
   * 未匹配到时写入空串，避免同一 value 反复请求；字典加载失败同样写空串并回退源值。
   */
  const loadAsyncDictLabel = (dictName, value, cacheKey) => {
    if (asyncDictPendingKeys.has(cacheKey)) return;
    asyncDictPendingKeys.add(cacheKey);
    dictionaryCache
      .getData(dictName)
      .then(() => {
        asyncDictLabelCache[cacheKey] = getAsyncLabelGetter(dictName)(value) || '';
      })
      .catch(() => {
        asyncDictLabelCache[cacheKey] = '';
      })
      .finally(() => {
        asyncDictPendingKeys.delete(cacheKey);
      });
  };

  /**
   * 静态字典转换 get：先执行原 get（若有）得到待转换值，再同步按字典做「值 -> label」转换
   * 空值透传；未匹配到文案（或字典未注册）时原样返回，避免展示异常
   */
  const createStaticDictGet = (dictName, originalGet) =>
    function (value, item) {
      const derivedValue = originalGet ? originalGet(value, item) : value;
      if (isEmptyValue(derivedValue)) return derivedValue;
      const label = staticCache.getLabel(dictName, derivedValue);
      return label !== '' ? label : derivedValue;
    };

  /**
   * 异步字典转换 get：先执行原 get（若有），再按字典做「值 -> label」转换
   * 字典未加载完成时先回退源值并触发加载，加载完成后回填缓存并驱动重新渲染
   */
  const createAsyncDictGet = (dictName, originalGet) =>
    function (value, item) {
      const derivedValue = originalGet ? originalGet(value, item) : value;
      if (isEmptyValue(derivedValue)) return derivedValue;
      const cacheKey = `${dictName}|${String(derivedValue)}`;
      // 读取缓存属性以订阅其变化：加载完成后回填会触发重新渲染，从而展示转换后的 label
      const cachedLabel = asyncDictLabelCache[cacheKey];
      if (cachedLabel !== undefined) {
        return cachedLabel !== '' ? cachedLabel : derivedValue;
      }
      loadAsyncDictLabel(dictName, derivedValue, cacheKey);
      return derivedValue;
    };

  /**
   * 构建数据项的展示转换函数并登记到 itemGetMap
   * 优先取用户配置的 get；若配置了合法 dict，则在 get 之上再包裹字典转换（先执行 get，再转 label）
   * @param {Object} item - dataDesc 项
   */
  const buildItemDisplayGet = (item) => {
    let get = typeof item?.get === 'function' ? item.get : null;
    const dictConfig = item?.dict;
    if (dictConfig && typeof dictConfig === 'object') {
      const dictType = String(dictConfig.type || '').toLowerCase();
      if (dictType === 'static' || dictType === 'async') {
        const dictName = resolveDictCacheName({ type: dictType, name: dictConfig.name });
        if (dictName) {
          get =
            dictType === 'static'
              ? createStaticDictGet(dictName, get)
              : createAsyncDictGet(dictName, get);
        }
      }
    }
    if (get) itemGetMap.set(item.key, get);
  };

  /** 对字段展示值应用转换（get / dict）；未配置转换时原样返回 */
  const applyItemGet = (item, value) => {
    const get = itemGetMap.get(item?.key);
    return get ? get(value, item) : value;
  };

  /** 计算 grid-item 的 class */
  const gridItemClass = (item) => {
    const classes = {};
    if (item.type === 'textarea') {
      classes.textarea = true;
    }
    if (item.type === 'select') {
      classes.select = true;
    }
    const col = item.grid?.col;
    if (col && col > 1 && col <= 6) {
      classes[`span-${col}`] = true;
    }
    return classes;
  };

  /** 计算 grid-item 的内联样式（grid 行列定位） */
  const gridItemStyle = (item) => {
    const grid = item.grid || {};
    const style = {};
    if (grid.row) style.gridRow = grid.row;
    if (grid.column) style.gridColumn = grid.column;
    return style;
  };

  // ============ watch 依赖引用解析（与 form.js getWatchSetting 保持一致） ============
  // keys 中除 detailDataState 字段 key 外，还支持函数式引用：
  //   options(b)   → 字段 b 的选项数组（detailOptionsInfo[b]），b 的选项重载时触发
  //   selected(b)  → 字段 b 的当前选中项（由值 + options 共同驱动，两者任一变化都触发）
  // 引用只声明"触发依赖"；handle 中通过生成的局部名读取值（options(b) → options_b），
  // 字符串表达式会先把引用替换成局部名再构建 new Function。
  // DataDetail 是纯展示组件，无显隐/自定义属性状态，故仅支持 options / selected 两种 scope。
  const WATCH_SCOPE_REF_REGEX = /\b(options|selected)\(\s*([\w$]+)\s*\)/g;
  const WATCH_SINGLE_SCOPE_REF_REGEX = /^(options|selected)\(\s*([\w$]+)\s*\)$/;

  const buildWatchRefLocalName = (type, key) => `${type}_${key}`;

  const matchSingleWatchRef = (item) => {
    if (typeof item !== 'string') return null;
    const m = item.match(WATCH_SINGLE_SCOPE_REF_REGEX);
    if (!m) return null;
    const [, type, key] = m;
    return { type, key, localName: buildWatchRefLocalName(type, key), raw: item };
  };

  // 解析 keys（字符串或数组）：拆分为纯 formData key 与引用依赖
  const parseWatchKeys = (keys) => {
    const sourceKeys = typeof keys === 'string' ? [keys] : [...keys];
    const formDataKeys = [];
    const deps = [];
    for (const item of sourceKeys) {
      const ref = matchSingleWatchRef(item);
      if (ref) {
        deps.push(ref);
      } else {
        formDataKeys.push(item);
      }
    }
    return { formDataKeys: [...new Set(formDataKeys)], deps };
  };

  // 解析字符串表达式：把引用替换为局部名，剩余标识符作为 formData key
  const parseStringWatchConfig = (expr) => {
    const deps = [];
    const localNames = [];
    const transformed = expr.replace(WATCH_SCOPE_REF_REGEX, (full, type, key) => {
      const localName = buildWatchRefLocalName(type, key);
      deps.push({ type, key, localName, raw: full });
      localNames.push(localName);
      return localName;
    });
    const keyNameRegex = /[a-zA-Z_$][a-zA-Z0-9_$]*/g;
    const allMatches = transformed.match(keyNameRegex) || [];
    const formDataKeys = [...new Set(allMatches.filter((k) => !localNames.includes(k)))];
    return {
      formDataKeys,
      deps,
      transformed,
      rawKeys: [...formDataKeys, ...deps.map((d) => d.raw)],
    };
  };

  // 依赖在触发源（computed）中订阅的响应式值
  // detailOptionsInfo 是 reactive 对象，读取其属性会被跟踪，赋值（options 重载）会触发
  const resolveWatchRefSources = (dep) => {
    switch (dep.type) {
      case 'options':
        return [detailOptionsInfo[dep.key]];
      case 'selected':
        return [detailDataState[dep.key], detailOptionsInfo[dep.key]];
      default:
        return [];
    }
  };

  // 依赖在 handle 参数中的取值
  const resolveWatchRefValue = (dep, args) => {
    switch (dep.type) {
      case 'options':
        return detailOptionsInfo[dep.key] ?? [];
      case 'selected':
        return args?.currentSelectInfo?.[dep.key];
      default:
        return undefined;
    }
  };

  // 组装 handle 参数名，冲突时给出明确报错
  const buildWatchHandleParams = (formDataKeys, deps) => {
    const paramNames = [...formDataKeys, ...deps.map((d) => d.localName)];
    if (new Set(paramNames).size !== paramNames.length) {
      throw new Error(
        `[DataDetail] watch 配置 keys 与 options()/selected() 引用生成的参数名冲突：${paramNames.join(
          ', '
        )}`
      );
    }
    return paramNames;
  };

  /**
   * 组装 watch handle 的参数（与 form.js getWatchHandleArgs 保持一致）
   * optionsInfo        - 各 select 字段的选项数组
   * currentSelectInfo  - 各 select 字段当前选中项对象
   * formData           - 全部字段值快照
   * 其余为监听 keys 对应字段值或引用局部名（options_b / selected_b 等）
   */
  const getWatchHandleArgs = (watchKeys) => {
    const { formDataKeys, deps } = parseWatchKeys(watchKeys);
    const watchHandleArgs = {
      optionsInfo: { ...detailOptionsInfo },
      currentSelectInfo: {},
      formData: { ...detailDataState },
    };
    // 需要计算选中项信息的字段：formData key 与引用指向的字段
    const currentSelectTargets = [...formDataKeys, ...deps.map((d) => d.key)];
    for (const targetKey of new Set(currentSelectTargets)) {
      if (detailOptionsInfo[targetKey]) {
        watchHandleArgs.currentSelectInfo[targetKey] = detailOptionsInfo[targetKey].find(
          (i) => i.value === detailDataState[targetKey]
        );
      }
    }
    for (const formDataKey of formDataKeys) {
      watchHandleArgs[formDataKey] = detailDataState[formDataKey];
    }
    for (const dep of deps) {
      watchHandleArgs[dep.localName] = resolveWatchRefValue(dep, watchHandleArgs);
    }
    return watchHandleArgs;
  };

  /**
   * 解析 watch 配置为 Vue watch 参数 [source, callback, options?]
   * 支持字符串表达式与 { keys, handle, option } 两种对象写法，keys 支持引用语法
   */
  const getWatchSetting = (key, sourceWatchConfig, stateChangeHandle) => {
    const targetWatchConfig = {
      keys: [],
      handle: null,
    };
    let watchSetting;
    if (typeof sourceWatchConfig === 'string') {
      const { formDataKeys, deps, transformed, rawKeys } =
        parseStringWatchConfig(sourceWatchConfig);
      targetWatchConfig.keys = rawKeys;
      const paramNames = buildWatchHandleParams(formDataKeys, deps);
      targetWatchConfig.handle = new Function(`{${paramNames.join(',')}}`, `return ${transformed}`);
      watchSetting = [
        computed(() => [
          ...formDataKeys.map((key) => detailDataState[key]),
          ...deps.flatMap((dep) => resolveWatchRefSources(dep)),
        ]),
        () => {
          stateChangeHandle(key, targetWatchConfig.keys, targetWatchConfig.handle);
        },
      ];
    } else if (sourceWatchConfig.keys) {
      if (typeof sourceWatchConfig.keys === 'string') {
        targetWatchConfig.keys.push(sourceWatchConfig.keys);
      } else if (getVarType(sourceWatchConfig.keys) === 'array') {
        targetWatchConfig.keys.push(...sourceWatchConfig.keys);
      }
      const { formDataKeys, deps } = parseWatchKeys(targetWatchConfig.keys);

      if (sourceWatchConfig?.handle) {
        targetWatchConfig.handle = sourceWatchConfig.handle;
      } else {
        const paramNames = buildWatchHandleParams(formDataKeys, deps);
        targetWatchConfig.handle = new Function(
          `{${paramNames.join(',')}}`,
          `return ${paramNames.join('&&') || 'true'}`
        );
      }

      watchSetting = [
        computed(() => [
          ...formDataKeys.map((key) => detailDataState[key]),
          ...deps.flatMap((dep) => resolveWatchRefSources(dep)),
        ]),
        () => {
          stateChangeHandle(key, targetWatchConfig.keys, targetWatchConfig.handle);
        },
      ];

      if (sourceWatchConfig?.option) {
        watchSetting.push(sourceWatchConfig.option);
      }
    }
    return watchSetting;
  };

  /** 值 watch 回调：用 handle 返回值更新展示值 */
  const detailItemValueChangeFn = (key, watchKeys, handle) => {
    detailDataState[key] = handle(getWatchHandleArgs(watchKeys));
  };

  /** 解析 options 更新结果：数组仅更新选项；{ value, options } 同时更新展示值 */
  const parsingOptionsResult = (key, result) => {
    if (Array.isArray(result)) {
      detailOptionsInfo[key] = result;
    } else if (typeof result === 'object' && result?.value && result?.options) {
      detailDataState[key] = result.value;
      detailOptionsInfo[key] = result.options;
    }
  };

  /** 选项 watch 回调：更新选项（handle 可返回 Promise） */
  const detailItemOptionsChangeFn = (key, watchKeys, handle) => {
    const handleArgs = getWatchHandleArgs(watchKeys);
    if (getVarType(handle) === 'asyncFunction') {
      handle(handleArgs).then((res) => {
        parsingOptionsResult(key, res);
      });
    } else if (typeof handle === 'function') {
      parsingOptionsResult(key, handle(handleArgs));
    }
  };

  /** 包装数组格式 watch 的 callback，统一支持异步 callback */
  const wrapAsyncWatchCallback = (callback, consumeFn) => {
    return (newVal, oldVal) => {
      if (getVarType(callback) === 'asyncFunction') {
        callback(newVal, oldVal).then((res) => consumeFn(res));
      } else {
        consumeFn(callback(newVal, oldVal));
      }
    };
  };

  /** 注册单个数据项的 watch（值派生 + 选项动态更新） */
  const setFormItemWatch = (sourceFormItem) => {
    const formItemKey = sourceFormItem.key;
    // 动态派生展示值
    if (sourceFormItem?.watch) {
      // 数组格式：展开为 Vue3 watch 参数 [source, callback, options?]
      if (getVarType(sourceFormItem.watch) === 'array') {
        const [source, callback, options] = sourceFormItem.watch;
        const wrappedWatchSetting = [
          source,
          wrapAsyncWatchCallback(callback, (result) => {
            detailItemValueChangeFn(formItemKey, [], () => result);
          }),
          options,
        ].filter(Boolean);
        watchManager.setWatchInfo(formItemKey, wrappedWatchSetting);
      } else {
        const watchSetting = getWatchSetting(
          formItemKey,
          sourceFormItem.watch,
          detailItemValueChangeFn
        );
        watchManager.setWatchInfo(formItemKey, watchSetting);
      }
    }
    // 动态更新 select 选项
    if (sourceFormItem?.options?.watch) {
      if (getVarType(sourceFormItem.options.watch) === 'array') {
        const [source, callback, options] = sourceFormItem.options.watch;
        const wrappedWatchSetting = [
          source,
          wrapAsyncWatchCallback(callback, (result) => {
            detailItemOptionsChangeFn(formItemKey, [], () => result);
          }),
          options,
        ].filter(Boolean);
        watchManager.setWatchInfo(formItemKey, wrappedWatchSetting);
      } else {
        const watchSetting = getWatchSetting(
          formItemKey,
          sourceFormItem.options.watch,
          detailItemOptionsChangeFn
        );
        watchManager.setWatchInfo(formItemKey, watchSetting);
      }
    }
  };

  /** 初始化 select 选项（数组直接赋值；函数/异步函数延迟到数据就绪后执行） */
  const setFormItemOptions = (sourceFormItem) => {
    const formItemKey = sourceFormItem.key;
    if (sourceFormItem.type !== 'select') return;
    detailOptionsInfo[formItemKey] = [];
    const options = sourceFormItem.options;
    if (!options || options?.watch) return;
    if (getVarType(options) === 'asyncFunction') {
      dynamicOptionsGetters.push(() => {
        options(detailDataState).then((res) => {
          if (Array.isArray(res)) detailOptionsInfo[formItemKey] = res;
        });
      });
    } else if (getVarType(options) === 'function') {
      dynamicOptionsGetters.push(() => {
        const res = options(detailDataState);
        if (Array.isArray(res)) detailOptionsInfo[formItemKey] = res;
      });
    } else if (getVarType(options) === 'array') {
      detailOptionsInfo[formItemKey] = options;
    }
  };

  /** 初始化所有数据项配置 */
  const initDataDesc = () => {
    for (const item of props.dataDesc) {
      // 构建展示值转换（get / dict），供渲染时对源值做转换
      buildItemDisplayGet(item);
      setFormItemOptions(item);
      setFormItemWatch(item);
    }
    watchManager.registerWatch();
  };
  initDataDesc();

  /** 数据就绪后执行动态选项初始化函数 */
  const refreshDynamicOptions = () => {
    for (const getter of dynamicOptionsGetters) {
      getter();
    }
  };

  /** 同步原始数据到展示数据，派生逻辑（watch）随 detailDataState 变化自动触发 */
  const syncDataToState = (data) => {
    for (const key of Object.keys(detailDataState)) {
      delete detailDataState[key];
    }
    for (const [key, value] of Object.entries(data ?? {})) {
      detailDataState[key] = encryptKeys.value.has(key) ? decryptFieldValue(value) : value;
    }
    refreshDynamicOptions();
  };

  /** 应用数据：记录原始数据 + 同步到展示数据 */
  const applyData = (data) => {
    detailData.value = data;
    syncDataToState(data);
  };

  /** 调用方传入的 api 方法，组件仅管理 loading 状态与数据应用 */
  const fetchData = async () => {
    if (!props.api) return;
    loading.value = true;
    try {
      const data = await props.api();
      applyData(data);
    } catch (error) {
      console.error('DataDetail 获取数据失败:', error);
    } finally {
      loading.value = false;
    }
  };

  /** 监听 data 变化（适用于弹窗等 data 动态传入的场景），初始化时立即执行一次 */
  watch(
    () => props.data,
    (val) => {
      if (val) {
        applyData(val);
      }
    },
    { immediate: true }
  );

  /** 未传 data 时走 api 请求 */
  if (!props.data && props.api) {
    fetchData();
  }

  onUnmounted(() => {
    watchManager.clear();
  });
</script>

<style lang="scss" scoped>
  .data-detail-container {
    background-color: #fff;
    height: 100%;
    box-sizing: border-box;
  }

  .data-detail-grid {
    display: grid;
    gap: var(--data-detail-gap, 20px);
    grid-template-columns: var(--data-detail-grid-cols, 1fr 1fr);
    grid-template-rows: var(--data-detail-grid-rows, auto);

    .grid-item {
      display: flex;
      gap: 10px;
      align-items: center;
      min-width: 0;

      .label {
        text-align: right;
        width: var(--data-detail-label-width, 120px);
        flex-shrink: 0;
        word-break: break-all;
      }

      .value-box {
        flex: 1;
        display: flex;
        align-items: center;
        border: 1px solid #dcdfe6;
        border-radius: 4px;
        width: 1px;

        &:has(.value-text.slots) {
          border: none;
        }

        .value-text {
          flex: 1;
          height: 36px;
          line-height: 36px;
          padding: 0 12px;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .unit-text {
          flex-shrink: 0;
          background-color: #f2f2f2;
          color: #909399;
          font-size: 14px;
          height: 36px;
          line-height: 36px;
          padding: 0 12px;
        }

        .unit-icon {
          flex-shrink: 0;
          margin-left: 6px;
          color: #909399;
        }

        // 数组值：元素纵向排列，间距与网格 gap 保持一致
        &.is-array {
          flex-direction: column;
          align-items: stretch;
          gap: var(--data-detail-gap, 20px);
          border: none;

          .value-item {
            display: flex;
            align-items: center;
            border: 1px solid #dcdfe6;
            border-radius: 4px;
            min-height: 36px;
          }
        }

        // select 类型：隐藏 el-select 自带边框，复用 value-box 边框，保持只读展示一致
        &.is-select {
          padding: 0;

          :deep(.el-select) {
            width: 100%;

            .el-input__wrapper {
              box-shadow: none;
              background-color: transparent;
              min-height: 36px;
              padding: 0 12px;
            }
          }
        }
      }

      // 跨列 span
      &.span-2 {
        grid-column: span 2;
      }

      &.span-3 {
        grid-column: span 3;
      }

      &.span-4 {
        grid-column: span 4;
      }

      &.span-5 {
        grid-column: span 5;
      }

      &.span-6 {
        grid-column: span 6;
      }

      // textarea 类型
      &.textarea {
        align-items: flex-start;

        .value-box {
          height: 160px;
          line-height: 1.6;
          align-items: flex-start;

          .textarea-scrollbar {
            width: 100%;
            height: 100%;
          }

          .value-text {
            height: auto;
            white-space: pre-wrap;
            word-break: break-all;
          }
        }
      }
    }
  }
</style>
