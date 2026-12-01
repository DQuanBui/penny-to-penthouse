// Analytics: the big picture of your money — net worth trend, income vs
// spending by month, savings rate, where your wealth sits, and a 12-month
// forecast from your recent habits.
import { h } from '../dom.js';
import { BALANCE } from '../../data/balance.js';
import { fmtMoney } from '../../core/utils.js';
import { section, lineChart, shareBars, tabs, empty } from './widgets.js';

const MONTHS = 6;
/** A theme colour from CSS (follows the colour-blind palettes). */
const cssColor = (name, fallback) => getComputedStyle(document.body).getPropertyValue(name).trim() || fallback;

/** Income and spending per month (newest last), from the Bank's monthly budget. */
export function monthlyFlows(state, n = MONTHS) {
  const keys = Object.keys(state.money.budget)
    .map(Number)
    .sort((a, b) => a - b)
    .slice(-n);
  return keys.map((k) => {
    const b = state.money.budget[k];
    const inc = Object.values(b.inc).reduce((s, v) => s + v, 0);
    const exp = Object.values(b.exp).reduce((s, v) => s + v, 0);
    return { month: k, inc, exp, rate: inc > 0 ? (inc - exp) / inc : 0 };
  });
}

/**
 * Net worth month by month for the next `months`, if you keep saving what you
 * saved on average over the last full months and your money keeps earning:
 * savings at the bank's APY, investments at a steady-market return.
 */
export function forecast(sim, months = 12) {
  const st = sim.state;
  const bd = sim.finance.breakdown();
  const flows = monthlyFlows(st, 4);
  const full = flows.length > 1 ? flows.slice(0, -1) : flows; // the current month is still running
  const net = full.length ? full.reduce((s, f) => s + (f.inc - f.exp), 0) / full.length : 0;
  const perYear = 112 / 28; // game months in a game year
  const saveRate = BALANCE.bank.savingsAPY / perYear;
  const investRate = 0.07 / perYear;
  let cash = st.money.savings;
  let inv = bd.investments;
  const rest = bd.total - cash - inv;
  const out = [bd.total];
  for (let i = 0; i < months; i++) {
    cash += cash * saveRate + net;
    inv += inv * investRate;
    out.push(Math.round(cash + inv + rest));
  }
  return { net: Math.round(net), points: out, end: out[out.length - 1] };
}

function barsChart(flows) {
  const w = 300;
  const hgt = 120;
  const cv = h('canvas.chart', { width: w * 2, height: hgt * 2, style: { width: '100%', height: hgt + 'px' } });
  const g = cv.getContext('2d');
  g.scale(2, 2);
  const max = Math.max(1, ...flows.flatMap((f) => [f.inc, f.exp]));
  const slot = w / Math.max(1, flows.length);
  const bw = Math.min(18, slot / 3);
  const good = cssColor('--good', '#4fd18b');
  const bad = cssColor('--bad', '#ff7a7a');
  g.font = '9px system-ui, sans-serif';
  g.textAlign = 'center';
  flows.forEach((f, i) => {
    const x = i * slot + slot / 2;
    const hi = ((hgt - 18) * f.inc) / max;
    const he = ((hgt - 18) * f.exp) / max;
    g.fillStyle = good;
    g.fillRect(x - bw - 1, hgt - 14 - hi, bw, hi);
    g.fillStyle = bad;
    g.fillRect(x + 1, hgt - 14 - he, bw, he);
    g.fillStyle = 'rgba(255,255,255,0.6)';
    g.fillText(`M${f.month + 1}`, x, hgt - 3);
  });
  return cv;
}

const ALLOC = [
  ['cash', '💵 Cash & savings', '#5ab0ff'],
  ['investments', '📈 Investments', '#4fd18b'],
  ['property', '🏠 Property', '#ffb347'],
  ['business', '🏪 Businesses', '#c77dff'],
  ['vehicles', '🚗 Vehicles', '#9aa3b8'],
];

export const AnalyticsApp = {
  id: 'analytics',
  name: 'Analytics',
  icon: '📊',
  color: 'linear-gradient(135deg,#6366f1,#0ea5e9)',
  tab: 'overview',
  render(root, { sim, state, refresh }) {
    root.append(
      tabs(
        [
          ['overview', 'Overview'],
          ['flow', 'Cash flow'],
          ['forecast', 'Forecast'],
        ],
        this.tab,
        (t) => ((this.tab = t), refresh()),
      ),
    );
    const bd = sim.finance.breakdown();
    if (this.tab === 'overview') {
      const hist = state.money.history.map((p) => p.v);
      hist.push(Math.round(bd.total));
      const ago = hist.length > 28 ? hist[hist.length - 29] : hist[0];
      const change = bd.total - ago;
      root.append(
        h('div.card.hero', h('div.muted.small', 'Net worth'), h('div.big' + (bd.total < 0 ? '.bad' : ''), fmtMoney(bd.total)), h('div.small' + (change >= 0 ? '.good' : '.bad'), `${change >= 0 ? '▲' : '▼'} ${fmtMoney(Math.abs(change))} in the last 28 days`), lineChart(hist.slice(-200), { color: bd.total >= 0 ? cssColor('--good', '#4fd18b') : cssColor('--bad', '#ff7a7a'), zero: true })),
      );
      const assets = ALLOC.map(([k, label, color]) => ({ label, value: Math.max(0, bd[k]), color })).filter((a) => a.value > 0);
      root.append(section('Where your wealth sits', assets.length ? shareBars(assets) : empty('Nothing yet — every dollar counts.'), bd.debt > 0 ? h('div.row.between', h('span.muted', '🏦 Debts'), h('span.bad', '−' + fmtMoney(bd.debt))) : null));
      const gross = assets.reduce((s, a) => s + a.value, 0);
      if (gross > 0) {
        const cashPct = bd.cash / gross;
        root.append(h('div.tip', cashPct > 0.7 && gross > 5000 ? '💡 Most of your money is sitting in cash. Investments and property grow faster over the years.' : bd.debt > gross * 0.6 ? '💡 Debt is large next to what you own — extra loan payments save interest.' : '💡 A spread across cash, investments and property weathers bad markets best.'));
      }
    } else if (this.tab === 'flow') {
      const flows = monthlyFlows(state);
      if (!flows.length) return root.append(empty('No months on record yet. Come back after your first payday.'));
      const totI = flows.reduce((s, f) => s + f.inc, 0);
      const totE = flows.reduce((s, f) => s + f.exp, 0);
      const rate = totI > 0 ? (totI - totE) / totI : 0;
      root.append(
        h('div.card.hero', h('div.muted.small', `Savings rate · last ${flows.length} month${flows.length > 1 ? 's' : ''}`), h('div.big' + (rate >= 0.2 ? '.good' : rate < 0 ? '.bad' : ''), `${Math.round(rate * 100)}%`), h('div.muted.small', rate >= 0.2 ? 'Healthy — 20% or more.' : rate >= 0 ? 'Aim for 20% or more.' : 'Spending more than you earn.')),
        section('Income vs spending', barsChart(flows), h('div.row.between.small', h('span.good', `■ Income ${fmtMoney(totI)}`), h('span.bad', `■ Spending ${fmtMoney(totE)}`))),
        section(
          'Month by month',
          flows
            .slice()
            .reverse()
            .map((f) => h('div.row.between', h('span', `Month ${f.month + 1}`), h('span.muted.small', `${fmtMoney(f.inc)} in · ${fmtMoney(f.exp)} out`), h('span' + (f.rate >= 0.2 ? '.good' : f.rate < 0 ? '.bad' : ''), `${Math.round(f.rate * 100)}%`))),
        ),
      );
    } else {
      const fc = forecast(sim, 12);
      root.append(
        h('div.card.hero', h('div.muted.small', 'In 12 months (3 game years)'), h('div.big' + (fc.end < 0 ? '.bad' : '.good'), fmtMoney(fc.end)), lineChart(fc.points, { color: '#5ab0ff', zero: true })),
        section(
          'Assumptions',
          h('div.row.between', h('span.muted', 'You keep saving'), h('span' + (fc.net < 0 ? '.bad' : '.good'), `${fmtMoney(fc.net)} / month`)),
          h('div.row.between', h('span.muted', 'Savings account'), h('span', `${(BALANCE.bank.savingsAPY * 100).toFixed(1)}% a year`)),
          h('div.row.between', h('span.muted', 'Investments'), h('span', '≈ 7% a year (a steady market)')),
        ),
        h('div.tip', fc.net < 0 ? '💡 You are spending more than you earn: the forecast only goes down from here. Check the Bank budget.' : '💡 Raise your monthly savings and this line bends upward fast — compounding does the rest.'),
      );
    }
  },
};
