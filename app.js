/* app.js — واجهة النظام: اليوم، الحضور، الموظفين، الإجازات والسلف، المرتبات، التقارير، الإعدادات */
(function () {
  'use strict';

  var params = new URLSearchParams(location.search);
  if (params.get('demo') === '1' && !DB.installed()) Seed.install();

  var session = Auth.guard();
  if (!session) return;

  var TRIAL = DB.TENANT === 'trial' || params.get('trial') === '1';

  var today = Calc.dateKey(new Date());
  var S = {
    view: params.get('v') || 'day',
    month: params.get('m') || Calc.monthOf(today),
    tab: 'leaves',
    filter: '',
    q: '',
    limit: 40
  };

  var NAV = [
    { id: 'day', label: 'النهاردة', icon: '◉' },
    { id: 'attendance', label: 'الحضور', icon: '⏱' },
    { id: 'employees', label: 'الموظفين', icon: '👥' },
    { id: 'leaves', label: 'إجازات وسلف', icon: '🗓' },
    { id: 'payroll', label: 'المرتبات', icon: '₤' },
    { id: 'reports', label: 'التقارير', icon: '▤' },
    { id: 'services', label: 'خدماتنا', icon: '✦' },
    { id: 'settings', label: 'الإعدادات', icon: '⚙' }
  ];

  function settings() { return DB.settings(); }
  function cur() { return settings().currency || 'ج.م'; }
  function data() {
    return {
      attendance: DB.attendance(), leaves: DB.leaves(), advances: DB.advances(),
      adjustments: DB.adjustments(), today: today
    };
  }
  function activeEmployees() { return DB.employees().filter(function (e) { return e.active !== false; }); }
  function empName(id) { var e = DB.employee(id); return e ? e.name : '—'; }
  function uniq(list) { var seen = {}, out = []; list.forEach(function (x) { if (x && !seen[x]) { seen[x] = 1; out.push(x); } }); return out; }
  function deptOptions() { return uniq(DB.employees().map(function (e) { return e.department; })).map(function (d) { return '<option value="' + UI.esc(d) + '">'; }).join(''); }
  function locOptions() {
    var locs = uniq(DB.employees().map(function (e) { return e.location; }).concat(DB.attendance().map(function (a) { return a.loc; })));
    return locs.map(function (d) { return '<option value="' + UI.esc(d) + '">'; }).join('');
  }
  function money(n) { return UI.num(n); }
  function moneyC(n) { return UI.money(n, cur()); }

  function sum(rows, key) { return rows.reduce(function (s, r) { return s + (Number(r[key]) || 0); }, 0); }
  function totalsOf(rows) {
    var t = {};
    ['base', 'allowances', 'overtimePay', 'bonus', 'absenceDeduction', 'lateDeduction', 'earlyDeduction',
      'unpaidDeduction', 'advance', 'manualDeduction', 'gross', 'totalDeductions', 'net',
      'workingDays', 'presentDays', 'absentDays', 'lateMinutes', 'earlyMinutes', 'overtimeMinutes'].forEach(function (k) {
      t[k] = Math.round(sum(rows, k) * 100) / 100;
    });
    t.lateDeduction = Math.round((t.lateDeduction + t.earlyDeduction) * 100) / 100;
    t.manualDeduction = Math.round((t.manualDeduction + t.unpaidDeduction) * 100) / 100;
    return t;
  }

  /* ---------------- الهيدر والقائمة ---------------- */
  function paintChrome() {
    var s = settings();
    UI.$('coName').textContent = s.name || 'شركتي';
    var mark = UI.$('mark');
    if (s.logo) mark.innerHTML = '<img src="' + s.logo + '" alt="">';
    else mark.textContent = String(s.name || 'ح').replace(/^ال/, '').charAt(0) || 'ح';
    UI.$('whoName').textContent = session.name || 'مستخدم';
    UI.$('whoRole').textContent = (Auth.ROLES[session.role] || {}).label || '';
    UI.$('whoAv').textContent = UI.initials(session.name);

    var nav = UI.$('nav');
    nav.innerHTML = NAV.filter(function (n) { return Auth.can(n.id) || n.id === 'day' || n.id === 'services'; }).map(function (n) {
      return '<button data-v="' + n.id + '" class="' + (S.view === n.id ? 'on' : '') + '"><i>' + n.icon + '</i>' + n.label + '</button>';
    }).join('');
    nav.querySelectorAll('button').forEach(function (b) {
      b.onclick = function () { S.view = b.getAttribute('data-v'); go(); };
    });

    var mp = UI.$('monthPick');
    var opts = [], d = new Date();
    for (var i = -12; i <= 2; i++) {
      var m = new Date(d.getFullYear(), d.getMonth() + i, 1);
      var k = m.getFullYear() + '-' + Calc.pad(m.getMonth() + 1);
      opts.push('<option value="' + k + '"' + (k === S.month ? ' selected' : '') + '>' + UI.monthLabel(k) + '</option>');
    }
    mp.innerHTML = opts.join('');
    mp.onchange = function () { S.month = mp.value; go(); };

    UI.$('who').onclick = function () {
      UI.modal(
        '<div class="modal-h"><h3>' + UI.esc(session.name) + '</h3><button class="x" data-close>×</button></div>' +
        '<div class="modal-b2">' +
          '<p style="margin:0 0 12px;color:var(--muted);font-size:13px">' + (Auth.ROLES[session.role] || {}).label + ' · ' + UI.esc(session.username) + '</p>' +
          (TRIAL
            ? '<button class="btn btn-outline btn-block" id="resetBtn2">ابدأ من جديد</button>'
            : '<button class="btn btn-outline btn-block" id="pwBtn">تغيير الباسورد</button>' +
              '<button class="btn btn-danger btn-block" id="outBtn" style="margin-top:8px">تسجيل خروج</button>') +
        '</div>', {
          onOpen: function (el) {
            var ob = el.querySelector('#outBtn'); if (ob) ob.onclick = function () { Auth.logout(); };
            var pb = el.querySelector('#pwBtn'); if (pb) pb.onclick = function () { passwordModal(); };
            var rb = el.querySelector('#resetBtn2'); if (rb) rb.onclick = function () { resetTrial(); };
          }
        });
    };
  }

  function paintTrialBar() {
    if (!TRIAL || document.getElementById('trialBar')) return;
    var bar = document.createElement('div');
    bar.className = 'trial-bar';
    bar.id = 'trialBar';
    bar.innerHTML = '<span>نسخة تجريبية — جرّب كل حاجة براحتك، البيانات مش بتتحفظ عندنا</span>' +
      '<button class="btn btn-xs" id="trialReset">ابدأ من جديد</button>';
    document.body.insertBefore(bar, document.body.firstChild);
    bar.querySelector('#trialReset').onclick = resetTrial;
  }

  function resetTrial() {
    if (!confirm('هترجع البيانات التجريبية زي ما كانت من الأول. متأكد؟')) return;
    DB.reset(true);
    Seed.install();
    location.reload();
  }

  function go() {
    paintTrialBar();
    var q = '?m=' + S.month + '&v=' + S.view + (DB.TENANT ? '&t=' + DB.TENANT : '');
    try { history.replaceState(null, '', location.pathname + q); } catch (e) { }
    paintChrome();
    render();
    window.scrollTo(0, 0);
  }

  function render() {
    var v = S.view;
    if (v === 'day') renderDay();
    else if (v === 'attendance') renderAttendance();
    else if (v === 'employees') renderEmployees();
    else if (v === 'leaves') renderLeaves();
    else if (v === 'payroll') renderPayroll();
    else if (v === 'reports') renderReports();
    else if (v === 'services') renderServices();
    else if (v === 'settings') renderSettings();
    else renderDay();
  }

  /* ---------------- صفحة النهاردة ---------------- */
  function dayRows() {
    var d = data();
    return activeEmployees().map(function (emp) {
      var st = Calc.dayState(emp, today, d, settings());
      var rec = st.rec || DB.dayRecord(emp.id, today);
      return { emp: emp, st: st, rec: rec };
    });
  }

  function renderDay() {
    var all = dayRows();
    var q = String(S.q || '').trim().toLowerCase();
    var filtered = q ? all.filter(function (r) {
      return (r.emp.name || '').toLowerCase().indexOf(q) !== -1 ||
        (r.emp.job || '').toLowerCase().indexOf(q) !== -1 ||
        (r.emp.code || '').toLowerCase().indexOf(q) !== -1;
    }) : all;
    var rows = filtered.slice(0, S.limit);
    var hidden = filtered.length - rows.length;
    var present = all.filter(function (r) { return r.st.state === 'in' || r.st.state === 'late' || r.st.state === 'out'; });
    var late = all.filter(function (r) { return r.st.state === 'late'; });
    var absent = all.filter(function (r) { return r.st.state === 'absent'; });
    var onLeave = all.filter(function (r) { return r.st.state === 'leave'; });
    var notYet = all.filter(function (r) { return r.st.state === 'none'; });

    var html = '<div class="page-h"><div><h2>النهاردة</h2><p>' + UI.dateAr(today) + ' · ' + Calc.DAY_NAMES[Calc.weekday(today)] + '</p></div>' +
      '<div class="spacer">' +
        '<button class="btn btn-outline btn-sm" id="expDay">تصدير اليوم</button>' +
        '<button class="btn btn-outline btn-sm" id="printAtt">طباعة كشف الحضور</button>' +
        '<button class="btn btn-primary btn-sm" id="quickAll">حضور الجميع (' + notYet.length + ')</button>' +
      '</div></div>';

    html += '<div class="stat-grid">' +
      '<div class="stat ok"><div class="ic">✓</div><b>' + present.length + '</b><span>حاضر النهاردة</span></div>' +
      '<div class="stat warn"><div class="ic">!</div><b>' + late.length + '</b><span>متأخر</span></div>' +
      '<div class="stat danger"><div class="ic">×</div><b>' + absent.length + '</b><span>غايب</span></div>' +
      '<div class="stat info"><div class="ic">🗓</div><b>' + onLeave.length + '</b><span>في إجازة</span></div>' +
    '</div>';

    html += '<div class="card"><div class="card-h"><h3>تسجيل الحضور والانصراف</h3>' +
      '<div class="sub">' + (notYet.length ? notYet.length + ' لسه مسجلوش' : 'كل الموظفين اتسجلوا') + '</div>' +
      '<div class="spacer"><input id="daySearch" placeholder="دوّر باسم أو كود…" value="' + UI.esc(S.q || '') + '" style="height:34px;border:1px solid var(--line2);border-radius:10px;padding:0 10px;font-size:13px;width:170px"></div>' +
      '</div><div class="card-b tight"><div class="emp-list">';

    if (!rows.length) {
      html += '<div class="empty"><div class="big">👥</div>مفيش موظفين لسه — ابدأ بإضافة موظف من صفحة الموظفين.</div>';
    } else {
      rows.forEach(function (r) {
        var st = r.st;
        var badge = '', acts = '';
        if (st.state === 'in' || st.state === 'late') {
          badge = '<span class="badge ' + (st.state === 'late' ? 'badge-warn' : 'badge-ok') + '">' + (st.state === 'late' ? 'متأخر ' + st.charged + ' د' : 'حاضر') + '</span>';
          acts = '<button class="btn btn-sm quick out" data-out="' + r.emp.id + '">تسجيل انصراف</button>' +
                 '<button class="btn btn-sm btn-outline" data-edit="' + r.emp.id + '">تعديل</button>';
        } else if (st.state === 'out') {
          badge = '<span class="badge badge-muted">انصرف</span>';
          acts = '<button class="btn btn-sm btn-outline" data-edit="' + r.emp.id + '">تعديل</button>';
        } else if (st.state === 'leave') {
          badge = '<span class="badge badge-info">' + (st.leaveType === 'unpaid' ? 'إجازة بدون أجر' : st.leaveType === 'sick' ? 'إجازة مرضية' : 'إجازة') + '</span>';
          acts = '<button class="btn btn-sm btn-outline" data-edit="' + r.emp.id + '">تعديل</button>';
        } else if (st.state === 'absent') {
          badge = '<span class="badge badge-danger">غايب</span>';
          acts = '<button class="btn btn-sm quick" data-in="' + r.emp.id + '">تسجيل حضور</button>';
        } else {
          badge = '<span class="badge badge-muted">لسه</span>';
          acts = '<button class="btn btn-sm quick" data-in="' + r.emp.id + '">تسجيل حضور</button>';
        }
        var times = '';
        if (r.rec && (r.rec.in || r.rec.out)) {
          times = '<div class="times">دخول <b>' + UI.esc(r.rec.in || '—') + '</b> · خروج <b>' + UI.esc(r.rec.out || '—') + '</b></div>';
        }
        html += '<div class="emp-row">' +
          '<div class="who-cell"><div class="avatar">' + UI.esc(UI.initials(r.emp.name)) + '</div>' +
            '<div><b>' + UI.esc(r.emp.name) + '</b><span>' + UI.esc(r.emp.job || '') + ' · ' + UI.esc(r.emp.start || settings().workStart) + ' - ' + UI.esc(r.emp.end || settings().workEnd) + '</span></div></div>' +
          '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;justify-content:flex-end">' + times + badge +
            '<div class="acts">' + acts + '</div></div>' +
        '</div>';
      });
    }
    html += '</div>';
    if (hidden > 0) {
      html += '<div style="padding:12px;text-align:center;border-top:1px solid var(--line)">' +
        '<button class="btn btn-outline btn-sm" id="moreRows">عرض ' + Math.min(40, hidden) + ' كمان (فاضل ' + hidden + ')</button></div>';
    }
    html += '</div></div>';

    /* ملخص سريع للشهر */
    var rowsP = Calc.payrollAll(activeEmployees(), S.month, data(), settings());
    var t = totalsOf(rowsP);
    html += '<div class="card"><div class="card-h"><h3>ملخص ' + UI.monthLabel(S.month) + '</h3>' +
      '<div class="spacer"><button class="btn btn-sm btn-ghost" id="goPay">فتح المرتبات ←</button></div></div>' +
      '<div class="card-b"><div class="grid2" style="gap:14px">' +
        '<div><div style="font-size:12.5px;color:var(--muted)">إجمالي المرتبات المستحقة</div><div class="money" style="font-size:20px;font-weight:700">' + money(t.net) + ' ' + cur() + '</div></div>' +
        '<div><div style="font-size:12.5px;color:var(--muted)">إجمالي الخصومات</div><div class="money neg" style="font-size:20px;font-weight:700">' + money(t.totalDeductions) + ' ' + cur() + '</div></div>' +
      '</div></div></div>';

    var view = UI.$('view');
    view.innerHTML = html;

    UI.$('quickAll').onclick = quickAll;
    var ds = UI.$('daySearch');
    if (ds) {
      ds.oninput = function () { S.q = ds.value; var v = UI.$('view'); renderDay(); var n = UI.$('daySearch'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } };
    }
    var mr = UI.$('moreRows');
    if (mr) mr.onclick = function () { S.limit += 40; renderDay(); };
    UI.$('expDay').onclick = exportDay;
    UI.$('printAtt').onclick = function () { Print.attendanceSheet(S.month, activeEmployees(), data(), settings()); };
    UI.$('goPay').onclick = function () { S.view = 'payroll'; go(); };
    view.querySelectorAll('[data-in]').forEach(function (b) { b.onclick = function () { punch(b.getAttribute('data-in'), 'in'); }; });
    view.querySelectorAll('[data-out]').forEach(function (b) { b.onclick = function () { punch(b.getAttribute('data-out'), 'out'); }; });
    view.querySelectorAll('[data-edit]').forEach(function (b) { b.onclick = function () { attendanceModal(b.getAttribute('data-edit'), today); }; });
  }

  function punch(empId, kind) {
    var now = new Date();
    var t = Calc.pad(now.getHours()) + ':' + Calc.pad(now.getMinutes());
    var rec = DB.dayRecord(empId, today) || { empId: empId, date: today, status: 'present' };
    if (kind === 'in') rec.in = t; else rec.out = t;
    rec.status = 'present';
    DB.setAttendance(rec);
    UI.toast(kind === 'in' ? 'تم تسجيل الحضور ' + t : 'تم تسجيل الانصراف ' + t);
    render();
  }

  function quickAll() {
    var now = new Date();
    var t = Calc.pad(now.getHours()) + ':' + Calc.pad(now.getMinutes());
    var rows = dayRows().filter(function (r) { return r.st.state === 'none' || r.st.state === 'absent'; });
    var total = rows.length;
    if (!rows.length) { UI.toast('مفيش حد محتاج تسجيل'); return; }
    var m = UI.modal(
      '<div class="modal-h"><h3>تسجيل حضور جماعي</h3><button class="x" data-close>×</button></div>' +
      '<div class="modal-b2"><p style="margin:0 0 12px;font-size:13.5px;color:var(--ink2)">هيتسجل حضور <b>' + total + ' موظف</b> بضغطة واحدة الساعة <b>' + t + '</b>. تحب تعدل الوقت؟</p>' +
      '<div class="field"><label>وقت الحضور</label><input type="time" id="qaTime" value="' + t + '"></div>' +
      '<button class="btn btn-primary btn-block" id="qaGo">تسجيل للكل</button></div>', {
        onOpen: function (el) {
          el.querySelector('#qaGo').onclick = function () {
            var time = el.querySelector('#qaTime').value || t;
            rows.forEach(function (r) {
              var rec = DB.dayRecord(r.emp.id, today) || { empId: r.emp.id, date: today };
              if (!rec.in) rec.in = time;
              rec.status = 'present';
              DB.setAttendance(rec);
            });
            m.close();
            UI.toast('تم تسجيل ' + rows.length + ' موظف');
            render();
          };
        }
      });
  }

  function exportDay() {
    var rows = dayRows();
    var out = [['الموظف', 'الوظيفة', 'التاريخ', 'الحضور', 'الانصراف', 'الحالة', 'تأخير (دقيقة)']];
    rows.forEach(function (r) {
      var st = r.st;
      var label = st.state === 'in' ? 'حاضر' : st.state === 'late' ? 'متأخر' : st.state === 'out' ? 'انصرف' :
        st.state === 'leave' ? 'إجازة' : st.state === 'absent' ? 'غايب' : 'لسه';
      out.push([r.emp.name, r.emp.job || '', today, (r.rec && r.rec.in) || '', (r.rec && r.rec.out) || '', label, st.late || 0]);
    });
    UI.download('حضور-' + today + '.csv', UI.csv(out), 'text/csv;charset=utf-8');
  }

  /* ---------------- صفحة الحضور ---------------- */
  function renderAttendance() {
    var emps = activeEmployees();
    if (S.filter) emps = emps.filter(function (e) { return e.id === S.filter; });
    var d = data();
    var s = settings();

    var html = '<div class="page-h"><div><h2>سجل الحضور</h2><p>' + UI.monthLabel(S.month) + ' · اضغط على أي يوم للتعديل</p></div>' +
      '<div class="spacer">' +
        '<select class="month-pick" id="empFilter" style="height:34px">' + empFilterOptions() + '</select>' +
        '<button class="btn btn-outline btn-sm" id="expAtt">تصدير إكسل</button>' +
        '<button class="btn btn-outline btn-sm" id="printAtt2">طباعة</button>' +
      '</div></div>';

    if (!emps.length) {
      html += '<div class="card"><div class="empty"><div class="big">👥</div>ضيف موظفين الأول عشان يبدأ السجل.</div></div>';
      UI.$('view').innerHTML = html;
      bindAttendance();
      return;
    }

    html += '<div style="margin:-4px 2px 12px"><div class="legend">' +
      '<span><i style="background:#E7F4ED;border:1px solid #CDE8D9"></i>حضور</span>' +
      '<span><i style="background:#FCF3E4;border:1px solid #F2DFBC"></i>تأخير</span>' +
      '<span><i style="background:#FBEBEB;border:1px solid #F2CFCF"></i>غياب</span>' +
      '<span><i style="background:#EAF1F8;border:1px solid #CFE0F1"></i>إجازة</span>' +
      '<span><i style="background:#F7F3EC"></i>راحة أسبوعية</span>' +
      '<span><i style="background:#F2EEE8;border:1px dashed #D9CFC1"></i>عطلة رسمية</span>' +
      '</div></div>';

    emps.forEach(function (emp) {
      var p = Calc.payroll(emp, S.month, d, s);
      var byDate = {};
      p.days.forEach(function (x) { byDate[x.date] = x; });
      var cells = Calc.monthCells(S.month).map(function (k) {
        if (!k) return '<div class="mday blank"></div>';
        var day = byDate[k];
        var rest = !Calc.isWorkDay(k, s);
        var status = day ? day.status : (rest ? 'rest' : 'future');
        if (rest && Calc.isHoliday(k, s)) status = 'holiday';
        var cls = status === 'present' ? (day.late > 0 ? 'late' : 'in') : status;
        var label = '';
        if (status === 'present') label = day.in || '';
        else if (status === 'late') label = day.in || '';
        else if (status === 'leave') label = 'إجازة';
        else if (status === 'absent') label = 'غياب';
        else if (status === 'rest') label = 'راحة';
        else if (status === 'holiday') label = 'عطلة';
        var title = UI.dateAr(k) + (status === 'present' || status === 'late'
          ? ' · دخول ' + (day.in || '—') + ' · خروج ' + (day.out || '—')
          : ' · ' + (label || 'مستقبل'));
        return '<button class="mday ' + cls + (k === today ? ' today' : '') + '" data-day="' + k + '" data-emp="' + emp.id + '" title="' + UI.esc(title) + '">' +
          '<b>' + Number(k.slice(8)) + '</b><span>' + UI.esc(label) + '</span></button>';
      }).join('');

      html += '<div class="card"><div class="card-h">' +
        '<div class="who-cell"><div class="avatar">' + UI.esc(UI.initials(emp.name)) + '</div>' +
          '<div><b>' + UI.esc(emp.name) + '</b><span>' + UI.esc(emp.job || '') + ' · ' + UI.esc(emp.start || s.workStart) + ' - ' + UI.esc(emp.end || s.workEnd) + '</span></div></div>' +
        '<div class="spacer">' +
          '<span class="badge badge-ok">حضور ' + p.presentDays + '</span>' +
          (p.absentDays ? '<span class="badge badge-danger">غياب ' + p.absentDays + '</span>' : '') +
          (p.paidLeaveDays + p.sickDays ? '<span class="badge badge-info">إجازة ' + (p.paidLeaveDays + p.sickDays) + '</span>' : '') +
          (p.lateMinutes ? '<span class="badge badge-warn">تأخير ' + p.lateMinutes + ' د</span>' : '') +
        '</div></div>' +
        '<div class="card-b"><div class="mhead">' + Calc.DAY_NAMES.map(function (n) { return '<span>' + n + '</span>'; }).join('') + '</div>' +
          '<div class="mgrid">' + cells + '</div></div></div>';
    });

    UI.$('view').innerHTML = html;
    bindAttendance();
  }

  function empFilterOptions() {
    return '<option value="">كل الموظفين</option>' + DB.employees().map(function (e) {
      return '<option value="' + e.id + '"' + (S.filter === e.id ? ' selected' : '') + '>' + UI.esc(e.name) + '</option>';
    }).join('');
  }

  function bindAttendance() {
    var view = UI.$('view');
    var f = UI.$('empFilter');
    if (f) f.onchange = function () { S.filter = f.value; renderAttendance(); };
    var ea = UI.$('expAtt'); if (ea) ea.onclick = exportAttendance;
    var pa = UI.$('printAtt2'); if (pa) pa.onclick = function () { Print.attendanceSheet(S.month, activeEmployees(), data(), settings()); };
    view.querySelectorAll('[data-day]').forEach(function (b) {
      b.onclick = function () { attendanceModal(b.getAttribute('data-emp'), b.getAttribute('data-day')); };
    });
  }

  function attendanceModal(empId, date) {
    var emp = DB.employee(empId);
    if (!emp) return;
    var rec = DB.dayRecord(empId, date) || {};
    var s = settings();
    var m = UI.modal(
      '<div class="modal-h"><h3>حضور ' + UI.esc(emp.name) + '</h3><button class="x" data-close>×</button></div>' +
      '<div class="modal-b2">' +
        '<p style="margin:0 0 12px;font-size:12.5px;color:var(--muted)">' + UI.dateAr(date) + ' · الشيفت ' + UI.esc(emp.start || s.workStart) + ' - ' + UI.esc(emp.end || s.workEnd) + '</p>' +
        '<div class="grid2">' +
          '<div class="field"><label>الحضور</label><input type="time" id="mIn" value="' + UI.esc(rec.in || '') + '"></div>' +
          '<div class="field"><label>الانصراف</label><input type="time" id="mOut" value="' + UI.esc(rec.out || '') + '"></div>' +
        '</div>' +
        '<div class="field"><label>الحالة</label><select id="mStatus">' +
          '<option value="present"' + (rec.status !== 'absent' ? ' selected' : '') + '>حاضر</option>' +
          '<option value="absent"' + (rec.status === 'absent' ? ' selected' : '') + '>غايب</option>' +
        '</select></div>' +
        '<div class="field"><label>الموقع في اليوم ده</label><input id="mLoc" value="' + UI.esc(rec.loc || '') + '" placeholder="' + UI.esc(emp.location || 'الموقع الأساسي') + '" list="locList2">' +
          '<datalist id="locList2">' + locOptions() + '</datalist>' +
          '<div class="hint">سيبها فاضية لو اشتغل في موقعه الأساسي</div></div>' +
        '<div class="field"><label>ملاحظة (اختياري)</label><input id="mNote" value="' + UI.esc(rec.note || '') + '" placeholder="مثال: مأمورية بره الشركة"></div>' +
        '<div style="display:flex;gap:8px">' +
          '<button class="btn btn-primary" id="mSave" style="flex:1">حفظ</button>' +
          (rec.id ? '<button class="btn btn-danger" id="mDel">مسح</button>' : '') +
        '</div>' +
      '</div>', {
        onOpen: function (el) {
          el.querySelector('#mSave').onclick = function () {
            var status = el.querySelector('#mStatus').value;
            var next = {
              empId: empId, date: date, status: status,
              in: status === 'absent' ? '' : (el.querySelector('#mIn').value || ''),
              out: status === 'absent' ? '' : (el.querySelector('#mOut').value || ''),
              loc: status === 'absent' ? '' : (el.querySelector('#mLoc').value.trim() || ''),
              note: el.querySelector('#mNote').value.trim()
            };
            if (status === 'present' && !next.in) { UI.toast('اكتب وقت الحضور أو اختار «غايب»'); return; }
            DB.setAttendance(next);
            m.close(); UI.toast('تم الحفظ'); render();
          };
          var del = el.querySelector('#mDel');
          if (del) del.onclick = function () { DB.removeAttendance(rec.id); m.close(); UI.toast('تم المسح'); render(); };
        }
      });
  }

  function exportAttendance() {
    var d = data(), s = settings();
    var out = [['الموظف', 'الوظيفة', 'الشهر', 'أيام العمل', 'حضور', 'غياب', 'إجازات مدفوعة', 'إجازة بدون أجر',
      'تأخير (دقيقة)', 'انصراف مبكر (دقيقة)', 'إضافي (دقيقة)', 'ساعات العمل', 'الصافي']];
    Calc.payrollAll(activeEmployees(), S.month, d, s).forEach(function (r) {
      out.push([r.name, r.job, S.month, r.workingDays, r.presentDays, r.absentDays, r.paidLeaveDays + r.sickDays,
        r.unpaidLeaveDays, r.lateMinutes, r.earlyMinutes, r.overtimeMinutes, r.workedHours, r.net]);
    });
    UI.download('حضور-' + S.month + '.csv', UI.csv(out), 'text/csv;charset=utf-8');
  }

  /* ---------------- صفحة الموظفين ---------------- */
  function renderEmployees() {
    var emps = DB.employees();
    var s = settings();
    var canEdit = Auth.can('employees');
    var html = '<div class="page-h"><div><h2>الموظفين</h2><p>' + emps.length + ' موظف · ' + activeEmployees().length + ' شغال</p></div>' +
      '<div class="spacer">' +
        '<button class="btn btn-outline btn-sm" id="expEmp">تصدير إكسل</button>' +
        (canEdit ? '<button class="btn btn-primary btn-sm" id="addEmp">+ موظف جديد</button>' : '') +
      '</div></div>';

    html += '<div class="card"><div class="card-b tight"><div class="table-wrap"><table class="tbl">' +
      '<thead><tr><th>الموظف</th><th>الوظيفة</th><th>الأساسي</th><th>البدلات</th><th>الشيفت</th><th>إجازة سنوية</th><th>الحالة</th><th></th></tr></thead><tbody>';

    if (!emps.length) {
      html += '<tr><td colspan="8"><div class="empty"><div class="big">👥</div>مفيش موظفين. اضغط «+ موظف جديد» وابدأ.</div></td></tr>';
    }
    emps.forEach(function (e) {
      var allow = Calc.allowanceTotal(e);
      html += '<tr>' +
        '<td><div class="who-cell"><div class="avatar">' + UI.esc(UI.initials(e.name)) + '</div>' +
          '<div><b>' + UI.esc(e.name) + '</b><span>' + UI.esc(e.code || '') + (e.phone ? ' · ' + UI.esc(e.phone) : '') + '</span></div></div></td>' +
        '<td>' + UI.esc(e.job || '—') + '</td>' +
        '<td class="money">' + money(e.base) + '</td>' +
        '<td class="money">' + (allow ? money(allow) : '—') + '</td>' +
        '<td class="num">' + UI.esc(e.start || s.workStart) + ' - ' + UI.esc(e.end || s.workEnd) + '</td>' +
        '<td class="num">' + (e.annualLeave === undefined ? 21 : e.annualLeave) + ' يوم</td>' +
        '<td>' + (e.active === false ? '<span class="badge badge-muted">موقوف</span>' : '<span class="badge badge-ok">شغال</span>') + '</td>' +
        '<td style="text-align:end;white-space:nowrap">' +
          '<button class="btn btn-xs btn-outline" data-emp-edit="' + e.id + '">تعديل</button> ' +
          '<button class="btn btn-xs btn-ghost" data-emp-view="' + e.id + '">ملفه</button>' +
        '</td></tr>';
    });
    html += '</tbody></table></div></div></div>';

    var totalBase = emps.filter(function (e) { return e.active !== false; }).reduce(function (a, e) { return a + Number(e.base || 0) + Calc.allowanceTotal(e); }, 0);
    html += '<div class="card"><div class="card-b" style="display:flex;gap:20px;flex-wrap:wrap">' +
      '<div><div style="font-size:12.5px;color:var(--muted)">إجمالي الأساسي والبدلات</div><div style="font-size:19px;font-weight:700">' + money(totalBase) + ' ' + cur() + '</div></div>' +
      '<div><div style="font-size:12.5px;color:var(--muted)">متوسط الراتب</div><div style="font-size:19px;font-weight:700">' +
        money(activeEmployees().length ? Math.round(totalBase / activeEmployees().length) : 0) + ' ' + cur() + '</div></div>' +
    '</div></div>';

    UI.$('view').innerHTML = html;
    var add = UI.$('addEmp');
    if (add) add.onclick = function () { employeeModal(null); };
    UI.$('expEmp').onclick = exportEmployees;
    UI.$('view').querySelectorAll('[data-emp-edit]').forEach(function (b) { b.onclick = function () { employeeModal(b.getAttribute('data-emp-edit')); }; });
    UI.$('view').querySelectorAll('[data-emp-view]').forEach(function (b) { b.onclick = function () { employeeFile(b.getAttribute('data-emp-view')); }; });
  }

  function exportEmployees() {
    var s = settings();
    var out = [['الكود', 'الموظف', 'الوظيفة', 'التليفون', 'الأساسي', 'البدلات', 'الإجمالي', 'الحضور', 'الانصراف', 'إجازة سنوية', 'الحالة']];
    DB.employees().forEach(function (e) {
      var a = Calc.allowanceTotal(e);
      out.push([e.code || '', e.name, e.job || '', e.phone || '', e.base, a, Number(e.base || 0) + a,
        e.start || s.workStart, e.end || s.workEnd, e.annualLeave === undefined ? 21 : e.annualLeave, e.active === false ? 'موقوف' : 'شغال']);
    });
    UI.download('الموظفين.csv', UI.csv(out), 'text/csv;charset=utf-8');
  }

  function employeeModal(id) {
    var emp = id ? DB.employee(id) : null;
    var s = settings();
    var isNew = !emp;
    emp = emp || { name: '', code: 'EMP-' + String(DB.employees().length + 1).padStart(3, '0'), job: '', phone: '', base: '', allowances: [], start: s.workStart, end: s.workEnd, dailyHours: s.dailyHours, annualLeave: 21, active: true };

    var m = UI.modal(
      '<div class="modal-h"><h3>' + (isNew ? 'موظف جديد' : 'تعديل ' + UI.esc(emp.name)) + '</h3><button class="x" data-close>×</button></div>' +
      '<div class="modal-b2">' +
        '<div class="grid2">' +
          '<div class="field"><label>الاسم</label><input id="eName" value="' + UI.esc(emp.name) + '" placeholder="اسم الموظف"></div>' +
          '<div class="field"><label>الكود</label><input id="eCode" value="' + UI.esc(emp.code || '') + '"></div>' +
        '</div>' +
        '<div class="grid2">' +
          '<div class="field"><label>الوظيفة</label><input id="eJob" value="' + UI.esc(emp.job || '') + '" placeholder="كاشير، محاسب، مندوب…"></div>' +
          '<div class="field"><label>التليفون</label><input id="ePhone" value="' + UI.esc(emp.phone || '') + '" inputmode="tel"></div>' +
        '</div>' +
        '<div class="grid2">' +
          '<div class="field"><label>الإدارة</label><input id="eDept" value="' + UI.esc(emp.department || '') + '" placeholder="مبيعات، حسابات، مخازن…" list="deptList">' +
            '<datalist id="deptList">' + deptOptions() + '</datalist></div>' +
          '<div class="field"><label>الموقع / الفرع</label><input id="eLoc" value="' + UI.esc(emp.location || '') + '" placeholder="الفرع الرئيسي، فرع الهرم…" list="locList">' +
            '<datalist id="locList">' + locOptions() + '</datalist></div>' +
        '</div>' +
        '<div class="grid2">' +
          '<div class="field"><label>الراتب الأساسي</label><input id="eBase" type="number" min="0" step="50" value="' + UI.esc(emp.base) + '"></div>' +
          '<div class="field"><label>إجازة سنوية (يوم)</label><input id="eLeave" type="number" min="0" value="' + UI.esc(emp.annualLeave === undefined ? 21 : emp.annualLeave) + '"></div>' +
        '</div>' +
        '<div class="field"><label>البدلات</label><div id="allowBox"></div>' +
          '<button class="btn btn-xs btn-outline" id="addAllow" type="button" style="margin-top:6px">+ بدل</button></div>' +
        '<div class="grid3">' +
          '<div class="field"><label>الحضور</label><input type="time" id="eStart" value="' + UI.esc(emp.start || s.workStart) + '"></div>' +
          '<div class="field"><label>الانصراف</label><input type="time" id="eEnd" value="' + UI.esc(emp.end || s.workEnd) + '"></div>' +
          '<div class="field"><label>ساعات اليوم</label><input type="number" min="1" max="24" step="0.5" id="eHours" value="' + UI.esc(emp.dailyHours || s.dailyHours) + '"></div>' +
        '</div>' +
        '<div class="field"><label>سماح التأخير (دقيقة)</label><input type="number" min="0" id="eGrace" value="' + UI.esc(emp.graceMinutes === undefined ? s.graceMinutes : emp.graceMinutes) + '">' +
          '<div class="hint">لو سيبتها فاضية ياخد سماح الشركة (' + s.graceMinutes + ' دقيقة)</div></div>' +
        '<label style="display:flex;align-items:center;gap:8px;font-size:13.5px;margin-bottom:12px"><input type="checkbox" id="eActive" ' + (emp.active === false ? '' : 'checked') + '> شغال</label>' +
        '<div style="display:flex;gap:8px">' +
          '<button class="btn btn-primary" id="eSave" style="flex:1">حفظ</button>' +
          (isNew ? '' : '<button class="btn btn-danger" id="eDel">مسح</button>') +
        '</div>' +
      '</div>', {
        onOpen: function (el) {
          var box = el.querySelector('#allowBox');
          function addRow(name, amount) {
            var row = document.createElement('div');
            row.style.cssText = 'display:flex;gap:6px;margin-bottom:6px';
            row.innerHTML = '<input placeholder="اسم البدل" value="' + UI.esc(name || '') + '" style="flex:2;height:38px;border:1px solid var(--line2);border-radius:9px;padding:0 10px">' +
              '<input placeholder="المبلغ" type="number" min="0" step="50" value="' + UI.esc(amount === undefined ? '' : amount) + '" style="flex:1;height:38px;border:1px solid var(--line2);border-radius:9px;padding:0 10px">' +
              '<button type="button" class="btn btn-xs btn-ghost" style="height:38px">×</button>';
            row.querySelector('button').onclick = function () { row.remove(); };
            box.appendChild(row);
          }
          (emp.allowances || []).forEach(function (a) { addRow(a.name, a.amount); });
          el.querySelector('#addAllow').onclick = function () { addRow('', ''); };

          el.querySelector('#eSave').onclick = function () {
            var name = el.querySelector('#eName').value.trim();
            if (!name) { UI.toast('اكتب اسم الموظف'); return; }
            var allowances = [];
            box.querySelectorAll('div').forEach(function (r) {
              var ins = r.querySelectorAll('input');
              if (!ins.length) return;
              var an = ins[0].value.trim(), av = Number(ins[1].value) || 0;
              if (an || av) allowances.push({ name: an || 'بدل', amount: av });
            });
            var next = {
              id: emp.id || DB.uid('e'),
              name: name,
              code: el.querySelector('#eCode').value.trim(),
              job: el.querySelector('#eJob').value.trim(),
              department: el.querySelector('#eDept').value.trim(),
              location: el.querySelector('#eLoc').value.trim(),
              phone: el.querySelector('#ePhone').value.trim(),
              base: Number(el.querySelector('#eBase').value) || 0,
              allowances: allowances,
              start: el.querySelector('#eStart').value || s.workStart,
              end: el.querySelector('#eEnd').value || s.workEnd,
              dailyHours: Number(el.querySelector('#eHours').value) || s.dailyHours,
              graceMinutes: el.querySelector('#eGrace').value === '' ? null : Number(el.querySelector('#eGrace').value),
              annualLeave: Number(el.querySelector('#eLeave').value) || 0,
              active: el.querySelector('#eActive').checked,
              hireDate: emp.hireDate || ''
            };
            DB.saveEmployee(next);
            m.close(); UI.toast('تم حفظ الموظف'); render();
          };
          var del = el.querySelector('#eDel');
          if (del) del.onclick = function () {
            if (!confirm('مسح ' + emp.name + ' وكل سجلاته؟ مفيش رجوع.')) return;
            DB.removeEmployee(emp.id); m.close(); UI.toast('تم المسح'); render();
          };
        }
      });
  }

  function employeeFile(id) {
    var emp = DB.employee(id);
    if (!emp) return;
    var d = data(), s = settings();
    var p = Calc.payroll(emp, S.month, d, s);
    var bal = Calc.leaveBalance(emp, Number(S.month.slice(0, 4)), d, s);
    var adv = Calc.advanceForMonth(emp.id, S.month, DB.advances());
    var m = UI.modal(
      '<div class="modal-h"><h3>' + UI.esc(emp.name) + '</h3><button class="x" data-close>×</button></div>' +
      '<div class="modal-b2">' +
        '<p style="margin:0 0 12px;font-size:12.5px;color:var(--muted)">' + UI.esc(emp.job || '') + ' · ' + UI.esc(emp.code || '') + '</p>' +
        '<div class="grid2" style="gap:10px;margin-bottom:12px">' +
          '<div><div style="font-size:12px;color:var(--muted)">الأساسي</div><b>' + money(emp.base) + '</b></div>' +
          '<div><div style="font-size:12px;color:var(--muted)">البدلات</div><b>' + money(Calc.allowanceTotal(emp)) + '</b></div>' +
          '<div><div style="font-size:12px;color:var(--muted)">رصيد الإجازات</div><b>' + bal.remaining + ' يوم</b></div>' +
          '<div><div style="font-size:12px;color:var(--muted)">قسط سلفة ' + UI.monthLabel(S.month) + '</div><b>' + money(adv.amount) + '</b></div>' +
          '<div><div style="font-size:12px;color:var(--muted)">حضور ' + UI.monthLabel(S.month) + '</div><b>' + p.presentDays + ' يوم</b></div>' +
          '<div><div style="font-size:12px;color:var(--muted)">صافي ' + UI.monthLabel(S.month) + '</div><b>' + money(p.net) + '</b></div>' +
        '</div>' +
        '<button class="btn btn-primary btn-block" id="fSlip">كشف المرتب</button>' +
        '<button class="btn btn-outline btn-block" id="fRep" style="margin-top:8px">التقرير الشهري الكامل</button>' +
      '</div>', { onOpen: function (el) {
        el.querySelector('#fSlip').onclick = function () { m.close(); S.view = 'payroll'; go(); };
        el.querySelector('#fRep').onclick = function () { m.close(); monthlyReportModal(emp.id); };
      } });
  }

  function passwordModal() {
    var m = UI.modal(
      '<div class="modal-h"><h3>تغيير الباسورد</h3><button class="x" data-close>×</button></div>' +
      '<div class="modal-b2">' +
        '<div class="field"><label>الباسورد الجديد</label><input type="password" id="pw1" autocomplete="new-password"></div>' +
        '<div class="field"><label>تأكيد الباسورد</label><input type="password" id="pw2" autocomplete="new-password"></div>' +
        '<button class="btn btn-primary btn-block" id="pwGo">حفظ</button>' +
      '</div>', {
        onOpen: function (el) {
          el.querySelector('#pwGo').onclick = function () {
            var a = el.querySelector('#pw1').value, b = el.querySelector('#pw2').value;
            if (a.length < 6) { UI.toast('الباسورد ٦ حروف على الأقل'); return; }
            if (a !== b) { UI.toast('الباسوردين مش زي بعض'); return; }
            Auth.setPassword(session.userId, a).then(function () { m.close(); UI.toast('تم تغيير الباسورد'); });
          };
        }
      });
  }

  /* ---------------- الإجازات والسلف والخصومات ---------------- */
  function renderLeaves() {
    var tabs = [['leaves', 'الإجازات'], ['advances', 'السلف'], ['adjustments', 'خصومات ومكافآت']];
    var html = '<div class="page-h"><div><h2>الإجازات والسلف</h2><p>كل اللي بيتخصم أو بيتضاف على المرتب</p></div>' +
      '<div class="spacer"><button class="btn btn-primary btn-sm" id="addItem">+ ' +
        (S.tab === 'leaves' ? 'إجازة' : S.tab === 'advances' ? 'سلفة' : 'خصم / مكافأة') + '</button></div></div>' +
      '<div class="seg" id="seg">' + tabs.map(function (t) {
        return '<button data-tab="' + t[0] + '" class="' + (S.tab === t[0] ? 'on' : '') + '">' + t[1] + '</button>';
      }).join('') + '</div>';

    if (S.tab === 'leaves') html += leavesCard();
    else if (S.tab === 'advances') html += advancesCard();
    else html += adjustmentsCard();

    UI.$('view').innerHTML = html;
    UI.$('seg').querySelectorAll('button').forEach(function (b) {
      b.onclick = function () { S.tab = b.getAttribute('data-tab'); renderLeaves(); };
    });
    UI.$('addItem').onclick = function () {
      if (S.tab === 'leaves') leaveModal();
      else if (S.tab === 'advances') advanceModal();
      else adjustmentModal();
    };
    var v = UI.$('view');
    v.querySelectorAll('[data-del-leave]').forEach(function (b) { b.onclick = function () { DB.removeLeave(b.getAttribute('data-del-leave')); UI.toast('تم المسح'); renderLeaves(); }; });
    v.querySelectorAll('[data-del-adv]').forEach(function (b) { b.onclick = function () { DB.removeAdvance(b.getAttribute('data-del-adv')); UI.toast('تم المسح'); renderLeaves(); }; });
    v.querySelectorAll('[data-del-adj]').forEach(function (b) { b.onclick = function () { DB.removeAdjustment(b.getAttribute('data-del-adj')); UI.toast('تم المسح'); renderLeaves(); }; });
  }

  function leavesCard() {
    var list = DB.leaves().slice().sort(function (a, b) { return String(b.from).localeCompare(String(a.from)); });
    var d = data(), s = settings();
    var html = '<div class="card"><div class="card-b tight"><div class="table-wrap"><table class="tbl">' +
      '<thead><tr><th>الموظف</th><th>النوع</th><th>من</th><th>إلى</th><th>الأيام</th><th>الحالة</th><th>ملاحظة</th><th></th></tr></thead><tbody>';
    if (!list.length) html += '<tr><td colspan="8"><div class="empty"><div class="big">🗓</div>مفيش إجازات مسجلة.</div></td></tr>';
    list.forEach(function (l) {
      var type = l.type === 'unpaid' ? '<span class="badge badge-warn">بدون أجر</span>' :
        l.type === 'sick' ? '<span class="badge badge-info">مرضية</span>' : '<span class="badge">سنوية</span>';
      var days = 0;
      var from = Calc.parseKey(l.from), to = Calc.parseKey(l.to || l.from);
      while (from <= to) { if (Calc.isWorkDay(Calc.dateKey(from), s)) days++; from.setDate(from.getDate() + 1); }
      html += '<tr><td>' + UI.esc(empName(l.empId)) + '</td><td>' + type + '</td><td class="num">' + UI.esc(l.from) +
        '</td><td class="num">' + UI.esc(l.to || l.from) + '</td><td class="num">' + days + '</td>' +
        '<td>' + (l.status === 'rejected' ? '<span class="badge badge-danger">مرفوضة</span>' : '<span class="badge badge-ok">مقبولة</span>') + '</td>' +
        '<td>' + UI.esc(l.note || '—') + '</td>' +
        '<td style="text-align:end"><button class="btn btn-xs btn-ghost" data-del-leave="' + l.id + '">مسح</button></td></tr>';
    });
    html += '</tbody></table></div></div></div>';
    return html;
  }

  function advancesCard() {
    var list = DB.advances().slice().sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
    var html = '<div class="card"><div class="card-b tight"><div class="table-wrap"><table class="tbl">' +
      '<thead><tr><th>الموظف</th><th>المبلغ</th><th>الأقساط</th><th>القسط الشهري</th><th>يبدأ الخصم</th><th>المتبقي</th><th>السبب</th><th></th></tr></thead><tbody>';
    if (!list.length) html += '<tr><td colspan="8"><div class="empty"><div class="big">💵</div>مفيش سلف مسجلة.</div></td></tr>';
    var thisMonth = Calc.monthOf(today);
    list.forEach(function (a) {
      var n = Math.max(1, Number(a.installments) || 1);
      var per = Calc.round2(Number(a.amount) / n);
      var start = a.startMonth || Calc.monthOf(a.date || thisMonth);
      var paidCount = Math.max(0, Math.min(n, Calc.monthIndex(start, thisMonth) + 1));
      var remaining = Calc.round2(Number(a.amount) - per * paidCount);
      html += '<tr><td>' + UI.esc(empName(a.empId)) + '</td><td class="money">' + money(a.amount) + '</td>' +
        '<td class="num">' + n + '</td><td class="money">' + money(per) + '</td><td class="num">' + UI.monthLabel(start) + '</td>' +
        '<td class="money">' + money(Math.max(0, remaining)) + '</td><td>' + UI.esc(a.reason || '—') + '</td>' +
        '<td style="text-align:end"><button class="btn btn-xs btn-ghost" data-del-adv="' + a.id + '">مسح</button></td></tr>';
    });
    html += '</tbody></table></div></div></div>';
    return html;
  }

  function adjustmentsCard() {
    var list = DB.adjustments().slice().sort(function (a, b) { return String(b.month).localeCompare(String(a.month)); });
    var html = '<div class="card"><div class="card-b tight"><div class="table-wrap"><table class="tbl">' +
      '<thead><tr><th>الموظف</th><th>الشهر</th><th>النوع</th><th>المبلغ</th><th>السبب</th><th></th></tr></thead><tbody>';
    if (!list.length) html += '<tr><td colspan="6"><div class="empty"><div class="big">📝</div>مفيش خصومات أو مكافآت.</div></td></tr>';
    list.forEach(function (a) {
      html += '<tr><td>' + UI.esc(empName(a.empId)) + '</td><td class="num">' + UI.monthLabel(a.month) + '</td>' +
        '<td>' + (a.type === 'bonus' ? '<span class="badge badge-ok">مكافأة</span>' : '<span class="badge badge-danger">خصم</span>') + '</td>' +
        '<td class="money ' + (a.type === 'bonus' ? 'pos' : 'neg') + '"><span dir="ltr" style="unicode-bidi:isolate">' + (a.type === 'bonus' ? '+' : '-') + money(a.amount) + '</span></td>' +
        '<td>' + UI.esc(a.reason || '—') + '</td>' +
        '<td style="text-align:end"><button class="btn btn-xs btn-ghost" data-del-adj="' + a.id + '">مسح</button></td></tr>';
    });
    html += '</tbody></table></div></div></div>';
    return html;
  }

  function empSelect(id) {
    return '<select id="' + id + '">' + activeEmployees().map(function (e) {
      return '<option value="' + e.id + '">' + UI.esc(e.name) + '</option>';
    }).join('') + '</select>';
  }

  function leaveModal() {
    var m = UI.modal(
      '<div class="modal-h"><h3>إجازة جديدة</h3><button class="x" data-close>×</button></div>' +
      '<div class="modal-b2">' +
        '<div class="field"><label>الموظف</label>' + empSelect('lEmp') + '</div>' +
        '<div class="field"><label>النوع</label><select id="lType">' +
          '<option value="annual">سنوية (مدفوعة)</option><option value="sick">مرضية</option><option value="unpaid">بدون أجر</option></select></div>' +
        '<div class="grid2">' +
          '<div class="field"><label>من</label><input type="date" id="lFrom" value="' + today + '"></div>' +
          '<div class="field"><label>إلى</label><input type="date" id="lTo" value="' + today + '"></div>' +
        '</div>' +
        '<div class="field"><label>ملاحظة</label><input id="lNote" placeholder="سبب الإجازة (اختياري)"></div>' +
        '<button class="btn btn-primary btn-block" id="lSave">حفظ</button>' +
      '</div>', {
        onOpen: function (el) {
          el.querySelector('#lSave').onclick = function () {
            var empId = el.querySelector('#lEmp').value;
            var from = el.querySelector('#lFrom').value, to = el.querySelector('#lTo').value || from;
            if (!empId || !from) { UI.toast('اختار الموظف والتاريخ'); return; }
            if (to < from) { UI.toast('تاريخ النهاية قبل البداية'); return; }
            var type = el.querySelector('#lType').value;
            var days = 0, d = Calc.parseKey(from), end = Calc.parseKey(to);
            while (d <= end) { if (Calc.isWorkDay(Calc.dateKey(d), settings())) days++; d.setDate(d.getDate() + 1); }
            DB.saveLeave({ empId: empId, type: type, from: from, to: to, days: days, note: el.querySelector('#lNote').value.trim(), status: 'approved' });
            m.close(); UI.toast('تم تسجيل ' + days + ' يوم إجازة'); render();
          };
        }
      });
  }

  function advanceModal() {
    var m = UI.modal(
      '<div class="modal-h"><h3>سلفة جديدة</h3><button class="x" data-close>×</button></div>' +
      '<div class="modal-b2">' +
        '<div class="field"><label>الموظف</label>' + empSelect('aEmp') + '</div>' +
        '<div class="grid2">' +
          '<div class="field"><label>المبلغ</label><input type="number" id="aAmount" min="1" step="50" placeholder="3000"></div>' +
          '<div class="field"><label>عدد الأقساط</label><input type="number" id="aInst" min="1" max="24" value="3"></div>' +
        '</div>' +
        '<div class="field"><label>يبدأ الخصم من شهر</label><input type="month" id="aStart" value="' + S.month + '"></div>' +
        '<div class="field"><label>السبب</label><input id="aReason" placeholder="سلفة شخصية (اختياري)"></div>' +
        '<div class="hint" id="aHint" style="font-size:12px;color:var(--muted);margin-bottom:10px"></div>' +
        '<button class="btn btn-primary btn-block" id="aSave">حفظ</button>' +
      '</div>', {
        onOpen: function (el) {
          function hint() {
            var amt = Number(el.querySelector('#aAmount').value) || 0;
            var n = Math.max(1, Number(el.querySelector('#aInst').value) || 1);
            el.querySelector('#aHint').textContent = amt ? 'القسط الشهري: ' + money(Calc.round2(amt / n)) + ' لمدة ' + n + ' شهر' : '';
          }
          el.querySelector('#aAmount').oninput = hint;
          el.querySelector('#aInst').oninput = hint;
          el.querySelector('#aSave').onclick = function () {
            var empId = el.querySelector('#aEmp').value;
            var amt = Number(el.querySelector('#aAmount').value) || 0;
            if (!empId || amt <= 0) { UI.toast('اكتب المبلغ'); return; }
            var n = Math.max(1, Number(el.querySelector('#aInst').value) || 1);
            DB.saveAdvance({
              empId: empId, amount: amt, installments: n,
              startMonth: el.querySelector('#aStart').value || S.month,
              date: today, reason: el.querySelector('#aReason').value.trim()
            });
            m.close(); UI.toast('تم تسجيل السلفة'); render();
          };
        }
      });
  }

  function adjustmentModal() {
    var m = UI.modal(
      '<div class="modal-h"><h3>خصم أو مكافأة</h3><button class="x" data-close>×</button></div>' +
      '<div class="modal-b2">' +
        '<div class="field"><label>الموظف</label>' + empSelect('jEmp') + '</div>' +
        '<div class="grid2">' +
          '<div class="field"><label>النوع</label><select id="jType"><option value="deduction">خصم</option><option value="bonus">مكافأة</option></select></div>' +
          '<div class="field"><label>المبلغ</label><input type="number" id="jAmount" min="1" step="10"></div>' +
        '</div>' +
        '<div class="field"><label>الشهر</label><input type="month" id="jMonth" value="' + S.month + '"></div>' +
        '<div class="field"><label>السبب</label><input id="jReason" placeholder="تلف بضاعة، تحقيق هدف…"></div>' +
        '<button class="btn btn-primary btn-block" id="jSave">حفظ</button>' +
      '</div>', {
        onOpen: function (el) {
          el.querySelector('#jSave').onclick = function () {
            var empId = el.querySelector('#jEmp').value;
            var amt = Number(el.querySelector('#jAmount').value) || 0;
            if (!empId || amt <= 0) { UI.toast('اكتب المبلغ'); return; }
            DB.saveAdjustment({
              empId: empId, month: el.querySelector('#jMonth').value || S.month,
              type: el.querySelector('#jType').value, amount: amt, reason: el.querySelector('#jReason').value.trim()
            });
            m.close(); UI.toast('تم الحفظ'); render();
          };
        }
      });
  }


  /* ---------------- التقرير الشهري الكامل للموظف ---------------- */
  function monthlyReportModal(empId) {
    var emp = DB.employee(empId);
    if (!emp) return;
    var d = data(), s = settings();
    var r = Calc.payroll(emp, S.month, d, s);
    var bal = Calc.leaveBalance(emp, Number(S.month.slice(0, 4)), d, s);
    var leaves = DB.leaves().filter(function (l) { return l.empId === empId && (Calc.monthOf(l.from) === S.month || Calc.monthOf(l.to || l.from) === S.month); });
    var adjs = DB.adjustments().filter(function (a) { return a.empId === empId && a.month === S.month; });
    var daysRows = r.days.filter(function (x) { return x.status !== 'rest' && x.status !== 'future'; }).map(function (x) {
      var rec = DB.dayRecord(empId, x.date) || {};
      var label = x.status === 'present' ? 'حضور' : x.status === 'leave' ? (x.leaveType === 'unpaid' ? 'بدون أجر' : x.leaveType === 'sick' ? 'مرضية' : 'إجازة') : x.status === 'absent' ? 'غياب' : '';
      return '<tr><td class="num">' + x.date.slice(8) + '</td><td>' + label + '</td><td class="num">' + (x.in || '—') + '</td><td class="num">' + (x.out || '—') + '</td>' +
        '<td class="num">' + (x.late ? x.late + ' د' : '—') + '</td><td>' + UI.esc(rec.loc || '') + '</td></tr>';
    }).join('');

    function kv(k, v) { return '<div style="background:#FCFAF6;border:1px solid var(--line);border-radius:11px;padding:8px;text-align:center"><b style="display:block;font-size:16px">' + v + '</b><span style="font-size:11.5px;color:var(--muted)">' + k + '</span></div>'; }

    var m = UI.modal(
      '<div class="modal-h"><h3>تقرير ' + UI.esc(emp.name) + ' — ' + UI.monthLabel(S.month) + '</h3><button class="x" data-close>×</button></div>' +
      '<div class="modal-b2">' +
        '<p style="margin:0 0 10px;font-size:12.5px;color:var(--muted)">' + UI.esc(emp.job || '') + ' · ' + UI.esc(emp.department || 'بدون إدارة') + ' · ' + UI.esc(emp.location || 'بدون موقع') + '</p>' +
        '<div class="grid3" style="gap:8px;margin-bottom:10px">' +
          kv('أيام العمل', r.workingDays) + kv('حضور', r.presentDays) + kv('غياب', r.absentDays) +
          kv('إجازات', r.paidLeaveDays + r.sickDays) + kv('تأخير', r.lateMinutes + ' د') + kv('إضافي', Math.round(r.overtimeMinutes / 60 * 10) / 10 + ' س') +
        '</div>' +
        '<div style="max-height:220px;overflow:auto;border:1px solid var(--line);border-radius:12px;margin-bottom:10px">' +
          '<table class="tbl" style="min-width:0"><thead><tr><th>اليوم</th><th>الحالة</th><th>دخول</th><th>خروج</th><th>تأخير</th><th>الموقع</th></tr></thead><tbody>' +
          (daysRows || '<tr><td colspan="6"><div class="empty">مفيش أيام مسجلة</div></td></tr>') +
          '</tbody></table></div>' +
        (leaves.length ? '<div style="font-size:12.5px;margin-bottom:6px"><b>الإجازات:</b> ' + leaves.map(function (l) {
          return UI.esc((l.type === 'unpaid' ? 'بدون أجر' : l.type === 'sick' ? 'مرضية' : 'سنوية') + ' ' + l.from + ' → ' + (l.to || l.from));
        }).join(' · ') + '</div>' : '') +
        (r.advanceItems.length ? '<div style="font-size:12.5px;margin-bottom:6px"><b>أقساط سلف:</b> ' + r.advanceItems.map(function (a) { return a.no + '/' + a.of + ' = ' + money(a.amount); }).join(' · ') + '</div>' : '') +
        (adjs.length ? '<div style="font-size:12.5px;margin-bottom:6px"><b>خصومات ومكافآت:</b> ' + adjs.map(function (a) {
          return (a.type === 'bonus' ? '+' : '-') + money(a.amount) + ' ' + UI.esc(a.reason || '');
        }).join(' · ') + '</div>' : '') +
        '<div style="display:flex;justify-content:space-between;padding:10px 0 4px;border-top:1px solid var(--line);font-size:13.5px">' +
          '<span>المستحق: <b>' + money(r.gross) + '</b></span><span>الخصومات: <b class="neg">' + money(r.totalDeductions) + '</b></span>' +
          '<span>الصافي: <b>' + money(r.net) + '</b></span></div>' +
        '<div style="font-size:12px;color:var(--muted);margin-bottom:10px">رصيد الإجازات: ' + bal.remaining + ' يوم من ' + bal.entitlement + '</div>' +
        '<div style="display:flex;gap:8px">' +
          '<button class="btn btn-primary" id="repPrint" style="flex:1">طباعة</button>' +
          '<button class="btn btn-outline" id="repCsv">إكسل</button>' +
        '</div>' +
      '</div>', {
        onOpen: function (el) {
          el.querySelector('#repPrint').onclick = function () { Print.monthlyReport(emp, r, s, { leaves: leaves, adjustments: adjs, balance: bal, records: d.attendance }); };
          el.querySelector('#repCsv').onclick = function () { exportMonthly(emp, r, leaves, adjs); };
        }
      });
  }

  function exportMonthly(emp, r, leaves, adjs) {
    var out = [['تقرير شهري', emp.name, S.month], ['الوظيفة', emp.job || '', 'الإدارة', emp.department || '', 'الموقع', emp.location || '']];
    out.push([]);
    out.push(['أيام العمل', r.workingDays, 'حضور', r.presentDays, 'غياب', r.absentDays, 'إجازات', r.paidLeaveDays + r.sickDays]);
    out.push(['تأخير (دقيقة)', r.lateMinutes, 'انصراف مبكر (دقيقة)', r.earlyMinutes, 'إضافي (دقيقة)', r.overtimeMinutes]);
    out.push([]);
    out.push(['اليوم', 'الحالة', 'دخول', 'خروج', 'تأخير (دقيقة)']);
    r.days.filter(function (x) { return x.status !== 'rest' && x.status !== 'future'; }).forEach(function (x) {
      out.push([x.date, x.status === 'present' ? 'حضور' : x.status === 'leave' ? 'إجازة' : x.status === 'absent' ? 'غياب' : '', x.in || '', x.out || '', x.late || 0]);
    });
    out.push([]);
    out.push(['الأساسي', r.base, 'بدلات', r.allowances, 'إضافي', r.overtimePay, 'مكافآت', r.bonus]);
    out.push(['خصم غياب', r.absenceDeduction, 'خصم تأخير', r.lateDeduction, 'انصراف مبكر', r.earlyDeduction, 'بدون أجر', r.unpaidDeduction, 'سلف', r.advance, 'خصومات', r.manualDeduction]);
    out.push(['المستحق', r.gross, 'الخصومات', r.totalDeductions, 'الصافي', r.net]);
    UI.download('تقرير-' + emp.name + '-' + S.month + '.csv', UI.csv(out), 'text/csv;charset=utf-8');
  }

  /* ---------------- صفحة المرتبات ---------------- */
  function payrollRows() {
    return Calc.payrollAll(activeEmployees(), S.month, data(), settings());
  }

  function renderPayroll() {
    if (!Auth.can('payroll')) {
      UI.$('view').innerHTML = '<div class="card"><div class="empty"><div class="big">🔒</div>صفحة المرتبات للمالك بس.</div></div>';
      return;
    }
    var rows = payrollRows();
    var t = totalsOf(rows);
    var paid = rows.filter(function (r) { return DB.paymentOf(r.empId, S.month); });

    var html = '<div class="page-h"><div><h2>مرتبات ' + UI.monthLabel(S.month) + '</h2><p>' + rows.length + ' موظف · ' + paid.length + ' متدفع</p></div>' +
      '<div class="spacer">' +
        '<button class="btn btn-outline btn-sm" id="expPay">تصدير إكسل</button>' +
        '<button class="btn btn-outline btn-sm" id="printPay">طباعة كشف الشهر</button>' +
        '<button class="btn btn-primary btn-sm" id="payAll">تدفيع الكل</button>' +
      '</div></div>';

    html += '<div class="stat-grid">' +
      '<div class="stat"><div class="ic">₤</div><b>' + money(t.gross) + '</b><span>إجمالي المستحقات · ' + cur() + '</span></div>' +
      '<div class="stat danger"><div class="ic">−</div><b>' + money(t.totalDeductions) + '</b><span>إجمالي الخصومات · ' + cur() + '</span></div>' +
      '<div class="stat ok"><div class="ic">✓</div><b>' + money(t.net) + '</b><span>الصافي المستحق · ' + cur() + '</span></div>' +
      '<div class="stat info"><div class="ic">👥</div><b>' + paid.length + '/' + rows.length + '</b><span>اتدفع</span></div>' +
    '</div>';

    html += '<div class="card"><div class="card-b tight"><div class="table-wrap"><table class="tbl">' +
      '<thead><tr><th>الموظف</th><th>الأساسي</th><th>بدلات</th><th>إضافي</th><th>مكافآت</th><th>غياب</th><th>تأخير</th><th>سلف</th><th>خصومات</th><th>الصافي</th><th>الحالة</th><th></th></tr></thead><tbody>';

    if (!rows.length) html += '<tr><td colspan="12"><div class="empty"><div class="big">👥</div>ضيف موظفين الأول.</div></td></tr>';

    rows.forEach(function (r) {
      var isPaid = !!DB.paymentOf(r.empId, S.month);
      html += '<tr>' +
        '<td><div class="who-cell"><div class="avatar">' + UI.esc(UI.initials(r.name)) + '</div><div><b>' + UI.esc(r.name) + '</b><span>' + UI.esc(r.job || '') + '</span></div></div></td>' +
        '<td class="money">' + money(r.base) + '</td>' +
        '<td class="money">' + money(r.allowances) + '</td>' +
        '<td class="money">' + (r.overtimePay ? money(r.overtimePay) : '—') + '</td>' +
        '<td class="money">' + (r.bonus ? money(r.bonus) : '—') + '</td>' +
        '<td class="money neg">' + (r.absenceDeduction ? money(r.absenceDeduction) : '—') + '</td>' +
        '<td class="money neg">' + ((r.lateDeduction + r.earlyDeduction) ? money(r.lateDeduction + r.earlyDeduction) : '—') + '</td>' +
        '<td class="money neg">' + (r.advance ? money(r.advance) : '—') + '</td>' +
        '<td class="money neg">' + ((r.manualDeduction + r.unpaidDeduction) ? money(r.manualDeduction + r.unpaidDeduction) : '—') + '</td>' +
        '<td class="money"><b>' + money(r.net) + '</b></td>' +
        '<td>' + (isPaid ? '<span class="badge badge-ok">مدفوع</span>' : '<span class="badge badge-muted">مستحق</span>') + '</td>' +
        '<td style="text-align:end;white-space:nowrap">' +
          '<button class="btn btn-xs btn-outline" data-rep="' + r.empId + '">تقرير</button> ' +
          '<button class="btn btn-xs btn-outline" data-slip="' + r.empId + '">كشف</button> ' +
          (isPaid ? '<button class="btn btn-xs btn-ghost" data-unpay="' + r.empId + '">تراجع</button>'
                  : '<button class="btn btn-xs btn-ok" data-pay="' + r.empId + '">تدفيع</button>') +
        '</td></tr>';
    });

    html += '</tbody><tfoot><tr><td>الإجمالي</td><td class="money">' + money(t.base) + '</td><td class="money">' + money(t.allowances) +
      '</td><td class="money">' + money(t.overtimePay) + '</td><td class="money">' + money(t.bonus) + '</td><td class="money">' + money(t.absenceDeduction) +
      '</td><td class="money">' + money(t.lateDeduction) + '</td><td class="money">' + money(t.advance) + '</td><td class="money">' + money(t.manualDeduction) +
      '</td><td class="money">' + money(t.net) + '</td><td colspan="2"></td></tr></tfoot></table></div></div></div>';

    UI.$('view').innerHTML = html;
    var v = UI.$('view');
    v.querySelectorAll('[data-slip]').forEach(function (b) { b.onclick = function () { payslipModal(b.getAttribute('data-slip')); }; });
    v.querySelectorAll('[data-rep]').forEach(function (b) { b.onclick = function () { monthlyReportModal(b.getAttribute('data-rep')); }; });
    v.querySelectorAll('[data-pay]').forEach(function (b) {
      b.onclick = function () {
        var id = b.getAttribute('data-pay');
        var row = rows.filter(function (r) { return r.empId === id; })[0];
        DB.markPaid(id, S.month, row.net);
        UI.toast('تم تسجيل الدفع'); renderPayroll();
      };
    });
    v.querySelectorAll('[data-unpay]').forEach(function (b) {
      b.onclick = function () { DB.unmarkPaid(b.getAttribute('data-unpay'), S.month); UI.toast('تم التراجع'); renderPayroll(); };
    });
    UI.$('printPay').onclick = function () { Print.payroll(S.month, rows, settings(), t); };
    UI.$('expPay').onclick = exportPayroll;
    UI.$('payAll').onclick = function () {
      rows.forEach(function (r) { if (!DB.paymentOf(r.empId, S.month)) DB.markPaid(r.empId, S.month, r.net); });
      UI.toast('تم تدفيع ' + rows.length + ' موظف'); renderPayroll();
    };
  }

  function exportPayroll() {
    var rows = payrollRows();
    var out = [['الموظف', 'الوظيفة', 'الشهر', 'أيام العمل', 'حضور', 'غياب', 'الأساسي', 'بدلات', 'إضافي (دقيقة)',
      'أجر إضافي', 'مكافآت', 'خصم غياب', 'خصم تأخير', 'خصم انصراف مبكر', 'إجازة بدون أجر', 'أقساط سلف',
      'خصومات أخرى', 'إجمالي المستحق', 'إجمالي الخصومات', 'الصافي', 'الحالة']];
    rows.forEach(function (r) {
      out.push([r.name, r.job, r.month, r.workingDays, r.presentDays, r.absentDays, r.base, r.allowances, r.overtimeMinutes,
        r.overtimePay, r.bonus, r.absenceDeduction, r.lateDeduction, r.earlyDeduction, r.unpaidDeduction, r.advance,
        r.manualDeduction, r.gross, r.totalDeductions, r.net, DB.paymentOf(r.empId, r.month) ? 'مدفوع' : 'مستحق']);
    });
    var t = totalsOf(rows);
    out.push(['الإجمالي', '', '', t.workingDays, t.presentDays, t.absentDays, t.base, t.allowances, t.overtimeMinutes,
      t.overtimePay, t.bonus, t.absenceDeduction, t.lateDeduction, t.earlyDeduction, t.unpaidDeduction, t.advance,
      t.manualDeduction, t.gross, t.totalDeductions, t.net, '']);
    UI.download('مرتبات-' + S.month + '.csv', UI.csv(out), 'text/csv;charset=utf-8');
  }

  function payslipModal(empId) {
    var emp = DB.employee(empId);
    if (!emp) return;
    var d = data(), s = settings();
    var r = Calc.payroll(emp, S.month, d, s);
    var isPaid = !!DB.paymentOf(empId, S.month);
    function line(label, val, cls) {
      return '<div style="display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px solid var(--line);font-size:13.5px">' +
        '<span>' + label + '</span><b class="money ' + (cls || '') + '">' + (val ? (cls === 'neg' ? '-' : '') + money(val) : '—') + '</b></div>';
    }
    var m = UI.modal(
      '<div class="modal-h"><h3>كشف مرتب ' + UI.esc(emp.name) + '</h3><button class="x" data-close>×</button></div>' +
      '<div class="modal-b2">' +
        '<p style="margin:0 0 12px;font-size:12.5px;color:var(--muted)">' + UI.monthLabel(S.month) + ' · ' + UI.esc(emp.job || '') + ' · ' + UI.esc(emp.code || '') + ' · كل المبالغ بـ' + cur() + '</p>' +
        '<div class="grid3" style="gap:8px;margin-bottom:12px;text-align:center">' +
          '<div style="background:var(--ok-soft);border-radius:11px;padding:8px"><b style="display:block">' + r.presentDays + '</b><span style="font-size:11.5px;color:var(--ok)">حضور</span></div>' +
          '<div style="background:var(--danger-soft);border-radius:11px;padding:8px"><b style="display:block">' + r.absentDays + '</b><span style="font-size:11.5px;color:var(--danger)">غياب</span></div>' +
          '<div style="background:var(--warn-soft);border-radius:11px;padding:8px"><b style="display:block">' + r.lateMinutes + '</b><span style="font-size:11.5px;color:var(--warn)">دقيقة تأخير</span></div>' +
        '</div>' +
        line('الراتب الأساسي', r.base) +
        line('البدلات', r.allowances) +
        line('أجر إضافي (' + r.overtimeMinutes + ' دقيقة)', r.overtimePay) +
        line('مكافآت', r.bonus) +
        line('خصم غياب (' + r.absentDays + ' يوم)', r.absenceDeduction, 'neg') +
        line('خصم تأخير (' + r.lateChargedMinutes + ' دقيقة)', r.lateDeduction, 'neg') +
        line('خصم انصراف مبكر (' + r.earlyMinutes + ' دقيقة)', r.earlyDeduction, 'neg') +
        line('إجازة بدون أجر (' + r.unpaidLeaveDays + ' يوم)', r.unpaidDeduction, 'neg') +
        line('أقساط سلف', r.advance, 'neg') +
        line('خصومات أخرى', r.manualDeduction, 'neg') +
        '<div style="display:flex;justify-content:space-between;padding:12px 0 4px;font-size:17px;font-weight:700">' +
          '<span>الصافي</span><span class="money">' + money(r.net) + ' ' + cur() + '</span></div>' +
        '<div style="display:flex;gap:8px;margin-top:12px">' +
          '<button class="btn btn-primary" id="slipPrint" style="flex:1">طباعة الكشف</button>' +
          (isPaid ? '<button class="btn btn-outline" id="slipUnpay">تراجع عن الدفع</button>'
                  : '<button class="btn btn-ok" id="slipPay">تدفيع</button>') +
        '</div>' +
      '</div>', {
        onOpen: function (el) {
          el.querySelector('#slipPrint').onclick = function () { Print.payslip(emp, r, s, { advances: r.advanceItems }); };
          var pay = el.querySelector('#slipPay');
          if (pay) pay.onclick = function () { DB.markPaid(empId, S.month, r.net); m.close(); UI.toast('تم تسجيل الدفع'); renderPayroll(); };
          var un = el.querySelector('#slipUnpay');
          if (un) un.onclick = function () { DB.unmarkPaid(empId, S.month); m.close(); UI.toast('تم التراجع'); renderPayroll(); };
        }
      });
  }


  /* ---------------- صفحة الخدمات ---------------- */
  var SERVICES = [
    { t: 'أنظمة الموظفين والمرتبات', items: [
      ['نظام الحضور والانصراف', 'تسجيل حضور بضغطة، تأخير وإجازات وسلف، وكشف مرتب لكل موظف'],
      ['سيستم HR كامل', 'ملفات الموظفين والإجازات والسلف والخصومات والتقارير'],
      ['المرتبات والتأمينات', 'حساب المرتبات والتأمينات والاستمارات']
    ] },
    { t: 'حسابات ومخزن', items: [
      ['إدارة المخزن', 'أصناف وكميات وحركة مخزون وجرد'],
      ['الكاشير ونقاط البيع', 'فواتير ومخزون وتقارير مبيعات'],
      ['إقفال السنة وحسابات الشركة', 'قيود الإقفال والتسويات وكشوف نهاية السنة']
    ] },
    { t: 'نماذج ومستندات', items: [
      ['استمارة 1', 'نموذج التأمينات الاجتماعية جاهز للتعديل'],
      ['استمارة 2', 'استمارة الأجر الشامل جاهزة على نظام 2027'],
      ['استمارة 6', 'استمارة تحديث البيانات']
    ] }
  ];
  var WA = 'https://wa.me/201212528029';
  var FB = 'https://www.facebook.com/Abdelgwad1658/';

  function renderServices() {
    var html = '<div class="page-h"><div><h2>خدمات تانية</h2><p>أنظمة وحسابات بتكمّل شغلك مع نظام الحضور</p></div></div>';
    html += '<div style="display:grid;gap:12px">';
    SERVICES.forEach(function (g) {
      html += '<div class="card"><div class="card-h"><h3>' + g.t + '</h3><div class="spacer"><span class="badge badge-muted">' + g.items.length + '</span></div></div>' +
        '<div class="card-b"><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:10px">' +
        g.items.map(function (it) {
          return '<div style="border:1px solid var(--line);border-radius:12px;padding:10px 12px;background:#FCFAF6">' +
            '<b style="font-size:13.5px;display:block;margin-bottom:2px">' + it[0] + '</b>' +
            '<span style="font-size:12px;color:var(--muted);line-height:1.6">' + it[1] + '</span></div>';
        }).join('') + '</div></div></div>';
    });
    html += '</div>';
    html += '<div class="card" style="margin-top:12px;background:var(--brand);border-color:var(--brand)">' +
      '<div class="card-b" style="text-align:center;color:#fff">' +
        '<div style="font-size:15px;font-weight:700;margin-bottom:10px">لو عايز أي خدمة من دول كلمنا على واتساب</div>' +
        '<div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap">' +
        '<a class="btn" style="background:#fff;color:var(--brand);height:46px;padding:0 22px" href="' + WA + '" target="_blank" rel="noopener">واتساب 01212528029</a>' +
        '<a class="btn" style="background:rgba(255,255,255,.14);color:#fff;border:1px solid rgba(255,255,255,.5);height:46px;padding:0 22px" href="' + FB + '" target="_blank" rel="noopener">كلمنا على فيسبوك</a>' +
        '</div>' +
        '<div style="font-size:12px;opacity:.85;margin-top:10px">رد في نفس اليوم بإذن الله</div>' +
      '</div></div>';
    UI.$('view').innerHTML = html;
  }

  /* ---------------- التقارير ---------------- */
  function renderReports() {
    if (!Auth.can('reports')) {
      UI.$('view').innerHTML = '<div class="card"><div class="empty"><div class="big">🔒</div>التقارير للمالك بس.</div></div>';
      return;
    }
    var rows = payrollRows();
    var t = totalsOf(rows);
    var d = data(), s = settings();
    var workDays = Calc.workingDates(S.month, s).filter(function (k) { return k <= today || S.month < Calc.monthOf(today); }).length || 1;
    var attendanceRate = Math.round((t.presentDays / (rows.length * workDays || 1)) * 100);
    var maxNet = Math.max.apply(null, rows.map(function (r) { return r.net; }).concat([1]));

    var html = '<div class="page-h"><div><h2>التقارير</h2><p>' + UI.monthLabel(S.month) + '</p></div>' +
      '<div class="spacer">' +
        '<button class="btn btn-outline btn-sm" id="repAtt">تقرير الحضور</button>' +
        '<button class="btn btn-outline btn-sm" id="repCost">تقرير التكلفة</button>' +
      '</div></div>';

    html += '<div class="stat-grid">' +
      '<div class="stat"><div class="ic">₤</div><b>' + money(t.gross) + '</b><span>تكلفة الموظفين · ' + cur() + '</span></div>' +
      '<div class="stat ok"><div class="ic">%</div><b>' + attendanceRate + '%</b><span>نسبة الحضور</span></div>' +
      '<div class="stat warn"><div class="ic">⏱</div><b>' + t.lateMinutes + '</b><span>دقيقة تأخير</span></div>' +
      '<div class="stat danger"><div class="ic">×</div><b>' + t.absentDays + '</b><span>يوم غياب</span></div>' +
    '</div>';

    html += '<div class="card"><div class="card-h"><h3>صافي المرتب لكل موظف</h3><div class="sub">' + UI.monthLabel(S.month) + ' · بالجنيه</div></div>' +
      '<div class="card-b"><div class="bars">' + rows.map(function (r) {
        var h = Math.max(6, Math.round((r.net / maxNet) * 100));
        return '<div class="b" title="' + UI.esc(r.name) + ' · ' + moneyC(r.net) + '">' +
          '<em>' + (Math.round(r.net / 100) / 10) + 'k</em><i style="height:' + h + '%"></i><span>' + UI.esc(r.name.split(' ')[0]) + '</span></div>';
      }).join('') + '</div></div></div>';

    html += '<div class="card"><div class="card-h"><h3>تقرير الحضور والانصراف</h3>' +
      '<div class="sub">إجمالي أيام العمل لكل الموظفين: ' + t.workingDays + '</div></div>' +
      '<div class="card-b tight"><div class="table-wrap"><table class="tbl">' +
      '<thead><tr><th>الموظف</th><th>أيام العمل</th><th>حضور</th><th>غياب</th><th>إجازات</th><th>تأخير</th><th>انصراف مبكر</th><th>إضافي</th><th>ساعات العمل</th></tr></thead><tbody>' +
      rows.map(function (r) {
        return '<tr><td><b>' + UI.esc(r.name) + '</b></td><td class="num">' + r.workingDays + '</td><td class="num">' + r.presentDays +
          '</td><td class="num">' + (r.absentDays || '—') + '</td><td class="num">' + ((r.paidLeaveDays + r.sickDays) || '—') +
          '</td><td class="num">' + (r.lateMinutes ? r.lateMinutes + ' د' : '—') + '</td><td class="num">' + (r.earlyMinutes ? r.earlyMinutes + ' د' : '—') +
          '</td><td class="num">' + (r.overtimeMinutes ? r.overtimeMinutes + ' د' : '—') + '</td><td class="num">' + r.workedHours + '</td></tr>';
      }).join('') + '</tbody></table></div></div></div>';

    html += '<div class="card"><div class="card-h"><h3>تكلفة الموظفين</h3><div class="sub">الأساسي + البدلات + الإضافي + المكافآت</div></div>' +
      '<div class="card-b tight"><div class="table-wrap"><table class="tbl">' +
      '<thead><tr><th>الموظف</th><th>الأساسي</th><th>بدلات</th><th>إضافي</th><th>مكافآت</th><th>التكلفة</th><th>% من الإجمالي</th></tr></thead><tbody>' +
      rows.map(function (r) {
        var pct = t.gross ? Math.round((r.gross / t.gross) * 100) : 0;
        return '<tr><td><b>' + UI.esc(r.name) + '</b></td><td class="money">' + money(r.base) + '</td><td class="money">' + money(r.allowances) +
          '</td><td class="money">' + money(r.overtimePay) + '</td><td class="money">' + money(r.bonus) +
          '</td><td class="money"><b>' + money(r.gross) + '</b></td>' +
          '<td style="min-width:110px"><div class="bar"><i style="width:' + pct + '%"></i></div><span style="font-size:11.5px;color:var(--muted)">' + pct + '%</span></td></tr>';
      }).join('') +
      '</tbody><tfoot><tr><td>الإجمالي</td><td class="money">' + money(t.base) + '</td><td class="money">' + money(t.allowances) +
      '</td><td class="money">' + money(t.overtimePay) + '</td><td class="money">' + money(t.bonus) + '</td><td class="money">' + money(t.gross) +
      '</td><td>100%</td></tr></tfoot></table></div></div></div>';

    var byDept = Calc.costBy(rows, 'department');
    var byLoc = Calc.costBy(rows, 'location');
    function costTable(title, list, sub) {
      return '<div class="card"><div class="card-h"><h3>' + title + '</h3><div class="sub">' + sub + '</div></div>' +
        '<div class="card-b tight"><div class="table-wrap"><table class="tbl">' +
        '<thead><tr><th>' + title.replace('تكلفة ', '') + '</th><th>موظفين</th><th>أيام حضور</th><th>التكلفة</th><th>النسبة</th></tr></thead><tbody>' +
        (list.length ? list.map(function (x) {
          var pct = t.gross ? Math.round((x.gross / t.gross) * 100) : 0;
          return '<tr><td><b>' + UI.esc(x.name) + '</b></td><td class="num">' + x.employees + '</td><td class="num">' + x.days +
            '</td><td class="money">' + money(x.gross) + '</td>' +
            '<td style="min-width:100px"><div class="bar"><i style="width:' + pct + '%"></i></div><span style="font-size:11.5px;color:var(--muted)">' + pct + '%</span></td></tr>';
        }).join('') : '<tr><td colspan="5"><div class="empty">مفيش بيانات</div></td></tr>') +
        '</tbody></table></div></div></div>';
    }
    html += costTable('تكلفة الإدارات', byDept, 'الراتب والبدلات والإضافي موزّعة على الإدارات');
    html += costTable('تكلفة المواقع', byLoc, 'الموظف اللي بيتنقل بيتوزّع يوم بيوم على كل موقع');

    UI.$('view').innerHTML = html;
    UI.$('repAtt').onclick = exportAttendance;
    UI.$('repCost').onclick = function () {
      var out = [['الموظف', 'الأساسي', 'بدلات', 'إضافي', 'مكافآت', 'إجمالي التكلفة', '% من الإجمالي']];
      rows.forEach(function (r) {
        out.push([r.name, r.base, r.allowances, r.overtimePay, r.bonus, r.gross, t.gross ? Math.round((r.gross / t.gross) * 100) + '%' : '0%']);
      });
      out.push(['الإجمالي', t.base, t.allowances, t.overtimePay, t.bonus, t.gross, '100%']);
      UI.download('تكلفة-الموظفين-' + S.month + '.csv', UI.csv(out), 'text/csv;charset=utf-8');
    };
  }

  /* ---------------- الإعدادات ---------------- */
  function renderSettings() {
    if (!Auth.can('settings')) {
      UI.$('view').innerHTML = '<div class="card"><div class="empty"><div class="big">🔒</div>الإعدادات للمالك بس.</div></div>';
      return;
    }
    var s = settings();
    var html = '<div class="page-h"><div><h2>الإعدادات</h2><p>بيانات الشركة وقواعد الحساب</p></div></div>';

    html += '<div class="card"><div class="card-h"><h3>بيانات الشركة</h3></div><div class="card-b">' +
      '<div style="display:flex;gap:12px;align-items:center;margin-bottom:12px">' +
        '<div class="brand-mark" id="logoPrev" style="width:56px;height:56px;border-radius:15px">' + (s.logo ? '<img src="' + s.logo + '">' : 'ح') + '</div>' +
        '<button class="btn btn-outline btn-sm" id="pickLogo">لوجو الشركة (اختياري)</button></div>' +
      '<div class="grid2">' +
        '<div class="field"><label>اسم الشركة</label><input id="sName" value="' + UI.esc(s.name) + '"></div>' +
        '<div class="field"><label>التليفون</label><input id="sPhone" value="' + UI.esc(s.phone || '') + '"></div>' +
      '</div>' +
      '<div class="grid2">' +
        '<div class="field"><label>العنوان</label><input id="sAddress" value="' + UI.esc(s.address || '') + '"></div>' +
        '<div class="field"><label>العملة</label><input id="sCurrency" value="' + UI.esc(s.currency || 'ج.م') + '"></div>' +
      '</div>' +
      '<div class="field"><label>ملاحظة تظهر أسفل الكشوف</label><input id="sNote" value="' + UI.esc(s.note || '') + '"></div>' +
    '</div></div>';

    html += '<div class="card"><div class="card-h"><h3>قواعد الحضور والحساب</h3><div class="sub">بتنطبق على كل الموظفين، وأي موظف يقدر يعدل شيفته لوحده</div></div><div class="card-b">' +
      '<div class="grid3">' +
        '<div class="field"><label>بداية العمل</label><input type="time" id="sStart" value="' + UI.esc(s.workStart) + '"></div>' +
        '<div class="field"><label>نهاية العمل</label><input type="time" id="sEnd" value="' + UI.esc(s.workEnd) + '"></div>' +
        '<div class="field"><label>ساعات اليوم</label><input type="number" min="1" max="24" step="0.5" id="sHours" value="' + UI.esc(s.dailyHours) + '"></div>' +
      '</div>' +
      '<div class="grid3">' +
        '<div class="field"><label>سماح التأخير (دقيقة)</label><input type="number" min="0" id="sGrace" value="' + UI.esc(s.graceMinutes) + '"></div>' +
        '<div class="field"><label>أساس الشهر (يوم)</label><input type="number" min="28" max="31" id="sBase" value="' + UI.esc(s.monthBase) + '"></div>' +
        '<div class="field"><label>معامل الإضافي</label><input type="number" min="1" max="3" step="0.25" id="sOt" value="' + UI.esc(s.overtimeFactor) + '"></div>' +
      '</div>' +
      '<div class="field"><label>أيام الراحة الأسبوعية</label><div id="weekBox" style="display:flex;gap:8px;flex-wrap:wrap">' +
        Calc.DAY_NAMES.map(function (n, i) {
          var on = (s.weekend || []).indexOf(i) !== -1;
          return '<label style="display:flex;align-items:center;gap:6px;background:' + (on ? 'var(--brand-soft)' : '#fff') + ';border:1px solid var(--line2);border-radius:10px;padding:7px 11px;font-size:13px;font-weight:700;color:' + (on ? 'var(--brand)' : 'var(--ink2)') + '">' +
            '<input type="checkbox" data-wd="' + i + '" ' + (on ? 'checked' : '') + '>' + n + '</label>';
        }).join('') + '</div></div>' +
      '<div class="field"><label>أعياد وعطلات رسمية</label><textarea id="sHolidays" placeholder="2027-01-07">' + UI.esc((s.holidays || []).join('\n')) + '</textarea>' +
        '<div class="hint">تاريخ في كل سطر بصيغة 2027-01-07 — الأيام دي مش بتتحسب غياب</div></div>' +
      '<button class="btn btn-primary btn-block" id="saveSet">حفظ الإعدادات</button>' +
    '</div></div>';

    html += '<div class="card"><div class="card-h"><h3>المستخدمين</h3><div class="spacer"><button class="btn btn-sm btn-outline" id="addUser">+ مستخدم</button></div></div>' +
      '<div class="card-b tight"><div class="table-wrap"><table class="tbl"><thead><tr><th>الاسم</th><th>اسم الدخول</th><th>الصلاحية</th><th></th></tr></thead><tbody>' +
      DB.users().map(function (u) {
        return '<tr><td><b>' + UI.esc(u.name) + '</b></td><td>' + UI.esc(u.username) + '</td><td>' + ((Auth.ROLES[u.role] || {}).label || u.role) + '</td>' +
          '<td style="text-align:end">' + (u.id === session.userId ? '<span class="badge badge-muted">إنت</span>' :
            '<button class="btn btn-xs btn-ghost" data-del-user="' + u.id + '">مسح</button>') + '</td></tr>';
      }).join('') + '</tbody></table></div></div></div>';

    html += '<div class="card"><div class="card-h"><h3>نسخة احتياطية</h3><div class="sub">البيانات محفوظة على الجهاز ده</div></div><div class="card-b">' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
        '<button class="btn btn-outline" id="expAll">تنزيل نسخة (JSON)</button>' +
        '<button class="btn btn-outline" id="impAll">استيراد نسخة</button>' +
        '<button class="btn btn-danger" id="resetAll">مسح كل البيانات</button>' +
      '</div><div class="hint" style="margin-top:8px">النسخة بتنقل كل حاجة لجهاز تاني — الموظفين والحضور والمرتبات.</div>' +
    '</div></div>';

    UI.$('view').innerHTML = html;

    var logoData = s.logo;
    UI.$('pickLogo').onclick = function () {
      var inp = document.createElement('input');
      inp.type = 'file'; inp.accept = 'image/*';
      inp.onchange = function () {
        var f = inp.files[0]; if (!f) return;
        var r = new FileReader();
        r.onload = function (ev) {
          var img = new Image();
          img.onload = function () {
            var max = 240, sc = Math.min(1, max / Math.max(img.width, img.height));
            var c = document.createElement('canvas');
            c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
            c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
            logoData = c.toDataURL('image/jpeg', 0.82);
            UI.$('logoPrev').innerHTML = '<img src="' + logoData + '">';
          };
          img.src = ev.target.result;
        };
        r.readAsDataURL(f);
      };
      inp.click();
    };

    UI.$('saveSet').onclick = function () {
      var weekend = [];
      UI.$('weekBox').querySelectorAll('input[data-wd]').forEach(function (c) { if (c.checked) weekend.push(Number(c.getAttribute('data-wd'))); });
      var holidays = UI.$('sHolidays').value.split('\n').map(function (x) { return x.trim(); })
        .filter(function (x) { return /^\d{4}-\d{2}-\d{2}$/.test(x); });
      DB.saveSettings({
        name: UI.$('sName').value.trim() || 'شركتي',
        phone: UI.$('sPhone').value.trim(),
        address: UI.$('sAddress').value.trim(),
        currency: UI.$('sCurrency').value.trim() || 'ج.م',
        note: UI.$('sNote').value.trim(),
        logo: logoData || null,
        workStart: UI.$('sStart').value || '09:00',
        workEnd: UI.$('sEnd').value || '17:00',
        dailyHours: Number(UI.$('sHours').value) || 8,
        graceMinutes: Number(UI.$('sGrace').value) || 0,
        monthBase: Number(UI.$('sBase').value) || 30,
        overtimeFactor: Number(UI.$('sOt').value) || 1,
        weekend: weekend,
        holidays: holidays
      });
      UI.toast('تم حفظ الإعدادات');
      paintChrome();
      renderSettings();
    };

    UI.$('addUser').onclick = addUserModal;
    UI.$('view').querySelectorAll('[data-del-user]').forEach(function (b) {
      b.onclick = function () {
        if (!confirm('مسح المستخدم؟')) return;
        DB.removeUser(b.getAttribute('data-del-user'));
        UI.toast('تم المسح'); renderSettings();
      };
    });
    UI.$('expAll').onclick = function () { UI.download('نسخة-الحضور-' + today + '.json', DB.exportJSON(), 'application/json'); };
    UI.$('impAll').onclick = function () {
      var inp = document.createElement('input');
      inp.type = 'file'; inp.accept = '.json,application/json';
      inp.onchange = function () {
        var f = inp.files[0]; if (!f) return;
        var r = new FileReader();
        r.onload = function (ev) {
          try { DB.importJSON(ev.target.result); UI.toast('تم استيراد النسخة'); paintChrome(); renderSettings(); }
          catch (e) { UI.toast('الملف مش نسخة صحيحة'); }
        };
        r.readAsText(f);
      };
      inp.click();
    };
    UI.$('resetAll').onclick = function () {
      if (!confirm('هيتشال كل حاجة: الموظفين والحضور والمرتبات. متأكد؟')) return;
      DB.reset(true);
      location.replace('login.html' + location.search);
    };
  }

  function addUserModal() {
    var m = UI.modal(
      '<div class="modal-h"><h3>مستخدم جديد</h3><button class="x" data-close>×</button></div>' +
      '<div class="modal-b2">' +
        '<div class="field"><label>الاسم</label><input id="uName"></div>' +
        '<div class="field"><label>اسم الدخول</label><input id="uUser" autocapitalize="none"></div>' +
        '<div class="field"><label>الباسورد</label><input id="uPass" type="password" autocomplete="new-password"></div>' +
        '<div class="field"><label>الصلاحية</label><select id="uRole">' +
          '<option value="supervisor">مشرف — حضور وإجازات</option><option value="owner">مالك — كل حاجة</option></select></div>' +
        '<button class="btn btn-primary btn-block" id="uSave">حفظ</button>' +
      '</div>', {
        onOpen: function (el) {
          el.querySelector('#uSave').onclick = function () {
            var name = el.querySelector('#uName').value.trim();
            var user = el.querySelector('#uUser').value.trim().toLowerCase();
            var pass = el.querySelector('#uPass').value;
            if (!name || !user || pass.length < 6) { UI.toast('اكمل البيانات (الباسورد ٦ حروف على الأقل)'); return; }
            if (DB.userByName(user)) { UI.toast('اسم الدخول مستخدم'); return; }
            Auth.createUser({ name: name, username: user, password: pass, role: el.querySelector('#uRole').value })
              .then(function () { m.close(); UI.toast('تم إضافة المستخدم'); renderSettings(); });
          };
        }
      });
  }

  /* ---------------- PWA ---------------- */
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    });
  }

  /* ---------------- بدء التشغيل ---------------- */
  go();
})();
