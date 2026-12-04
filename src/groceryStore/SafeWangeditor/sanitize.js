import DOMPurify from 'dompurify';

/**
 * 专为 wangEditor 设计的富文本 XSS 净化器
 * @param {string} dirtyHtml - 待净化的 HTML 字符串
 * @returns {string} 安全的 HTML 字符串
 */
export function sanitizeRichText(dirtyHtml) {
  if (!dirtyHtml || typeof dirtyHtml !== 'string') return '';

  return DOMPurify.sanitize(dirtyHtml, {
    // ✅ 1. 严格白名单标签（根据 wangEditor 实际使用的标签按需增减）
    ALLOWED_TAGS: [
      // 基础文本
      'p',
      'br',
      'hr',
      // 标题
      'h1',
      'h2',
      'h3',
      'h4',
      'h5',
      'h6',
      // 行内样式
      'strong',
      'b',
      'em',
      'i',
      'u',
      's',
      'del',
      'sub',
      'sup',
      'span',
      // 列表
      'ul',
      'ol',
      'li',
      // 引用与代码
      'blockquote',
      'pre',
      'code',
      // 链接与图片
      'a',
      'img',
      // 表格
      'table',
      'thead',
      'tbody',
      'tr',
      'th',
      'td',
      'colgroup',
      'col',
      'caption',
      // 待办列表：wangEditor 的序列化结果是
      // <div data-w-e-type="todo"><input type="checkbox" disabled checked>文本</div>，
      // 少了 div / input 与 data-w-e-type，回填时会被解析成普通段落（复选框丢失），故必须放行。
      // input 本身不执行脚本，且 <form> 不在白名单内，风险主要是"伪造表单控件"的界面欺骗。
      'div',
      'input',
      // 媒体（按需开启，风险较高）
      // 'video', 'audio', 'source',
    ],

    // ✅ 2. 精确属性白名单（通配符 + 特定标签）
    ALLOWED_ATTR: [
      // 全局安全属性
      'class',
      'style',
      'id',
      'title',
      'lang',
      'dir',
      // 链接
      'href',
      'target',
      'rel',
      // 图片
      'src',
      'alt',
      'width',
      'height',
      // 表格
      'colspan',
      'rowspan',
      'scope',
      'align',
      'valign',
      // 列表
      'type',
      'start',
      // 复选框（待办列表）——wangEditor 序列化为 <input type="checkbox" disabled checked>
      'disabled',
      'checked',
      // wangEditor 的节点类型标记，其解析器依赖它还原待办列表等节点，剔除会导致功能失效
      // （ALLOW_DATA_ATTR 为 false，只有这里显式列出的 data-* 属性才会保留）
      'data-w-e-type',
      'data-w-e-is-void',
      // 说明：图片的 href 也存在 data-* 里（data-href），此处刻意不放行 ——
      // 放行可保留图片超链接，但 data-href 不像 href/src 那样会被 DOMPurify 校验协议
      // （javascript: 等不会被拦），权衡后按"宁可丢链接也不放宽"处理。
      // 若业务确需保留图片超链接，把 'data-href' 加进本数组即可。
    ],

    // ✅ 3. 扩充属性白名单
    // 注意：ADD_ATTR 只是把属性加入「允许保留」列表，不会给缺失该属性的元素补写属性，
    // 因此它并不提供"自动给链接补 rel"的防钓鱼效果。若需强制补 rel="noopener noreferrer"
    // （防 reverse tabnabbing），得另加 DOMPurify.addHook('afterSanitizeAttributes') —— 但那是
    // 全局钩子，会影响 RichTextView 等所有 DOMPurify 调用方，故此处不启用。
    ADD_ATTR: ['target', 'rel'],
    // 注：DOMPurify 的 FORBID_ATTR 不支持通配符，无法用 'data-*' 批量禁止 —— 这里只列具体名字。
    // data-* / aria-* 由 ALLOW_DATA_ATTR / ALLOW_ARIA_ATTR 置 false 统一拦截
    //（ALLOWED_ATTR 里显式列出的 data-w-e-* 除外，见上方说明）；
    // on* 事件属性本身不在 ALLOWED_ATTR 白名单内，也已全部剔除。
    FORBID_ATTR: [
      // 彻底禁止所有事件处理器
      'onclick',
      'onerror',
      'onload',
      'onmouseover',
      'onfocus',
      'onblur',
      'onmouseenter',
      'onmouseleave',
      'onkeydown',
      'onkeyup',
      'onchange',
      'onsubmit',
      'onreset',
      'onselect',
      'oninput',
      'ondrag',
      'ondrop',
    ],

    // ✅ 4. 关键安全策略
    ALLOW_DATA_ATTR: false, // 禁止 data-* 属性（常被用于存储恶意 payload）
    ALLOW_ARIA_ATTR: false, // 禁止 aria-* 属性
    ALLOW_UNKNOWN_PROTOCOLS: false, // 仅允许 http/https/mailto/tel
    SAFE_FOR_TEMPLATES: true, // 防止模板引擎注入（{{constructor}} 等）
    FORCE_BODY: false, // 不强制包裹在 <body> 中，保留片段结构
    RETURN_DOM: false, // 返回字符串而非 DOM 节点
    RETURN_DOM_FRAGMENT: false,
    WHOLE_DOCUMENT: false, // 只处理片段，不补全 html/head/body
    SANITIZE_DOM: true, // ⭐ 防止 DOM Clobbering（name/id 覆盖全局变量）
    KEEP_CONTENT: true, // 移除危险标签时保留其文本内容
    IN_PLACE: false, // 不修改原始输入，返回新字符串
  });
}
