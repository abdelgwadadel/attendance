/* print.js — طباعة A4: كشف مرتب، كشف مرتبات الشهر، كشف حضور */
(function (global) {
  var CSS = `
    *{box-sizing:border-box;-webkit-print-color-adjust:exact}
    body{margin:0;font-family:'Tajawal',Tahoma,Arial,sans-serif;color:#111;direction:rtl;background:#fff}
    .sheet{width:190mm;margin:0 auto;padding:8mm 6mm}
    .head{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #1F5E52;padding-bottom:9px;margin-bottom:12px}
    .head .co{font-size:19px;font-weight:700;line-height:1.3}
    .head .meta{font-size:11px;color:#555;line-height:1.7}
    .head .badge{background:#E9F1EE;color:#1F5E52;padding:5px 11px;border-radius:7px;font-size:12px;font-weight:700;white-space:nowrap}
    .head img{width:52px;height:52px;object-fit:contain;border-radius:8px;margin-inline-end:8px}
    h2{font-size:14px;margin:0 0 6px;color:#1F5E52}
    .kv{display:grid;grid-template-columns:repeat(4,1fr);gap:7px 10px;font-size:12px;margin-bottom:12px}
    .kv div span{color:#666;display:block;font-size:10.5px}
    .kv div b{font-size:12.5px}
    table{width:100%;border-collapse:collapse;font-size:12px}
    th{text-align:right;font-size:11px;color:#444;border-bottom:1px solid #bbb;padding:6px 5px;background:#F6F3EE}
    td{padding:6px 5px;border-bottom:1px solid #eee}
    .l{text-align:left;white-space:nowrap}
    .sec{margin-top:12px}
    .sec h3{font-size:12.5px;margin:0 0 5px;color:#1F5E52}
    .totals{width:80mm;margin-inline-start:auto;margin-top:10px}
    .tot{display:flex;justify-content:space-between;font-size:12px;padding:3px 0;border-bottom:1px dotted #ddd}
    .tot.big{font-size:15px;font-weight:700;border-top:2px solid #1F5E52;border-bottom:0;margin-top:6px;padding-top:6px}
    .neg{color:#A63D3D}
    .sign{margin-top:24px;display:flex;justify-content:space-between;font-size:11px;color:#555}
    .sign div{border-top:1px solid #999;padding-top:5px;width:58mm;text-align:center}
    .foot{margin-top:14px;font-size:10px;color:#777;text-align:center;border-top:1px solid #eee;padding-top:7px}
  `;

  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function n2(x) { return (Number(x) || 0).toLocaleString('en-US', { maximumFractionDigits: 2 }); }
  function ltr(s) { return '<span dir="ltr" style="unicode-bidi:isolate">' + esc(s) + '</span>'; }

  function printDoc(bodyHtml) {
    if (window.__NO_PRINT__) { window.__lastPrint = bodyHtml; return; }
    var frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = 'position:fixed;left:-9999px;top:0;width:0;height:0;border:0';
    document.body.appendChild(frame);
    var doc = frame.contentWindow.document;
    doc.open();
    doc.write('<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>@page{size:A4;margin:0}' + CSS + '</style></head><body>' + bodyHtml + '</body></html>');
    doc.close();
    var done = function () {
      try { frame.contentWindow.focus(); frame.contentWindow.print(); } catch (e) { console.error(e); }
      setTimeout(function () { if (frame.parentNode) frame.parentNode.removeChild(frame); }, 60000);
    };
    if (doc.readyState === 'complete') setTimeout(done, 150); else frame.onload = function () { setTimeout(done, 150); };
  }

  function header(settings, badge, sub) {
    return '<div class="head">' +
      '<div style="display:flex;align-items:center">' +
        (settings.logo ? '<img src="' + settings.logo + '">' : '') +
        '<div><div class="co">' + esc(settings.name) + '</div>' +
        '<div class="meta">' + esc(settings.address || '') +
          (settings.phone ? ' · ت: ' + ltr(settings.phone) : '') +
          (sub ? '<br>' + esc(sub) : '') +
        '</div></div>' +
      '</div>' +
      '<div class="badge">' + esc(badge) + '</div>' +
    '</div>';
  }

  function money(n) { return n2(n); }

  function payslip(emp, row, settings, extra) {
    extra = extra || {};
    var monthName = Calc.MONTH_NAMES[Number(row.month.slice(5, 7)) - 1] + ' ' + row.month.slice(0, 4);
    function rowLine(label, val, neg) {
      var v = Number(val) || 0;
      return '<tr><td>' + esc(label) + '</td><td class="l' + (neg ? ' neg' : '') + '">' +
        (v ? (neg ? '<span dir="ltr" style="unicode-bidi:isolate">-' + money(v) + '</span>' : money(v)) : '—') + '</td></tr>';
    }
    var earn =
      rowLine('الراتب الأساسي', row.base) +
      rowLine('بدلات', row.allowances) +
      rowLine('أجر إضافي (' + row.overtimeMinutes + ' دقيقة)', row.overtimePay) +
      rowLine('مكافآت', row.bonus);
    var ded =
      rowLine('غياب (' + row.absentDays + ' يوم)', row.absenceDeduction, true) +
      rowLine('تأخير (' + row.lateChargedMinutes + ' دقيقة)', row.lateDeduction, true) +
      rowLine('انصراف مبكر (' + row.earlyMinutes + ' دقيقة)', row.earlyDeduction, true) +
      rowLine('إجازة بدون أجر (' + row.unpaidLeaveDays + ' يوم)', row.unpaidDeduction, true) +
      rowLine('أقساط سلف', row.advance, true) +
      rowLine('خصومات', row.manualDeduction, true);

    var html = '<div class="sheet">' +
      header(settings, 'كشف مرتب ' + monthName, 'كل المبالغ بالجنيه المصري') +
      '<div class="kv">' +
        '<div><span>الموظف</span><b>' + esc(emp.name) + '</b></div>' +
        '<div><span>الكود</span><b>' + esc(emp.code || '—') + '</b></div>' +
        '<div><span>الوظيفة</span><b>' + esc(emp.job || '—') + '</b></div>' +
        '<div><span>الشهر</span><b>' + esc(monthName) + '</b></div>' +
        '<div><span>أيام العمل</span><b>' + row.workingDays + ' يوم</b></div>' +
        '<div><span>حضور</span><b>' + row.presentDays + ' يوم</b></div>' +
        '<div><span>غياب</span><b>' + row.absentDays + ' يوم</b></div>' +
        '<div><span>إجازات مدفوعة</span><b>' + (row.paidLeaveDays + row.sickDays) + ' يوم</b></div>' +
      '</div>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:14px">' +
        '<div><h2>المستحقات</h2><table><tbody>' + earn +
          '<tr><td><b>إجمالي المستحق</b></td><td class="l"><b>' + money(row.gross) + '</b></td></tr>' +
        '</tbody></table></div>' +
        '<div><h2>الخصومات</h2><table><tbody>' + ded +
          '<tr><td><b>إجمالي الخصومات</b></td><td class="l neg"><b>' + (row.totalDeductions ? '<span dir="ltr" style="unicode-bidi:isolate">-' + money(row.totalDeductions) + '</span>' : '—') + '</b></td></tr>' +
        '</tbody></table></div>' +
      '</div>' +
      '<div class="totals" style="width:80mm;margin-inline-start:auto"><div class="tot big"><span>الصافي المستحق</span><span>' + money(row.net) + '</span></div></div>' +
      (extra.advances && extra.advances.length ? '<div class="sec"><h3>أقساط السلف هذا الشهر</h3><table><tbody>' +
        extra.advances.map(function (a) { return '<tr><td>قسط ' + a.no + ' من ' + a.of + ' — ' + esc(a.reason || 'سلفة') + '</td><td class="l">' + money(a.amount) + '</td></tr>'; }).join('') +
        '</tbody></table></div>' : '') +
      '<div class="sign"><div>توقيع الموظف</div><div>الحسابات</div><div>الإدارة</div></div>' +
      '<div class="foot">' + esc(settings.note || '') + ' · صدر بتاريخ ' + ltr(new Date().toLocaleDateString('en-GB')) + '</div>' +
    '</div>';
    printDoc(html);
  }

  function payroll(month, rows, settings, totals) {
    var monthName = UI.monthLabel(month);
    var html = '<div class="sheet">' + header(settings, 'كشف مرتبات ' + monthName, 'كل المبالغ بالجنيه المصري') +
      '<table><thead><tr>' +
        '<th>الموظف</th><th>الأساسي</th><th>بدلات</th><th>إضافي</th><th>مكافآت</th><th>غياب</th><th>تأخير</th><th>سلف</th><th>خصومات</th><th>الصافي</th>' +
      '</tr></thead><tbody>' +
      rows.map(function (r) {
        return '<tr><td>' + esc(r.name) + '</td><td>' + money(r.base) + '</td><td>' + money(r.allowances) +
          '</td><td>' + money(r.overtimePay) + '</td><td>' + money(r.bonus) + '</td><td class="neg">' + money(r.absenceDeduction) +
          '</td><td class="neg">' + money(r.lateDeduction + r.earlyDeduction) + '</td><td class="neg">' + money(r.advance) +
          '</td><td class="neg">' + money(r.manualDeduction + r.unpaidDeduction) + '</td><td><b>' + money(r.net) + '</b></td></tr>';
      }).join('') +
      '</tbody><tfoot><tr><th>الإجمالي</th><th>' + money(totals.base) + '</th><th>' + money(totals.allowances) +
        '</th><th>' + money(totals.overtimePay) + '</th><th>' + money(totals.bonus) + '</th><th>' + money(totals.absenceDeduction) +
        '</th><th>' + money(totals.lateDeduction) + '</th><th>' + money(totals.advance) + '</th><th>' + money(totals.manualDeduction) +
        '</th><th>' + money(totals.net) + '</th></tr></tfoot></table>' +
      '<div class="sign"><div>الحسابات</div><div>المراجعة</div><div>الاعتماد</div></div>' +
      '<div class="foot">' + esc(settings.note || '') + ' · عدد الموظفين: ' + rows.length + '</div>' +
    '</div>';
    printDoc(html);
  }

  function attendanceSheet(month, employees, data, settings) {
    var rows = employees.map(function (emp) { return { emp: emp, p: Calc.payroll(emp, month, data, settings) }; });
    var html = '<div class="sheet">' + header(settings, 'كشف حضور ' + UI.monthLabel(month)) +
      '<table><thead><tr><th>الموظف</th><th>أيام العمل</th><th>حضور</th><th>غياب</th><th>إجازات</th><th>تأخير (دقيقة)</th><th>انصراف مبكر</th><th>إضافي</th><th>ساعات العمل</th></tr></thead><tbody>' +
      rows.map(function (r) {
        return '<tr><td>' + esc(r.emp.name) + '</td><td>' + r.p.workingDays + '</td><td>' + r.p.presentDays + '</td><td>' + r.p.absentDays +
          '</td><td>' + (r.p.paidLeaveDays + r.p.sickDays) + '</td><td>' + r.p.lateMinutes + '</td><td>' + r.p.earlyMinutes +
          '</td><td>' + r.p.overtimeMinutes + '</td><td>' + r.p.workedHours + '</td></tr>';
      }).join('') + '</tbody></table>' +
      '<div class="foot">' + esc(settings.note || '') + '</div></div>';
    printDoc(html);
  }


  function monthlyReport(emp, row, settings, extra) {
    extra = extra || {};
    var monthName = Calc.MONTH_NAMES[Number(row.month.slice(5, 7)) - 1] + ' ' + row.month.slice(0, 4);
    var recs = {};
    (extra.records || []).forEach(function (r) { if (r.empId === emp.id) recs[r.date] = r; });
    var dayRows = row.days.filter(function (x) { return x.status !== 'rest' && x.status !== 'future'; }).map(function (x) {
      var rec = recs[x.date] || {};
      var label = x.status === 'present' ? 'حضور' : x.status === 'leave' ? (x.leaveType === 'unpaid' ? 'بدون أجر' : x.leaveType === 'sick' ? 'مرضية' : 'إجازة') : x.status === 'absent' ? 'غياب' : '—';
      return '<tr><td>' + x.date + '</td><td>' + label + '</td><td>' + (x.in || '—') + '</td><td>' + (x.out || '—') + '</td><td>' + (x.late || 0) + '</td><td>' + esc(rec.loc || '') + '</td></tr>';
    }).join('');
    var leaves = (extra.leaves || []).map(function (l) {
      return '<tr><td>' + (l.type === 'unpaid' ? 'بدون أجر' : l.type === 'sick' ? 'مرضية' : 'سنوية') + '</td><td>' + esc(l.from) + '</td><td>' + esc(l.to || l.from) + '</td><td>' + esc(l.note || '') + '</td></tr>';
    }).join('');
    var adjs = (extra.adjustments || []).map(function (a) {
      return '<tr><td>' + (a.type === 'bonus' ? 'مكافأة' : 'خصم') + '</td><td>' + money(a.amount) + '</td><td>' + esc(a.reason || '') + '</td></tr>';
    }).join('');

    var html = '<div class="sheet">' + header(settings, 'تقرير شهري — ' + monthName, 'كل المبالغ بالجنيه المصري') +
      '<div class="kv">' +
        '<div><span>الموظف</span><b>' + esc(emp.name) + '</b></div>' +
        '<div><span>الكود</span><b>' + esc(emp.code || '—') + '</b></div>' +
        '<div><span>الوظيفة</span><b>' + esc(emp.job || '—') + '</b></div>' +
        '<div><span>الإدارة</span><b>' + esc(emp.department || '—') + '</b></div>' +
        '<div><span>الموقع</span><b>' + esc(emp.location || '—') + '</b></div>' +
        '<div><span>أيام العمل</span><b>' + row.workingDays + '</b></div>' +
        '<div><span>حضور / غياب</span><b>' + row.presentDays + ' / ' + row.absentDays + '</b></div>' +
        '<div><span>إجازات</span><b>' + (row.paidLeaveDays + row.sickDays) + '</b></div>' +
        '<div><span>تأخير (دقيقة)</span><b>' + row.lateMinutes + '</b></div>' +
        '<div><span>انصراف مبكر</span><b>' + row.earlyMinutes + '</b></div>' +
        '<div><span>إضافي (دقيقة)</span><b>' + row.overtimeMinutes + '</b></div>' +
        '<div><span>رصيد الإجازات</span><b>' + (extra.balance ? extra.balance.remaining + ' يوم' : '—') + '</b></div>' +
      '</div>' +
      '<h2>أيام الشهر</h2>' +
      '<table><thead><tr><th>التاريخ</th><th>الحالة</th><th>دخول</th><th>خروج</th><th>تأخير (د)</th><th>الموقع</th></tr></thead><tbody>' +
      (dayRows || '<tr><td colspan="6">مفيش أيام مسجلة</td></tr>') + '</tbody></table>' +
      (leaves ? '<div class="sec"><h2>الإجازات</h2><table><thead><tr><th>النوع</th><th>من</th><th>إلى</th><th>ملاحظة</th></tr></thead><tbody>' + leaves + '</tbody></table></div>' : '') +
      (adjs ? '<div class="sec"><h2>خصومات ومكافآت</h2><table><thead><tr><th>النوع</th><th>المبلغ</th><th>السبب</th></tr></thead><tbody>' + adjs + '</tbody></table></div>' : '') +
      '<div class="sec"><h2>الحساب</h2><table><tbody>' +
        '<tr><td>الراتب الأساسي</td><td class="l">' + money(row.base) + '</td><td>البدلات</td><td class="l">' + money(row.allowances) + '</td></tr>' +
        '<tr><td>أجر إضافي</td><td class="l">' + money(row.overtimePay) + '</td><td>مكافآت</td><td class="l">' + money(row.bonus) + '</td></tr>' +
        '<tr><td>خصم غياب</td><td class="l neg">' + (row.absenceDeduction ? '-' + money(row.absenceDeduction) : '—') + '</td><td>خصم تأخير</td><td class="l neg">' + (row.lateDeduction ? '-' + money(row.lateDeduction) : '—') + '</td></tr>' +
        '<tr><td>انصراف مبكر</td><td class="l neg">' + (row.earlyDeduction ? '-' + money(row.earlyDeduction) : '—') + '</td><td>بدون أجر</td><td class="l neg">' + (row.unpaidDeduction ? '-' + money(row.unpaidDeduction) : '—') + '</td></tr>' +
        '<tr><td>أقساط سلف</td><td class="l neg">' + (row.advance ? '-' + money(row.advance) : '—') + '</td><td>خصومات</td><td class="l neg">' + (row.manualDeduction ? '-' + money(row.manualDeduction) : '—') + '</td></tr>' +
        '<tr><td><b>إجمالي المستحق</b></td><td class="l"><b>' + money(row.gross) + '</b></td><td><b>إجمالي الخصومات</b></td><td class="l neg"><b>' + (row.totalDeductions ? '-' + money(row.totalDeductions) : '—') + '</b></td></tr>' +
      '</tbody></table></div>' +
      '<div class="totals" style="width:80mm;margin-inline-start:auto"><div class="tot big"><span>الصافي المستحق</span><span>' + money(row.net) + '</span></div></div>' +
      '<div class="sign"><div>توقيع الموظف</div><div>الحسابات</div><div>الإدارة</div></div>' +
      '<div class="foot">' + esc(settings.note || '') + '</div></div>';
    printDoc(html);
  }

  global.__PRINT_CSS = CSS;
  global.Print = { payslip: payslip, payroll: payroll, attendanceSheet: attendanceSheet, monthlyReport: monthlyReport };
})(window);
