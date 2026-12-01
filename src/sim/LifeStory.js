// Life Story: the recap of a whole life — a timeline of its big moments, how it
// ranks, and a Legacy Score — plus retirement and the one perk a New Life
// inherits from the last one (kept in localStorage until the next life starts).
import { BALANCE } from '../data/balance.js';
import { ACHIEVEMENT_BY_ID } from '../data/achievements.js';
import { CAREER_BY_ID } from '../data/careers.js';
import { ARCHETYPE_BY_ID, SKILLS, SKILL_BY_ID } from '../data/archetypes.js';
import { CITY_BY_ID } from '../data/cities/index.js';
import { RANK_CATEGORIES } from './Rankings.js';
import { clamp, fmtMoney } from '../core/utils.js';

const L = BALANCE.life;
const LEGACY_KEY = 'p2p.legacy.v1';

export const GRADES = [
  [900, 'Legend', '🏆'],
  [700, 'Mogul', '💎'],
  [500, 'Success story', '🌟'],
  [300, 'Comfortable', '🙂'],
  [0, 'Getting by', '🌱'],
];

/** Can you retire now? Age, or financial independence. */
export function canRetire(sim) {
  const st = sim.state;
  if (st.profile.age >= L.retireAge) return { ok: true, early: false };
  if (sim.finance.netWorth() >= L.earlyRetireNetWorth) return { ok: true, early: true };
  return { ok: false, reason: `Retire at ${L.retireAge} (you are ${st.profile.age}) — or early, once your net worth reaches ${fmtMoney(L.earlyRetireNetWorth, { compact: true })}.` };
}

const jobTitle = (career, level) => CAREER_BY_ID[career]?.levels[level]?.title || CAREER_BY_ID[career]?.name || career;

/** The life's big moments, oldest first: [{ day, icon, text }]. */
export function timeline(sim) {
  const st = sim.state;
  const out = [{ day: 0, icon: '🌱', text: `A new life begins — ${ARCHETYPE_BY_ID[st.profile.archetype]?.name || 'starting out'}, age ${BALANCE.time.startAge}` }];
  for (const j of st.jobLog.history) out.push({ day: j.from, icon: '💼', text: `Hired as ${jobTitle(j.career, j.start ?? j.level)}` });
  if (st.job) out.push({ day: st.job.hiredDay ?? 0, icon: '💼', text: `Hired as ${jobTitle(st.job.career, st.job.startLevel ?? st.job.level)}` });
  for (const p of st.stats.promoLog || []) out.push({ day: p.day, icon: '🚀', text: `Promoted to ${jobTitle(p.career, p.level)}` });
  for (const p of st.properties) if (p.bought != null) out.push({ day: p.bought, icon: '🏠', text: `Bought ${p.address}` });
  const partner = st.flags.partner && sim.rel.npc(st.flags.partner);
  const ROM = { dating: ['💘', 'Started dating'], partner: ['💞', 'Became partners with'], together: ['🏡', 'Moved in with'], engaged: ['💍', 'Got engaged to'], married: ['💒', 'Married'] };
  for (const [k, day] of Object.entries(st.stats.romance || {})) if (ROM[k]) out.push({ day, icon: ROM[k][0], text: `${ROM[k][1]} ${partner?.first || 'the one'}` });
  for (const [id, day] of Object.entries(st.achievements)) {
    const a = ACHIEVEMENT_BY_ID[id];
    if (a) out.push({ day, icon: a.icon, text: a.name, minor: true });
  }
  out.sort((a, b) => a.day - b.day);
  // keep every major moment; drop the earliest achievements if the list runs long
  let extra = out.length - 28;
  return extra > 0 ? out.filter((e) => !(e.minor && extra-- > 0)) : out;
}

/** Legacy Score: wealth, career, people, achievements and fame. */
export function legacyScore(sim) {
  const st = sim.state;
  const peak = Math.max(st.stats.maxNetWorth || 0, sim.finance.netWorth());
  const topLevel = Math.max(st.job ? st.job.level + 1 : 0, ...st.jobLog.history.map((j) => j.level + 1), 0);
  const friends = sim.rel.friendCount(2);
  const best = sim.rel.friendCount(3);
  const married = !!st.stats.wedding;
  const parts = {
    wealth: Math.round(clamp((Math.log10(Math.max(1, peak)) - 3) * 100, 0, 400)),
    career: Math.min(175, topLevel * 25),
    people: Math.min(200, friends * 8 + best * 12 + (married ? 60 : st.flags.partner ? 25 : 0)),
    achievements: Math.min(250, Object.keys(st.achievements).length * 6),
    fame: Math.round(clamp(Math.log10(Math.max(1, st.social.followers)) * 25, 0, 125)),
  };
  const score = Object.values(parts).reduce((s, v) => s + v, 0);
  const [, grade, icon] = GRADES.find(([min]) => score >= min);
  return { score, grade, icon, parts, peak };
}

/** Everything the Life Story screen shows. */
export function lifeStory(sim) {
  const st = sim.state;
  const legacy = legacyScore(sim);
  const ranks = RANK_CATEGORIES.filter((c) => ['netWorth', 'totalEarned', 'level', 'friends', 'popularity'].includes(c.id)).map((c) => ({ ...c, ...sim.rankings.rank(c.id, 'city') }));
  return {
    name: st.profile.name,
    age: st.profile.age,
    years: Math.floor(sim.day / 112),
    days: sim.day,
    city: CITY_BY_ID[st.cityId]?.name || st.cityId,
    timeline: timeline(sim),
    ranks,
    legacy,
    stats: {
      netWorth: Math.round(sim.finance.netWorth()),
      peak: Math.round(legacy.peak),
      earned: Math.round(st.stats.totalEarned || 0),
      taxes: Math.round(st.stats.taxesPaid || 0),
      friends: sim.rel.friendCount(2),
      achievements: Object.keys(st.achievements).length,
      cities: Object.keys(st.stats.citiesVisited || { [st.cityId]: 1 }).length,
    },
  };
}

// ---- New Life perks -------------------------------------------------------------
export const PERKS = [
  { id: 'inheritance', icon: '💰', name: 'Inheritance', desc: (s) => `Start with ${fmtMoney(inheritance(s))} extra (5% of your peak net worth).` },
  { id: 'mentor', icon: '🎓', name: 'Mentor', desc: (s) => `Start one level up in ${SKILL_BY_ID[bestSkill(s)]?.name || 'your best skill'}.` },
  { id: 'name', icon: '⭐', name: 'Family name', desc: () => 'Start known around town: +12 popularity and 300 followers.' },
  { id: 'network', icon: '🤝', name: 'Old connections', desc: () => 'Start with two friends in your new city.' },
];
const inheritance = (st) => clamp(Math.round((st.stats.maxNetWorth || 0) * 0.05), 1000, L.maxInheritance);
const bestSkill = (st) => SKILLS.map((s) => s.id).sort((a, b) => (st.skills[b] || 0) - (st.skills[a] || 0))[0];

/** Remember the chosen perk for the next life. */
export function saveLegacy(sim, perkId) {
  const st = sim.state;
  const ls = legacyScore(sim);
  const legacy = { perk: perkId, cash: inheritance(st), skill: bestSkill(st), from: st.profile.name, score: ls.score, grade: ls.grade };
  try {
    localStorage.setItem(LEGACY_KEY, JSON.stringify(legacy));
  } catch {
    /* storage unavailable: the perk is lost */
  }
  return legacy;
}
export function peekLegacy() {
  try {
    return JSON.parse(localStorage.getItem(LEGACY_KEY) || 'null');
  } catch {
    return null;
  }
}
/** Apply (and use up) a waiting perk to a brand-new life. Returns a line for a toast, or null. */
export function applyLegacy(sim) {
  const lg = peekLegacy();
  if (!lg) return null;
  try {
    localStorage.removeItem(LEGACY_KEY);
  } catch {
    /* ignore */
  }
  const st = sim.state;
  st.flags.legacy = lg;
  if (lg.perk === 'inheritance') {
    sim.finance.earn(lg.cash, 'gift', `Inheritance from ${lg.from}`);
    return `${fmtMoney(lg.cash)} from ${lg.from}'s estate is in your checking account.`;
  }
  if (lg.perk === 'mentor' && lg.skill) {
    st.skills[lg.skill] = (st.skills[lg.skill] || 0) + 1;
    return `${lg.from}'s lessons stuck: ${SKILL_BY_ID[lg.skill]?.name || lg.skill} +1.`;
  }
  if (lg.perk === 'name') {
    st.social.popularity = Math.min(100, (st.social.popularity || 0) + 12);
    st.social.followers += 300;
    return `The ${lg.from.split(' ').slice(-1)[0]} name opens doors: +12 popularity, +300 followers.`;
  }
  if (lg.perk === 'network') {
    const pool = [...sim.rel.all].sort(() => sim.rng() - 0.5).slice(0, 2);
    for (const n of pool) {
      sim.rel.rel(n.id, true).score = 55;
    }
    return `Old connections: ${pool.map((n) => n.first).join(' and ')} already know you.`;
  }
  return null;
}
