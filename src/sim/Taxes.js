// Annual tax return. Paychecks withhold as if each one were a full year's pay
// (Jobs.payday), side income withholds a flat rate (Finance.earnTaxed), so the
// true bill only shows up when you file: every game year (112 days) the year's
// income, withholding and deductible costs become a return due within 28 days.
// File it yourself, pay a prep service, or ask a friend who knows finance —
// the better the help, the more deductions they find. Miss the deadline and
// the tax office files for you, with a penalty on anything owed.
// state.tax = { cur: year record, due: return or null, history: [] }
import { BALANCE, incomeTax } from '../data/balance.js';
import { DAYS_PER_YEAR } from '../core/Clock.js';
import { skillLevel } from './Player.js';
import { relLevel } from './Relationships.js';
import { fmtMoney } from '../core/utils.js';

const TX = BALANCE.tax;
// paychecks withhold on a 26-paycheck year; a game year holds 112 / 14 = 8 of them
export const ANNUALIZE = (BALANCE.jobs.paychecksPerYear * 14) / DAYS_PER_YEAR;

const blank = (year) => ({ year, salary: 0, side: 0, withheld: 0, mortgage: 0, student: 0, tuition: 0 });

export const FILE_METHODS = {
  self: { label: 'File it yourself', icon: '✍️', minutes: 120 },
  pro: { label: 'Tax prep service', icon: '🧾', minutes: 45, fee: 180 },
  friend: { label: 'Ask a friend who knows finance', icon: '🤝', minutes: 90 },
};

/**
 * The return for one year's record. method: 'self' | 'pro' | 'friend' | 'auto'.
 * Help finds itemized deductions (mortgage + student loan interest) and the
 * home-office deduction on side income; on your own you need Finance 3 for
 * that, otherwise you take the standard deduction. All amounts in game-year dollars.
 */
export function computeReturn(rec, method, financeSkill = 0) {
  const A = ANNUALIZE;
  const income = rec.salary + rec.side;
  const expert = method === 'pro' || method === 'friend' || (method === 'self' && financeSkill >= 3);
  const itemized = (rec.mortgage + Math.min(TX.studentCap / A, rec.student)) * A;
  const homeOffice = expert ? rec.side * TX.homeOffice * A : 0;
  const deduction = expert ? Math.max(TX.standard, itemized) + homeOffice : TX.standard;
  const credit = Math.min(TX.tuitionCreditCap, rec.tuition * TX.tuitionCredit);
  const liability = Math.max(0, incomeTax(Math.max(0, income * A - deduction)) / A - credit);
  const balance = Math.round(rec.withheld - liability); // > 0 refund, < 0 owed
  return { year: rec.year, income: Math.round(income), withheld: Math.round(rec.withheld), deduction: Math.round(deduction / A), itemized: expert && itemized > TX.standard, credit: Math.round(credit), liability: Math.round(liability), balance, method };
}

export class Taxes {
  constructor(sim) {
    this.sim = sim;
  }
  get T() {
    const st = this.sim.state;
    const year = Math.floor(this.sim.day / DAYS_PER_YEAR) + 1;
    return (st.tax ||= { cur: blank(year), due: null, history: [] });
  }
  /** Income: kind 'salary' | 'side', gross and the tax already withheld. */
  income(kind, gross, withheld) {
    const c = this.T.cur;
    c[kind] += gross;
    c.withheld += withheld;
  }
  /** Deductible costs: 'mortgage' | 'student' interest, 'tuition'. */
  deduct(kind, amount) {
    if (amount > 0 && kind in this.T.cur) this.T.cur[kind] += amount;
  }
  /** A friend (Friend or closer) who is into finance, or null. */
  financeFriend() {
    const rel = this.sim.rel;
    return rel.known(2).find((n) => !n.away && n.interests.includes('finance') && relLevel(rel.score(n.id)) >= 2) || null;
  }
  fee() {
    return Math.round(FILE_METHODS.pro.fee * (this.sim.city.priceIndex || 1));
  }
  /** What filing would give with a method (preview). */
  preview(method) {
    const d = this.T.due;
    return d ? computeReturn(d.rec, method, skillLevel(this.sim.state, 'finance')) : null;
  }

  /** File the open return. Returns the result or { ok: false, reason }. */
  file(method, auto = false) {
    const sim = this.sim;
    const st = sim.state;
    const T = this.T;
    const d = T.due;
    if (!d) return { ok: false, reason: 'Nothing to file right now.' };
    let friend = null;
    if (method === 'friend' && !(friend = this.financeFriend())) return { ok: false, reason: 'None of your friends knows taxes.' };
    if (method === 'pro' && !sim.finance.spend(this.fee(), 'fees', 'Tax prep service')) return { ok: false, reason: 'Not enough money for the prep fee.' };
    const r = computeReturn(d.rec, auto ? 'auto' : method, skillLevel(st, 'finance'));
    if (!auto) sim.advance(FILE_METHODS[method].minutes, { rates: method === 'friend' ? { social: 10, fun: 2 } : { fun: -6 }, noCollapse: true });
    if (friend) sim.rel.add(friend.id, 3);
    r.penalty = auto && r.balance < 0 ? Math.max(TX.latePenaltyMin, Math.round(-r.balance * TX.latePenalty)) : 0;
    if (r.balance > 0) {
      sim.finance.earn(r.balance, 'other_in', `Tax refund — year ${r.year}`);
      st.stats.taxesPaid -= r.balance;
    } else if (r.balance < 0) {
      sim.finance.charge(-r.balance + r.penalty, 'fees', `Tax bill — year ${r.year}${r.penalty ? ' (incl. late penalty)' : ''}`);
      st.stats.taxesPaid += -r.balance;
    }
    r.day = sim.day;
    r.friend = friend?.first || null;
    T.history.unshift(r);
    if (T.history.length > 8) T.history.length = 8;
    T.due = null;
    st.stats.taxReturns = (st.stats.taxReturns || 0) + 1;
    if (!auto) st.stats.taxOnTime = (st.stats.taxOnTime || 0) + 1;
    const text = r.balance > 0 ? `Refund of ${fmtMoney(r.balance)} deposited.` : r.balance < 0 ? `You owed ${fmtMoney(-r.balance)}${r.penalty ? ` plus a ${fmtMoney(r.penalty)} late penalty` : ''}.` : 'You owed nothing and get nothing back.';
    sim.bus.emit('toast', { icon: '🧾', title: auto ? `The tax office filed for you (year ${r.year})` : `Taxes filed for year ${r.year}`, text, kind: r.balance >= 0 && !r.penalty ? 'good' : 'bad', long: true });
    sim.achievements?.check();
    return { ok: true, ...r };
  }

  daily(sim, day) {
    const T = this.T;
    // a new year: last year's record becomes a return to file
    if (day > 0 && day % DAYS_PER_YEAR === 0) {
      const rec = T.cur;
      T.cur = blank(rec.year + 1);
      if (rec.salary + rec.side > 0) {
        if (T.due) this.file('auto', true);
        T.due = { rec, dueDay: day + TX.fileWithinDays };
        const est = computeReturn(rec, 'self', skillLevel(sim.state, 'finance')).balance;
        sim.bus.emit('toast', { icon: '🧾', title: 'Tax season', text: `File your year ${rec.year} return in the Bank app (Taxes) within ${TX.fileWithinDays} days. ${est >= 0 ? 'Looks like a refund.' : 'You may owe a little.'}`, kind: 'info', long: true });
        sim.bus.emit('badge', { app: 'bank' });
      }
    }
    if (T.due && day > T.due.dueDay) this.file('auto', true);
  }
}
