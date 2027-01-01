/* calc.js — منطق الحضور والمرتبات (حسابات خالصة، من غير واجهة)
   كل الحسابات هنا: التأخير، الانصراف المبكر، الغياب، الإجازات، السلف، الصافي. */
(function (global) {
  'use strict';

  var DEFAULT = {
    currency: 'ج.م',
    workStart: '09:00',
    workEnd: '17:00',
    dailyHours: 8,
    graceMinutes: 10,
    weekend: [5],          // 0 = الأحد … 5 = الجمعة، 6 = السبت
    monthBase: 30,         // يوم الغياب = الراتب ÷ 30
    overtimeFactor: 1
  };

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function round2(x) { return Math.round((num(x) + Number.EPSILON) * 100) / 100; }
  function money0(x) { return Math.round(num(x)); }

  function toMin(t) {
    if (t === null || t === undefined || t === '') return null;
    var p = String(t).split(':');
    var h = parseInt(p[0], 10), m = parseInt(p[1], 10);
    if (isNaN(h) || isNaN(m)) return null;
    return h * 60 + m;
  }
  function fmtMin(min) {
    if (min === null || min === undefined || isNaN(min)) return '';
    min = Math.round(min);
    var sign = min < 0 ? '-' : '';
    min = Math.abs(min);
    return sign + pad(Math.floor(min / 60)) + ':' + pad(min % 60);
  }

  function dateKey(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseKey(k) { var p = String(k).split('-'); return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])); }
  function monthOf(k) { return String(k).slice(0, 7); }
  function daysInMonth(month) { var p = String(month).split('-'); return new Date(Number(p[0]), Number(p[1]), 0).getDate(); }
  function monthDates(month) {
    var n = daysInMonth(month), out = [];
    for (var i = 1; i <= n; i++) out.push(month + '-' + pad(i));
    return out;
  }
  function weekday(k) { return parseKey(k).getDay(); }
  function monthCells(month) {
    var lead = parseKey(month + '-01').getDay();
    var n = daysInMonth(month), cells = [], i;
    for (i = 0; i < lead; i++) cells.push(null);
    for (i = 1; i <= n; i++) cells.push(month + '-' + pad(i));
    while (cells.length % 7) cells.push(null);
    return cells;
  }

  var DAY_NAMES = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  var MONTH_NAMES = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

  function weekendOf(settings) {
    var w = settings && settings.weekend;
    return (w && w.length) ? w : DEFAULT.weekend;
  }
  function isWeekend(k, settings) { return weekendOf(settings).indexOf(weekday(k)) !== -1; }
  function isHoliday(k, settings) {
    var h = (settings && settings.holidays) || [];
    return h.indexOf(k) !== -1;
  }
  function isWorkDay(k, settings) { return !isWeekend(k, settings) && !isHoliday(k, settings); }
  function workingDates(month, settings) {
    return monthDates(month).filter(function (k) { return isWorkDay(k, settings); });
  }

  function shiftOf(emp, settings) {
    var s = settings || {};
    var start = (emp && emp.start) || s.workStart || DEFAULT.workStart;
    var end = (emp && emp.end) || s.workEnd || DEFAULT.workEnd;
    return {
      start: toMin(start) === null ? toMin(DEFAULT.workStart) : toMin(start),
      end: toMin(end) === null ? toMin(DEFAULT.workEnd) : toMin(end),
      hours: num(emp && emp.dailyHours) || num(s.dailyHours) || DEFAULT.dailyHours,
      startText: start,
      endText: end
    };
  }

  /* دقايق يوم واحد: تأخير، انصراف مبكر، إضافي، ساعات عمل */
  function dayMinutes(rec, emp, settings) {
    var sh = shiftOf(emp, settings);
    var inM = toMin(rec && rec.in);
    var outM = toMin(rec && rec.out);
    var res = { late: 0, early: 0, ot: 0, worked: 0, open: true, crossedMidnight: false };
    if (inM === null) return res;
    res.late = Math.max(0, inM - sh.start);
    if (outM === null) return res;
    var expectedOut = sh.end;
    if (expectedOut <= sh.start) expectedOut += 1440;      // شفت بيخلص بعد نص الليل
    if (outM < inM) { outM += 1440; res.crossedMidnight = true; }
    res.open = false;
    res.early = Math.max(0, expectedOut - outM);
    res.ot = Math.max(0, outM - expectedOut);
    res.worked = outM - inM;
    return res;
  }

  function monthIndex(from, to) {
    var a = String(from).split('-'), b = String(to).split('-');
    return (Number(b[0]) - Number(a[0])) * 12 + (Number(b[1]) - Number(a[1]));
  }

  /* قسط السلفة في شهر معين */
  function advanceForMonth(empId, month, advances) {
    var total = 0, items = [];
    (advances || []).forEach(function (a) {
      if (!a || a.empId !== empId) return;
      var n = Math.max(1, Math.round(num(a.installments) || 1));
      var amount = num(a.amount);
      var per = money0(amount / n);
      var start = a.startMonth || monthOf(a.date || month);
      var idx = monthIndex(start, month);
      if (idx < 0 || idx >= n) return;
      var amt = (idx === n - 1) ? money0(amount - per * (n - 1)) : per;
      total = round2(total + amt);
      items.push({ id: a.id, amount: amt, no: idx + 1, of: n, reason: a.reason || '' });
    });
    return { amount: total, items: items };
  }

  /* كل أيام الإجازة لموظف داخل شهر (خريطة تاريخ → نوع) */
  function leaveMapFor(empId, month, leaves) {
    var map = {};
    (leaves || []).forEach(function (l) {
      if (!l || l.empId !== empId) return;
      if (l.status === 'rejected' || l.status === 'canceled') return;
      var from = l.from || l.date, to = l.to || from;
      if (!from) return;
      var d = parseKey(from), end = parseKey(to);
      if (end < d) end = d;
      while (d <= end) {
        var k = dateKey(d);
        if (monthOf(k) === month) map[k] = l.type || 'annual';
        d.setDate(d.getDate() + 1);
      }
    });
    return map;
  }

  function adjustmentsFor(empId, month, adjustments) {
    var bonus = 0, deduction = 0, list = [];
    (adjustments || []).forEach(function (a) {
      if (!a || a.empId !== empId || a.month !== month) return;
      if (a.type === 'bonus') bonus = money0(bonus + num(a.amount));
      else deduction = money0(deduction + num(a.amount));
      list.push(a);
    });
    return { bonus: bonus, deduction: deduction, list: list };
  }

  function allowanceTotal(emp) {
    var a = emp && emp.allowances;
    if (Array.isArray(a)) return round2(a.reduce(function (s, x) { return s + num(x && x.amount); }, 0));
    return round2(num(a));
  }

  /* ملخص مرتب موظف في شهر
     data: { attendance, leaves, advances, adjustments, today } */
  function payroll(emp, month, data, settings) {
    data = data || {};
    settings = settings || {};
    var today = data.today || dateKey(new Date());
    var dates = workingDates(month, settings);
    var currentMonth = monthOf(today);

    var cutoff = null;                       // آخر يوم بيتحاسب عليه الغياب
    if (month < currentMonth) cutoff = month + '-99';
    else if (month === currentMonth) cutoff = today;   // النهاردة مش بيتحسب غياب
    else cutoff = '';

    var recs = {};
    (data.attendance || []).forEach(function (r) {
      if (r && r.empId === emp.id && monthOf(r.date) === month) recs[r.date] = r;
    });
    var leaveMap = leaveMapFor(emp.id, month, data.leaves);

    var base = num(emp.base);
    var allow = allowanceTotal(emp);
    var sh = shiftOf(emp, settings);
    var dailyRate = base / (num(settings.monthBase) || DEFAULT.monthBase);
    var minuteRate = dailyRate / (sh.hours * 60);
    var grace = num(emp.graceMinutes) || (settings.graceMinutes !== undefined ? num(settings.graceMinutes) : DEFAULT.graceMinutes);

    var out = {
      empId: emp.id, month: month, name: emp.name, job: emp.job || '',
      base: round2(base), allowances: allow, dailyRate: round2(dailyRate), minuteRate: round2(minuteRate * 100) / 100,
      workingDays: dates.length,
      presentDays: 0, absentDays: 0, paidLeaveDays: 0, unpaidLeaveDays: 0, sickDays: 0,
      lateMinutes: 0, lateChargedMinutes: 0, earlyMinutes: 0, overtimeMinutes: 0, workedMinutes: 0,
      days: []
    };

    dates.forEach(function (k) {
      var rec = recs[k];
      var leaveType = leaveMap[k];
      var day = { date: k, status: 'rest', in: null, out: null, late: 0, early: 0, ot: 0 };
      var counted = cutoff !== '' && k <= cutoff;

      if (leaveType) {
        day.status = 'leave';
        day.leaveType = leaveType;
        if (counted) {
          if (leaveType === 'unpaid') out.unpaidLeaveDays++;
          else if (leaveType === 'sick') out.sickDays++;
          else out.paidLeaveDays++;
        }
        out.days.push(day);
        return;
      }
      if (rec && (rec.in || rec.out)) {
        var m = dayMinutes(rec, emp, settings);
        day.status = 'present';
        day.in = rec.in || null; day.out = rec.out || null;
        day.late = m.late; day.early = m.early; day.ot = m.ot; day.open = m.open;
        if (counted) {
          out.presentDays++;
          out.lateMinutes += m.late;
          out.lateChargedMinutes += Math.max(0, m.late - grace);
          out.earlyMinutes += m.early;
          out.overtimeMinutes += m.ot;
          out.workedMinutes += m.worked;
        }
        out.days.push(day);
        return;
      }
      if (rec && rec.status === 'absent') {
        day.status = 'absent';
        if (counted) out.absentDays++;
        out.days.push(day);
        return;
      }
      if (counted) {
        day.status = 'absent';
        out.absentDays++;
      } else {
        day.status = 'future';
      }
      out.days.push(day);
    });

    var adv = advanceForMonth(emp.id, month, data.advances);
    var adj = adjustmentsFor(emp.id, month, data.adjustments);
    var factor = num(settings.overtimeFactor) || DEFAULT.overtimeFactor;

    out.overtimePay = money0(out.overtimeMinutes * minuteRate * factor);
    out.lateDeduction = money0(out.lateChargedMinutes * minuteRate);
    out.earlyDeduction = money0(out.earlyMinutes * minuteRate);
    out.absenceDeduction = money0(out.absentDays * dailyRate);
    out.unpaidDeduction = money0(out.unpaidLeaveDays * dailyRate);
    out.advance = adv.amount;
    out.advanceItems = adv.items;
    out.manualDeduction = adj.deduction;
    out.manualDeductionItems = adj.list.filter(function (a) { return a.type !== 'bonus'; });
    out.bonus = adj.bonus;
    out.bonusItems = adj.list.filter(function (a) { return a.type === 'bonus'; });

    out.gross = money0(out.base + out.allowances + out.overtimePay + out.bonus);
    out.totalDeductions = money0(out.lateDeduction + out.earlyDeduction + out.absenceDeduction +
      out.unpaidDeduction + out.advance + out.manualDeduction);
    out.net = money0(out.gross - out.totalDeductions);
    out.workedHours = Math.round(out.workedMinutes / 60 * 10) / 10;

    /* الإدارة والموقع + توزيع التكلفة على المواقع (يوم بيوم) */
    out.department = emp.department || 'غير محدد';
    out.location = emp.location || 'غير محدد';
    var byLoc = {}, locDays = 0;
    out.days.forEach(function (day) {
      if (day.status !== 'present') return;
      var rec = recs[day.date] || {};
      var loc = rec.loc || out.location;
      byLoc[loc] = (byLoc[loc] || 0) + 1;
      locDays++;
    });
    out.locations = Object.keys(byLoc).map(function (l) {
      return { location: l, days: byLoc[l], cost: locDays ? money0(out.gross * byLoc[l] / locDays) : 0 };
    }).sort(function (a, b) { return b.days - a.days; });
    return out;
  }

  function payrollAll(employees, month, data, settings) {
    return (employees || []).filter(function (e) { return e && e.active !== false; })
      .map(function (e) { return payroll(e, month, data, settings); });
  }

  /* رصيد الإجازات السنوية */
  function leaveBalance(emp, year, data, settings) {
    var entitlement = emp.annualLeave === undefined || emp.annualLeave === null ? 21 : num(emp.annualLeave);
    var used = 0;
    (data.leaves || []).forEach(function (l) {
      if (!l || l.empId !== emp.id) return;
      if ((l.type || 'annual') !== 'annual') return;
      if (l.status === 'rejected' || l.status === 'canceled') return;
      var from = l.from || l.date, to = l.to || from;
      if (!from) return;
      var d = parseKey(from), end = parseKey(to);
      if (end < d) end = d;
      while (d <= end) {
        var k = dateKey(d);
        if (String(k).slice(0, 4) === String(year) && isWorkDay(k, settings)) used++;
        d.setDate(d.getDate() + 1);
      }
    });
    return { entitlement: entitlement, used: used, remaining: round2(entitlement - used) };
  }

  /* حالة اليوم لموظف: حاضر / متأخر / في إجازة / غايب / لسه */
  function dayState(emp, date, data, settings) {
    var rec = null;
    (data.attendance || []).forEach(function (r) { if (r && r.empId === emp.id && r.date === date) rec = r; });
    var lm = leaveMapFor(emp.id, monthOf(date), data.leaves);
    if (rec && rec.in) {
      var m = dayMinutes(rec, emp, settings);
      var grace = (emp && emp.graceMinutes !== null && emp.graceMinutes !== undefined && emp.graceMinutes !== '')
        ? num(emp.graceMinutes) : num(settings && settings.graceMinutes);
      var charged = Math.max(0, m.late - grace);
      return { state: charged > 0 ? 'late' : 'in', rec: rec, late: m.late, charged: charged, out: rec.out || null, open: m.open };
    }
    if (rec && rec.out) return { state: 'out', rec: rec, late: 0 };
    if (rec && rec.status === 'absent') return { state: 'absent', rec: rec };
    if (lm[date]) return { state: 'leave', leaveType: lm[date] };
    return { state: 'none' };
  }

  /* تجميع التكاليف حسب الإدارة أو الموقع */
  function costBy(rows, key) {
    var map = {};
    function slot(name) {
      if (!map[name]) map[name] = { name: name, employees: 0, days: 0, gross: 0, net: 0, ids: {} };
      return map[name];
    }
    (rows || []).forEach(function (r) {
      if (key === 'department') {
        var s = slot(r.department || 'غير محدد');
        s.employees++; s.days += r.presentDays; s.gross += r.gross; s.net += r.net;
      } else {
        (r.locations || []).forEach(function (l) {
          var x = slot(l.location);
          if (!x.ids[r.empId]) { x.ids[r.empId] = 1; x.employees++; }
          x.days += l.days; x.gross += l.cost; x.net += l.cost;
        });
      }
    });
    return Object.keys(map).map(function (k) {
      var x = map[k];
      return { name: x.name, employees: x.employees, days: x.days, gross: money0(x.gross), net: money0(x.net) };
    }).sort(function (a, b) { return b.gross - a.gross; });
  }

  var Calc = {
    DEFAULT: DEFAULT,
    DAY_NAMES: DAY_NAMES,
    MONTH_NAMES: MONTH_NAMES,
    pad: pad, num: num, round2: round2, money0: money0, monthCells: monthCells,
    toMin: toMin, fmtMin: fmtMin,
    dateKey: dateKey, parseKey: parseKey, monthOf: monthOf,
    daysInMonth: daysInMonth, monthDates: monthDates, weekday: weekday,
    isWeekend: isWeekend, isHoliday: isHoliday, isWorkDay: isWorkDay, workingDates: workingDates,
    shiftOf: shiftOf, dayMinutes: dayMinutes,
    advanceForMonth: advanceForMonth, leaveMapFor: leaveMapFor, adjustmentsFor: adjustmentsFor,
    allowanceTotal: allowanceTotal, payroll: payroll, payrollAll: payrollAll,
    leaveBalance: leaveBalance, dayState: dayState, monthIndex: monthIndex, costBy: costBy
  };

  global.Calc = Calc;
  if (typeof module !== 'undefined' && module.exports) module.exports = Calc;
})(typeof window !== 'undefined' ? window : globalThis);
