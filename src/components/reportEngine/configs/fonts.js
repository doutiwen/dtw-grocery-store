// pdfmake 0.3.x 中文字体注册
// pdfmake 新版 API（0.3+）：用方法调用注册，不再是 pdfMake.vfs = {...} 的属性赋值
//   pdfMake.addVirtualFileSystem({ filename: base64 })  → 注册虚拟文件
//   pdfMake.setFonts({ FontName: { normal: 'file.ttf', bold: 'file.ttf' } })  → 注册字体映射
//
// 字体体积优化：
//  使用构建期生成的「最常用汉字子集字体」report-cn.ttf（约 1.4MB）
//  字符集 = ASCII + 常用标点 + GB2312 一级汉字（3755 个）+ 报告模块静态文案用字，
//  替代原 23MB 的全量 Unicode 字体，显著降低下载、base64 转换与 pdfmake 字体解析成本。
//  注意：该子集不包含生僻字，若后端数据出现超出范围的汉字，PDF 中会缺字，需要重新生成子集。

import pdfMake from 'pdfmake/build/pdfmake'
// 用 Vite 的 ?url 引入子集字体，产物会带 hash 指纹，便于浏览器长期缓存
import fontUrl from '@/assets/fonts/report-cn.ttf?url'

// 子集字体在 pdfmake 虚拟文件系统中的文件名
const FONT_FILE_NAME = 'report-cn.ttf'

// 注册单例 Promise：预热与导出并发调用时只加载/注册一次
let fontsPromise = null

/**
 * 注册中文字体（幂等，多次调用只会注册一次）
 * 使用构建期生成的 report-cn.ttf 子集字体（包含常用中文字形）
 *
 * @returns {Promise<void>}
 */
export async function ensureFonts() {
  if (!fontsPromise) {
    fontsPromise = registerFonts().catch((err) => {
      // 失败后清空单例，允许下次重试
      fontsPromise = null
      throw err
    })
  }
  return fontsPromise
}

/**
 * 预热字体：报告预览挂载后在后台加载并注册，
 * 把字体下载/转换的耗时从「点击导出」时挪到预览阶段
 */
export function warmupFonts() {
  ensureFonts().catch(() => {
    // 预热失败不打扰用户，导出时会再次尝试并正常报错
  })
}

/**
 * 实际执行字体加载与注册的内部实现
 */
async function registerFonts() {
  // 1. 加载字体文件（?url 指向打包后的静态资源，后续会命中 HTTP 缓存）
  const response = await fetch(fontUrl)
  if (!response.ok) {
    throw new Error(`[ReportEngine] 加载字体文件失败: ${response.status} ${response.statusText}`)
  }

  const arrayBuffer = await response.arrayBuffer()
  const base64 = await arrayBufferToBase64(arrayBuffer)

  // 2. 注册虚拟文件系统：把字体文件注册为 pdfmake 可读取的虚拟文件
  //    第二个参数是纯 base64 字符串（不带 data: 前缀）
  pdfMake.addVirtualFileSystem({
    [FONT_FILE_NAME]: base64,
  })

  // 3. 注册字体映射：告诉 pdfmake "Arial" 字体用哪个虚拟文件
  //    报告中实际只会用到 normal / bold（标题、表头加粗），斜体样式未被使用
  pdfMake.setFonts({
    Arial: {
      normal: FONT_FILE_NAME,
      bold: FONT_FILE_NAME,
      italics: FONT_FILE_NAME,
      bolditalics: FONT_FILE_NAME,
    },
  })

  // eslint-disable-next-line no-console
  console.log('[ReportEngine] 中文字体注册成功')
}

// 分块转换的块大小（32768 字节，避免 String.fromCharCode 参数过多）
const BASE64_CHUNK_SIZE = 0x8000
// 每转换若干个块让出一次主线程，防止长时间阻塞页面渲染
const BASE64_YIELD_EVERY = 4

/**
 * ArrayBuffer → base64 字符串
 * 分块拼接 + 定期让出主线程，避免大字体转换造成长任务卡顿
 *
 * @param {ArrayBuffer} buffer
 * @returns {Promise<string>}
 */
async function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  for (let i = 0, chunkIndex = 0; i < bytes.byteLength; i += BASE64_CHUNK_SIZE, chunkIndex += 1) {
    const chunk = bytes.subarray(i, i + BASE64_CHUNK_SIZE)
    binary += String.fromCharCode.apply(null, chunk)
    if (chunkIndex % BASE64_YIELD_EVERY === BASE64_YIELD_EVERY - 1) {
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
  }
  return btoa(binary)
}

export default { ensureFonts, warmupFonts }
