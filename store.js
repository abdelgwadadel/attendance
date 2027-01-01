/* store.js — طبقة البيانات (localStorage) لكل عميل على حدة */
(function (global) {
  var TENANT = (function () {
    try {
      var t = new URLSearchParams(location.search).get('t') || '';
      return /^[a-z0-9][a-z0-9-]{4,40}$/.test(t) ? t : '';
    } catch (e) { return ''; }
  })();
  var KEY = 'hr_v1' + (TENANT ? '_' + TENANT : '');

  function uid(p) { return (p || 'x') + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function blank() {
    return {
      v: 1,
      settings: {
        name: 'شركتي', phone: '', address: '',
        currency: 'ج.م',
        workStart: '09:00', workEnd: '17:00', dailyHours: 8, graceMinutes: 10,
        weekend: [5], monthBase: 30, overtimeFactor: 1, holidays: [],
        logo: null, note: 'كشف المرتب بيتم من الحسابات المسجلة في النظام.',
        demo: false, installedAt: Date.now()
      },
      employees: [], attendance: [], leaves: [], advances: [], adjustments: [], payments: [],
      users: [],
      meta: { lastBackupAt: null }
    };
  }

  function read() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return blank();
      var db = JSON.parse(raw);
      if (!db || db.v !== 1) return blank();
      db.employees = db.employees || [];
      db.attendance = db.attendance || [];
      db.leaves = db.leaves || [];
      db.advances = db.advances || [];
      db.adjustments = db.adjustments || [];
      db.payments = db.payments || [];
      db.users = db.users || [];
      db.settings = db.settings || blank().settings;
      db.settings.weekend = (db.settings.weekend && db.settings.weekend.length) ? db.settings.weekend : [5];
      db.settings.holidays = db.settings.holidays || [];
      return db;
    } catch (e) { return blank(); }
  }

  var listeners = [];
  function emit(db) { listeners.forEach(function (fn) { try { fn(db); } catch (e) { console.error(e); } }); }
  function write(db) { localStorage.setItem(KEY, JSON.stringify(db)); emit(db); }

  global.addEventListener('storage', function (e) { if (e.key === KEY) emit(read()); });

  var DB = {
    KEY: KEY,
    TENANT: TENANT,
    uid: uid,
    get: read,
    save: write,
    update: function (fn) { var db = read(); var out = fn(db); write(db); return out; },
    reset: function (hard) { if (hard) localStorage.removeItem(KEY); emit(read()); },
    on: function (fn) { listeners.push(fn); },
    installed: function () { return read().users.length > 0; },
    replace: function (db) { write(db); },

    /* ---------- الإعدادات ---------- */
    settings: function () { return read().settings; },
    saveSettings: function (patch) {
      return DB.update(function (db) { Object.keys(patch).forEach(function (k) { db.settings[k] = patch[k]; }); });
    },

    /* ---------- المستخدمين ---------- */
    users: function () { return read().users; },
    userByName: function (u) {
      var list = read().users;
      for (var i = 0; i < list.length; i++) if (String(list[i].username).toLowerCase() === String(u).toLowerCase()) return list[i];
      return null;
    },
    userById: function (id) {
      var list = read().users;
      for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
      return null;
    },
    addUser: function (u) { return DB.update(function (db) { db.users.push(u); return u; }); },
    updateUser: function (id, patch) {
      return DB.update(function (db) {
        db.users.forEach(function (x) { if (x.id === id) Object.keys(patch).forEach(function (k) { x[k] = patch[k]; }); });
      });
    },
    removeUser: function (id) {
      return DB.update(function (db) { db.users = db.users.filter(function (x) { return x.id !== id; }); });
    },

    /* ---------- الموظفين ---------- */
    employees: function () { return read().employees.slice(); },
    employee: function (id) {
      var list = read().employees;
      for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
      return null;
    },
    saveEmployee: function (emp) {
      return DB.update(function (db) {
        var i = -1;
        db.employees.forEach(function (x, idx) { if (x.id === emp.id) i = idx; });
        if (i >= 0) {
          Object.keys(emp).forEach(function (k) { db.employees[i][k] = emp[k]; });
        } else {
          emp.id = emp.id || uid('e');
          emp.createdAt = Date.now();
          db.employees.push(emp);
        }
        return emp;
      });
    },
    removeEmployee: function (id) {
      return DB.update(function (db) {
        db.employees = db.employees.filter(function (x) { return x.id !== id; });
        db.attendance = db.attendance.filter(function (x) { return x.empId !== id; });
        db.leaves = db.leaves.filter(function (x) { return x.empId !== id; });
        db.advances = db.advances.filter(function (x) { return x.empId !== id; });
        db.adjustments = db.adjustments.filter(function (x) { return x.empId !== id; });
        db.payments = db.payments.filter(function (x) { return x.empId !== id; });
      });
    },

    /* ---------- الحضور ---------- */
    attendance: function () { return read().attendance.slice(); },
    dayRecord: function (empId, date) {
      var list = read().attendance;
      for (var i = 0; i < list.length; i++) if (list[i].empId === empId && list[i].date === date) return list[i];
      return null;
    },
    setAttendance: function (rec) {
      return DB.update(function (db) {
        var i = -1;
        db.attendance.forEach(function (x, idx) { if (x.empId === rec.empId && x.date === rec.date) i = idx; });
        if (i >= 0) {
          Object.keys(rec).forEach(function (k) { db.attendance[i][k] = rec[k]; });
          return db.attendance[i];
        }
        rec.id = rec.id || uid('a');
        rec.createdAt = Date.now();
        db.attendance.push(rec);
        return rec;
      });
    },
    removeAttendance: function (id) {
      return DB.update(function (db) { db.attendance = db.attendance.filter(function (x) { return x.id !== id; }); });
    },
    attendanceOf: function (empId, month) {
      return read().attendance.filter(function (x) { return x.empId === empId && String(x.date).slice(0, 7) === month; });
    },

    /* ---------- الإجازات ---------- */
    leaves: function () { return read().leaves.slice(); },
    saveLeave: function (l) {
      return DB.update(function (db) {
        var i = -1;
        db.leaves.forEach(function (x, idx) { if (x.id === l.id) i = idx; });
        if (i >= 0) Object.keys(l).forEach(function (k) { db.leaves[i][k] = l[k]; });
        else { l.id = l.id || uid('l'); l.createdAt = Date.now(); db.leaves.push(l); }
        return l;
      });
    },
    removeLeave: function (id) {
      return DB.update(function (db) { db.leaves = db.leaves.filter(function (x) { return x.id !== id; }); });
    },

    /* ---------- السلف ---------- */
    advances: function () { return read().advances.slice(); },
    saveAdvance: function (a) {
      return DB.update(function (db) {
        var i = -1;
        db.advances.forEach(function (x, idx) { if (x.id === a.id) i = idx; });
        if (i >= 0) Object.keys(a).forEach(function (k) { db.advances[i][k] = a[k]; });
        else { a.id = a.id || uid('v'); a.createdAt = Date.now(); db.advances.push(a); }
        return a;
      });
    },
    removeAdvance: function (id) {
      return DB.update(function (db) { db.advances = db.advances.filter(function (x) { return x.id !== id; }); });
    },

    /* ---------- الخصومات والمكافآت ---------- */
    adjustments: function () { return read().adjustments.slice(); },
    saveAdjustment: function (a) {
      return DB.update(function (db) {
        var i = -1;
        db.adjustments.forEach(function (x, idx) { if (x.id === a.id) i = idx; });
        if (i >= 0) Object.keys(a).forEach(function (k) { db.adjustments[i][k] = a[k]; });
        else { a.id = a.id || uid('j'); a.createdAt = Date.now(); db.adjustments.push(a); }
        return a;
      });
    },
    removeAdjustment: function (id) {
      return DB.update(function (db) { db.adjustments = db.adjustments.filter(function (x) { return x.id !== id; }); });
    },

    /* ---------- دفع المرتبات ---------- */
    payments: function () { return read().payments.slice(); },
    paymentOf: function (empId, month) {
      var list = read().payments;
      for (var i = 0; i < list.length; i++) if (list[i].empId === empId && list[i].month === month) return list[i];
      return null;
    },
    markPaid: function (empId, month, amount) {
      return DB.update(function (db) {
        var found = null;
        db.payments.forEach(function (x) { if (x.empId === empId && x.month === month) found = x; });
        if (found) { found.amount = amount; found.paidAt = Date.now(); return found; }
        var p = { id: uid('p'), empId: empId, month: month, amount: amount, paidAt: Date.now() };
        db.payments.push(p);
        return p;
      });
    },
    unmarkPaid: function (empId, month) {
      return DB.update(function (db) {
        db.payments = db.payments.filter(function (x) { return !(x.empId === empId && x.month === month); });
      });
    },

    /* ---------- نسخة احتياطية ---------- */
    exportJSON: function () { return JSON.stringify(read(), null, 2); },
    importJSON: function (text) {
      var db = JSON.parse(text);
      if (!db || !db.settings || !Array.isArray(db.employees)) throw new Error('الملف مش نسخة صحيحة');
      db.v = 1;
      write(db);
      return db;
    }
  };

  global.DB = DB;

/* ---------- نسخة التجربة: ٣ أيام من أول فتح، وبيانات جديدة كل يوم ---------- */
(function trial() {
  if (TENANT !== 'trial') return;
  var DAY = 86400000, LIMIT = 3;
  var start = Number(localStorage.getItem('hr_trial_start') || 0);
  if (!start) { start = Date.now(); localStorage.setItem('hr_trial_start', start); }
  var elapsed = Math.floor((Date.now() - start) / DAY);
  var left = LIMIT - elapsed;
  global.TRIAL = { mode: true, daysLeft: Math.max(0, left), expired: left <= 0, start: start };

  if (left <= 0) { location.replace('ended.html'); return; }

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  var d = new Date();
  var todayK = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  var last = localStorage.getItem('hr_trial_reset') || '';
  var text = 'نسخة تجريبية — فاضل لك ' + left + ' ' + (left === 1 ? 'يوم' : 'أيام') + ' · البيانات بترجع جديدة كل يوم';

  function banner() {
    var existing = document.getElementById('trialBar');
    if (existing) {
      var sp = existing.querySelector('span');
      if (sp) sp.textContent = text;
      return;
    }
    if (!document.body) return;
    var bar = document.createElement('div');
    bar.id = 'trialBar';
    bar.setAttribute('style', 'background:#FCF3E4;color:#8A5A13;border-bottom:1px solid #F0DFC0;display:flex;align-items:center;gap:10px;justify-content:center;padding:7px 12px;font-size:12.5px;font-weight:700;flex-wrap:wrap;text-align:center');
    bar.innerHTML = '<span>' + text + '</span>' +
      '<button id="trialReset" style="background:#fff;border:1px solid #E7CFA4;color:#8A5A13;border-radius:8px;padding:4px 10px;font:inherit;font-weight:700;cursor:pointer">ابدأ من جديد</button>';
    document.body.insertBefore(bar, document.body.firstChild);
    bar.querySelector('#trialReset').onclick = function () {
      if (!confirm('هترجع البيانات التجريبية زي ما كانت من الأول. متأكد؟')) return;
      DB.reset(true);
      if (global.Seed) Seed.install();
      location.reload();
    };
  }

  function after() {
    if (last !== todayK) {
      localStorage.setItem('hr_trial_reset', todayK);
      if (last) {
        DB.reset(true);
        if (global.Seed) Seed.install();
        location.reload();
        return;
      }
    }
    banner();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', after);
  else after();
})();

  global.DB = DB;
})(window);
