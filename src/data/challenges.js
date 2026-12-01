// Daily challenges (sim/Challenges.js): three a day, picked from this pool.
// metric(st, sim) is a running number; progress = metric now − metric at the
// start of the day. when(sim) limits a challenge to lives where it makes sense.
const sum = (o) => Object.values(o || {}).reduce((s, v) => s + (v || 0), 0);
const hangouts = (st) => Object.values(st.relationships).reduce((s, r) => s + (r.hangouts || 0), 0);

export const CHALLENGES = [
  { id: 'shift', icon: '💼', name: 'Work a shift', target: 1, metric: (st) => st.stats.shifts || 0, when: (sim) => !!sim.state.job && !sim.jobs.career()?.selfEmployed },
  { id: 'gigs', icon: '🛵', name: 'Do 2 side gigs', target: 2, metric: (st) => st.stats.hustles || 0 },
  { id: 'save', icon: '🐖', name: 'Put $100 into savings', target: 100, money: true, metric: (st) => st.money.savings, when: (sim) => sim.state.money.checking > 300 },
  { id: 'earn', icon: '💵', name: 'Earn $250', target: 250, money: true, metric: (st) => st.stats.totalEarned || 0 },
  { id: 'ride', icon: '🚌', name: 'Take the bus or ride a bike', target: 1, metric: (st) => (st.stats.busRides || 0) + (st.stats.bikeRides || 0) },
  { id: 'ducks', icon: '🦆', name: 'Feed the ducks', target: 1, metric: (st) => st.stats.ducksFed || 0 },
  { id: 'litter', icon: '🧹', name: 'Pick up 5 bits of litter', target: 5, metric: (st) => st.flags.litterTotal || 0 },
  { id: 'hangout', icon: '🤝', name: 'Hang out with someone', target: 1, metric: hangouts, when: (sim) => sim.rel.known(1).length > 0 },
  { id: 'call', icon: '📞', name: 'Call a friend in another city', target: 1, metric: (st) => st.stats.calls || 0, when: (sim) => sim.rel.away().length > 0 },
  { id: 'post', icon: '📸', name: 'Post on social media', target: 1, metric: (st, sim) => st.social.posts.filter((p) => p.day === sim.day).length },
  { id: 'kind', icon: '💛', name: 'Do a good deed in the street', target: 1, metric: (st) => st.stats.kindness || 0 },
  { id: 'study', icon: '📚', name: 'Learn something (+0.3 skill)', target: 0.3, metric: (st) => sum(st.skills) },
];
export const CHALLENGE_BY_ID = Object.fromEntries(CHALLENGES.map((c) => [c.id, c]));
