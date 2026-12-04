/**
 * 报告文段生成引擎类
 * 初始化传入spec配置，调用generate(facts)输出报告各章节文本
 */
class ReportTextEngine {
  /**
   * @typedef {Object} TextBranch
   * @property {(facts:object)=>boolean} condition
   * @property {string} template
   */
  /**
   * @typedef {Object} TextFragment
   * @property {(facts:object)=>boolean} condition
   * @property {string} snippet
   */
  /**
   * @typedef {Object} FieldTransform
   * @property {string} outputKey
   * @property {(facts:object)=>any} expr
   */
  /**
   * @typedef {'branch'|'fragment'|'list'} ChapterKind
   */
  /**
   * @typedef {Object} ChapterConfig
   * @property {string} chapterKey
   * @property {ChapterKind} type
   * @property {{branches:TextBranch[]}} [branchConfig]
   * @property {{fragments:TextFragment[], separator:string}} [fragmentConfig]
   * @property {{sourceExpr:(facts:object)=>any[],itemSnippet:string,itemSeparator:string,emptyText:string}} [listConfig]
   */
  /**
   * @typedef {Object} DocumentSpec
   * @property {FieldTransform[]} fieldTransforms
   * @property {ChapterConfig[]} chapters
   */

  /**
   * @param {DocumentSpec} spec 文档生成配置
   */
  constructor(spec) {
    /** @type {DocumentSpec} */
    this.spec = spec;
  }

  // ========== 静态工具函数 ==========
  /**
   * 时间格式化 ms -> yyyy‑MM‑dd HH:mm:ss
   * @param {number} ms
   * @returns {string}
   */
  static formatTime(ms) {
    if (!ms) return '';
    const d = new Date(ms);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  static fixed1(num) {
    if (num == null || isNaN(num)) return '0.0';
    return Number(num).toFixed(1);
  }

  static fixed2(num) {
    if (num == null || isNaN(num)) return '0.00';
    return Number(num).toFixed(2);
  }

  /**
   * 数值分档匹配
   * @param {number} value
   * @param {Array<{min:number,max:number,level:string,label:string,desc:string}>} levels
   */
  static bucket(value, levels) {
    for (const item of levels) {
      if (value >= item.min && value < item.max) {
        return item;
      }
    }
    return { level: 'unknown', label: '未知', desc: '无法判定' };
  }

  /**
   * 根据停车分钟获取对应说明文案
   * @param {number} minute
   */
  static getStopDescByMin(minute) {
    const STOP_DURATION_LEVELS = [
      {
        min: 0,
        max: 1,
        level: 'veryShort',
        label: '极短暂停滞',
        desc: '间隔较短，可能是由于信号问题或车辆在路口、收费站等处的短暂停顿。',
      },
      { min: 1, max: 8, level: 'short', label: '临时停靠', desc: '可能是临时停靠或短休。' },
      { min: 8, max: 60, level: 'mid', label: '较长临时停靠', desc: '可能是较长的临时停靠。' },
      {
        min: 60,
        max: Infinity,
        level: 'long',
        label: '长时间停放',
        desc: '这是非常长的一段数据空白期，车辆极有可能进行了长时间的休息或装卸货。',
      },
    ];
    return ReportTextEngine.bucket(minute, STOP_DURATION_LEVELS).desc;
  }

  /**
   * 占位符模板渲染 {{expr}}
   * @param {string} template
   * @param {object} ctx
   * @returns {string}
   */
  static renderTemplate(template, ctx) {
    if (!template) return '';
    return template.replace(/{{([\w\.()]+)}}/g, (match, expr) => {
      try {
        const fn = new Function('ctx', `with(ctx){ return ${expr}; }`);
        const val = fn(ctx);
        return val === undefined || val === null ? '' : String(val);
      } catch (e) {
        return '';
      }
    });
  }

  // ========== 实例方法 ==========
  /**
   * 生成各章节文本映射
   * @param {object} rawFacts 原始业务数据
   * @returns {Record<string,string>} key为chapterKey，value为生成文段
   */
  renderChapters(rawFacts) {
    const { spec } = this;

    // 1. 生成 renderContext
    const renderCtx = {};
    for (const t of spec.fieldTransforms) {
      renderCtx[t.outputKey] = t.expr(rawFacts);
    }

    // 条件判断与数据源使用：原始facts + 转换后的字段（保证 condition/sourceExpr 也能读到 outputKey）
    const facts = Object.assign({}, rawFacts, renderCtx);

    // 合并上下文：原始facts + 转换后的字段 + 工具静态方法（供模板占位符渲染）
    const ctx = Object.assign({}, facts, {
      formatTime: ReportTextEngine.formatTime,
      fixed1: ReportTextEngine.fixed1,
      fixed2: ReportTextEngine.fixed2,
      getStopDescByMin: ReportTextEngine.getStopDescByMin,
    });

    const output = {};

    for (const ch of spec.chapters) {
      if (ch.type === 'branch') {
        const branches = ch.branchConfig.branches;
        const hit = branches.find((b) => b.condition(facts));
        output[ch.chapterKey] = ReportTextEngine.renderTemplate(hit.template, ctx);
      } else if (ch.type === 'fragment') {
        const frags = ch.fragmentConfig.fragments;
        const parts = [];
        for (const f of frags) {
          if (f.condition(facts)) {
            parts.push(ReportTextEngine.renderTemplate(f.snippet, ctx));
          }
        }
        output[ch.chapterKey] = parts.join(ch.fragmentConfig.separator);
      } else if (ch.type === 'list') {
        const listCfg = ch.listConfig;
        const arr = listCfg.sourceExpr(facts);
        if (!Array.isArray(arr) || arr.length === 0) {
          output[ch.chapterKey] = listCfg.emptyText;
        } else {
          const itemTexts = arr.map((item) => {
            const itemCtx = Object.assign({}, item, {
              formatTime: ReportTextEngine.formatTime,
              fixed1: ReportTextEngine.fixed1,
              fixed2: ReportTextEngine.fixed2,
              getStopDescByMin: ReportTextEngine.getStopDescByMin,
            });
            return ReportTextEngine.renderTemplate(listCfg.itemSnippet, itemCtx);
          });
          output[ch.chapterKey] = itemTexts.join(listCfg.itemSeparator);
        }
      }
    }

    return output;
  }

  /**
   * 生成整篇报告的纯文本（各章节按配置顺序以换行拼接，空章节忽略）
   * @param {object} rawFacts 原始业务数据
   * @returns {string}
   */
  render(rawFacts) {
    return Object.values(this.renderChapters(rawFacts))
      .filter((text) => text)
      .join('\n');
  }

  /**
   * 按章节 key 获取具体文段
   * @param {string} chapterKey 章节 key
   * @param {object} rawFacts 原始业务数据
   * @returns {string} 未命中该 key 时返回空字符串
   */
  getValue(chapterKey, rawFacts) {
    return this.renderChapters(rawFacts)[chapterKey] ?? '';
  }
}

export default ReportTextEngine;
