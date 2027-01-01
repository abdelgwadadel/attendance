/* seed.js — بيانات تجريبية واقعية (٤ شهور حضور لـ ٨ موظفين) */
(function (global) {
  function lcg(seed) {
    var s = seed >>> 0;
    return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function key(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function monthKey(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1); }
  function hhmm(min) { min = ((Math.round(min) % 1440) + 1440) % 1440; return pad(Math.floor(min / 60)) + ':' + pad(min % 60); }

  var STAFF = [
    { name: 'محمد عبد الرحمن', department: 'الإدارة', location: 'الفرع الرئيسي', job: 'مدير فرع', base: 9000, allow: [['بدل مواصلات', 600], ['بدل إدارة', 1200]], start: '09:00', end: '17:00', late: 8, absent: 0.01, leave: 21 },
    { name: 'سارة إبراهيم', department: 'الحسابات', location: 'الفرع الرئيسي', job: 'محاسب', base: 7500, allow: [['بدل مواصلات', 500]], start: '09:00', end: '17:00', late: 14, absent: 0.02, leave: 21 },
    { name: 'أحمد فتحي', department: 'المبيعات', location: 'فرع الهرم', job: 'كاشير', base: 5500, allow: [['بدل مواصلات', 400], ['بدل وردية', 500]], start: '10:00', end: '18:00', late: 22, absent: 0.04, leave: 21 },
    { name: 'هبة مصطفى', department: 'خدمة العملاء', location: 'فرع الهرم', job: 'خدمة عملاء', base: 5200, allow: [['بدل مواصلات', 400]], start: '09:00', end: '17:00', late: 10, absent: 0.02, leave: 21 },
    { name: 'كريم السيد', department: 'المبيعات', location: 'فرع فيصل', job: 'مندوب مبيعات', base: 5000, allow: [['بدل مواصلات', 900], ['عمولة ثابتة', 700]], start: '09:30', end: '17:30', late: 30, absent: 0.05, leave: 21 },
    { name: 'منى شعبان', department: 'المخازن', location: 'المخزن', job: 'أمين مخزن', base: 4800, allow: [['بدل مواصلات', 400]], start: '08:00', end: '16:00', late: 6, absent: 0.02, leave: 21 },
    { name: 'إسلام رجب', department: 'الصيانة', location: 'فرع فيصل', job: 'فني صيانة', base: 4700, allow: [['بدل مواصلات', 400], ['بدل طبيعة عمل', 300]], start: '09:00', end: '17:00', late: 18, absent: 0.03, leave: 21 },
    { name: 'نادية حسن', department: 'الإدارة', location: 'الفرع الرئيسي', job: 'سكرتير تنفيذي', base: 6000, allow: [['بدل مواصلات', 450]], start: '09:00', end: '17:00', late: 4, absent: 0.01, leave: 21 }
  ];

  function build() {
    var db = {
      v: 1,
      settings: {
        name: 'شركة النور للتجارة',
        phone: '01001234567',
        address: 'شارع الهرم، الجيزة',
        currency: 'ج.م',
        workStart: '09:00', workEnd: '17:00', dailyHours: 8, graceMinutes: 10,
        weekend: [6], monthBase: 30, overtimeFactor: 1,
        holidays: ['2027-01-07'],
        logo: null,
        note: 'المرتب بيتم على أساس ٣٠ يوم، ويوم الغياب = الراتب ÷ ٣٠.',
        demo: true, installedAt: Date.now()
      },
      employees: [], attendance: [], leaves: [], advances: [], adjustments: [], payments: [],
      users: [
        { id: 'u_owner', name: 'عبد الجواد عادل', username: 'admin', role: 'owner', active: true, plain: 'demo1234', createdAt: Date.now() },
        { id: 'u_hr', name: 'مسؤول الموارد البشرية', username: 'hr', role: 'supervisor', active: true, plain: 'demo1234', createdAt: Date.now() }
      ],
      meta: { lastBackupAt: null }
    };

    var rnd = lcg(20270101);
    var now = new Date();
    var nowMin = now.getHours() * 60 + now.getMinutes();
    var today = new Date();
    today.setHours(0, 0, 0, 0);

    STAFF.forEach(function (s, i) {
      db.employees.push({
        id: 'e' + (i + 1),
        code: 'EMP-' + pad(i + 1),
        name: s.name,
        job: s.job,
        department: s.department,
        location: s.location,
        phone: '010' + (10000000 + Math.floor(rnd() * 8999999)),
        base: s.base,
        allowances: s.allow.map(function (a) { return { name: a[0], amount: a[1] }; }),
        start: s.start, end: s.end, dailyHours: 8,
        annualLeave: s.leave,
        hireDate: '202' + (3 + (i % 3)) + '-0' + (1 + (i % 9)) + '-1' + (i % 9),
        active: true,
        createdAt: Date.now()
      });
    });

    /* حضور آخر ٤ شهور */
    for (var back = 3; back >= 0; back--) {
      var cursor = new Date(today.getFullYear(), today.getMonth() - back, 1);
      var month = monthKey(cursor);
      var dates = Calc.workingDates(month, db.settings);
      dates.forEach(function (d) {
        var dd = Calc.parseKey(d);
        if (dd > today) return;
        db.employees.forEach(function (emp, idx) {
          var st = STAFF[idx];
          var r = rnd();
          if (r < st.absent) return;                       // غياب من غير إجازة
          var startMin = Calc.toMin(emp.start);
          var endMin = Calc.toMin(emp.end);
          var late = 0;
          var r2 = rnd();
          if (r2 < 0.34) late = 0;
          else if (r2 < 0.72) late = Math.floor(rnd() * st.late) + 1;
          else late = st.late + Math.floor(rnd() * 25);
          if (rnd() < 0.04) late += 40;                    // يوم تعب
          var inMin = startMin + late;
          var outMin = endMin;
          var r3 = rnd();
          if (r3 < 0.10) outMin = endMin - (10 + Math.floor(rnd() * 45));      // انصراف مبكر
          else if (r3 > 0.82) outMin = endMin + (30 + Math.floor(rnd() * 90)); // إضافي

          /* النهاردة: ما نسجلش حاجة في المستقبل */
          if (d === key(today)) {
            if (inMin > nowMin) return;            // لسه ما جاش
            if (outMin > nowMin) outMin = null;    // لسه في الشغل
          }
          var loc = null;
          if (rnd() < 0.06) {                                  // يوم انتقال لموقع تاني
            var others = ['الفرع الرئيسي', 'فرع الهرم', 'فرع فيصل', 'المخزن'].filter(function (x) { return x !== emp.location; });
            loc = others[Math.floor(rnd() * others.length)];
          }
          db.attendance.push({
            id: 'a' + month + idx,
            empId: emp.id,
            date: d,
            loc: loc,
            in: hhmm(inMin),
            out: outMin === null ? '' : hhmm(outMin),
            status: 'present',
            createdAt: Date.now()
          });
        });
      });
    }

    /* إجازات */
    var prevMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    var pm = monthKey(prevMonth);
    var pmDays = Calc.workingDates(pm, db.settings);
    db.leaves.push({ id: 'l1', empId: 'e2', type: 'annual', from: pmDays[5], to: pmDays[6], days: 2, note: 'ظروف عائلية', status: 'approved', createdAt: Date.now() });
    db.leaves.push({ id: 'l2', empId: 'e4', type: 'sick', from: pmDays[12], to: pmDays[12], days: 1, note: 'إجازة مرضية بتقرير', status: 'approved', createdAt: Date.now() });
    db.leaves.push({ id: 'l3', empId: 'e6', type: 'unpaid', from: pmDays[18], to: pmDays[18], days: 1, note: 'بدون أجر', status: 'approved', createdAt: Date.now() });
    db.leaves.push({ id: 'l4', empId: 'e3', type: 'annual', from: pmDays[20], to: pmDays[21], days: 2, note: 'أجازة سنوية', status: 'approved', createdAt: Date.now() });

    /* سلف */
    db.advances.push({ id: 'v1', empId: 'e5', amount: 3000, installments: 3, startMonth: monthKey(new Date(today.getFullYear(), today.getMonth() - 2, 1)), date: key(new Date(today.getFullYear(), today.getMonth() - 2, 3)), reason: 'سلفة شخصية', createdAt: Date.now() });
    db.advances.push({ id: 'v2', empId: 'e3', amount: 1500, installments: 2, startMonth: monthKey(new Date(today.getFullYear(), today.getMonth() - 1, 1)), date: key(new Date(today.getFullYear(), today.getMonth() - 1, 8)), reason: 'مصاريف دراسة', createdAt: Date.now() });
    db.advances.push({ id: 'v3', empId: 'e8', amount: 900, installments: 1, startMonth: monthKey(today), date: key(today), reason: 'سلفة طارئة', createdAt: Date.now() });

    /* خصومات ومكافآت */
    db.adjustments.push({ id: 'j1', empId: 'e3', month: pm, type: 'deduction', amount: 120, reason: 'فرق كاش', createdAt: Date.now() });
    db.adjustments.push({ id: 'j2', empId: 'e7', month: pm, type: 'deduction', amount: 200, reason: 'تأخير تسليم تقرير', createdAt: Date.now() });
    db.adjustments.push({ id: 'j3', empId: 'e5', month: pm, type: 'bonus', amount: 500, reason: 'تحقيق هدف المبيعات', createdAt: Date.now() });
    db.adjustments.push({ id: 'j4', empId: 'e1', month: pm, type: 'bonus', amount: 800, reason: 'مكافأة ربع سنوية', createdAt: Date.now() });
    db.adjustments.push({ id: 'j5', empId: 'e2', month: monthKey(today), type: 'deduction', amount: 150, reason: 'عهدة ناقصة', createdAt: Date.now() });

    /* الشهر اللي فات مدفوع */
    var rows = Calc.payrollAll(db.employees, pm, { attendance: db.attendance, leaves: db.leaves, advances: db.advances, adjustments: db.adjustments, today: key(today) }, db.settings);
    rows.forEach(function (r) {
      db.payments.push({ id: 'p' + r.empId, empId: r.empId, month: pm, amount: r.net, paidAt: Date.now() });
    });

    return db;
  }

  global.Seed = {
    build: build,
    install: function () { var db = build(); DB.replace(db); return db; }
  };
})(window);
