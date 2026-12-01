// The romance path (optional, PG): dating → partners → living together →
// engaged → married. Each stage lists what it takes to get there from the one
// before (friendship score, dates together, days in the current stage) and what
// changes. sim/Relationships.js reads this; ui/Talk.js shows the next step.
export const STAGES = [
  { id: 'dating', label: 'Dating', icon: '💘' },
  { id: 'partner', label: 'Partners', icon: '💞', needs: { score: 85, dates: 2 }, action: 'Become partners', line: '"I was hoping you would ask."', toast: 'Life is better shared: a lasting mood boost.' },
  { id: 'together', label: 'Living together', icon: '🏡', needs: { score: 88, dates: 4, days: 10 }, home: true, action: 'Ask them to move in', line: '"I\'ll start packing tonight."', toast: 'Shared household: they cover half the rent (or mortgage) and utilities.' },
  { id: 'engaged', label: 'Engaged', icon: '💍', needs: { score: 92, dates: 6, days: 21 }, ring: 1800, action: 'Propose', line: '"Yes. A thousand times yes."', toast: 'Time to plan a wedding — any size you like.' },
  { id: 'married', label: 'Married', icon: '💒', needs: { days: 7 }, wedding: true, action: 'Plan the wedding' },
];
export const STAGE_BY_ID = Object.fromEntries(STAGES.map((s, i) => [s.id, { ...s, index: i }]));

// Weddings: cost scales with the city's price index; every friend you invite gets closer.
export const WEDDINGS = [
  { id: 'courthouse', name: 'Courthouse + brunch', icon: '🏛️', cost: 400, guests: 4, mood: 8, followers: 10 },
  { id: 'backyard', name: 'Backyard party', icon: '🌿', cost: 7500, guests: 12, mood: 14, followers: 60 },
  { id: 'ballroom', name: 'Ballroom gala', icon: '🥂', cost: 32000, guests: 40, mood: 18, followers: 400 },
];

export const HOUSEHOLD = {
  share: 0.5, // living together: your partner pays this share of rent / mortgage and utilities
  dateMul: 1.25, // hangouts with the person you are dating count extra
  moodBoost: { partner: 6, together: 8, engaged: 9, married: 10 },
};
