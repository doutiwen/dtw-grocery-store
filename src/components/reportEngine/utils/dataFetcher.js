/**
 * 数据获取缓存工具
 *
 * 给原始 fetcher 包一层，实现：
 *  - 结果缓存：同 key 的后续调用直接返回第一次的结果
 *  - in-flight 去重：并发调用时共享同一个 Promise，真正只发一次请求
 *  - 可选 TTL：过期后自动重取
 *
 * 使用方式：
 *   const cachedFetcher = createCachedFetcher(originalFetcher, { ttl: 60_000 })
 *   const data = await cachedFetcher({ key: 'supplier-list-table', params: {...} })
 *   cachedFetcher.clearCache()            // 手动清所有缓存
 *   cachedFetcher.invalidate(dataSource)  // 按 key 清
 */

/**
 * @param {(dataSource: any) => Promise<any>} originalFetcher  原始取数方法
 * @param {Object} [opts]
 * @param {number} [opts.ttl=Infinity]       结果缓存有效期（毫秒），默认永不过期
 * @param {boolean} [opts.includeError=false] 是否缓存错误结果（默认不缓存，失败后重试）
 * @returns {Function & { clearCache, invalidate }}
 */
export function createCachedFetcher(originalFetcher, opts = {}) {
  const { ttl = Infinity, includeError = false } = opts

  // 已完成请求的结果缓存：key → { data, timestamp } 或 { error, timestamp }
  const resultCache = new Map()
  // 正在进行中的请求：key → { promise, dataSource }（用于并发去重）
  const pending = new Map()

  const cachedFetcher = async (dataSource) => {
    const key = canonicalKey(dataSource)

    // 1. 命中结果缓存且未过期
    const hit = resultCache.get(key)
    if (hit) {
      const expired = Date.now() - hit.timestamp >= ttl
      if (hit.error) {
        if (includeError && !expired) throw hit.error
        resultCache.delete(key) // 错误不缓存（或过期），走下面重新请求
      } else if (!expired) {
        return hit.data
      } else {
        resultCache.delete(key)
      }
    }

    // 2. 正在进行中：直接 await 同一个 Promise（in-flight 去重）
    if (pending.has(key)) {
      return pending.get(key).promise
    }

    // 3. 首次发起请求
    const task = { dataSource }
    const promise = (async () => {
      try {
        const data = await originalFetcher(task.dataSource)
        resultCache.set(key, { data, timestamp: Date.now() })
        return data
      } catch (err) {
        if (includeError) {
          resultCache.set(key, { error: err, timestamp: Date.now() })
        }
        throw err
      } finally {
        pending.delete(key)
      }
    })()
    task.promise = promise
    pending.set(key, task)
    return promise
  }

  // 对外清理接口
  cachedFetcher.clearCache = () => {
    resultCache.clear()
    pending.clear()
  }
  cachedFetcher.invalidate = (dataSource) => {
    const key = canonicalKey(dataSource)
    resultCache.delete(key)
    pending.delete(key)
  }

  return cachedFetcher
}

/**
 * 把任意 dataSource 归一化成稳定字符串 key
 *  - string 直接用
 *  - object 优先取 .key
 *  - 否则对键排序后 JSON 序列化（保证 {a:1,b:2} 和 {b:2,a:1} 是同一个 key）
 */
export function canonicalKey(dataSource) {
  if (typeof dataSource === 'string') return `str:${dataSource}`
  if (dataSource === null || dataSource === undefined) return `val:${String(dataSource)}`
  if (typeof dataSource !== 'object') return `val:${String(dataSource)}`

  // 对象：优先取 .key
  if (typeof dataSource.key === 'string') return `obj:${dataSource.key}`

  // 兜底：稳定序列化
  return `obj:${JSON.stringify(sortObjectKeys(dataSource))}`
}

/**
 * 递归对对象的键按字母顺序排序（数组保持原序，普通对象排序）
 */
function sortObjectKeys(obj) {
  if (Array.isArray(obj)) return obj.map(sortObjectKeys)
  if (obj && typeof obj === 'object') {
    const sorted = {}
    Object.keys(obj)
      .sort()
      .forEach((k) => {
        sorted[k] = sortObjectKeys(obj[k])
      })
    return sorted
  }
  return obj
}

export default { createCachedFetcher, canonicalKey }
