// Daily challenges: each morning three small goals from data/challenges.js,
// picked deterministically from the day and the life's seed. Finishing one pays
// a little; finishing all three pays a bonus and grows your streak.
// state.daily = { day, ids, base: {id: metric}, done: {id: day}, streak, best }
import { CHALLENGES, CHALLENGE_BY_ID } from '../data/challenges.js';
import { mulberry32 } from '../core/utils.js';
import { fmtMoney } from '../core/utils.js';

export const PER_DAY = 3;
const REWARD = 6; // small on purpose: a $40K job pays ~$110 a game day
const BONUS = 20;

export class Challenges {
  constructor(sim) {
    this.sim = sim;
  }
  get D() {
    const st = this.sim.state;
    const d = (st.daily ||= { day: -1, ids: [], base: {}, done: {}, streak: 0, best: 0 });
    if (d.day !== this.sim.day) this.roll(d);
    return d;
  }
  /** Today's challenges with progress: [{ def, cur, pct, done }]. */
  today() {
    const d = this.D;
    const st = this.sim.state;
    return d.ids.map((id) => {
      const def = CHALLENGE_BY_ID[id];
      const cur = Math.max(0, def.metric(st, this.sim) - (d.base[id] ?? 0));
      return { def, cur: d.done[id] != null ? def.target : cur, pct: d.done[id] != null ? 1 : Math.min(1, cur / def.target), done: d.done[id] != null };
    });
  }
  reward() {
    return Math.round(REWARD * (this.sim.city.priceIndex || 1));
  }
  roll(d) {
    const sim = this.sim;
    const st = sim.state;
    // yesterday's set unfinished: the streak breaks
    if (d.day >= 0 && d.day === sim.day - 1 && d.ids.length && !d.ids.every((id) => d.done[id] != null)) d.streak = 0;
    if (d.day >= 0 && d.day < sim.day - 1) d.streak = 0;
    const rng = mulberry32((st.seed || 1) * 31 + sim.day * 7919);
    const pool = CHALLENGES.filter((c) => !c.when || c.when(sim));
    const ids = [];
    while (ids.length < PER_DAY && pool.length) ids.push(pool.splice(Math.floor(rng() * pool.length), 1)[0].id);
    d.day = sim.day;
    d.ids = ids;
    d.done = {};
    d.base = Object.fromEntries(ids.map((id) => [id, CHALLENGE_BY_ID[id].metric(st, sim)]));
  }
  /** Pay out anything newly finished. */
  check() {
    const sim = this.sim;
    const st = sim.state;
    const d = this.D;
    for (const t of this.today()) {
      if (t.done || t.cur < t.def.target - 1e-6) continue;
      d.done[t.def.id] = sim.day;
      st.stats.challenges = (st.stats.challenges || 0) + 1;
      sim.finance.earn(this.reward(), 'other_in', `Daily challenge — ${t.def.name}`);
      st.flags.moodBoost = Math.min(12, (st.flags.moodBoost || 0) + 1);
      const all = d.ids.every((id) => d.done[id] != null);
      if (all) {
        d.streak += 1;
        d.best = Math.max(d.best, d.streak);
        sim.finance.earn(BONUS, 'other_in', 'Daily challenges — all three');
      }
      sim.bus.emit('toast', { icon: t.def.icon, title: all ? `All daily challenges done! 🔥 ${d.streak}-day streak` : `Challenge done: ${t.def.name}`, text: all ? `+${fmtMoney(this.reward() + BONUS)}` : `+${fmtMoney(this.reward())} · ${d.ids.filter((id) => d.done[id] == null).length} to go today`, kind: 'good' });
      sim.achievements?.check();
    }
  }
  hourly() {
    this.check();
  }
  daily() {
    void this.D; // roll today's set at midnight
  }
}
