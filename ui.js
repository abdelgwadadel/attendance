/* ui.js — أدوات واجهة مشتركة */
(function (global) {
  var UI = {
    $(id) { return document.getElementById(id); },
    esc(s) {
      return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
      });
    },
    toast(msg, ms) {
      var t = document.getElementById('toast');
      if (!t) return;
      t.textContent = msg;
      t.classList.add('show');
      clearTimeout(t._t);
      t._t = setTimeout(function () { t.classList.remove('show'); }, ms || 2200);
    },
    modal(html, opts) {
      opts = opts || {};
      var wrap = document.getElementById('modals');
      var el = document.createElement('div');
      el.className = 'modal open';
      el.innerHTML = '<div class="modal-bg" data-close></div>' + html;
      wrap.appendChild(el);
      var close = function () { if (el.parentNode) el.parentNode.removeChild(el); if (opts.onClose) opts.onClose(); };
      el.querySelectorAll('[data-close]').forEach(function (b) { b.onclick = close; });
      if (opts.onOpen) opts.onOpen(el);
      return { el: el, close: close };
    },
    el(html) { var d = document.createElement('div'); d.innerHTML = String(html).trim(); return d.firstElementChild; },
    money(n, cur) {
      var v = Number(n) || 0;
      var s = v.toLocaleString('en-US', { minimumFractionDigits: (Math.round(v * 100) % 100 === 0 ? 0 : 2), maximumFractionDigits: 2 });
      return s + ' ' + (cur || 'ج.م');
    },
    num(n) { return (Number(n) || 0).toLocaleString('en-US', { maximumFractionDigits: 2 }); },
    dateAr(k) {
      if (!k) return '';
      var p = String(k).split('-');
      var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
      return Calc.DAY_NAMES[d.getDay()] + ' ' + Number(p[2]) + ' ' + Calc.MONTH_NAMES[Number(p[1]) - 1];
    },
    monthLabel(m) {
      if (!m) return '';
      var p = String(m).split('-');
      return Calc.MONTH_NAMES[Number(p[1]) - 1] + ' ' + p[0];
    },
    download(name, text, mime) {
      var blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = name;
      document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1500);
    },
    csv(rows) {
      var out = rows.map(function (r) {
        return r.map(function (c) {
          var s = String(c === null || c === undefined ? '' : c);
          return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
        }).join(',');
      }).join('\r\n');
      return '\ufeff' + out;
    },
    initials(name) {
      var parts = String(name || '').trim().split(/\s+/);
      return (parts[0] || 'م').charAt(0) + (parts[1] ? parts[1].charAt(0) : '');
    }
  };
  global.UI = UI;
})(window);
