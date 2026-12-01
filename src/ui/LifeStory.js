// Life Story screen (pause menu): your timeline, rankings and Legacy Score.
// Once you can retire it offers Retire → pick one perk for a New Life.
import { h, btn } from './dom.js';
import { dialog, confirmBox } from './Menus.js';
import { lifeStory, canRetire, PERKS, saveLegacy } from '../sim/LifeStory.js';
import { fmtDay } from '../core/Clock.js';
import { fmtMoney } from '../core/utils.js';

const PART_LABELS = { wealth: '💰 Wealth', career: '💼 Career', people: '🤝 People', achievements: '🏅 Achievements', fame: '⭐ Fame' };

export function openLifeStory(game) {
  const sim = game.sim;
  const s = lifeStory(sim);
  const rt = canRetire(sim);
  const L = s.legacy;
  const stat = (k, v) => h('div.ls-stat', h('div.ls-stat-v', v), h('div.muted.small', k));
  const body = h(
    'div.life-story',
    h('div.ls-head', h('div.ls-name', s.name), h('div.muted', `Age ${s.age} · ${s.city} · ${s.years} year${s.years === 1 ? '' : 's'} (${s.days} days)`)),
    h('div.ls-score', h('div.ls-score-icon', L.icon), h('div', h('div.ls-score-n', String(L.score)), h('div.ls-grade', `Legacy Score · ${L.grade}`))),
    h(
      'div.ls-parts',
      Object.entries(L.parts).map(([k, v]) => h('div.ls-part', h('span', PART_LABELS[k]), h('b', String(v)))),
    ),
    h('div.ls-stats', stat('Net worth', fmtMoney(s.stats.netWorth, { compact: true })), stat('Peak', fmtMoney(s.stats.peak, { compact: true })), stat('Earned', fmtMoney(s.stats.earned, { compact: true })), stat('Friends', s.stats.friends), stat('Achievements', s.stats.achievements), stat('Cities', s.stats.cities)),
    h('div.sec-title', 'Rankings'),
    h(
      'div.ls-ranks',
      s.ranks.map((r) => h('div.ls-rank', h('span', `${r.icon} ${r.name}`), h('b', r.rank ? `#${r.rank} of ${r.of}` : '—'))),
    ),
    h('div.sec-title', 'Timeline'),
    h(
      'div.ls-timeline',
      s.timeline.map((e) => h('div.ls-event' + (e.minor ? '.minor' : ''), h('span.ls-day', fmtDay(e.day)), h('span.ls-icon', e.icon), h('span', e.text))),
    ),
    rt.ok ? h('div.tip', rt.early ? '🏖️ You have reached financial independence: you can retire early.' : '🏖️ You have reached retirement age.') : h('div.muted.small', `🏖️ ${rt.reason}`),
  );
  const el = dialog(game, {
    title: '📖 Life Story',
    wide: true,
    cls: 'life-story-dlg',
    body,
    buttons: [
      btn('Close', () => game.closeOverlay(el)),
      btn(
        '🏖️ Retire & start a New Life',
        async () => {
          if (!canRetire(sim).ok) return;
          if (!(await confirmBox(game, { title: 'Retire?', text: `${s.name}'s story ends here with a Legacy Score of ${L.score}. Your save stays in its slot. Next, pick one thing your next life inherits.`, yes: 'Retire' }))) return;
          game.closeOverlay(el);
          pickPerk(game);
        },
        rt.ok ? 'primary' : 'disabled',
      ),
    ],
  });
  return el;
}

/** Choose the perk the next life inherits, then head to the character creator. */
function pickPerk(game) {
  const sim = game.sim;
  const st = sim.state;
  const el = dialog(game, {
    title: '🎁 What does your next life inherit?',
    closable: false,
    body: h(
      'div.menu-col',
      PERKS.map((p) =>
        btn(`${p.icon}  ${p.name} — ${p.desc(st)}`, () => {
          saveLegacy(sim, p.id);
          st.flags.retired = sim.day;
          st.stats.retired = { day: sim.day, perk: p.id };
          game.saveNow(true);
          game.closeOverlay(el);
          game.toTitle();
          game.newLife();
        }),
      ),
    ),
  });
  return el;
}
