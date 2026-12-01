// Friendships with the city's named residents: interactions, hangouts, gifts,
// dating/partner/roommate, daily decay and the perks friends bring
// (job referrals, shop discounts, tips, party invites).
import { BALANCE } from '../data/balance.js';
import { npcsOf, npcWhere, PERSONALITY } from '../data/npcs/index.js';
import { CITIES } from '../data/cities/index.js';
import { GIFTS } from '../data/items.js';
import { CAREER_BY_ID } from '../data/careers.js';
import { SKILLS } from '../data/archetypes.js';
import { clamp, pick, fmtMoney } from '../core/utils.js';
import { hourOf } from '../core/Clock.js';
import { mod, skillLevel, addSkill } from './Player.js';
import { addNeed } from './Needs.js';
import { priceOf } from './Activities.js';
import { STAGES, STAGE_BY_ID, WEDDINGS, HOUSEHOLD } from '../data/romance.js';

const S = BALANCE.social;
export const REL_LEVELS = ['Stranger', 'Acquaintance', 'Friend', 'Best friend'];
export const REL_ICONS = ['👤', '🙂', '😊', '💛'];
export const relLevel = (score) => (score >= S.levels[3] ? 3 : score >= S.levels[2] ? 2 : score >= S.levels[1] ? 1 : 0);

export const TALK_ACTIONS = {
  chat: { label: 'Chat', icon: '💬', base: S.chat, minutes: 15, social: 9 },
  joke: { label: 'Tell a joke', icon: '😄', base: S.joke, minutes: 10, social: 8, fun: 5 },
  compliment: { label: 'Compliment', icon: '🌟', base: S.compliment, minutes: 8, social: 6 },
  askWork: { label: 'Ask about work', icon: '💼', base: S.askWork, minutes: 15, social: 6 },
};

// kind: [label, icon, minutes, price key (×2, you treat), needs, relationship multiplier, hours allowed]
export const HANGOUTS = {
  walk: ['Take a walk', '🚶', 60, null, { social: 24, fun: 10 }, 1.0, [7, 22]],
  coffee: ['Grab a coffee', '☕', 60, 'coffee', { social: 28, fun: 12, energy: 8 }, 1.1, [7, 20]],
  gym: ['Work out together', '🏋️', 75, null, { social: 18, fun: 8, energy: -14, hygiene: -18, health: 6 }, 1.0, [6, 22]],
  dinner: ['Have dinner', '🍝', 100, 'restaurantMeal', { social: 34, fun: 18, hunger: 75 }, 1.35, [11, 22]],
  drinks: ['Go for drinks', '🍸', 90, 'barDrink', { social: 36, fun: 24, energy: -4 }, 1.25, [17, 26]],
};

const LINES = {
  chat: ['You swap stories about the city.', 'Easy conversation. Time flies.', 'You find out you have more in common than you thought.'],
  jokeGood: ['They burst out laughing.', 'That one landed. They are still grinning.', '"Okay, that was actually funny."'],
  jokeBad: ['Silence. A polite cough.', 'They did not get it. Awkward.', '"...right."'],
  compliment: ['They light up.', '"That is really kind of you."', 'A genuine smile.'],
  askWork: ['They tell you what a normal day looks like.', 'You get the inside story on their industry.', 'They clearly love talking shop.'],
  tired: ['They glance at the time. "I should get going — catch you later!"'],
};

const FAR = new Map();
/** An NPC from another city's roster, tagged with where they live ({ ...npc, away: cityId }). */
function farAway(id, hereId) {
  const key = id + '|' + hereId;
  if (FAR.has(key)) return FAR.get(key);
  let found = null;
  for (const c of CITIES) {
    if (c.id === hereId) continue;
    const n = npcsOf(c.id).find((x) => x.id === id);
    if (n) {
      found = { ...n, away: c.id, awayName: c.name };
      break;
    }
  }
  FAR.set(key, found);
  return found;
}

export class Relationships {
  constructor(sim) {
    this.sim = sim;
  }
  get all() {
    return npcsOf(this.sim.city.id);
  }
  npc(id) {
    return this.all.find((n) => n.id === id) || farAway(id, this.sim.city.id);
  }
  /** People you met in a city you have moved away from (texts and calls only). */
  away() {
    const map = this.sim.state.relationships;
    const here = new Set(this.all.map((n) => n.id));
    const out = [];
    for (const id in map) if (!here.has(id)) {
      const n = farAway(id, this.sim.city.id);
      if (n) out.push(n);
    }
    return out;
  }
  /** A long-distance friend you can see in person today: you are in their city, or they are in yours. */
  inTown(npc) {
    if (!npc?.away) return true;
    const st = this.sim.state;
    if (this.livesWith() === npc.id) return true;
    return st.trip?.cityId === npc.away || this.rel(npc.id)?.visitDay === this.sim.day;
  }
  /** An open invitation to stay with an old friend in their city (a 'invite' message not yet used or expired). */
  invite(cityId) {
    const day = this.sim.day;
    return this.sim.state.messages.find((m) => m.kind === 'invite' && !m.used && m.city === cityId && m.until >= day) || null;
  }
  /** An old friend asks you to come and see them (sim/Trips.js puts you up when you fly in). */
  inviteVisit(id) {
    const n = this.npc(id);
    if (!n?.away || this.invite(n.away)) return false;
    const st = this.sim.state;
    this.message(id, pick(this.sim.rng, [`Come visit ${n.awayName}! I'll sort your hotel with my points — fly in any time in the next ${S.inviteDays} days.`, `Miss you! Fly out to ${n.awayName} and your hotel is on me. Offer stands for ${S.inviteDays} days.`, `${n.awayName} isn't the same without you. Visit soon? I'll cover the hotel.`]), { kind: 'invite', city: n.away, until: this.sim.day + S.inviteDays });
    st.stats.invites = (st.stats.invites || 0) + 1;
    return true;
  }
  /** An old friend is in town today: hangouts open up for the day. */
  visitYou(id) {
    const n = this.npc(id);
    const r = this.rel(id);
    if (!n?.away || !r || this.sim.state.trip) return false;
    r.visitDay = this.sim.day;
    this.message(id, pick(this.sim.rng, [`Surprise — I'm in ${this.sim.city.name} today! Free to hang out?`, `Landed in ${this.sim.city.name} for the day. Coffee? Dinner? Both?`, `In town for work until tonight. Let's catch up!`]), { kind: 'visitor' });
    return true;
  }
  /** A call to a long-distance friend: once a day, keeps the friendship warm. */
  call(id) {
    const r = this.rel(id);
    const day = this.sim.day;
    if (!r || r.callDay === day) return false;
    r.callDay = day;
    r.lastDay = day;
    const st = this.sim.state;
    st.stats.calls = (st.stats.calls || 0) + 1;
    this.add(id, 2.5);
    this.sim.advance(20, { rates: { social: 18, fun: 6 } });
    this.sim.achievements?.check();
    return true;
  }
  /** Relationship record (created on first contact). */
  rel(id, create = false) {
    const map = this.sim.state.relationships;
    if (!map[id] && create) map[id] = { score: 0, met: this.sim.day, lastDay: -1, today: 0, todayDay: -1, hangDay: -1 };
    return map[id];
  }
  score(id) {
    return this.rel(id)?.score || 0;
  }
  level(id) {
    return relLevel(this.score(id));
  }
  /** Met NPCs at or above a level, best first. */
  known(minLevel = 0) {
    const map = this.sim.state.relationships;
    return [...this.all, ...this.away()].filter((n) => map[n.id] && relLevel(map[n.id].score) >= minLevel).sort((a, b) => map[b.id].score - map[a.id].score);
  }
  friendCount(minLevel = 2) {
    return this.known(minLevel).length;
  }
  where(npc) {
    const st = this.sim.state;
    return npcWhere(npc, hourOf(st.time.total), this.sim.day);
  }

  /** Apply a relationship change; handles level-ups. */
  add(id, delta) {
    const sim = this.sim;
    const st = sim.state;
    const r = this.rel(id, true);
    const before = relLevel(r.score);
    r.score = clamp(r.score + delta, 0, 100);
    r.lastDay = sim.day;
    const after = relLevel(r.score);
    if (after > before) {
      const n = this.npc(id);
      if (after === 2) st.stats.friendsMade++;
      sim.bus.emit('toast', { icon: REL_ICONS[after], title: `${n.first} is now your ${REL_LEVELS[after].toLowerCase()}`, text: after === 2 ? 'Friends share referrals, discounts and invites.' : after === 3 ? 'Best friends have your back.' : 'A new face in your contacts.', kind: 'good' });
      sim.bus.emit('relLevel', { id, level: after });
    }
    return r.score;
  }

  sharedInterest(npc) {
    const st = this.sim.state;
    const top = SKILLS.map((s) => s.id).sort((a, b) => st.skills[b] - st.skills[a]).slice(0, 2);
    return npc.interests.find((i) => top.includes(i) && st.skills[i] >= 2) || null;
  }

  /**
   * chat / joke / compliment / askWork.
   * @returns { ok, text, delta, perk? }
   */
  talk(id, action) {
    const sim = this.sim;
    const st = sim.state;
    const npc = this.npc(id);
    const a = TALK_ACTIONS[action];
    const r = this.rel(id, true);
    if (r.todayDay !== sim.day) {
      r.todayDay = sim.day;
      r.today = 0;
    }
    if (r.today >= S.maxPerDayPerNpc) return { ok: false, text: pick(sim.rng, LINES.tired) };
    const dim = [1, 0.65, 0.35][r.today] ?? 0.2;
    r.today++;
    const P = PERSONALITY[npc.personality] || PERSONALITY.chill;
    let delta = a.base * (P[action] || 1) * mod(st, 'relGain') * (0.8 + st.mood / 280) * dim;
    let text;
    const shared = this.sharedInterest(npc);
    if (action === 'joke') {
      const chance = 0.5 + skillLevel(st, 'charisma') * 0.045 + ((P.joke || 1) - 1) * 0.3;
      if (sim.rng() < chance) text = pick(sim.rng, LINES.jokeGood);
      else {
        delta = -2;
        text = pick(sim.rng, LINES.jokeBad);
      }
    } else text = pick(sim.rng, LINES[action]);
    if (shared && delta > 0 && action === 'chat') {
      delta *= 1.3;
      text += ` You both care about ${shared}.`;
    }
    this.add(id, delta);
    addNeed(sim, 'social', a.social);
    if (a.fun) addNeed(sim, 'fun', a.fun);
    addSkill(sim, 'charisma', 0.03);
    sim.advance(a.minutes, { noCollapse: true });
    const out = { ok: true, text, delta };
    if (action === 'askWork') Object.assign(out, this.workPerk(npc));
    return out;
  }

  /** Friends open doors: referrals, discounts, market tips. */
  workPerk(npc) {
    const sim = this.sim;
    const st = sim.state;
    const lvl = this.level(npc.id);
    const flags = st.flags;
    if (lvl >= 2 && npc.career && CAREER_BY_ID[npc.career] && !CAREER_BY_ID[npc.career].selfEmployed && !flags.referrals?.[npc.career] && st.job?.career !== npc.career && sim.rng() < 0.5) {
      (flags.referrals ||= {})[npc.career] = npc.id;
      return { perk: `"We are hiring. Apply and I will put in a good word." — referral for ${CAREER_BY_ID[npc.career].name} added (better interview odds).` };
    }
    if (lvl >= 2 && npc.work && ['clothing', 'furniture', 'electronics', 'grocery', 'cafe', 'gym', 'dealer'].includes(npc.work) && !flags.discounts?.[npc.work]) {
      (flags.discounts ||= {})[npc.work] = 0.85;
      return { perk: `"Use my friends-and-family discount." — 15% off at their shop from now on.` };
    }
    if (lvl >= 1 && npc.interests.includes('finance') && sim.rng() < 0.35) {
      sim.market?.friendTip(npc);
      return { perk: sim.state.flags.lastTip ? `"Keep an eye on ${sim.state.flags.lastTip}." — check the News app.` : null };
    }
    return {};
  }

  /** Which hangouts are possible right now with this person. */
  hangoutOptions(id) {
    const sim = this.sim;
    const npc = this.npc(id);
    const r = this.rel(id);
    const visiting = npc?.away && this.inTown(npc);
    if (npc?.away && !visiting) return { reason: `${npc.first} lives in ${npc.awayName} — call or text to stay close.` };
    const hour = hourOf(sim.state.time.total);
    const where = this.where(npc);
    if (!r || relLevel(r.score) < 1) return { reason: 'Get to know them a little first.' };
    if (r.hangDay === sim.day) return { reason: 'You already hung out today.' };
    if (!visiting && where.kind === 'work') return { reason: `${npc.first} is working right now.` };
    const h24 = hour < 5 ? hour + 24 : hour;
    return { options: Object.keys(HANGOUTS).filter((k) => h24 >= HANGOUTS[k][6][0] && h24 < HANGOUTS[k][6][1]) };
  }

  hangout(id, kind) {
    const sim = this.sim;
    const st = sim.state;
    const [label, , minutes, priceKey, needs, mul] = HANGOUTS[kind];
    const cost = priceKey ? priceOf(sim, priceKey) * 2 : 0;
    if (cost && !sim.finance.spend(cost, 'fun', `${label} with ${this.npc(id).first}`)) return { ok: false };
    const rates = {};
    for (const k in needs) rates[k] = (needs[k] / minutes) * 60;
    sim.advance(minutes, { rates, noCollapse: true });
    if (kind === 'gym') addSkill(sim, 'fitness', 0.3);
    const r = this.rel(id, true);
    r.hangDay = sim.day;
    r.hangouts = (r.hangouts || 0) + 1;
    if (r.stage) r.dates = (r.dates || 0) + 1;
    const delta = S.hangout * mul * mod(st, 'relGain') * (r.stage ? HOUSEHOLD.dateMul : 1);
    this.add(id, delta);
    sim.bus.emit('hangout', { id, kind });
    return { ok: true, delta, cost, minutes };
  }

  gift(id, giftId) {
    const sim = this.sim;
    const g = GIFTS.find((x) => x.id === giftId);
    const r = this.rel(id, true);
    if (r.giftDay === sim.day) return { ok: false, text: 'One gift a day is plenty.' };
    if (!sim.finance.spend(Math.round(g.price * mod(sim.state, 'priceMul')), 'fun', `Gift: ${g.name}`)) return { ok: false };
    r.giftDay = sim.day;
    const delta = S.gift * g.power * mod(sim.state, 'giftPower') * mod(sim.state, 'relGain');
    this.add(id, delta);
    return { ok: true, delta, text: `${this.npc(id).first} loves the ${g.name.toLowerCase()}.` };
  }

  // ---- romance & roommates (optional) --------------------------------------
  askDate(id) {
    const sim = this.sim;
    const r = this.rel(id, true);
    if (r.dateDay === sim.day) return { ok: false, text: 'Give it some time.' };
    r.dateDay = sim.day;
    const chance = 0.25 + (r.score - 50) * 0.012 + skillLevel(sim.state, 'charisma') * 0.04;
    if (sim.rng() < chance) {
      r.dating = true;
      r.stage = 'dating';
      r.stageDay = sim.day;
      this.add(id, 8);
      return { ok: true, text: `${this.npc(id).first} smiles. "I would like that."` };
    }
    this.add(id, -3);
    return { ok: false, text: '"I think we are better as friends."' };
  }
  makePartner(id) {
    return this.nextStage(id).ok;
  }

  /** Where you are on the romance path with this person (data/romance.js STAGES), or null. */
  stageOf(id) {
    const r = this.rel(id);
    if (!r) return null;
    if (!r.stage && this.sim.state.flags.partner === id) r.stage = 'partner'; // older saves
    if (!r.stage && r.dating) r.stage = 'dating';
    return r.stage ? STAGE_BY_ID[r.stage] : null;
  }
  /** The partner you share a home with (stage 'together' or later), or null. */
  livesWith() {
    const id = this.sim.state.flags.partner;
    const s = id && this.stageOf(id);
    return s && s.index >= STAGE_BY_ID.together.index ? id : null;
  }
  /** The next step on the romance path: { stage, ok, reason, cost } or null when there is none. */
  nextStep(id) {
    const st = this.sim.state;
    const cur = this.stageOf(id);
    if (!cur || cur.index >= STAGES.length - 1) return null;
    if (st.flags.partner && st.flags.partner !== id) return null;
    const next = STAGE_BY_ID[STAGES[cur.index + 1].id];
    const r = this.rel(id);
    const need = next.needs || {};
    const days = this.sim.day - (r.stageDay ?? r.met ?? 0);
    const cost = next.ring ? Math.round(next.ring * (this.sim.city.priceIndex || 1)) : 0;
    let reason = null;
    if (need.score && r.score < need.score) reason = `grow closer (${Math.round(r.score)} / ${need.score})`;
    else if (need.dates && (r.dates || 0) < need.dates) reason = `hang out together more (${r.dates || 0} / ${need.dates} dates)`;
    else if (need.days && days < need.days) reason = `give it time (${need.days - days} more day${need.days - days > 1 ? 's' : ''})`;
    else if (next.home && (st.home.type === 'couch' || st.trip)) reason = 'you need a place of your own first';
    else if (cost && st.money.checking < cost) reason = `save up for the ring (${fmtMoney(cost)})`;
    return { stage: next, ok: !reason, reason, cost };
  }
  /** Take the next step (not the wedding: see wed()). */
  nextStage(id) {
    const sim = this.sim;
    const st = sim.state;
    const nx = this.nextStep(id);
    if (!nx?.ok || nx.stage.wedding) return { ok: false, text: nx?.reason ? `"Maybe soon — ${nx.reason}."` : '"Not yet."' };
    if (nx.cost && !sim.finance.spend(nx.cost, 'shopping', 'Engagement ring')) return { ok: false, text: '"Maybe soon."' };
    const r = this.rel(id);
    r.stage = nx.stage.id;
    r.stageDay = sim.day;
    st.flags.partner = id;
    st.flags.moodBoost = Math.max(st.flags.moodBoost || 0, HOUSEHOLD.moodBoost[nx.stage.id] || 6);
    if (nx.stage.home) st.home.roommate = null; // your partner takes the spare room's share
    this.add(id, 4);
    (st.stats.romance ||= {})[nx.stage.id] = sim.day;
    sim.bus.emit('toast', { icon: nx.stage.icon, title: `${this.npc(id).first} and you: ${nx.stage.label.toLowerCase()}`, text: nx.stage.toast || '', kind: 'good', long: true });
    sim.achievements?.check();
    return { ok: true, text: nx.stage.line };
  }
  weddingCost(w) {
    return Math.round(w.cost * (this.sim.city.priceIndex || 1));
  }
  /** The wedding: pay for it, invite your closest friends, and you are married. */
  wed(id, weddingId) {
    const sim = this.sim;
    const st = sim.state;
    const w = WEDDINGS.find((x) => x.id === weddingId);
    const nx = this.nextStep(id);
    if (!w || !nx?.ok || !nx.stage.wedding) return { ok: false, text: nx?.reason ? `"Let's wait — ${nx.reason}."` : '"Not yet."' };
    if (!sim.finance.spend(this.weddingCost(w), 'fun', `Wedding — ${w.name}`)) return { ok: false, text: '"We can do something smaller."' };
    sim.advance(360, { rates: { social: 14, fun: 12, energy: -4 }, noCollapse: true });
    const guests = this.known(2).filter((n) => n.id !== id && !n.away).slice(0, w.guests);
    for (const n of guests) this.add(n.id, 5);
    const r = this.rel(id);
    r.stage = 'married';
    r.stageDay = sim.day;
    r.score = 100;
    st.flags.moodBoost = Math.max(st.flags.moodBoost || 0, w.mood);
    st.social.followers += w.followers;
    (st.stats.romance ||= {}).married = sim.day;
    st.stats.wedding = { day: sim.day, kind: w.id, guests: guests.length, with: id };
    sim.bus.emit('toast', { icon: '💒', title: `You married ${this.npc(id).first}!`, text: `${w.name} · ${guests.length} friends came.`, kind: 'good', long: true });
    sim.achievements?.check();
    return { ok: true, text: `"Best day of my life." ${w.icon}`, guests: guests.length, followers: w.followers };
  }
  /** Living together in a home you own: your partner pays their half of the mortgage. */
  monthly(sim) {
    const id = this.livesWith();
    const st = sim.state;
    if (!id || !st.home.owned || !st.home.propertyId) return;
    const loan = st.loans.find((l) => l.propertyId === st.home.propertyId);
    if (loan) sim.finance.earn(Math.round(loan.payment * HOUSEHOLD.share), 'household', `${this.npc(id)?.first || 'Partner'}'s half of the mortgage`);
  }
  makeRoommate(id) {
    const st = this.sim.state;
    if (st.home.owned || st.home.type === 'couch' || this.level(id) < 3) return false;
    st.home.roommate = id;
    this.sim.bus.emit('toast', { icon: '🏠', title: `${this.npc(id).first} moved in`, text: 'Your roommate now covers 45% of the rent.', kind: 'good', long: true });
    return true;
  }

  // ---- messages ----------------------------------------------------------------
  message(from, text, extra = {}) {
    const st = this.sim.state;
    st.messages.unshift({ id: (st.flags.msgId = (st.flags.msgId || 0) + 1), from, text, day: this.sim.day, read: false, ...extra });
    if (st.messages.length > 30) st.messages.length = 30;
    this.sim.bus.emit('badge', { app: 'contacts' });
    const n = this.npc(from);
    this.sim.bus.emit('toast', { icon: '💬', title: n ? `Message from ${n.first}` : 'New message', text, kind: 'info' });
  }

  /** Go to a party you were invited to. */
  attendParty(msg) {
    const sim = this.sim;
    if (msg.used) return { ok: false };
    msg.used = true;
    sim.advance(180, { rates: { social: 15, fun: 12, energy: -3 }, noCollapse: true });
    this.add(msg.from, 8 * mod(sim.state, 'relGain'));
    const strangers = this.all.filter((n) => n.id !== msg.from && this.level(n.id) < 2);
    const met = [];
    for (let i = 0; i < 2 && strangers.length; i++) {
      const n = strangers.splice(Math.floor(sim.rng() * strangers.length), 1)[0];
      this.add(n.id, 10 * mod(sim.state, 'relGain'));
      met.push(n.first);
    }
    const gain = Math.round(6 + sim.rng() * 20);
    sim.state.social.followers += gain;
    return { ok: true, met, followers: gain };
  }

  // ---- sim hooks -----------------------------------------------------------------
  daily(sim, day) {
    const st = sim.state;
    const decay = S.decayPerDay * mod(st, 'relDecay');
    for (const n of this.all) {
      const r = st.relationships[n.id];
      if (!r) continue;
      if (r.score > S.levels[1] && r.lastDay < day - 2 && st.flags.partner !== n.id) r.score = Math.max(S.levels[1], r.score - decay);
      this.dailyFriend(sim, day, n, r);
    }
    // friends in a city you left drift faster unless you call, text or visit
    for (const n of this.away()) {
      const r = st.relationships[n.id];
      if (r.score > S.levels[1] && r.lastDay < day - 4 && st.flags.partner !== n.id) r.score = Math.max(S.levels[1], r.score - decay * S.awayDrift);
      if (relLevel(r.score) < 2) continue;
      const roll = sim.rng();
      if (roll < S.awayInvite) this.inviteVisit(n.id);
      else if (roll < S.awayInvite + S.awayVisit && !st.trip && r.visitDay !== day) this.visitYou(n.id);
      else if (roll < S.awayInvite + S.awayVisit + 0.04) this.message(n.id, pick(sim.rng, [`How is life in ${sim.city.name}? ${n.awayName} misses you.`, 'Walked past our old spot today and thought of you.', 'Call me when you get a minute — so much news!']));
    }
  }
  dailyFriend(sim, day, n, r) {
    const st = sim.state;
    const lvl = relLevel(r.score);
    if (lvl < 2) return;
    {
      const roll = sim.rng();
      if (roll < 0.07) this.message(n.id, pick(sim.rng, ['Party tonight — you in? 🎉', 'A few of us are getting together tonight. Come!', 'Rooftop thing tonight. Bring yourself.']), { kind: 'party', day });
      else if (roll < 0.11) this.message(n.id, pick(sim.rng, ['How is the grind going?', 'Saw something that made me think of you 😄', 'We should catch up soon.']));
      else if (roll < 0.14 && n.career && CAREER_BY_ID[n.career] && !CAREER_BY_ID[n.career].selfEmployed && !st.flags.referrals?.[n.career] && st.job?.career !== n.career) {
        (st.flags.referrals ||= {})[n.career] = n.id;
        this.message(n.id, `We have an opening in ${CAREER_BY_ID[n.career].name}. Apply through the Jobs app — I referred you.`);
      } else if (roll < 0.17 && lvl >= 3) {
        const cash = Math.round(20 + sim.rng() * 60);
        sim.finance.earn(cash, 'gift', `${n.first} paid you back`);
        this.message(n.id, `Sent you ${fmtMoney(cash)} for last time. Thanks for always showing up.`);
      }
    }
  }
}
