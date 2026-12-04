// PDF 导出核心逻辑
// 遍历章节 → 调每个元素的 toPdf() → 组装 pdfmake docDefinition → 下载

import pdfMake from 'pdfmake/build/pdfmake'
import { ensureFonts } from './configs/fonts.js'
import { resolvePageMetrics } from './utils/pdfQuality.js'

/**
 * 执行 PDF 导出
 *
 * @param {Object} config         - PDFReportConfig（完整配置）
 * @param {Object} elementRefs    - 引擎收集的所有元素 ref，key 格式 `${sIdx}-${eIdx}`
 * @param {Object} [options]      - 导出选项
 * @param {Function} [options.onChapter] - 章节开始导出时的回调，用于给用户提示进度
 *   回调载荷：{ index, total, name, section, isCover }
 */
export async function exportPdf(config, elementRefs, options = {}) {
  const { onChapter } = options

  // 1. 确保中文字体已注册（幂等）
  await ensureFonts()

  // 2. 直接开始导出 —— 页面上的图表/表格已经渲染完成
  //    不需要额外 setTimeout，直接遍历元素调 toPdf()
  //    如果后续需要等待动画，可以加 nextTick 或精确 onReady 钩子

  // 3. 组装 content：封面（可选）→ 遍历章节 → 遍历元素 → 调 toPdf(ctx)
  const content = []
  const chapters = config.chapters || []

  // 渲染上下文：把页面几何信息与报告级默认 DPI 交给各元素
  // 元素据此自行决定矢量/栅格、清晰度倍数等介质专属策略
  const page_metrics = resolvePageMetrics(config.pdfmakeConfig || {})
  const pdf_ctx = {
    // 报告级目标 DPI：只在用户显式配置时提供，未配置时由各元素类型的默认值兜底
    // （图表默认 300 DPI，其余元素默认 DEFAULT_DPI = 200）
    defaultDpi: Number(config.pdfDpi) > 0 ? Number(config.pdfDpi) : undefined,
    pageWidth: page_metrics.pageWidth,
    pageHeight: page_metrics.pageHeight,
    contentWidth: page_metrics.contentWidth,
    contentHeight: page_metrics.contentHeight,
  }

  // 章节分页策略：报告级默认为 'before'（每章新起一页）
  // 章节可用 section.pdfmakeConfig.pageBreak 覆盖；
  // 显式写 null / false 可关闭强制分页（用于目标文档那种连续流式排版）
  const default_chapter_page_break =
    config.chapterPageBreak === undefined ? 'before' : config.chapterPageBreak

  // 封面：独立配置项，只在 PDF 中出现，HTML 端由引擎隐藏挂载
  const cover = config.cover
  if (cover) {
    // 封面也触发一次进度回调，避免点击导出后前几秒没有任何反馈
    await notifyChapter(onChapter, {
      index: -1,
      total: chapters.length,
      name: cover.name || '',
      section: cover,
      isCover: true,
    })
    // 封面自身不加 pageBreak，作为第一块内容从第 1 页开始
    await appendSection(content, cover, 'cover', undefined, config, pdf_ctx, elementRefs)
  }

  for (let sIdx = 0; sIdx < chapters.length; sIdx++) {
    const section = chapters[sIdx]

    // 章节开始导出前回调，用于更新「正在导出 (N/M)：章节名」之类的提示
    await notifyChapter(onChapter, {
      index: sIdx,
      total: chapters.length,
      name: section.name || `第 ${sIdx + 1} 章`,
      section,
      isCover: false,
    })

    // 用 in 判断而不是 ??，才能让显式 null / false 覆盖默认值
    const section_page_break =
      section.pdfmakeConfig && 'pageBreak' in section.pdfmakeConfig
        ? section.pdfmakeConfig.pageBreak
        : default_chapter_page_break

    // 有封面时，首个章节强制另起一页，保证封面独占一页；无封面时保持原逻辑
    const page_break =
      sIdx === 0 ? (cover ? 'before' : undefined) : section_page_break

    await appendSection(content, section, String(sIdx), page_break, config, pdf_ctx, elementRefs)
  }

  // 封面背景图：pdfmake 浏览器版不能直接读取外链，先转成 data URL
  const cover_bg = cover && cover.background && cover.background.image
    ? { src: cover.background.image, resolved: await resolveImageAsDataURL(cover.background.image) }
    : null

  // 全局背景图（config.background，每一页都画，章节背景可覆盖）
  const global_bg = config.background
    ? { src: typeof config.background === 'string' ? config.background : config.background.image,
        resolved: null }
    : null
  if (global_bg && global_bg.src) {
    global_bg.resolved = await resolveImageAsDataURL(global_bg.src)
  }

  // 章节背景图：遍历章节收集 { section, dataURL } 并预估算起始页
  // pdfmake 的 background 函数只能拿 currentPage，拿不到当前页属于哪个 section，
  // 所以我们需要在组装 content 时，基于 pageBreak 规则估算每个 section 的起始页
  const section_bgs = []
  let estimated_page = cover ? 2 : 1  // 封面占第 1 页，第一个章节从第 2 页开始
  for (let sIdx = 0; sIdx < chapters.length; sIdx++) {
    const section = chapters[sIdx]
    const bg = section.background
    if (bg) {
      const img = typeof bg === 'string' ? bg : bg.image
      const dataURL = await resolveImageAsDataURL(img)
      section_bgs.push({
        startPage: estimated_page,
        endPage: estimated_page + 1000, // 简化：一直画到下一个有背景的 section 之前（见下方逻辑）
        dataURL,
        width: (typeof bg === 'object' && bg.width) || undefined,
        height: (typeof bg === 'object' && bg.height) || undefined,
      })
    }

    // 估算下一个 section 的起始页：有 pageBreak='before' → +1；无 pageBreak → 不变
    const section_page_break =
      section.pdfmakeConfig && 'pageBreak' in section.pdfmakeConfig
        ? section.pdfmakeConfig.pageBreak
        : default_chapter_page_break
    if (section_page_break === 'before') {
      estimated_page += 1
    }
  }
  // 把每个 section_bg 的 endPage 修正为"下一个有背景的 section 的 startPage - 1"
  for (let i = 0; i < section_bgs.length - 1; i++) {
    section_bgs[i].endPage = section_bgs[i + 1].startPage - 1
  }

  // 4. 组装组合 background 函数
  // 优先级（高→低）：章节背景 > 全局背景 > 封面背景（仅第1页）
  const background_fn = (currentPage, pageSize) => {
    // 1. 章节背景（范围匹配）
    for (const sb of section_bgs) {
      if (currentPage >= sb.startPage && currentPage <= sb.endPage) {
        return buildBackgroundNode(sb.dataURL, pageSize, sb.width, sb.height)
      }
    }
    // 2. 全局背景
    if (global_bg && global_bg.resolved) {
      return buildBackgroundNode(global_bg.resolved, pageSize)
    }
    // 3. 封面背景（仅第 1 页）
    if (cover_bg && currentPage === 1) {
      return buildBackgroundNode(cover_bg.resolved, pageSize)
    }
    // 4. 用户自定义原始 background（最低优先，兜底）
    return config.pdfmakeConfig && config.pdfmakeConfig.background
      ? config.pdfmakeConfig.background(currentPage, pageSize)
      : null
  }

  // 5. 组装 docDefinition
  const docDefinition = {
    ...config.pdfmakeConfig,
    content,
    background: background_fn,
    // 必须设置默认字体为我们注册的 Arial，否则 pdfmake 会去找 Roboto 导致报错
    defaultStyle: { font: 'Arial', fontSize: 11 },
    styles: config.pdfmakeConfig?.styles || defaultStyles,
    pageSize: config.pdfmakeConfig?.pageSize || 'A4',
    pageMargins: config.pdfmakeConfig?.pageMargins || [40, 60, 40, 60],
  }

  // 5. 下载 —— pdfmake 0.3 的 download 返回 Promise，await 后才能捕获内部错误
  //    （否则会静默失败：创建 canvas/image 的错误不会冒泡出来）
  try {
    await pdfMake.createPdf(docDefinition).download(config.fileName || 'report.pdf')
  } catch (err) {
    console.error('[ReportEngine] pdfmake 生成失败:', err)
    throw err
  }
}

/**
 * 把图片 URL 转换为 data URL
 * pdfmake 浏览器版只接受 data URL 或虚拟文件名，不能直接读取外链
 *
 * @param {string} src 图片地址（资源 URL 或已是 data URL）
 * @returns {Promise<string>} data URL
 */
async function resolveImageAsDataURL(src) {
  if (typeof src !== 'string') return src
  if (/^data:/.test(src)) return src

  const res = await fetch(src)
  if (!res.ok) throw new Error(`背景图加载失败: HTTP ${res.status}`)

  const blob = await res.blob()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('背景图读取失败'))
    reader.readAsDataURL(blob)
  })
}

/**
 * 构建 pdfmake 的背景节点（按页面尺寸铺满）
 *
 * @param {string} dataURL   图片 data URL
 * @param {Object} pageSize  pdfmake 传给 background 函数的 pageSize 对象（有 width / height 属性，单位 pt）
 * @param {number} [customWidth]  可选：显式指定宽度（pt），不传则铺满页面
 * @param {number} [customHeight] 可选：显式指定高度（pt），不传则铺满页面
 * @returns {Object} pdfmake 背景节点
 */
function buildBackgroundNode(dataURL, pageSize, customWidth, customHeight) {
  return {
    image: dataURL,
    width: customWidth ?? pageSize.width,
    height: customHeight ?? pageSize.height,
  }
}

/**
 * 触发章节进度回调
 * - 回调异常只记录日志，不影响导出流程（提示类回调不应中断导出）
 * - 回调后让出一帧，保证调用方更新的加载文案能在主线程阻塞前渲染出来
 *
 * @param {Function|undefined} onChapter 进度回调
 * @param {Object} payload              回调载荷
 */
async function notifyChapter(onChapter, payload) {
  if (typeof onChapter !== 'function') return
  try {
    // 用 Promise.resolve 包一层，兼容异步回调
    await Promise.resolve(onChapter(payload))
  } catch (err) {
    console.warn('[ReportEngine] onChapter 回调执行失败:', err)
  }
  // 让出一帧，避免后续同步组装章节时 UI 提示来不及重绘
  await new Promise((resolve) => setTimeout(resolve, 0))
}

/**
 * 追加一个区块（封面或章节）的 PDF 内容
 *
 * @param {Array} content          - pdfmake content 数组，函数内会 push 标题、分隔线与元素片段
 * @param {Object} section         - 区块配置（name / pdfmakeConfig / elements）
 * @param {string} section_key     - 元素 ref 前缀：章节为下标字符串，封面为 'cover'
 * @param {string|undefined} page_break - 该区块标题的 pdfmake pageBreak 值
 * @param {Object} config          - 报告完整配置
 * @param {Object} pdf_ctx         - 渲染上下文
 * @param {Object} elementRefs     - 元素 ref 映射
 */
async function appendSection(content, section, section_key, page_break, config, pdf_ctx, elementRefs) {
  // 先收集本区块的全部内容，便于按配置做整体布局（如封面垂直居中）
  const nodes = []

  // 区块标题（封面复用 name 作为机构名标题）
  nodes.push({
    text: section.name,
    style: section.pdfmakeConfig?.style || 'chapterTitle',
  })

  // 标题下方细分隔线：
  //  section.pdfmakeConfig.line 可覆盖报告级 chapterLine；显式 null/false 关闭
  const chapter_line = resolveChapterLine(config, section)
  if (chapter_line) {
    nodes.push({
      canvas: [
        {
          type: 'line',
          x1: 0, y1: 0,
          x2: chapter_line.length || pdf_ctx.contentWidth, y2: 0,
          lineWidth: chapter_line.width || 0.5,
          lineColor: chapter_line.color || '#dcdfe6',
        },
      ],
      margin: chapter_line.margin || [0, 2, 0, 10],
    })
  }

  // 区块内元素
  const elements = section.elements || []
  for (let eIdx = 0; eIdx < elements.length; eIdx++) {
    const refKey = `${section_key}-${eIdx}`
    const ref = elementRefs[refKey]

    if (!ref || typeof ref.toPdf !== 'function') {
      console.warn(`[ReportEngine] 元素 ${refKey} 缺少 ref 或 toPdf，跳过`)
      continue
    }

    let fragment
    try {
      // 把渲染上下文传给元素，由元素自行决定清晰度策略
      fragment = await Promise.resolve(ref.toPdf(pdf_ctx))
    } catch (err) {
      console.error(`[ReportEngine] 元素 ${refKey} 的 toPdf() 执行失败:`, err)
      fragment = { text: `[导出失败: ${err.message}]`, color: 'red' }
    }

    // toPdf 可能返回单个片段或数组，统一展开
    if (Array.isArray(fragment)) {
      nodes.push(...fragment)
    } else {
      nodes.push(fragment)
    }
  }

  // 区块垂直布局：section.pdfmakeConfig.verticalAlign === 'middle' 时，
  // 用单行表格撑满内容区高度，配合单元格 verticalAlignment 实现整块垂直居中（封面使用）
  const vertical_align = section.pdfmakeConfig && section.pdfmakeConfig.verticalAlign
  if (vertical_align === 'middle') {
    content.push({
      // 表格高度取内容区高度，单元格内垂直居中；去掉边框与内边距，避免撑出页面
      table: {
        widths: ['*'],
        // 高度略小于内容区（预留 2pt），避免浮点误差导致表格被挤到下一页
        heights: [Math.max(0, pdf_ctx.contentHeight - 2)],
        body: [[{
          stack: nodes,
          verticalAlignment: 'middle',
          border: [false, false, false, false],
        }]],
      },
      layout: {
        hLineWidth: () => 0,
        vLineWidth: () => 0,
        paddingLeft: () => 0,
        paddingRight: () => 0,
        paddingTop: () => 0,
        paddingBottom: () => 0,
      },
      // 此时分页标记由外层包裹节点承载
      pageBreak: page_break,
    })
    return
  }

  // 普通区块：分页标记挂在标题节点上，保持原有行为
  nodes[0].pageBreak = page_break
  content.push(...nodes)
}

/**
 * 解析章节标题分隔线配置
 * 优先级：section.pdfmakeConfig.line > config.chapterLine
 * 显式 null / false 表示关闭；'auto' 等同于默认；对象 { width?, color?, length?, margin? } 精细控制
 */
function resolveChapterLine(config, section) {
  const section_line = section.pdfmakeConfig && section.pdfmakeConfig.line !== undefined
    ? section.pdfmakeConfig.line
    : config.chapterLine

  if (!section_line) return null
  if (section_line === true || section_line === 'auto') return {}
  if (typeof section_line === 'object') return section_line
  return null
}

/**
 * 默认样式字典（用户 pdfmakeConfig.styles 未指定时使用）
 */
export const defaultStyles = {
  header: {
    fontSize: 10,
    color: '#909399',
    alignment: 'center',
  },
  footer: {
    fontSize: 9,
    color: '#909399',
    alignment: 'center',
  },
  chapterTitle: {
    fontSize: 16,
    bold: true,
    margin: [0, 24, 0, 12],
    color: '#303133',
  },
  sectionSubtitle: {
    fontSize: 13,
    bold: true,
    margin: [0, 16, 0, 8],
    color: '#303133',
  },
  body: {
    fontSize: 11,
    lineHeight: 1.5,
    color: '#303133',
  },
  figureCaption: {
    fontSize: 10,
    color: '#606266',
    alignment: 'center',
    italics: true,
    margin: [0, 4, 0, 12],
  },
}

export default { exportPdf, defaultStyles }
