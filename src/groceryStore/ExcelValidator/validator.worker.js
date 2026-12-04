/* eslint-disable */
/**
 * ExcelValidator 专用 Web Worker
 * 负责在后台线程中执行分片数据的校验逻辑，避免阻塞主线程
 * 接收消息格式：{ rows, columns, uniqueMap }
 * 返回消息格式：[{ row_index, errors }, ...]
 */

self.onmessage = function (e) {
  const { rows, columns, uniqueMap } = e.data;

  // 校验正则预定义
  var phoneRe = /^1\d{10}$/;
  var emailRe = /^[\w.+-]+@[\w-]+\.[\w.]+$/;
  var idCardRe = /^\d{17}[\dXx]$/;
  var numRe = /^-?\d+(\.\d+)?$/;

  var out = rows.map(function (row) {
    var errors = {};
    columns.forEach(function (col) {
      var v = String(row[col.field] == null ? '' : row[col.field]).trim();
      col.rules.forEach(function (rule) {
        if (rule === 'required' && v === '') {
          (errors[col.field] = errors[col.field] || []).push(col.label + '为必填项');
        } else if (rule === 'phone' && v && !phoneRe.test(v)) {
          (errors[col.field] = errors[col.field] || []).push(col.label + '手机号格式不正确');
        } else if (rule === 'email' && v && !emailRe.test(v)) {
          (errors[col.field] = errors[col.field] || []).push(col.label + '邮箱格式不正确');
        } else if (rule === 'idCard' && v && !idCardRe.test(v)) {
          (errors[col.field] = errors[col.field] || []).push(col.label + '身份证号格式不正确');
        } else if (rule === 'number' && v && !numRe.test(v)) {
          (errors[col.field] = errors[col.field] || []).push(col.label + '必须为数字');
        } else if (rule === 'unique') {
          // unique 需全局判断，worker 只做行级匹配
          var rowNoMap = uniqueMap[col.field];
          if (rowNoMap && rowNoMap[v]) {
            var nos = rowNoMap[v];
            if (!Array.isArray(nos)) nos = [nos];
            var others = nos.filter((n) => n !== row.__row_index__);
            if (others.length) {
              (errors[col.field] = errors[col.field] || []).push(
                col.label + '值重复（与第' + others.join('、') + '行相同）'
              );
            }
          }
        } else if (typeof rule === 'object' && rule.type === 'pattern' && v) {
          try {
            if (!(new RegExp(rule.regex)).test(v)) {
              (errors[col.field] = errors[col.field] || []).push(rule.message);
            }
          } catch (_) {
            /* 正则解析错误，静默跳过 */
          }
        }
      });
    });
    return { row_index: row.__row_index__, errors: errors };
  });

  self.postMessage(out);
};
