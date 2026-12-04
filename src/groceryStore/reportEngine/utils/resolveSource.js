/**
 * 统一数据源解析器
 *
 * 支持的数据源形态：
 *  - undefined / null                    → 返回 fallback
 *  - 原始值（number / string / boolean）  → 直接返回
 *  - 对象 / 数组                          → 直接返回（同步数据）
 *  - 同步函数 () => data                  → 调之，返回其结果
 *  - 异步函数 () => Promise<data>         → 调之，await 结果
 *  - 已经是 Promise                       → 直接 await
 *
 * 设计原则：
 *  - 只做"解析和执行"，不做错误恢复、不做缓存
 *  - 元素组件自己决定 loading / error 怎么展示
 *  - 缓存由数据源函数内部自行处理（比如 config 里传入的 apiSet 调用）
 */
import { ref } from 'vue'

/**
 * 同步或异步解析任意数据源配置为最终数据
 * @param {*} source    数据源配置（任意形态）
 * @param {*} [fallback=null] source 为空时返回的兜底值
 * @returns {Promise<any>} 解析后的数据
 */
export async function resolveSource(source, fallback = null) {
  // 空值：返回兜底
  if (source === undefined || source === null) return fallback

  // 函数：执行它（同步返回值 / Promise 都能正确处理）
  if (typeof source === 'function') {
    try {
      const result = source()
      // 函数返回 Promise：await 结果
      if (result && typeof result.then === 'function') return await result
      return result
    } catch (err) {
      // 同步函数里的异常：reject 出去，让调用方（元素组件）处理
      throw err
    }
  }

  // 已经是 Promise：直接 await
  if (source && typeof source.then === 'function') {
    return await source
  }

  // 对象 / 数组 / 原始值 / 其他：直接返回
  return source
}

/**
 * 元素组件的数据源 composable
 * 帮你处理 loading / error / data 的三段式状态
 *
 * @param {Function|any} source   数据源（直接传给 resolveSource）
 * @param {Object} [opts]
 * @param {any}    [opts.fallback]  source 为空时的兜底数据
 * @returns {{ loading: Ref<boolean>, error: Ref<string|null>, data: Ref<any>, load: () => Promise<void> }}
 */
export function useDataSource(source, opts = {}) {
  const loading = ref(false)
  const error = ref(null)
  const data = ref(opts.fallback ?? null)

  async function load() {
    loading.value = true
    error.value = null
    try {
      data.value = await resolveSource(source, opts.fallback)
    } catch (err) {
      error.value = err?.message || '数据获取失败'
    } finally {
      loading.value = false
    }
  }

  return { loading, error, data, load }
}

export default resolveSource
