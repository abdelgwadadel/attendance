/* tests/calc.test.js — اختبارات حسابية للمنطق (node tests/calc.test.js) */
const Calc = require('./calc.js');
const assert = require('assert');

let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('  ok  ' + name); }
  catch (e) { fail++; console.log('  FAIL ' + name + ' → ' + e.message); }
}
function eq(a, b, msg) { assert.strictEqual(a, b, (msg || '') + ' expected ' + b + ' got ' + a); }
function close(a, b, msg) { assert.ok(Math.abs(a - b) < 0.005, (msg || '') + ' expected ' + b + ' got ' + a); }

const settings = { workStart: '09:00', workEnd: '17:00', dailyHours: 8, graceMinutes: 10, weekend: [5], monthBase: 30 };

console.log('\n— دقايق اليوم —');
t('حضور في الميعاد', () => {
  const m = Calc.dayMinutes({ in: '09:00', out: '17:00' }, {}, settings);
  eq(m.late, 0); eq(m.early, 0); eq(m.ot, 0); eq(m.worked, 480); eq(m.open, false);
});
t('تأخير 25 دقيقة', () => {
  const m = Calc.dayMinutes({ in: '09:25', out: '17:00' }, {}, settings);
  eq(m.late, 25); eq(m.early, 0);
});
t('انصراف مبكر 30 دقيقة', () => {
  const m = Calc.dayMinutes({ in: '09:00', out: '16:30' }, {}, settings);
  eq(m.early, 30); eq(m.ot, 0);
});
t('إضافي ساعة', () => {
  const m = Calc.dayMinutes({ in: '09:00', out: '18:00' }, {}, settings);
  eq(m.ot, 60); eq(m.worked, 540);
});
t('شفت ليلي 22:00 → 06:00', () => {
  const m = Calc.dayMinutes({ in: '22:00', out: '06:00' }, { start: '22:00', end: '06:00' }, settings);
  eq(m.early, 0); eq(m.ot, 0); eq(m.worked, 480);
});
t('لسه ما انصرفش', () => {
  const m = Calc.dayMinutes({ in: '09:05', out: '' }, {}, settings);
  eq(m.open, true); eq(m.late, 5); eq(m.ot, 0);
});
t('حضور قبل الميعاد مش إضافي', () => {
  const m = Calc.dayMinutes({ in: '08:30', out: '17:00' }, {}, settings);
  eq(m.late, 0); eq(m.ot, 0);
});

console.log('\n— أيام الشهر —');
t('يناير 2027 = 26 يوم عمل (الجمعة راحة)', () => {
  eq(Calc.workingDates('2027-01', settings).length, 26);
  eq(Calc.daysInMonth('2027-01'), 31);
});
t('فبراير 2028 كبيسة', () => { eq(Calc.daysInMonth('2028-02'), 29); });
t('عطلة رسمية بتتشال', () => {
  const s = Object.assign({}, settings, { holidays: ['2027-01-07'] });
  eq(Calc.workingDates('2027-01', s).length, 25);
});

console.log('\n— المرتب —');
const emp = { id: 'e1', name: 'أحمد', base: 6000, allowances: [{ name: 'مواصلات', amount: 300 }], start: '09:00', end: '17:00', dailyHours: 8, annualLeave: 21 };

function nextMonth(month) {
  const [y, m] = month.split('-').map(Number);
  return (m === 12 ? (y + 1) + '-01' : y + '-' + String(m + 1).padStart(2, '0'));
}
function fullMonth(month, settings, extra) {
  const att = Calc.workingDates(month, settings).map((d, i) => ({ id: 'a' + i, empId: 'e1', date: d, in: '09:00', out: '17:00' }));
  // «النهاردة» أول الشهر اللي بعد المطلوب، عشان الشهر يتحاسب كامل
  return Object.assign({ attendance: att, leaves: [], advances: [], adjustments: [], today: nextMonth(month) + '-01' }, extra || {});
}
t('شهر كامل من غير خصم', () => {
  const p = Calc.payroll(emp, '2026-12', fullMonth('2026-12', settings), settings);
  eq(p.workingDays, 27); eq(p.presentDays, 27); eq(p.absentDays, 0);
  eq(p.gross, 6300); eq(p.totalDeductions, 0); eq(p.net, 6300);
});
t('يومين غياب = خصم 400', () => {
  const data = fullMonth('2026-12', settings);
  const drop = data.attendance.splice(0, 2);
  const p = Calc.payroll(emp, '2026-12', data, settings);
  eq(p.absentDays, 2); eq(p.absenceDeduction, 400); eq(p.net, 5900);
  eq(drop.length, 2);
});
t('تأخير 25 دقيقة بسماح 10 = خصم 15 دقيقة', () => {
  const data = fullMonth('2026-12', settings);
  data.attendance[0].in = '09:25';
  const p = Calc.payroll(emp, '2026-12', data, settings);
  eq(p.lateMinutes, 25); eq(p.lateChargedMinutes, 15);
  const ded = Math.round(15 * (200 / 480));
  eq(p.lateDeduction, ded, 'خصم التأخير');
  eq(p.net, 6300 - ded, 'الصافي');
});
t('تأخير أقل من السماح = صفر خصم', () => {
  const data = fullMonth('2026-12', settings);
  data.attendance[0].in = '09:08';
  const p = Calc.payroll(emp, '2026-12', data, settings);
  eq(p.lateMinutes, 8); eq(p.lateChargedMinutes, 0); eq(p.lateDeduction, 0);
});
t('انصراف مبكر 60 دقيقة', () => {
  const data = fullMonth('2026-12', settings);
  data.attendance[3].out = '16:00';
  const p = Calc.payroll(emp, '2026-12', data, settings);
  eq(p.earlyMinutes, 60);
  eq(p.earlyDeduction, Math.round(60 * (200 / 480)));
});
t('إضافي 2 ساعة في يوم', () => {
  const data = fullMonth('2026-12', settings);
  data.attendance[5].out = '19:00';
  const p = Calc.payroll(emp, '2026-12', data, settings);
  eq(p.overtimeMinutes, 120);
  const ot = Math.round(120 * (200 / 480));
  eq(p.overtimePay, ot);
  eq(p.net, 6300 + ot);
});
t('إجازة سنوية يومين = مفيش خصم', () => {
  const data = fullMonth('2026-12', settings);
  const two = data.attendance.splice(0, 2).map(x => x.date);
  data.leaves = [{ id: 'l1', empId: 'e1', type: 'annual', from: two[0], to: two[1] }];
  const p = Calc.payroll(emp, '2026-12', data, settings);
  eq(p.paidLeaveDays, 2); eq(p.absentDays, 0); eq(p.net, 6300);
});
t('إجازة بدون أجر يوم = خصم يوم', () => {
  const data = fullMonth('2026-12', settings);
  const one = data.attendance.splice(0, 1)[0].date;
  data.leaves = [{ id: 'l1', empId: 'e1', type: 'unpaid', from: one, to: one }];
  const p = Calc.payroll(emp, '2026-12', data, settings);
  eq(p.unpaidLeaveDays, 1); eq(p.unpaidDeduction, 200); eq(p.net, 6100);
});
t('سلفة 3000 على 3 شهور', () => {
  const data = fullMonth('2026-12', settings, { advances: [{ id: 'v1', empId: 'e1', amount: 3000, installments: 3, startMonth: '2026-11' }] });
  const nov = Calc.payroll(emp, '2026-11', data, settings);
  const dec = Calc.payroll(emp, '2026-12', data, settings);
  const jan = Calc.payroll(emp, '2027-01', data, settings);
  const feb = Calc.payroll(emp, '2027-02', data, settings);
  eq(nov.advance, 1000); eq(dec.advance, 1000); eq(jan.advance, 1000); eq(feb.advance, 0);
  close(dec.net, 6300 - 1000);
});
t('سلفة مش قابلة للقسمة: مجموع الأقساط = المبلغ', () => {
  const data = fullMonth('2026-12', settings, { advances: [{ id: 'v2', empId: 'e1', amount: 1000, installments: 3, startMonth: '2026-12' }] });
  const a = Calc.payroll(emp, '2026-12', data, settings).advance;
  const b = Calc.payroll(emp, '2027-01', data, settings).advance;
  const c = Calc.payroll('2027-02', data, settings) && Calc.payroll(emp, '2027-02', data, settings).advance;
  close(a + b + c, 1000, 'مجموع الأقساط');
});
t('خصم يدوي ومكافأة', () => {
  const data = fullMonth('2026-12', settings, { adjustments: [
    { id: 'd1', empId: 'e1', month: '2026-12', type: 'deduction', amount: 150, reason: 'تلف بضاعة' },
    { id: 'b1', empId: 'e1', month: '2026-12', type: 'bonus', amount: 250, reason: 'تقييم' }
  ] });
  const p = Calc.payroll(emp, '2026-12', data, settings);
  eq(p.manualDeduction, 150); eq(p.bonus, 250); eq(p.gross, 6550); eq(p.net, 6400);
});
t('الشهر الحالي: النهاردة مش غياب', () => {
  const month = '2027-01';
  const data = { attendance: [], leaves: [], advances: [], adjustments: [], today: '2027-01-15' };
  const p = Calc.payroll(emp, month, data, settings);
  // 1..14 يناير ناقص الجمع = 12 يوم عمل متحاسب عليهم
  eq(p.absentDays, 12);
  eq(p.days.filter(d => d.status === 'future').length, 14);
});
t('الشهر اللي جاي: مفيش غياب', () => {
  const p = Calc.payroll(emp, '2027-03', { attendance: [], leaves: [], advances: [], adjustments: [], today: '2027-01-15' }, settings);
  eq(p.absentDays, 0);
});
t('رصيد الإجازات', () => {
  const data = { leaves: [{ id: 'l', empId: 'e1', type: 'annual', from: '2026-12-07', to: '2026-12-09' }] };
  const b = Calc.leaveBalance(emp, 2026, data, settings);
  eq(b.entitlement, 21); eq(b.used, 3); eq(b.remaining, 18);
});
t('كل الموظفين مع بعض', () => {
  const e2 = { id: 'e2', name: 'سارة', base: 4500, allowances: 0 };
  const data = fullMonth('2026-12', settings);
  data.attendance = data.attendance.filter(a => a.empId === 'e1');
  const rows = Calc.payrollAll([emp, e2], '2026-12', data, settings);
  eq(rows.length, 2);
  eq(rows[1].net, 4500 - 27 * 150);
});

console.log('\n' + (fail ? '❌ ' : '✅ ') + pass + ' نجح · ' + fail + ' فشل\n');
process.exit(fail ? 1 : 0);
