// Scripted scenarios for scripts/smoke.mjs. Each gets { page, shot, wait }.

/** Parallel runs (smoke-all) share the CPU: stretch explicit timeouts by SLOW. */
const SLOW = Math.max(1, +process.env.SLOW || 1);

/** Fresh storage -> title -> New Life -> random character -> in the world. */
export async function startLife(page, wait, city = 'New York', shot = null, opts = {}) {
  // boot straight into the Low preset: software GL renders the title, creator and city far faster
  await page.evaluate((keep) => {
    const prev = localStorage.getItem('p2p.settings.v1');
    localStorage.clear();
    localStorage.setItem('p2p.settings.v1', keep && prev ? prev : JSON.stringify({ graphics: 'low' }));
  }, !!opts.keepSettings);
  await page.reload();
  await page.waitForSelector('.title-menu');
  await page.click('text=New Life');
  await page.waitForSelector('.creator-panel');
  await page.click('text=🎲 Random');
  await page.click('.tab:nth-child(5)');
  await page.click('text=Choose a city');
  await page.waitForSelector('.city-panel');
  await page.click('.city-card:has-text("' + city + '")');
  await wait(400);
  if (shot) {
    await wait(1200);
    await shot('p9-cityselect');
  }
  await page.click('text=Move to');
  await page.waitForFunction(() => window.__game.mode === 'play');
  if (!opts.tutorial) {
    // skip the First Day offer and start outdoors, as the older scenarios expect
    await page.click('text=Skip — I will figure it out');
    await page.evaluate(() => window.__game.leaveInterior(true));
  }
  // software GL is slow: use the Low preset so UI animations finish before screenshots
  await page.evaluate(() => window.__game.settings.set('graphics', 'low'));
  await wait(600);
}

/** Press a key and give the (slow, software-rendered) game loop time to see it. */
export async function key(page, code, ms = 500) {
  // never press keys while a fade-to-black is still running (they are ignored by design)
  await page.waitForFunction(() => !window.__game.fading);
  await page.keyboard.down(code);
  await page.waitForTimeout(160);
  await page.keyboard.up(code);
  await page.waitForTimeout(ms);
}

export const scenarios = {
  /** Weekly city events: concert, farmers market, night market, festival. */
  async events({ page, shot, wait }) {
    await startLife(page, wait);
    await page.evaluate(() => {
      const g = window.__game;
      g.settings.set('autoQuality', false);
      g.settings.set('graphics', 'medium');
      g.weather.force = 'clear';
    });
    const visit = async (id, day, hour, name, dz = 9) => {
      const info = await page.evaluate(
        async ([id2, day2, hour2, dz2]) => {
          const g = window.__game;
          g.closeAllOverlays();
          g.state.time.total = day2 * 1440 + hour2 * 60;
          await new Promise((r) => setTimeout(r, 2500));
          const ev = g.cityEvents.live.get(id2);
          if (!ev) return { live: false, all: [...g.cityEvents.live.keys()] };
          const s = ev.spot;
          const v = ev.venue;
          const dir = Math.sign(s.z - v.z) || 1; // stand on the crowd side looking at the stage / stalls
          g.player.teleport(s.x + 3, s.z + dir * dz2, dir > 0 ? Math.PI : 0);
          g.cam.snapBehind(dir > 0 ? Math.PI + 0.2 : 0.2);
          g.cam.pitch = 0.25;
          g.cam.dist = 9;
          g.cam._init = false;
          return { live: true, venue: v.name, crowd: ev.def.crowd };
        },
        [id, day, hour, dz],
      );
      console.log(id, JSON.stringify(info));
      await wait(3500);
      await shot('event-' + name);
    };
    await visit('concert', 4, 20.5, 'concert');
    await page.evaluate(() => {
      const g = window.__game;
      const ev = g.cityEvents.live.get('concert');
      g.player.teleport(ev.spot.x, ev.spot.z + Math.sign(ev.spot.z - ev.venue.z) * 2, 0);
    });
    await page.waitForFunction(() => window.__game.interactable && /Live in the Park/.test(window.__game.interactable.label), null, { timeout: 20000 * SLOW });
    await key(page, 'KeyE');
    await shot('event-concert-menu');
    const before = await page.evaluate(() => Math.round(window.__game.state.needs.fun));
    await page.locator('.btn.answer').first().click();
    await wait(1800);
    const after = await page.evaluate(() => ({ fun: Math.round(window.__game.state.needs.fun), joined: window.__game.state.stats.cityEvents }));
    console.log('concert fun', before, '->', JSON.stringify(after));
    await visit('farmers', 5, 10, 'farmers', 4);
    await visit('nightmarket', 3, 20, 'nightmarket', 2);
    await visit('festival', 6, 14, 'festival', 2);
    const news = await page.evaluate(() => window.__game.state.news.filter((n) => /today at/.test(n.title)).map((n) => n.title));
    console.log('news', JSON.stringify(news));
  },
  /** Parks and street life: playground, food cart, busker, sitting on a bench. */
  async park({ page, shot, wait }) {
    await startLife(page, wait);
    await page.evaluate(() => {
      const g = window.__game;
      g.settings.set('autoQuality', false);
      g.settings.set('graphics', 'medium');
      g.weather.force = 'clear';
      g.state.time.total = 13 * 60;
      const b = g.city.blocks.find((x) => x.kind === 'park');
      g.player.teleport(b.cx + 5, b.cz + 6, 0.7);
      g.cam.snapBehind(0.75);
      g.cam.pitch = 0.32;
      g.cam.dist = 13;
      g.cam._init = false;
    });
    await wait(2500);
    await shot('park-playground');
    const s = await page.evaluate(() => {
      const g = window.__game;
      const v = g.city.vendors[0];
      g.player.teleport(v.x + 0.2, v.z + 1.8, Math.PI);
      g.cam.snapBehind(Math.PI + 0.4);
      g.cam.pitch = 0.2;
      g.cam.dist = 6;
      g.cam._init = false;
      return { vendors: g.city.vendors.length, buskers: g.city.buskers.length };
    });
    console.log('spots', JSON.stringify(s));
    await wait(1500);
    await shot('park-cart');
    await key(page, 'KeyE');
    await page.click('text=Hot dog');
    await wait(500);
    const hunger = await page.evaluate(() => Math.round(window.__game.state.needs.hunger));
    console.log('hunger after hot dog', hunger);
    await page.evaluate(() => {
      const g = window.__game;
      const b = g.city.buskers[0];
      g.player.teleport(b.x + Math.sin(b.ry) * 1.8, b.z + Math.cos(b.ry) * 1.8, b.ry + Math.PI);
      g.cam.snapBehind(b.ry + Math.PI + 0.4);
      g.cam._init = false;
    });
    await wait(1500);
    await shot('park-busker');
    await key(page, 'KeyE');
    await page.click('text=Drop a tip');
    await wait(1200);
    // sit on a bench
    await page.evaluate(() => {
      const g = window.__game;
      console.log('overlays before bench: ' + g.overlays.map((o) => o.el.className).join(','));
      g.closeAllOverlays();
      const b = g.city.benchSpots[0];
      g.player.teleport(b.x + Math.sin(b.ry) * 0.9, b.z + Math.cos(b.ry) * 0.9, b.ry + Math.PI);
      g.cam.snapBehind(b.ry + 2.5);
      g.cam._init = false;
    });
    await page.waitForFunction(() => window.__game.interactable && window.__game.interactable.label === 'Sit on the bench', null, { timeout: 15000 * SLOW });
    const label = await page.evaluate(() => {
      const g = window.__game;
      const p = g.player.pos;
      return JSON.stringify({ cur: g.interactable && g.interactable.label, found: g.findInteractable()?.label, sitting: g.player.sitting, mode: g.mode, ov: g.overlays.length, fading: g.fading, inside: !!g.inside, drive: !!g.vehicles.driving });
    });
    await key(page, 'KeyE');
    await wait(1200);
    await shot('park-bench');
    const sit = await page.evaluate(() => ({ sitting: window.__game.player.sitting, tips: window.__game.state.stats.buskerTips }));
    console.log('bench', label, JSON.stringify(sit));
    await key(page, 'KeyW');
    console.log('stood up', await page.evaluate(() => !window.__game.player.sitting));
  },
  /** Dogs on leashes, pigeons that scatter, birds overhead, ducks in a park. */
  /** Actions (X): dance, cheer, jumping jacks, phone call, sit on the ground, selfie. */
  async emotes({ page, shot, wait }) {
    await startLife(page, wait);
    await page.evaluate(() => {
      const g = window.__game;
      g.weather.force = 'clear';
      g.state.time.total = 12 * 60;
      g.cam.snapBehind(g.player.heading + Math.PI);
      g.cam.pitch = 0.1;
      g.cam.dist = 3.6;
    });
    await key(page, 'KeyX', 700);
    await page.waitForSelector('.emote-grid');
    await shot('emotes-menu');
    for (const name of ['Dance', 'Cheer', 'Jumping jacks', 'Take a phone call']) {
      if (!(await page.locator('.emote-grid').count())) await key(page, 'KeyX', 700);
      await page.click(`.emote-grid button:has-text("${name}")`);
      await wait(1600);
      const em = await page.evaluate(() => window.__game.player.emote && window.__game.player.emote.id);
      console.log(name, em);
      await shot('emote-' + name.split(' ')[0].toLowerCase());
    }
    await page.keyboard.down('KeyW');
    await wait(2000);
    await page.keyboard.up('KeyW');
    console.log('after moving', await page.evaluate(() => window.__game.player.emote));
  },
  /** Sitting: on a park bench, on the sofa at home, on a dining chair in a café. */
  async sit({ page, shot, wait }) {
    await startLife(page, wait);
    await page.evaluate(() => {
      const g = window.__game;
      g.weather.force = 'clear';
      g.state.time.total = 12 * 60;
      const b = g.city.benchSpots.find((s) => !s.y) || g.city.benchSpots[0];
      g.sitOn(b);
      g.cam.snapBehind(b.ry + Math.PI + 0.9);
      g.cam.pitch = 0.15;
      g.cam.dist = 3.2;
      window.__bench = b;
    });
    await wait(1500);
    const s1 = await page.evaluate(() => ({ pos: [window.__game.player.pos.x - window.__bench.x, window.__game.player.pos.z - window.__bench.z].map((v) => v.toFixed(2)), heading: window.__game.player.heading.toFixed(2), ry: window.__bench.ry.toFixed(2) }));
    console.log('bench', JSON.stringify(s1));
    await shot('sit-bench');
    await page.evaluate(() => {
      const g = window.__game;
      g.player.sitting = false;
      g.state.home.type = 'apartment';
      g.state.home.layout = null;
      g.enterPlace(g.homePlace(), true);
    });
    await wait(800);
    const sofa = await page.evaluate(() => {
      const g = window.__game;
      const pt = g.interior.points.find((p) => p.use === 'relax');
      if (!pt) return null;
      g.player.teleport(pt.x, pt.z, 0);
      return { item: pt.item.id };
    });
    console.log('sofa', JSON.stringify(sofa));
    await page.waitForFunction(() => window.__game.interactable && /Relax/.test(window.__game.interactable.label), null, { timeout: 8000 * SLOW });
    await page.evaluate(() => window.__game.interactable.action());
    await wait(1200);
    await page.evaluate(() => {
      const g = window.__game;
      g.cam.snapBehind(g.player.heading + Math.PI + 0.7);
      g.cam.pitch = 0.35;
      g.cam.dist = 4;
    });
    await wait(600);
    await shot('sit-sofa');
    console.log('sitting after relax', await page.evaluate(() => window.__game.player.sitting));
    // a café table
    await page.evaluate(() => {
      const g = window.__game;
      g.standUp();
      g.leaveInterior(true);
      const cafe = g.city.places.find((p) => p.type === 'restaurant');
      g.state.time.total = Math.floor(g.state.time.total / 1440) * 1440 + 13 * 60;
      g.placePlayerAt(cafe);
      g.enterPlace(cafe, true);
      const pt = g.interior.points.find((p) => p.use === 'sit');
      g.player.teleport(pt.x, pt.z, 0);
    });
    await page.waitForFunction(() => window.__game.interactable && /Sit down/.test(window.__game.interactable.label), null, { timeout: 8000 * SLOW });
    await page.evaluate(() => window.__game.interactable.action());
    await wait(600);
    await page.evaluate(() => {
      const g = window.__game;
      g.cam.snapBehind(g.player.heading + Math.PI + 0.8);
      g.cam.pitch = 0.4;
      g.cam.dist = 5;
    });
    await wait(800);
    console.log('chair', JSON.stringify(await page.evaluate(() => ({ sitting: window.__game.player.sitting, lift: window.__game.player.sitLift, seatedNPCs: window.__game.npcs.indoor.filter((a) => a.sit).length }))));
    await shot('sit-chair');
  },
  /** Subway: down to the platform, the train pulls in, ride, come up elsewhere; Chicago's L is elevated. */
  async subway({ page, shot, wait }) {
    await startLife(page, wait);
    const s0 = await page.evaluate(() => {
      const g = window.__game;
      g.state.money.checking = 500;
      g.state.time.total = 9 * 60;
      const st = g.city.places.find((p) => p.station);
      g.placePlayerAt(st);
      g.enterPlace(st, true);
      const L = g.inside.layout;
      g.player.teleport(17, 6.6, Math.PI);
      g.cam.snapBehind(Math.PI + 0.25);
      g.cam.pitch = 0.45;
      g.cam.dist = 8;
      // the next train is due right away
      g.subway.state = 'away';
      g.subway.t = 0.1;
      return { station: st.name, layout: [L.w, L.d], train: !!g.subway.train, uses: g.interior.points.map((p) => p.use) };
    });
    console.log('platform', JSON.stringify(s0));
    await page.waitForFunction(() => window.__game.subway.doorsOpen(), null, { timeout: 60000 * SLOW });
    await wait(500);
    await shot('subway-platform');
    await page.waitForFunction(() => window.__game.interactable && /Board/.test(window.__game.interactable.label), null, { timeout: 8000 * SLOW });
    await page.evaluate(() => window.__game.interactable.action());
    await page.waitForSelector('.dialog button');
    await page.locator('.dialog button').first().click();
    await wait(1500);
    const s1 = await page.evaluate(() => ({ inside: window.__game.inside && window.__game.inside.place.type, ride: !!window.__game.subway.ride }));
    console.log('on the train', JSON.stringify(s1));
    await page.evaluate(() => {
      const g = window.__game;
      g.cam.snapBehind(Math.PI + 0.3);
      g.cam.pitch = 0.5;
      g.cam.dist = 6;
    });
    await wait(800);
    await shot('subway-ride');
    await page.waitForFunction(() => !window.__game.inside && !window.__game.fading, null, { timeout: 90000 * SLOW });
    const s2 = await page.evaluate(() => {
      const g = window.__game;
      const near = g.city.places.filter((p) => p.station).map((p) => [p.name, Math.round(Math.hypot(p.x - g.player.pos.x, p.z - g.player.pos.z))]).sort((a, b) => a[1] - b[1])[0];
      return { outside: !g.inside, nearestStation: near, cash: Math.round(g.state.money.checking) };
    });
    console.log('arrived', JSON.stringify(s2));
    // Chicago: the L runs overhead
    await startLife(page, wait, 'Chicago');
    await page.evaluate(() => {
      const g = window.__game;
      g.state.time.total = 12 * 60;
      const st = g.city.places.find((p) => p.station);
      g.placePlayerAt(st);
      // across the street, looking back at the raised platform
      const face = Math.atan2(-st.nx, -st.nz);
      g.player.teleport(st.doorX + st.nx * 8 + st.nz * 6, st.doorZ + st.nz * 8 - st.nx * 6, face + 0.5);
      g.cam.snapBehind(face + 0.5);
      g.cam.pitch = 0.35;
      g.cam.dist = 16;
      g.playerRig.group.visible = false;
    });
    await wait(1500);
    await shot('subway-L-street');
    await page.evaluate(() => (window.__game.playerRig.group.visible = true));
    await page.evaluate(() => {
      const g = window.__game;
      const st = g.city.places.find((p) => p.station);
      g.enterPlace(st, true);
      g.player.teleport(17, 6.6, Math.PI);
      g.cam.snapBehind(Math.PI + 0.25);
      g.cam.pitch = 0.4;
      g.subway.state = 'away';
      g.subway.t = 0.1;
    });
    await page.waitForFunction(() => window.__game.subway.doorsOpen(), null, { timeout: 60000 * SLOW });
    await shot('subway-L-platform');
  },
  /** The bridge: walk out from the promenade, sit on a bench, take in the view. */
  async bridge({ page, shot, wait }) {
    await startLife(page, wait);
    const info = await page.evaluate(() => {
      const g = window.__game;
      g.weather.force = 'clear';
      g.state.time.total = 17 * 60;
      const b = g.city.bridge;
      // on the promenade beside the bridge, looking out along it
      const out = Math.atan2(b.ox, b.oz);
      const sx = b.ox ? b.ox * (b.start - 6) : b.along - 18;
      const sz = b.ox ? b.along - 18 : b.oz * (b.start - 6);
      g.player.teleport(sx, sz, out + 0.6);
      g.cam.snapBehind(out + 0.55);
      g.cam.pitch = 0.0;
      g.cam.dist = 6;
      return { name: b.name, side: b.side, style: b.style };
    });
    console.log('bridge', JSON.stringify(info));
    await wait(2500);
    await shot('bridge-from-shore');
    // walk on: start at the foot of the ramp and walk forward
    await page.evaluate(() => {
      const g = window.__game;
      const b = g.city.bridge;
      const out = Math.atan2(b.ox, b.oz);
      const x = b.ox ? b.ox * (b.start - 2) : b.along;
      const z = b.ox ? b.along : b.oz * (b.start - 2);
      g.player.teleport(x, z, out);
      g.cam.snapBehind(out);
      g.cam.pitch = 0.1;
    });
    await page.keyboard.down('KeyW');
    await wait(6000);
    await page.keyboard.up('KeyW');
    const walked = await page.evaluate(() => {
      const g = window.__game;
      const b = g.city.bridge;
      const o = b.ox ? g.player.pos.x * b.ox : g.player.pos.z * b.oz;
      return { pastShore: (o - b.start).toFixed(1), y: g.player.pos.y.toFixed(2) };
    });
    console.log('walked onto the bridge', JSON.stringify(walked));
    // midspan between the towers
    await page.evaluate(() => {
      const g = window.__game;
      const b = g.city.bridge;
      const out = Math.atan2(b.ox, b.oz);
      g.player.teleport(b.mid.x, b.mid.z, out + Math.PI);
      g.cam.snapBehind(out + Math.PI + 0.2);
      g.cam.pitch = 0.05;
      g.cam.dist = 6;
    });
    await wait(1500);
    const mid = await page.evaluate(() => ({ y: window.__game.player.pos.y.toFixed(2) }));
    console.log('midspan', JSON.stringify(mid));
    await shot('bridge-midspan');
    // the lookout
    await page.evaluate(() => {
      const g = window.__game;
      const b = g.city.bridge;
      g.player.teleport(b.lookout.x, b.lookout.z, Math.atan2(b.ox, b.oz));
    });
    await page.waitForFunction(() => window.__game.interactable && /view/.test(window.__game.interactable.label), null, { timeout: 8000 * SLOW });
    await page.evaluate(() => window.__game.interactable.action());
    await wait(1500);
    console.log('view', await page.evaluate(() => window.__game.state.stats.bridgeViews));
    // a bench on the bridge
    const bench = await page.evaluate(() => {
      const g = window.__game;
      const b = g.city.bridge;
      const spot = g.city.benchSpots.find((s) => Math.hypot(s.x - b.mid.x, s.z - b.mid.z) < 200 && s.y > 1);
      if (!spot) return null;
      g.sitOn(spot);
      return { y: g.player.pos.y.toFixed(2), sitting: g.player.sitting };
    });
    console.log('bench', JSON.stringify(bench));
    // night
    await page.evaluate(() => {
      const g = window.__game;
      g.player.sitting = false;
      g.state.time.total = Math.floor(g.state.time.total / 1440) * 1440 + 22 * 60;
      const b = g.city.bridge;
      const out = Math.atan2(b.ox, b.oz);
      const sx = b.ox ? b.ox * (b.start - 6) : b.along - 30;
      const sz = b.ox ? b.along - 30 : b.oz * (b.start - 6);
      g.player.teleport(sx, sz, out + 0.6);
      g.cam.snapBehind(out + 0.5);
      g.cam.pitch = 0.0;
    });
    await wait(2500);
    await shot('bridge-night');
  },
  /** Rooftop parties at night under string lights. */
  async roofs({ page, shot, wait }) {
    await startLife(page, wait);
    const info = await page.evaluate(() => {
      const g = window.__game;
      g.weather.force = 'clear';
      g.state.time.total = 21 * 60 + 30;
      const r = g.city.roofGardens[0];
      if (!r) return null;
      // out in the street beside the block, looking up at the roof
      const c = g.city;
      const j = Math.floor((r.z + c.half - c.K.ROAD) / c.K.PITCH);
      const rz = c.roadCenter(j);
      g.player.teleport(r.x + 10, rz, 0);
      const face = Math.atan2(r.x - (r.x + 10), r.z - rz);
      g.cam.snapBehind(face);
      g.cam.pitch = -0.55;
      g.cam.dist = 5;
      return { roofs: g.city.roofGardens.length, y: r.y.toFixed(1) };
    });
    console.log('roof gardens', JSON.stringify(info));
    await page.waitForFunction(() => window.__game.roofParties.live.size > 0, null, { timeout: 20000 * SLOW });
    await wait(2500);
    await shot('roof-party');
  },
  /** Doormen at the hotel, banks and finance towers. */
  async doormen({ page, shot, wait }) {
    await startLife(page, wait);
    await page.evaluate(() => {
      const g = window.__game;
      g.weather.force = 'clear';
      g.state.time.total = 10 * 60;
      const s = g.doormen.spots.find((q) => q.p.type === 'hotel') || g.doormen.spots[0];
      const face = Math.atan2(-s.p.nx, -s.p.nz);
      g.player.teleport(s.x + s.p.nx * 1.4, s.z + s.p.nz * 1.4, face);
      g.cam.snapBehind(face + 0.5);
      g.cam.pitch = 0.15;
      g.cam.dist = 3.5;
    });
    await page.waitForFunction(() => /doorman/.test(window.__game.interactable?.label || ''), null, { timeout: 20000 * SLOW });
    await page.evaluate(() => window.__game.interactable.action());
    await wait(1500);
    await shot('doorman');
    console.log('doormen', await page.evaluate(() => window.__game.doormen.spots.map((q) => q.p.name).join(', ')));
  },
  /** Hail a taxi at the kerb. */
  async hail({ page, shot, wait }) {
    await startLife(page, wait);
    await page.evaluate(() => {
      const g = window.__game;
      g.weather.force = 'clear';
      g.state.time.total = 13 * 60;
      // the north kerb of a block well away from any door
      const b = g.city.blocks.find((q) => q.kind === 'park' && q.j > 0);
      g.player.teleport(b.cx + 3, b.z0 + 0.6, Math.PI);
    });
    await page.waitForFunction(() => /Hail a taxi/.test(window.__game.interactable?.label || ''), null, { timeout: 15000 * SLOW });
    await page.evaluate(() => window.__game.interactable.action());
    await page.waitForFunction(() => /Get in the taxi/.test(window.__game.interactable?.label || ''), null, { timeout: 60000 * SLOW });
    await page.evaluate(() => {
      const g = window.__game;
      g.cam.snapBehind(Math.PI + 1.3);
      g.cam.pitch = 0.2;
      g.cam.dist = 5;
    });
    await wait(1200);
    await shot('hail-taxi');
    await page.evaluate(() => window.__game.interactable.action());
    await page.waitForSelector('.dialog:has-text(\"Where to\")');
    await page.click('.dialog .btn >> nth=0');
    await page.waitForFunction(() => window.__game.ride && window.__game.ride.t > 2, null, { timeout: 60000 * SLOW });
    await page.evaluate(() => {
      const g = window.__game;
      g.cam.snapBehind(g.ride.s.ry + 1.2);
      g.cam.pitch = 0.12;
      g.cam.dist = 4.5;
    });
    await wait(800);
    await shot('taxi-ride');
    const banner = await page.evaluate(() => {
      const b = document.querySelector('.ride-banner');
      return b && !b.classList.contains('hidden') ? b.textContent : '';
    });
    console.log('ride banner:', banner);
    if (!/To /.test(banner)) throw new Error('no destination banner during the taxi ride');
    // at the other end the cab pulls up at the kerb and you step out
    await page.waitForFunction(() => window.__game.ride?.arrive && window.__game.ride.t > 2.6 && !window.__game.fading, null, { timeout: 90000 * SLOW });
    await shot('taxi-dropoff');
    await page.waitForFunction(() => !window.__game.ride, null, { timeout: 60000 * SLOW });
    const out = await page.evaluate(() => {
      const g = window.__game;
      const p = g.player.pos;
      return { sitting: g.player.sitting, cabLeaving: !!g.cabOff, ground: +g.city.groundY(p.x, p.z).toFixed(2) };
    });
    console.log('dropped off', JSON.stringify(out));
    if (out.sitting || !out.cabLeaving) throw new Error('taxi drop-off did not finish');
    await wait(1500);
    await shot('taxi-out');
  },
  /** Map: search for places, hover / click to name what's there. */
  async mapsearch({ page, shot, wait }) {
    await startLife(page, wait);
    await page.keyboard.press('KeyM');
    await page.waitForSelector('.map-search');
    await wait(500);
    const labels = await page.evaluate(() => window.__game.map.labelStats);
    console.log('district labels', JSON.stringify(labels));
    if (!labels || labels.covered > 0) throw new Error('district labels cover map icons');
    await shot('map-labels');
    // the transit layer: stations plus every bus stop, named after what is nearby
    await page.click('.map-filter .chip:has-text("Transit")');
    await wait(500);
    const stops = await page.$$eval('.map-place', (e) => e.filter((x) => x.textContent.includes('🚏')).length);
    const tl = await page.evaluate(() => window.__game.map.labelStats);
    console.log('transit: bus stops listed', stops, JSON.stringify(tl));
    if (!stops) throw new Error('no bus stops on the transit layer');
    if (!tl || tl.covered > 0) throw new Error('district labels cover transit icons');
    await shot('map-transit');
    await page.click('.map-filter .chip:has-text("Key places")');
    await page.fill('.map-search', 'pizza');
    await wait(600);
    const n = await page.$$eval('.map-results .map-place', (e) => e.length);
    if (!n) throw new Error('search found nothing for pizza');
    console.log('pizza results', n);
    const box = await (await page.$('.map-canvas')).boundingBox();
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
    await wait(400);
    const tip = await page.$eval('.map-tip', (e) => e.textContent);
    if (!tip) throw new Error('no hover name');
    console.log('hover:', tip);
    await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.4);
    await wait(600);
    console.log('click:', await page.$eval('.map-tip', (e) => e.textContent));
    await shot('map-search');
  },
  /** Litter, bag piles at the kerb and overflowing bins at night; pick one up. */
  async trash({ page, shot, wait }) {
    await startLife(page, wait);
    const info = await page.evaluate(() => {
      const g = window.__game;
      g.weather.force = 'clear';
      g.state.time.total = Math.floor(g.state.time.total / 1440) * 1440 + 21.5 * 60;
      const T = g.trash;
      for (const p of T.piles) if (p.kind === 'kerb') T.setPile(p, true);
      // the kerb pile nearest the home
      const h = g.player.pos;
      const p = T.piles.filter((q) => q.kind === 'kerb').sort((a, b) => (a.x - h.x) ** 2 + (a.z - h.z) ** 2 - ((b.x - h.x) ** 2 + (b.z - h.z) ** 2))[0];
      const sx = p.x + p.nx * 2.2 + p.nz * 4.5;
      const sz = p.z + p.nz * 2.2 - p.nx * 4.5;
      g.player.teleport(sx, sz, Math.atan2(p.x - sx, p.z - sz));
      T.refresh(g.player.pos);
      return { litter: T.litter.length, on: T.onCount, piles: T.piles.length, bags: T.meshes[5].count, near: T.near.length };
    });
    console.log('trash', JSON.stringify(info));
    await page.evaluate(() => {
      const g = window.__game;
      g.cam.snapBehind(g.player.heading);
      g.cam.pitch = 0.35;
      g.cam.dist = 6;
    });
    await wait(1500);
    await shot('trash-night');
    // walk onto a bit of litter and pick it up
    await page.evaluate(() => {
      const g = window.__game;
      const T = g.trash;
      const p = g.player.pos;
      const q = T.near.map((i) => T.pieces[i]).filter((q) => q.on && q.litter && q.zone === 'walk').sort((a, b) => (a.x - p.x) ** 2 + (a.z - p.z) ** 2 - ((b.x - p.x) ** 2 + (b.z - p.z) ** 2))[0];
      g.player.teleport(q.x + 0.6, q.z, -Math.PI / 2);
    });
    await page.waitForFunction(() => /litter/.test(window.__game.interactable?.label || ''), null, { timeout: 30000 * SLOW });
    const before = await page.evaluate(() => window.__game.trash.onCount);
    await page.evaluate(() => window.__game.interactable.action());
    const after = await page.evaluate(() => window.__game.trash.onCount);
    if (after !== before - 1) throw new Error('litter not picked up');
    console.log('picked up litter', before, '->', after);
    // the 50th piece earns Clean Streets
    const ach = await page.evaluate(() => {
      const g = window.__game;
      g.state.flags.litterTotal = 48;
      const T = g.trash;
      const left = T.near.map((i) => T.pieces[i]).filter((x) => x.on && x.litter);
      T.pickUp(left[0]);
      T.pickUp(left[1]);
      return { total: g.state.flags.litterTotal, unlocked: g.state.achievements.clean_streets != null };
    });
    console.log('clean streets', JSON.stringify(ach));
    if (!ach.unlocked) throw new Error('Clean Streets not unlocked');
  },
  /** Morning clean-up: the garbage truck crew collects a pile, the washer sprays, porters sweep. */
  async cleanup({ page, shot, wait }) {
    await startLife(page, wait);
    // the headless sim crawls, so step the crews directly
    const step = (secs, until) =>
      page.evaluate(
        ([secs, until]) => {
          const g = window.__game;
          const stop = until ? new Function('g', 'return ' + until) : () => false;
          for (let t = 0; t < secs; t += 0.05) {
            g.cleaning.update(0.05, g.player.pos, false);
            g.trash.update(0.05, g.player.pos, false);
            if (stop(g)) return t;
          }
          return -1;
        },
        [secs, until],
      );
    await page.evaluate(() => {
      const g = window.__game;
      g.weather.force = 'clear';
      g.state.time.total = Math.floor(g.state.time.total / 1440) * 1440 + 6.5 * 60;
      const T = g.trash;
      for (const p of T.piles) T.setPile(p, true);
      T.dirty = true;
      const h = g.player.pos;
      const p = T.piles.filter((q) => q.kind === 'kerb').sort((a, b) => (a.x - h.x) ** 2 + (a.z - h.z) ** 2 - ((b.x - h.x) ** 2 + (b.z - h.z) ** 2))[0];
      window.__pile = p;
      const C = g.cleaning;
      C.despawn('garbage');
      C.despawn('washer');
      C.cool.washer = 1e9;
      const R = C.routeFor(p);
      C.spawn('garbage', g.player.pos, R);
      // watch from the same pavement, a little behind the truck
      const sx = p.x - R.fx * 9 - p.nx * 1.2;
      const sz = p.z - R.fz * 9 - p.nz * 1.2;
      g.player.teleport(sx, sz, Math.atan2(p.x - sx, p.z - sz));
    });
    const t1 = await step(60, "g.cleaning.garbage?.crew.some((w) => w.state === 'back')");
    console.log('crew carrying after', t1.toFixed(1), 's');
    if (t1 < 0) throw new Error('the crew never picked up a bag');
    await page.evaluate(() => {
      const g = window.__game;
      g.cam.snapBehind(g.player.heading + 0.25);
      g.cam.pitch = 0.22;
      g.cam.dist = 5;
    });
    await wait(1000);
    await shot('garbage-crew');
    const t2 = await step(120, 'window.__pile.done === g.trash.nightKey()');
    console.log('pile collected after', t2.toFixed(1), 's more');
    if (t2 < 0) throw new Error('pile never collected');
    // the washer
    await page.evaluate(() => {
      const g = window.__game;
      const C = g.cleaning;
      C.despawn('garbage');
      C.cool.garbage = 1e9;
      C.spawn('washer', g.player.pos);
    });
    const t3 = await step(40, 'g.cleaning.wet.length > 3');
    console.log('wet strips after', t3.toFixed(1), 's');
    if (t3 < 0) throw new Error('no wet road behind the washer');
    await page.evaluate(() => {
      const g = window.__game;
      const T = g.cleaning.washer;
      const x = T.g.position.x - T.R.rx * 8 + T.R.fx * 9;
      const z = T.g.position.z - T.R.rz * 8 + T.R.fz * 9;
      g.player.teleport(x, z, Math.atan2(T.g.position.x - x, T.g.position.z - z));
      g.cam.snapBehind(g.player.heading);
      g.cam.pitch = 0.22;
      g.cam.dist = 6;
    });
    await wait(1200);
    await shot('street-washer');
    await step(5);
    console.log('porters', await page.evaluate(() => window.__game.cleaning.porters.length));
  },
  /** The hiking hills: walk to the trailhead, then the summit. */
  async hills({ page, shot, wait }) {
    await startLife(page, wait);
    const info = await page.evaluate(() => {
      const g = window.__game;
      g.weather.force = 'clear';
      g.state.time.total = Math.floor(g.state.time.total / 1440) * 1440 + 10 * 60;
      const H = g.city.hills;
      if (!H) return null;
      const t = H.trail[2];
      g.player.teleport(t.x, t.z, Math.atan2(H.summit.x - t.x, H.summit.z - t.z));
      return { side: H.side, top: H.top, trail: H.trail.length, y: g.city.groundY(H.summit.x, H.summit.z) };
    });
    if (!info) throw new Error('no hills in this city');
    console.log('hills', JSON.stringify(info));
    await page.evaluate(() => {
      const g = window.__game;
      g.cam.snapBehind(g.player.heading);
      g.cam.pitch = 0.18;
      g.cam.dist = 7;
    });
    await wait(2500);
    await shot('hills-trailhead');
    await page.evaluate(() => {
      const g = window.__game;
      const H = g.city.hills;
      const t = H.trail[H.trail.length - 4];
      g.player.teleport(t.x, t.z, Math.atan2(H.trailhead.x - t.x, H.trailhead.z - t.z));
    });
    await page.waitForFunction(() => window.__game.state.flags.summitDay !== undefined, null, { timeout: 60000 * SLOW });
    console.log('summit reached; y', await page.evaluate(() => window.__game.player.pos.y));
    const ach = await page.evaluate(() => ({ summit: window.__game.state.achievements.summit != null, cities: window.__game.state.flags.summitCities }));
    console.log('summit achievement', JSON.stringify(ach));
    if (!ach.summit) throw new Error('Top of the Trail not unlocked');
    await page.evaluate(() => {
      const g = window.__game;
      g.cam.snapBehind(g.player.heading);
      g.cam.pitch = 0.3;
      g.cam.dist = 8;
    });
    await wait(1500);
    await shot('hills-summit');
  },
  /** Balance safety nets: sent home early, too tired for activities, woken by hunger, promotion tenure. */
  async tired({ page, wait }) {
    await startLife(page, wait);
    const out = await page.evaluate(async () => {
      const g = window.__game;
      const sim = g.sim;
      const st = g.state;
      const { doActivity, sleep } = await import('/src/sim/Activities.js');
      sim.jobs.hire('hospitality', 0);
      // 1) a shift on an empty tank ends early instead of in the ER
      const day = Math.floor(st.time.total / 1440);
      const def = sim.jobs.levelDef();
      st.time.total = day * 1440 + def.hours[0] * 60 + 5;
      st.needs.energy = 25;
      st.needs.hunger = 80;
      const er0 = st.stats.fainted;
      const shift = sim.jobs.workShift(null);
      // 2) activities are refused when you are spent
      st.needs.energy = 2;
      const game = doActivity(sim, 'game', { atHome: true });
      // 3) hunger wakes you before it hurts
      st.needs.energy = 40;
      st.needs.hunger = 14;
      const slept = sleep(sim, 9, 1);
      // 4) promotions wait for time in the role
      st.job.perf = 120;
      const rev = sim.jobs.review();
      return { early: shift?.early, hours: shift?.hours?.toFixed(2), fainted: st.stats.fainted - er0, refused: !game.ok && game.reason, slept, hungerAfter: Math.round(st.needs.hunger), review: rev.blocked || rev.promoted };
    });
    console.log('tired', JSON.stringify(out));
    if (!out.early || out.fainted || !out.refused || out.slept >= 9 || !String(out.review).includes('more days')) throw new Error('balance safety nets failed');
  },
  /** Winter is the holiday season: lights wrapped round the street trees, glowing after dark. */
  async holiday({ page, shot, wait }) {
    await startLife(page, wait, process.env.CITY || 'New York');
    const r = await page.evaluate(async () => {
      const g = window.__game;
      g.weather.force = 'clear';
      // the first evening of winter: the city redresses for the season
      g.state.time.total = 84 * 1440 + 21 * 60;
      g.checkSeason?.();
      for (let i = 0; i < 240 && (g.city.season !== 'winter' || g.fading); i++) await new Promise((res) => setTimeout(res, 500));
      let bulbs = 0;
      let chunks = 0;
      let octa = 0;
      g.city.group.traverse((o) => {
        if (o.isPoints && o.userData.bulbs) (bulbs += o.userData.bulbs), chunks++;
        if (o.isInstancedMesh && o.geometry.type === 'OctahedronGeometry') octa += o.count;
      });
      const p = g.player.pos;
      g.cam.pitch = 0.12;
      g.cam.dist = 8;
      return { season: g.city.season, bulbs, chunks, octa, x: Math.round(p.x) };
    });
    console.log('holiday', JSON.stringify(r));
    if (!r.bulbs) throw new Error('no holiday lights in winter');
    if (r.octa) throw new Error('holiday bulbs are still triangle meshes');
    await wait(2000);
    const tris = await page.evaluate(() => {
      const i = window.__game.renderer.info.render;
      return { tris: Math.round(i.triangles / 1000) + 'k', points: i.points, calls: i.calls };
    });
    console.log('holiday render', JSON.stringify(tris));
    await shot('holiday-lights');
  },
  /** Thunderstorms: heavy rain, lightning flashes and thunder; the phone shows the forecast. */
  async storm({ page, shot, wait }) {
    await startLife(page, wait);
    await page.evaluate(() => {
      const g = window.__game;
      g.weather.force = 'storm';
      g.state.time.total = Math.floor(g.state.time.total / 1440) * 1440 + 17 * 60;
      g.cam.pitch = 0.1;
    });
    await wait(2500);
    // the next bolt now, then catch the flash on screen
    await page.evaluate(() => (window.__game.weather.boltT = 0));
    await page.waitForFunction(() => window.__game.weather.flash > 0.2, null, { timeout: 30000 * SLOW });
    await shot('storm-flash');
    const r = await page.evaluate(() => {
      const g = window.__game;
      return { wet: g.weather.wet, bolts: g.weather.bolts, rain: +g.weather.rainAmt.toFixed(2), label: g.locationLabel() };
    });
    await page.waitForFunction(() => window.__game.weather.thunders.length === 0, null, { timeout: 30000 * SLOW });
    await page.evaluate(() => window.__game.phone.open());
    await page.waitForSelector('.forecast .fc');
    const fc = await page.$$eval('.forecast .fc', (e) => e.map((x) => x.textContent));
    await shot('phone-forecast');
    console.log('storm', JSON.stringify(r), 'forecast', fc.join(' | '));
    if (!r.wet || !r.bolts || fc.length !== 4 || !/Thunderstorm/.test(fc[0])) throw new Error('storm or forecast missing');
  },
  /** Touch controls on a phone-sized screen: joystick walks, drag looks, Use enters, phone opens and closes. */
  async touch({ page, shot, wait }) {
    await startLife(page, wait);
    await page.evaluate(() => {
      const g = window.__game;
      g.settings.set('touch', 'on');
      g.applySettings();
      g.weather.force = 'clear';
    });
    await page.setViewportSize({ width: 844, height: 390 });
    await wait(800);
    const on = await page.evaluate(() => {
      // count vibration ticks from the buttons
      window.__buzz = 0;
      navigator.vibrate = () => (window.__buzz++, true);
      return document.body.classList.contains('touch-ui') && !!document.querySelector('.touch .tbtn.t-use');
    });
    if (!on) throw new Error('touch UI not shown');
    await shot('touch-hud');
    // joystick: press on the left, push up
    const p0 = await page.evaluate(() => ({ x: window.__game.player.pos.x, z: window.__game.player.pos.z, yaw: window.__game.cam.yaw }));
    await page.mouse.move(150, 290);
    await page.mouse.down();
    await page.mouse.move(150, 225, { steps: 4 });
    await wait(2500);
    const walked = await page.evaluate((p) => Math.hypot(window.__game.player.pos.x - p.x, window.__game.player.pos.z - p.z), p0);
    await shot('touch-walk');
    await page.mouse.up();
    // drag on the right to look around
    await page.mouse.move(600, 150);
    await page.mouse.down();
    await page.mouse.move(700, 150, { steps: 5 });
    await page.mouse.up();
    await wait(300);
    const turned = await page.evaluate((p) => Math.abs(window.__game.cam.yaw - p.yaw), p0);
    // walk up to a door and tap Use
    await page.evaluate(() => {
      const g = window.__game;
      const p = g.homePlace();
      g.player.teleport(p.x + p.nx * 1.0, p.z + p.nz * 1.0, Math.atan2(-p.nx, -p.nz));
    });
    await page.waitForFunction(() => document.querySelector('.touch .tbtn.t-use.ready'), null, { timeout: 20000 * SLOW });
    const label = await page.$eval('.touch .tbtn.t-use', (e) => e.textContent);
    await page.click('.touch .tbtn.t-use');
    await page.waitForFunction(() => !!window.__game.inside && !window.__game.fading, null, { timeout: 30000 * SLOW });
    // phone button opens the phone; the close button shuts it
    await page.click('.touch .tbtn.t-phone');
    await page.waitForFunction(() => window.__game.phone.isOpen(), null, { timeout: 10000 * SLOW });
    await wait(500);
    await shot('touch-phone');
    await page.click('.touch .tbtn.t-close');
    await page.waitForFunction(() => !window.__game.phone.isOpen(), null, { timeout: 10000 * SLOW });
    const buzz = await page.evaluate(() => window.__buzz);
    console.log('touch', JSON.stringify({ walked: +walked.toFixed(1), turned: +turned.toFixed(2), label, inside: true, buzz }));
    if (!buzz) throw new Error('touch buttons did not vibrate');
    if (walked < 1 || turned < 0.05) throw new Error('joystick or look drag did nothing');
  },
  /** Workplaces with their own interiors: tech floor, trading floor, real estate agency, bank hall. */
  async offices({ page, shot, wait }) {
    await startLife(page, wait);
    const SIG = { office_tech: 'server_rack', office_finance: 'ticker_wall', realestate: 'model_city', bank: 'vault_door' };
    for (const [type, sig] of Object.entries(SIG)) {
      const r = await page.evaluate(
        ([t, s]) => {
          const g = window.__game;
          g.state.time.total = Math.floor(g.state.time.total / 1440) * 1440 + 11 * 60;
          if (g.inside) g.leaveInterior(true);
          const p = g.city.places.find((q) => q.type === t);
          g.enterPlace(p, true);
          const L = g.inside.layout;
          const ids = L.items.map((it) => it.id);
          g.player.teleport(L.w / 2, L.d - 1.2, Math.PI);
          g.cam.snapBehind(Math.PI);
          g.cam.pitch = 0.75;
          g.cam.dist = 9;
          return { type: t, w: L.w, d: L.d, items: ids.length, sig: ids.includes(s), service: L.items.some((it) => (it.use ?? '') === 'service' || ['reception', 'teller_counter'].includes(it.id)), stairs: !!L.stairs };
        },
        [type, sig],
      );
      console.log('office', JSON.stringify(r));
      if (!r.sig || !r.service) throw new Error(`${type} interior is missing its furniture`);
      await wait(1800);
      await shot('office-' + type);
    }
  },
  /** Relocation: move from New York to Chicago with a job transfer; money, investments and friends come along. */
  async oldfriends({ page, shot, wait }) {
    await startLife(page, wait);
    // a best friend from Chicago (as if you had moved away): drift, visit, invitation, hosted stay
    const r1 = await page.evaluate(() => {
      const g = window.__game;
      const st = g.state;
      const rel = g.sim.rel;
      st.time.total = g.sim.day * 1440 + 12 * 60;
      st.money.checking = 5000;
      st.relationships.ch_walt = { score: 84, met: 0, lastDay: g.sim.day - 10, today: 0, todayDay: -1, hangDay: -1 };
      const away = rel.away().map((n) => n.id);
      const before = rel.score('ch_walt');
      const save = g.sim.rng;
      g.sim.rng = () => 0.99;
      rel.daily(g.sim, g.sim.day);
      g.sim.rng = save;
      const drift = +(before - rel.score('ch_walt')).toFixed(2);
      const closed = rel.hangoutOptions('ch_walt').reason || '';
      const visited = rel.visitYou('ch_walt');
      const opts = rel.hangoutOptions('ch_walt').options || [];
      const hang = opts.includes('coffee') ? rel.hangout('ch_walt', 'coffee').ok : false;
      const invited = rel.inviteVisit('ch_walt');
      const twice = rel.inviteVisit('ch_walt');
      g.phone.open('contacts');
      return { away, drift, closed, visited, opts, hang, invited, twice };
    });
    console.log('oldfriends', JSON.stringify(r1));
    if (!r1.away.includes('ch_walt') || !(r1.drift > 0.6) || !/lives in/i.test(r1.closed) || !r1.visited || !r1.hang || !r1.invited || r1.twice) throw new Error('old friend drift / visit / invite broken');
    await page.click('.seg-btn:has-text("Messages")');
    await wait(500);
    const inbox = await page.evaluate(() => document.querySelector('.phone')?.innerText || '');
    if (!/Plan the trip/.test(inbox) || !/Meet up with/.test(inbox)) throw new Error('inbox has no trip / meet-up buttons');
    await shot('oldfriends-inbox');
    await page.evaluate(() => window.__game.travelTo('chicago', 60));
    await page.waitForFunction(() => window.__game.city.cfg.id === 'chicago' && !window.__game.fading, null, { timeout: 120000 * SLOW });
    await wait(1200);
    const r2 = await page.evaluate(() => {
      const g = window.__game;
      const st = g.state;
      const cash = st.money.checking;
      g.sim.trips.daily(g.sim);
      const free = st.money.checking === cash;
      const inTown = g.sim.rel.inTown(g.sim.rel.npc('ch_walt'));
      return { host: st.trip?.host, free, inTown, ach: st.achievements.worth_the_trip != null, used: st.messages.find((m) => m.kind === 'invite')?.used };
    });
    console.log('hosted', JSON.stringify(r2));
    if (r2.host !== 'ch_walt' || !r2.free || !r2.inTown || !r2.ach || !r2.used) throw new Error('hosted stay broken');
    await shot('oldfriends-chicago');
  },

  async romance({ page, shot, wait }) {
    await startLife(page, wait);
    // dating → partners → living together (shared household) → engaged → married
    const r = await page.evaluate(() => {
      const g = window.__game;
      const st = g.state;
      const rel = g.sim.rel;
      const sim = g.sim;
      st.time.total = sim.day * 1440 + 12 * 60;
      st.money.checking = 80000;
      if (st.home.type === 'couch') Object.assign(st.home, { type: 'room', rent: 900 });
      const id = rel.all[0].id;
      rel.add(id, 70);
      const rng = sim.rng;
      sim.rng = () => 0;
      const asked = rel.askDate(id).ok;
      sim.rng = rng;
      const out = { asked, stages: [rel.stageOf(id)?.id] };
      const R = rel.rel(id);
      out.wait1 = rel.nextStep(id)?.reason;
      R.score = 90;
      for (let i = 0; i < 2; i++) {
        R.hangDay = -1;
        rel.hangout(id, 'coffee');
      }
      out.dates = R.dates;
      out.partner = rel.nextStage(id).ok;
      out.stages.push(rel.stageOf(id)?.id);
      out.tooSoon = rel.nextStep(id)?.reason;
      const rentBefore = sim.finance.rentShare();
      R.dates = 4;
      R.stageDay -= 10;
      R.score = 95;
      out.together = rel.nextStage(id).ok;
      out.stages.push(rel.stageOf(id)?.id);
      out.rentShare = [rentBefore, sim.finance.rentShare()];
      out.utilShared = /your share/.test(sim.finance.monthlyBills().find((b) => /Utilities/.test(b.label))?.label || '');
      out.livesWith = rel.livesWith() === id;
      R.dates = 6;
      R.stageDay -= 21;
      const cash = st.money.checking;
      out.engaged = rel.nextStage(id).ok;
      out.ring = Math.round(cash - st.money.checking);
      out.stages.push(rel.stageOf(id)?.id);
      out.tooEarly = rel.wed(id, 'backyard').ok;
      R.stageDay -= 7;
      const w = rel.wed(id, 'backyard');
      out.wed = w.ok;
      out.stages.push(rel.stageOf(id)?.id);
      out.ach = st.achievements.happily_ever_after != null;
      g.phone.open('homes');
      window.__partner = id;
      return out;
    });
    console.log('romance', JSON.stringify(r));
    if (!r.asked || r.stages.join() !== 'dating,partner,together,engaged,married' || !/grow closer/.test(r.wait1 || '') || r.dates !== 2 || !/give it time|hang out/.test(r.tooSoon || '')) throw new Error('romance stages broken');
    if (r.rentShare[1] !== 0.5 || !r.utilShared || !r.livesWith || !(r.ring > 1000) || r.tooEarly || !r.wed || !r.ach) throw new Error('household / ring / wedding broken');
    await wait(600);
    const homes = await page.evaluate(() => document.querySelector('.phone')?.innerText || '');
    if (!/Living with/.test(homes)) throw new Error('Homes app does not show the shared household');
    await shot('romance-homes');
  },

  async analytics({ page, shot, wait }) {
    await startLife(page, wait);
    await page.evaluate(() => {
      const g = window.__game;
      const st = g.state;
      st.money.checking = 4000;
      st.money.savings = 6000;
      st.money.budget = { 0: { inc: { salary: 3200 }, exp: { rent: 1300, food: 420 } }, 1: { inc: { salary: 3400, tips: 200 }, exp: { rent: 1300, food: 380, fun: 300 } }, 2: { inc: { salary: 3400 }, exp: { rent: 1300, food: 400 } }, 3: { inc: { salary: 1200 }, exp: { rent: 1300 } } };
      st.money.history = Array.from({ length: 60 }, (_, i) => ({ d: i, v: 2000 + i * 120 }));
      g.phone.open('analytics');
    });
    await wait(600);
    const text = async () => page.evaluate(() => document.querySelector('.phone')?.innerText.replace(/\s+/g, ' ') || '');
    const over = await text();
    await shot('analytics-overview');
    await page.click('.seg-btn:has-text("Cash flow")');
    await wait(500);
    const flow = await text();
    await shot('analytics-flow');
    await page.click('.seg-btn:has-text("Forecast")');
    await wait(500);
    const fc = await text();
    await shot('analytics-forecast');
    console.log('analytics', over.slice(0, 120), '|', flow.match(/Savings rate[^%]*%/)?.[0], '|', fc.match(/In 12 months[^$]*\$[\d,.KkMm]+/)?.[0], fc.match(/You keep saving \S+/)?.[0]);
    if (!/Where your wealth sits/i.test(over) || !/Investments|Cash & savings/i.test(over)) throw new Error('overview missing');
    if (!/Savings rate/i.test(flow) || !/Month 3/i.test(flow)) throw new Error('cash flow missing');
    if (!/In 12 months/.test(fc) || !/You keep saving \$1,/.test(fc)) throw new Error('forecast missing or wrong');
  },

  async taxes({ page, shot, wait }) {
    await startLife(page, wait);
    const r1 = await page.evaluate(() => {
      const g = window.__game;
      const st = g.state;
      const sim = g.sim;
      st.money.checking = 20000;
      sim.jobs.hire('tech', 1);
      // one paycheck and one gig feed the year's record
      st.job.accrued = 2000;
      sim.jobs.payday();
      const side = sim.finance.earnTaxed(1000, 'hustle', 'Test gig');
      const cur = { ...st.tax.cur };
      // a year of income closes into a return
      Object.assign(st.tax.cur, { salary: 16000, side: 6000, withheld: 2600, mortgage: 5000 });
      const day = Math.ceil((sim.day + 1) / 112) * 112;
      sim.taxes.daily(sim, day);
      const due = !!st.tax.due;
      const self = sim.taxes.preview('self');
      const pro = sim.taxes.preview('pro');
      sim.rel.add('ny_marcus', 60);
      const friend = sim.taxes.financeFriend()?.id;
      g.phone.open('bank');
      return { cur, side, due, self: self.balance, pro: pro.balance, proItemized: pro.itemized, friend };
    });
    console.log('taxes', JSON.stringify(r1));
    if (!(r1.cur.salary >= 2000) || !(r1.cur.side >= 1000) || !(r1.cur.withheld > 0) || !r1.due || !(r1.pro > r1.self) || !r1.proItemized || r1.friend !== 'ny_marcus') throw new Error('tax record / return preview broken');
    await page.click('.seg-btn:has-text("Taxes")');
    await wait(600);
    const tab = await page.evaluate(() => document.querySelector('.phone')?.innerText.replace(/\s+/g, ' ') || '');
    await shot('taxes-tab');
    if (!/File your return/i.test(tab) || !/Ask Marcus/.test(tab)) throw new Error('taxes tab missing the filing options');
    await page.click('.slot:has-text("Ask Marcus") .btn');
    await wait(600);
    const r2 = await page.evaluate(() => {
      const g = window.__game;
      const st = g.state;
      const sim = g.sim;
      const filed = st.tax.history[0];
      // next year: income with too little withheld, never filed -> the tax office files with a penalty
      Object.assign(st.tax.cur, { salary: 9000, side: 20000, withheld: 900 });
      const day = (st.tax.cur.year) * 112;
      sim.taxes.daily(sim, day);
      const dueDay = st.tax.due?.dueDay;
      sim.taxes.daily(sim, dueDay + 1);
      const late = st.tax.history[0];
      return { filed: { method: filed?.method, balance: filed?.balance, friend: filed?.friend }, ach: st.achievements.on_the_books != null, late: { method: late.method, balance: late.balance, penalty: late.penalty }, due: st.tax.due };
    });
    console.log('filed', JSON.stringify(r2));
    if (r2.filed.method !== 'friend' || r2.filed.friend !== 'Marcus' || !r2.ach || r2.late.method !== 'auto' || !(r2.late.balance < 0) || !(r2.late.penalty >= 50) || r2.due) throw new Error('filing / late penalty broken');
    await shot('taxes-filed');
  },

  async lifestory({ page, shot, wait }) {
    await startLife(page, wait);
    const before = await page.evaluate(() => {
      const g = window.__game;
      const st = g.state;
      const sim = g.sim;
      sim.jobs.hire('tech', 1);
      st.stats.promoLog = [{ day: 30, career: 'tech', level: 2 }];
      st.achievements.first_paycheck = 3;
      st.profile.age = 40;
      st.money.checking = 1200000;
      st.stats.maxNetWorth = 1300000;
      st.social.followers = 2400;
      return { name: st.profile.name };
    });
    await page.keyboard.press('Escape');
    await page.waitForSelector('.pause');
    await page.click('.pause .btn:has-text("Life Story")');
    await page.waitForSelector('.life-story');
    await wait(800);
    const text = await page.evaluate(() => document.querySelector('.life-story')?.innerText.replace(/\s+/g, ' ') || '');
    await shot('lifestory');
    console.log('lifestory', text.slice(0, 260));
    if (!/Legacy Score/.test(text) || !/Hired as/.test(text) || !/Promoted to/.test(text) || !/Rankings/i.test(text) || !/retire early/i.test(text)) throw new Error('life story incomplete');
    await page.click('.btn:has-text("Retire & start a New Life")');
    await page.click('.dialog:has-text("Retire?") .btn:text-is("Retire")');
    await page.waitForSelector('.dialog:has-text("next life inherit")');
    await page.click('.dialog .btn:has-text("Inheritance")');
    await page.waitForSelector('.creator-panel', { timeout: 120000 * SLOW });
    const legacy = await page.evaluate(() => JSON.parse(localStorage.getItem('p2p.legacy.v1') || 'null'));
    await page.click('text=🎲 Random');
    await page.click('.tab:nth-child(5)');
    await page.click('text=Choose a city');
    await page.waitForSelector('.city-panel');
    await page.click('.city-card:has-text("Chicago")');
    await wait(400);
    await page.click('text=Move to');
    await page.waitForFunction(() => window.__game.mode === 'play' && window.__game.state?.cityId === 'chicago');
    await wait(1000);
    const after = await page.evaluate(() => {
      const st = window.__game.state;
      return { name: st.profile.name, legacy: st.flags.legacy, inherited: st.money.txs.find((t) => /Inheritance/.test(t.label))?.amount || 0, left: localStorage.getItem('p2p.legacy.v1') };
    });
    console.log('newlife', JSON.stringify({ before, legacy, after }));
    if (!legacy || legacy.perk !== 'inheritance' || legacy.cash !== 50000 || after.inherited !== 50000 || after.left) throw new Error('inherited perk not applied');
    await shot('lifestory-newlife');
  },

  async challenges({ page, shot, wait }) {
    await startLife(page, wait);
    const r = await page.evaluate(() => {
      const g = window.__game;
      const st = g.state;
      const sim = g.sim;
      st.money.checking = 3000;
      const ch = sim.challenges;
      // force a known set for today, then meet each target
      const D = ch.D;
      D.ids = ['litter', 'save', 'ducks'];
      D.base = { litter: st.flags.litterTotal || 0, save: st.money.savings, ducks: st.stats.ducksFed || 0 };
      D.done = {};
      const cash0 = st.money.checking;
      st.flags.litterTotal = (st.flags.litterTotal || 0) + 5;
      ch.check();
      const one = Object.keys(D.done).length;
      sim.finance.transfer('checking', 'savings', 150);
      st.stats.ducksFed = (st.stats.ducksFed || 0) + 1;
      ch.check();
      const out = { one, all: ch.today().every((t) => t.done), streak: D.streak, paid: Math.round(st.money.checking - (cash0 - 150)), stats: st.stats.challenges };
      // three more perfect days in a row grow the streak; a missed day resets it
      for (let i = 0; i < 4; i++) {
        st.time.total += 1440;
        sim.daily();
        for (const id of D.ids) D.done[id] = sim.day;
        D.streak += i < 4 ? 1 : 0;
        D.best = Math.max(D.best, D.streak);
      }
      sim.achievements.check();
      out.roll = D.ids.length;
      out.best = D.best;
      out.ach = st.achievements.on_a_roll != null;
      st.time.total += 1440 * 2;
      sim.daily();
      out.reset = D.streak;
      g.phone.open('goals');
      return out;
    });
    console.log('challenges', JSON.stringify(r));
    if (r.one !== 1 || !r.all || r.streak !== 1 || r.paid < 30 || r.roll !== 3 || !r.ach || r.reset !== 0) throw new Error('daily challenges broken');
    await wait(600);
    const today = await page.evaluate(() => document.querySelector('.phone')?.innerText.replace(/\s+/g, ' ') || '');
    if (!/Daily challenges/i.test(today) || !/Streak/.test(today)) throw new Error('Today tab missing');
    await shot('challenges-today');
    await page.click('.seg-btn:has-text("Achievements")');
    await wait(400);
    await page.click('.ach-tile >> nth=0');
    await wait(400);
    const gal = await page.evaluate(() => ({ tiles: document.querySelectorAll('.ach-tile').length, unlocked: document.querySelectorAll('.ach-tile:not(.locked)').length, detail: document.querySelector('.ach-detail')?.innerText.replace(/\s+/g, ' ') || '' }));
    console.log('gallery', JSON.stringify(gal));
    if (gal.tiles < 40 || gal.unlocked < 1 || !/Unlocked/.test(gal.detail)) throw new Error('achievements gallery broken');
    await shot('challenges-gallery');
  },

  async controls({ page, shot, wait }) {
    await startLife(page, wait);
    await page.keyboard.press('Escape');
    await page.waitForSelector('.pause');
    await page.click('.pause .btn:has-text("Controls")');
    await page.waitForSelector('.bind-row');
    // Interact: E -> Q
    await page.click('.bind-row:has-text("Interact") .btn');
    await page.keyboard.press('KeyQ');
    await wait(300);
    // Jump -> Q takes it from Interact, which gets Space
    await page.click('.bind-row:has-text("Jump") .btn');
    await page.keyboard.press('KeyQ');
    await wait(300);
    await shot('controls-dialog');
    const keys = await page.evaluate(() => window.__game.settings.get('keys'));
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await wait(400);
    await page.keyboard.down('Space');
    await wait(200);
    const mapped = await page.evaluate(() => ({ e: window.__game.input.isDown('KeyE'), space: window.__game.input.isDown('Space'), hints: document.querySelector('.hud-bl')?.innerText.replace(/\s+/g, ' ') }));
    await page.keyboard.up('Space');
    console.log('rebind', JSON.stringify({ keys, mapped }));
    if (keys.jump !== 'KeyQ' || keys.interact !== 'Space' || !mapped.e || mapped.space || !/Space Use/.test(mapped.hints || '')) throw new Error('rebinding broken');
    // a fake standard gamepad: left stick forward walks, RB opens the phone
    const pad = await page.evaluate(async () => {
      const g = window.__game;
      g.settings.set('keys', {});
      g.closeAllOverlays();
      g.leaveInterior(true);
      g.player.frozen = false;
      const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
      const fake = { id: 'Test Pad (STANDARD GAMEPAD)', connected: true, mapping: 'standard', axes: [0, -1, 0, 0], buttons };
      navigator.getGamepads = () => [fake];
      const until = async (fn, ms) => {
        const t = performance.now();
        while (!fn() && performance.now() - t < ms) await new Promise((r) => setTimeout(r, 100));
      };
      const p0 = { x: g.player.pos.x, z: g.player.pos.z };
      const dist = () => Math.hypot(g.player.pos.x - p0.x, g.player.pos.z - p0.z);
      await until(() => dist() > 1, 12000);
      const moved = dist();
      fake.axes[1] = 0;
      await new Promise((r) => setTimeout(r, 1200));
      buttons[5].pressed = true;
      await until(() => g.phone.isOpen(), 12000);
      buttons[5].pressed = false;
      await new Promise((r) => setTimeout(r, 1200));
      const phone = g.phone.isOpen();
      return { moved: +moved.toFixed(2), phone, axis: g.input.axis };
    });
    console.log('gamepad', JSON.stringify(pad));
    if (!(pad.moved > 0.5) || !pad.phone || pad.axis) throw new Error('gamepad input broken');
    await shot('controls-gamepad');
  },

  async a11y({ page, shot, wait }) {
    await startLife(page, wait);
    await page.keyboard.press('Escape');
    await page.waitForSelector('.pause');
    await page.click('.pause .btn:has-text("Settings")');
    await page.waitForSelector('.settings');
    await page.click('.settings .seg-btn:has-text("Red–green safe")');
    await wait(300);
    const r = await page.evaluate(() => {
      const g = window.__game;
      const s = g.settings;
      s.set('contrast', true);
      s.set('reduceMotion', 'on');
      s.set('toastTime', 2.5);
      s.set('runToggle', true);
      const good = getComputedStyle(document.body).getPropertyValue('--good').trim();
      const cls = [...document.body.classList].filter((c) => /cb-|contrast|reduce/.test(c));
      // run toggle: one tap of Shift latches running
      const before = g.input.running();
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ShiftLeft' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ShiftLeft' }));
      const latched = g.input.running();
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ShiftLeft' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ShiftLeft' }));
      const off = g.input.running();
      const live = document.querySelector('.toasts')?.getAttribute('aria-live');
      g.events.emit('toast', { icon: '♿', title: 'Accessibility check', text: 'High contrast, red–green safe colours.' });
      return { colorblind: s.get('colorblind'), good, cls, before, latched, off, live, reduce: g.reduceMotion };
    });
    console.log('a11y', JSON.stringify(r));
    if (r.colorblind !== 'redgreen' || r.good !== '#3b9cff' || !r.cls.includes('high-contrast') || !r.cls.includes('reduce-motion') || r.before || !r.latched || r.off || r.live !== 'polite' || !r.reduce) throw new Error('accessibility settings broken');
    await shot('a11y-settings');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await wait(800);
    await shot('a11y-hud');
  },

  async relocate({ page, shot, wait }) {
    await startLife(page, wait);
    const before = await page.evaluate(() => {
      const g = window.__game;
      const st = g.state;
      st.money.checking = 30000;
      g.sim.jobs.hire('tech', 1);
      g.sim.market.buy('CITY500', 5000);
      // a rental flat here, bought outright, that stays behind when you move
      const ls = [...st.listings].sort((a, b) => a.price - b.price)[0];
      st.money.checking += ls.price * 1.1;
      g.sim.re.buy(ls.id, { downPct: 1, years: 30, use: 'rent' });
      st.money.checking = 30000;
      const friend = g.sim.rel.all[0];
      g.sim.rel.add(friend.id, 60);
      window.__friend = friend.id;
      g.phone.open('homes');
      return { city: st.cityId, inv: Math.round(g.sim.finance.breakdown().investments), job: g.sim.jobs.title() };
    });
    await page.click('.seg-btn:has-text("Move")');
    await wait(600);
    await shot('relocate-tab');
    const cmp = await page.evaluate(() => document.querySelector('.phone')?.innerText.match(/vs New York[\s\S]{0,160}/i)?.[0] || '');
    console.log('compare:', cmp.replace(/\s+/g, ' '));
    if (!/Salaries/.test(cmp)) throw new Error('no city comparison in the Move tab');
    await page.click('.btn:has-text("Move to")');
    await page.waitForSelector('.dialog:has-text("Move to")');
    await page.click('.dialog .btn:has-text("Move")');
    await page.waitForFunction(() => window.__game.state.cityId !== 'newyork' && window.__game.city.cfg.id === window.__game.state.cityId && !window.__game.fading, null, { timeout: 120000 * SLOW });
    await wait(1500);
    const after = await page.evaluate(() => {
      const g = window.__game;
      const st = g.state;
      const f = g.sim.rel.known(0).find((n) => n.id === window.__friend);
      const called = f ? g.sim.rel.call(f.id) : false;
      return { city: st.cityId, simCity: g.sim.city.id, inside: g.inside?.home || false, inv: Math.round(g.sim.finance.breakdown().investments), job: g.sim.jobs.title(), friendAway: f?.awayName, called, home: st.home.type + ' in ' + st.home.districtId, cash: Math.round(st.money.checking) };
    });
    console.log('relocate', JSON.stringify(before), '->', JSON.stringify(after));
    if (after.city === before.city || after.simCity !== after.city || !after.inside || !after.friendAway || !after.called || after.job !== before.job || after.inv < before.inv * 0.8) throw new Error('relocation incomplete');
    await shot('relocate-home');
    // the new place is full of moving boxes: unpack them all
    const boxes = await page.evaluate(() => {
      const g = window.__game;
      const before = g.state.flags.boxes;
      for (const it of g.state.home.layout.items.filter((x) => x.id === 'moving_box')) g.unpackBox(it);
      return { before, after: g.state.flags.boxes, left: g.state.home.layout.items.filter((x) => x.id === 'moving_box').length };
    });
    console.log('boxes', JSON.stringify(boxes));
    if (!boxes.before || boxes.after || boxes.left) throw new Error('moving boxes missing or not unpacked');
    // the flat back in New York: priced by its own market, let out by a manager for a fee
    const remote = await page.evaluate(() => {
      const g = window.__game;
      const re = g.sim.re;
      const p = g.state.properties[0];
      if (!p) return null;
      p.vacant = false;
      const v0 = p.value;
      re.monthly(g.sim);
      const fee = g.state.money.txs.find((t) => /Property manager/.test(t.label));
      g.phone.open('homes');
      return { city: p.cityId, remote: re.isRemote(p), rented: p.rented, vacant: p.vacant, v0, v1: p.value, rent: p.rent, fee: fee ? -fee.amount : 0, idx: g.state.market.cityHome };
    });
    await wait(600);
    await page.click('.seg-btn:has-text("Owned")');
    await wait(400);
    const badge = await page.evaluate(() => /Remote — managed/.test(document.querySelector('.phone')?.innerText || ''));
    console.log('remote property', JSON.stringify(remote), 'badge', badge);
    if (!remote || !remote.remote || remote.city !== 'newyork' || !remote.rented || !badge) throw new Error('old-city property is not shown as remote and managed');
    if (!remote.vacant && !(remote.fee > 0)) throw new Error('no property-manager fee');
    await shot('relocate-remote');
  },
  /** A save that cannot be written (storage full) says so, even for an autosave. */
  async savefail({ page, shot, wait }) {
    await startLife(page, wait);
    const r = await page.evaluate(() => {
      const g = window.__game;
      const real = Storage.prototype.setItem;
      Storage.prototype.setItem = function () {
        throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      };
      const ok = g.saveNow(true);
      Storage.prototype.setItem = real;
      const ok2 = g.saveNow(true);
      return { ok, ok2 };
    });
    await wait(600);
    const text = await page.evaluate(() => document.body.innerText);
    console.log('save results', JSON.stringify(r), /browser storage is full/.test(text) ? 'toast shown' : 'no toast');
    if (r.ok || !r.ok2 || !/Save failed — browser storage is full/.test(text)) throw new Error('save-failed toast missing');
    await shot('save-failed');
    // the toast offers a way out: Manage saves opens the save slots
    await page.click('.toast-act');
    await page.waitForFunction(() => window.__game.overlays.length > 0, null, { timeout: 15000 * SLOW });
    console.log('manage saves opened');
  },
  /** Camera collision (ray against the colliders) and awnings fading out of the way. */
  async camera({ page, shot, wait }) {
    await startLife(page, wait);
    await page.evaluate(() => {
      const g = window.__game;
      g.weather.force = 'clear';
      g.state.time.total = Math.floor(g.state.time.total / 1440) * 1440 + 13 * 60;
      // stand at a shop door facing the street, swing the camera round into the building
      const p = g.city.places.find((q) => q.type === 'cafe') || g.city.places.find((q) => !q.minor && q.type !== 'home');
      g.player.teleport(p.x + p.nx * 1.2, p.z + p.nz * 1.2, Math.atan2(p.nx, p.nz));
      g.cam.yaw = Math.atan2(-p.nx, -p.nz);
      g.cam.pitch = 0.15;
      g.cam.dist = 10;
      window.__camPlace = p;
    });
    await wait(2000);
    const wall = await page.evaluate(() => {
      const g = window.__game;
      const c = g.camera.position;
      return { cur: +g.cam.curDist.toFixed(2), dist: g.cam.dist, inWall: g.city.colliders.pointBlocked(c.x, c.y, c.z, 0) };
    });
    console.log('camera vs wall', JSON.stringify(wall));
    if (wall.inWall || wall.cur > 5) throw new Error('camera went into the building');
    await shot('camera-wall');
    // under the awning, looking down steeply from the street: the awning dissolves
    await page.evaluate(() => {
      const g = window.__game;
      const p = window.__camPlace;
      g.player.teleport(p.x + p.nx * 0.5, p.z + p.nz * 0.5, Math.atan2(-p.nx, -p.nz));
      g.cam.snapBehind(Math.atan2(-p.nx, -p.nz));
      g.cam.pitch = 1.15;
      g.cam.dist = 6;
    });
    await wait(2000);
    await shot('camera-awning');
    // vehicles: a parked car right behind you stops the boom short; a bus blocks the ray too
    await page.evaluate(() => {
      const g = window.__game;
      const p = window.__camPlace;
      const k = g.vehicles.kerbSpot(p.x + p.nx * 6, p.z + p.nz * 6);
      g.state.vehicles.push({ id: 'v_cam', model: 'metro', color: '#c0392b', value: 19500, condition: 1, bought: 0, pos: k });
      g.vehicles.sync();
      const fx = Math.sin(k.ry);
      const fz = Math.cos(k.ry);
      g.player.teleport(k.x + fx * 4.8, k.z + fz * 4.8, k.ry);
      g.cam.yaw = Math.atan2(-fx, -fz);
      g.cam.pitch = 0.1;
      g.cam.dist = 10;
      window.__camCar = k;
    });
    await wait(2500);
    const car = await page.evaluate(() => {
      const g = window.__game;
      const t = g.traffic;
      let bus = null;
      for (let i = t.bus0; i < t.n; i++) {
        if (!t.alive[i]) continue;
        const rx = Math.cos(t.ry[i]);
        const rz = -Math.sin(t.ry[i]);
        const ox = t.x[i] + rx * 8;
        const oz = t.z[i] + rz * 8;
        bus = +g.moverRay(ox, 2, oz, -rx, 0, -rz, 20).toFixed(2);
        break;
      }
      return { cur: +g.cam.curDist.toFixed(2), dist: g.cam.dist, bus };
    });
    console.log('camera vs car', JSON.stringify(car));
    if (car.cur > 3.2) throw new Error('camera went through the parked car');
    if (car.bus != null && !(car.bus > 5 && car.bus < 7.5)) throw new Error('camera ray misses the bus');
    await shot('camera-car');
  },
  /** A city's signature look (CITY=Miami | Los Angeles | Chicago | Austin). */
  async themes({ page, shot, wait }) {
    const city = process.env.CITY || 'Miami';
    await startLife(page, wait, city);
    const info = await page.evaluate(() => {
      const g = window.__game;
      g.weather.force = 'clear';
      const c = g.city;
      const T = c.cfg.theme || {};
      const day = Math.floor(g.state.time.total / 1440) * 1440;
      let what = 'palette';
      if (T.neon) {
        g.state.time.total = day + 21 * 60;
        const b = c.blocks.find((q) => q.district.id === T.neon[0] && q.kind === 'build');
        g.player.teleport(b.x1 + 7, b.cz, -Math.PI / 2);
        what = 'neon';
      } else if (T.hillsign && c.hills) {
        g.state.time.total = day + 17 * 60;
        // look up at the letters from the street
        const H = c.hills;
        const uc = H.pu + 14 + (H.name.length - 1) * 2.7;
        const P = (u, v) => (H.side === 'north' ? [u, -c.half - v] : H.side === 'south' ? [u, c.half + v] : H.side === 'west' ? [-c.half - v, u] : [c.half + v, u]);
        const [px, pz] = P(uc, -30);
        const [tx, tz] = P(uc, 40);
        g.player.teleport(px, pz, Math.atan2(tx - px, tz - pz));
        what = 'hillsign';
      } else if (T.festoons) {
        g.state.time.total = day + 19.6 * 60;
        const b = c.blocks.find((q) => q.district.id === T.festoons[0] && q.kind === 'build');
        g.player.teleport(b.x1 + 7, b.cz + 20, Math.PI);
        what = 'festoons';
      } else if (T.sailboats) {
        g.state.time.total = day + 15 * 60;
        const side = c.cfg.waterfront[0];
        const e = c.half + c.K.PROM * 0.5;
        g.player.teleport(side === 'east' ? e : side === 'west' ? -e : 0, side === 'south' ? e : side === 'north' ? -e : 0, { east: Math.PI / 2, west: -Math.PI / 2, south: 0, north: Math.PI }[side]);
        what = 'sailboats';
      }
      return { what, stats: c.themeStats, styles: c.districts.map((d) => d.styleDef.palette[0]) };
    });
    console.log(city, JSON.stringify(info));
    await page.evaluate(() => {
      const g = window.__game;
      g.cam.snapBehind(g.player.heading);
      const T = g.city.cfg.theme || {};
      g.cam.pitch = T.hillsign ? -0.05 : 0.22;
      g.cam.dist = T.neon || T.festoons ? 15 : 7;
    });
    await wait(2500);
    await shot('theme-' + city.toLowerCase().replace(/ /g, ''));
  },
  /** District banners on the street lamps (and spring blossoms). */
  async banners({ page, shot, wait }) {
    await startLife(page, wait);
    await page.evaluate(() => {
      const g = window.__game;
      g.weather.force = 'clear';
      g.state.time.total = 11 * 60;
      const L = g.city.lampPositions;
      const x = L[40];
      const z = L[41];
      g.player.teleport(x + 6, z + 6, Math.atan2(-1, -1));
      g.cam.snapBehind(Math.atan2(-1, -1));
      g.cam.pitch = -0.2;
      g.cam.dist = 4;
    });
    await wait(2000);
    await shot('banners');
  },
  /** Anime accessories: bows, cat ears, hair clips (close-up lineup). */
  async accessories({ page, shot, wait }) {
    await startLife(page, wait);
    await page.evaluate(async () => {
      const g = window.__game;
      g.state.time.total = 12 * 60;
      const { randomAppearance } = await import('/src/characters/Customization.js');
      const { createRig } = await import('/src/characters/CharacterFactory.js');
      const p = g.player.pos;
      const h = g.player.heading;
      ['bow', 'catears', 'hairclip', 'bow'].forEach((acc, k) => {
        const rig = createRig({ ...randomAppearance(), accessory: acc, accColor: ['#e84a6a', '#1d1f24', '#3fa0e0', '#f2c230'][k], hat: 'none' });
        const off = (k - 1.5) * 0.7;
        rig.group.position.set(p.x + Math.sin(h) * 2.2 + Math.cos(h) * off, p.y, p.z + Math.cos(h) * 2.2 - Math.sin(h) * off);
        rig.group.rotation.y = h + Math.PI * 0.85;
        g.scene.add(rig.group);
      });
      g.playerRig.group.visible = false;
      g.cam.snapBehind(h);
      g.cam.pitch = 0.05;
      g.cam.dist = 1.2;
    });
    await wait(1500);
    await shot('accessories');
  },
  /** Nightclub lines: a queue behind the rope, a bouncer; tip to skip the line. */
  async clubs({ page, shot, wait }) {
    await startLife(page, wait);
    const name = await page.evaluate(() => {
      const g = window.__game;
      g.settings.set('autoQuality', false);
      g.weather.force = 'clear';
      g.state.time.total = 23 * 60;
      const c = g.city.places.find((p) => p.type === 'club');
      const face = Math.atan2(-c.nx, -c.nz);
      g.player.teleport(c.doorX + c.nx * 7 - c.nz * 2.5, c.doorZ + c.nz * 7 + c.nx * 2.5, face);
      g.cam.snapBehind(face);
      g.cam.pitch = 0.15;
      g.cam.dist = 5;
      return c.name;
    });
    await page.waitForFunction(() => window.__game.clubs.live.size > 0, null, { timeout: 20000 * SLOW });
    await wait(1500);
    await shot('club-queue');
    console.log('club', name, await page.evaluate(() => [...window.__game.clubs.live.values()][0].people.length));
  },
  /** Kids at the park playground. */
  async playground({ page, shot, wait }) {
    await startLife(page, wait);
    await page.evaluate(() => {
      const g = window.__game;
      g.settings.set('autoQuality', false);
      g.settings.set('graphics', 'medium');
      g.weather.force = 'clear';
      g.state.time.total = 15 * 60;
      const pg = g.playground.grounds[0];
      g.player.teleport(pg.x + 2, pg.z + 9, Math.PI);
      g.cam.snapBehind(Math.PI + 0.2);
      g.cam.pitch = 0.32;
      g.cam.dist = 7;
    });
    await page.waitForFunction(() => window.__game.playground.live, null, { timeout: 20000 * SLOW });
    await wait(2500);
    await shot('playground');
    console.log('kids', await page.evaluate(() => window.__game.playground.live.people.map((p) => p.task).join(' ')));
  },
  /** Ride the city bus from a shelter to another district. */
  async busride({ page, shot, wait }) {
    await startLife(page, wait);
    const from = await page.evaluate(() => {
      const g = window.__game;
      g.state.time.total = 10 * 60;
      const st = g.city.busStops[0];
      g.player.teleport(st.x + 0.5, st.z + 0.5, 0);
      return g.city.districtAt(st.x, st.z).name;
    });
    await page.waitForFunction(() => /Wait for the bus/.test(window.__game.interactable?.label || ''), null, { timeout: 10000 * SLOW });
    await page.evaluate(() => {
      const g = window.__game;
      g.interactable.action();
      g.bus.wait.t = 24; // software GL runs slowly: the timetable catches up
    });
    await page.waitForSelector('.dialog:has-text("The bus pulls in")', { timeout: 90000 * SLOW });
    await shot('bus-dialog');
    const stops = await page.$$eval('.bus-stops .btn', (e) => e.map((x) => x.textContent));
    console.log('stops', stops.length, stops.slice(0, 3).join(' | '));
    if (stops.length < 3) throw new Error('too few bus stops to pick from');
    const cash0 = await page.evaluate(() => window.__game.state.money.checking);
    await page.click('.bus-stops .btn >> nth=2');
    // you board and the bus pulls out of the stop
    await page.waitForFunction(() => window.__game.ride?.kind === 'bus' && window.__game.ride.t > 2, null, { timeout: 60000 * SLOW });
    await shot('bus-board');
    // ...and at the other end it pulls in and you step off by the front door
    await page.waitForFunction(() => window.__game.ride?.arrive && window.__game.ride.kind === 'bus' && window.__game.ride.t > 2.4 && !window.__game.fading, null, { timeout: 90000 * SLOW });
    await shot('bus-arrive');
    await page.waitForFunction(() => !window.__game.ride, null, { timeout: 60000 * SLOW });
    const r = await page.evaluate(() => {
      const g = window.__game;
      const p = g.player.pos;
      const near = Math.min(...g.city.busStops.map((s) => Math.hypot(s.x - p.x, s.z - p.z)));
      return { to: g.city.districtAt(p.x, p.z).name, near: +near.toFixed(1), visible: g.playerRig.group.visible, camDist: g.cam.dist, rides: g.state.stats.busRides, paid: g.state.money.checking };
    });
    console.log('rode from', from, JSON.stringify(r), 'fare', (cash0 - r.paid).toFixed(2));
    if (!r.visible || r.near > 8 || r.camDist > 13 || !r.rides) throw new Error('bus ride did not finish at the stop');
    await wait(1200);
    await shot('bus-stepoff');
  },
  /** Fireworks over the harbor on Friday and Saturday nights. */
  async fireworks({ page, shot, wait }) {
    await startLife(page, wait);
    await page.evaluate(() => {
      const g = window.__game;
      g.settings.set('autoQuality', false);
      g.weather.force = 'clear';
      // Friday 9:20 PM
      g.state.time.total = 4 * 1440 + 21 * 60 + 20;
      const b = g.city.bridge;
      const out = Math.atan2(b.ox, b.oz);
      const sx = b.ox ? b.ox * (b.start - 6) : b.along - 40;
      const sz = b.ox ? b.along - 40 : b.oz * (b.start - 6);
      g.player.teleport(sx, sz, out + 0.4);
      g.cam.snapBehind(out + 0.4);
      g.cam.pitch = -0.45;
      g.cam.dist = 6;
    });
    await page.waitForFunction(() => window.__game.fireworks.bursts.some((b) => b.t > 0.4), null, { timeout: 60000 * SLOW });
    await wait(500);
    await shot('fireworks');
    console.log('bursts', await page.evaluate(() => window.__game.fireworks.bursts.length));
  },
  /** Food trucks at the kerb by parks and plazas. */
  async trucks({ page, shot, wait }) {
    await startLife(page, wait);
    const info = await page.evaluate(() => {
      const g = window.__game;
      g.settings.set('autoQuality', false);
      g.settings.set('graphics', 'medium');
      g.weather.force = 'clear';
      g.state.time.total = 12 * 60;
      const t = g.city.vendors.filter((v) => v.truck);
      const v = t[0];
      g.player.teleport(v.x + 4, v.z + 2.5, -Math.PI / 2 - 0.5);
      g.cam.snapBehind(-Math.PI / 2 - 0.5);
      g.cam.pitch = 0.15;
      g.cam.dist = 5;
      return t.map((q) => q.cart);
    });
    console.log('trucks', JSON.stringify(info));
    await wait(2500);
    await shot('truck');
    await page.evaluate(() => {
      const g = window.__game;
      const v = g.city.vendors.find((q) => q.truck);
      g.player.teleport(v.x, v.z + 0.3, Math.PI);
    });
    await page.waitForFunction(() => /truck: buy/.test(window.__game.interactable?.label || ''), null, { timeout: 15000 * SLOW });
    console.log('label', await page.evaluate(() => window.__game.interactable.label));
  },
  /** Two-storey homes: the spiral staircase between floors. */
  async homestairs({ page, shot, wait }) {
    await startLife(page, wait);
    await page.evaluate(() => {
      const g = window.__game;
      g.state.home.type = 'townhouse';
      g.state.home.layout = null;
      g.enterPlace(g.city.places.find((p) => p.type === 'home' && p.id === 'home_' + g.state.home.districtId), true);
    });
    await page.waitForFunction(() => window.__game.inside?.home, null, { timeout: 15000 * SLOW });
    await page.evaluate(() => {
      const g = window.__game;
      const L = g.inside.layout;
      g.player.teleport(L.w - 1.95, L.d - 1.95, Math.PI * 0.25);
      g.cam.snapBehind(Math.PI * 0.25 + 0.4);
      g.cam.pitch = 0.35;
      g.cam.dist = 5;
    });
    await page.waitForFunction(() => /upstairs/.test(window.__game.interactable?.label || ''), null, { timeout: 10000 * SLOW });
    await wait(1200);
    await shot('home-stairs');
    await page.evaluate(() => window.__game.interactable.action());
    await page.waitForFunction(() => window.__game.inside?.level === 1, null, { timeout: 15000 * SLOW });
    await wait(1500);
    await shot('home-upstairs');
    console.log('upstairs', await page.evaluate(() => window.__game.inside.level));
  },
  /** Street performers: breakdancers, a living statue, a magician, a balloon seller. */
  async shows({ page, shot, wait }) {
    await startLife(page, wait);
    const list = await page.evaluate(() => {
      const g = window.__game;
      g.settings.set('autoQuality', false);
      g.settings.set('graphics', 'medium');
      g.weather.force = 'clear';
      g.state.time.total = 15 * 60;
      return g.shows.shows.map((q) => q.kind + '@' + Math.round(q.x) + ',' + Math.round(q.z));
    });
    console.log('shows', JSON.stringify(list));
    for (const kind of ['breakdance', 'statue', 'magician', 'balloons']) {
      await page.evaluate((k) => {
        const g = window.__game;
        const sh = g.shows.shows.find((q) => q.kind === k);
        const o = k === 'balloons' ? 1.6 : 3.2;
        g.player.teleport(sh.x + o, sh.z + o, Math.atan2(-1, -1));
        g.cam.snapBehind(Math.atan2(-1, -1));
        g.cam.pitch = 0.25;
        g.cam.dist = 5;
      }, kind);
      await page.waitForFunction((k) => window.__game.shows.shows.find((q) => q.kind === k)?.live, kind, { timeout: 20000 * SLOW });
      await wait(1800);
      await shot('show-' + kind);
    }
    await page.waitForFunction(() => /balloon/.test(window.__game.interactable?.label || ''), null, { timeout: 10000 * SLOW });
    await page.evaluate(() => window.__game.interactable.action());
    await wait(600);
    console.log('balloon', await page.evaluate(() => !!window.__game.playerBalloon));
  },
  /** Stairs inside bigger places: walk up to the second floor and back down. */
  async upstairs({ page, shot, wait }) {
    await startLife(page, wait);
    const type = process.env.PLACE || 'mall';
    await page.evaluate((t) => {
      const g = window.__game;
      g.settings.set('autoQuality', false);
      g.state.time.total = 13 * 60;
      g.enterPlace(g.city.places.find((p) => p.type === t || PLACE_INTERIOR_MATCH(p, t)), true);
      function PLACE_INTERIOR_MATCH() {
        return false;
      }
    }, type);
    await page.waitForFunction(() => window.__game.inside?.layout?.stairs, null, { timeout: 15000 * SLOW });
    const S = await page.evaluate(() => {
      const g = window.__game;
      const S = g.inside.layout.stairs;
      // at the foot of the stairs, facing up the flight
      g.player.teleport((S.x0 + S.x1) / 2, S.zBot + 0.6, Math.PI);
      g.cam.snapBehind(Math.PI);
      g.cam.pitch = 0.3;
      g.cam.dist = 6;
      return S;
    });
    console.log('stairs', JSON.stringify(S));
    await page.evaluate(() => window.__game.cam.snapBehind(Math.PI + 0.7));
    await wait(1500);
    await shot('upstairs-foot');
    await page.evaluate(() => window.__game.cam.snapBehind(Math.PI));
    await page.keyboard.down('KeyW');
    await page.waitForFunction(() => window.__game.inside?.level === 1, null, { timeout: 60000 * SLOW });
    await page.keyboard.up('KeyW');
    await page.evaluate(() => {
      const g = window.__game;
      g.cam.snapBehind(Math.PI + 2.6);
      g.cam.pitch = 0.42;
      g.cam.dist = 7;
    });
    await wait(1500);
    console.log('upstairs', await page.evaluate(() => ({ level: window.__game.inside.level, items: window.__game.interior.levelItems.length, npcs: window.__game.npcs.indoor.length })));
    await shot('upstairs-top');
    // and back down through the opening
    await page.evaluate(() => {
      const g = window.__game;
      const S = g.inside.layout.stairs;
      g.player.teleport((S.x0 + S.x1) / 2, S.zTop + 0.3, 0);
      g.cam.snapBehind(0);
    });
    await page.keyboard.down('KeyW');
    await page.waitForFunction(() => window.__game.inside?.level === 0, null, { timeout: 60000 * SLOW });
    await page.keyboard.up('KeyW');
    console.log('back down', await page.evaluate(() => window.__game.player.pos.y.toFixed(2)));
  },
  /** The skate park: quarter pipes, funbox, local skaters; rent a board and skate. */
  async skate({ page, shot, wait }) {
    await startLife(page, wait);
    const info = await page.evaluate(() => {
      const g = window.__game;
      g.settings.set('autoQuality', false);
      g.settings.set('graphics', 'medium');
      g.weather.force = 'clear';
      g.state.time.total = 16 * 60;
      const S = g.city.skatepark;
      if (!S) return null;
      g.player.teleport(S.x + 21, S.z + 3, -Math.PI / 2);
      g.cam.snapBehind(-Math.PI / 2 + 0.3);
      g.cam.pitch = 0.32;
      g.cam.dist = 10;
      const qp = S.ramps.find((r) => r.kind === 'qp');
      const y = g.city.groundY((qp.x0 + qp.x1) / 2, qp.dir > 0 ? qp.z0 + 0.8 : qp.z1 - 0.8);
      return { district: g.city.districtAt(S.x, S.z).name, ramps: S.ramps.length, qpY: y.toFixed(2) };
    });
    console.log('skatepark', JSON.stringify(info));
    if (!info) throw new Error('no skate park');
    await page.waitForFunction(() => window.__game.skate.people.length > 0, null, { timeout: 20000 * SLOW });
    await wait(2500);
    await shot('skate-park');
    await page.evaluate(() => {
      const g = window.__game;
      const k = g.city.skatepark.kiosk;
      g.player.teleport(k.x, k.z, -Math.PI / 2);
    });
    await page.waitForFunction(() => /skateboard/.test(window.__game.interactable?.label || ''), null, { timeout: 10000 * SLOW });
    await page.evaluate(() => window.__game.interactable.action());
    await page.waitForFunction(() => window.__game.player.riding?.skate, null, { timeout: 10000 * SLOW });
    await page.keyboard.down('KeyW');
    await wait(2500);
    await page.keyboard.down('Space');
    await wait(400);
    await page.keyboard.up('Space');
    await wait(300);
    await page.keyboard.up('KeyW');
    const r = await page.evaluate(() => {
      const g = window.__game;
      g.cam.snapBehind(g.player.heading + 1.2);
      g.cam.pitch = 0.2;
      g.cam.dist = 4.5;
      return { skate: g.player.riding?.skate, v: g.player.riding?.v.toFixed(1) };
    });
    console.log('skating', JSON.stringify(r));
    await wait(700);
    await shot('skate-ride');
  },
  /** Scooters and motorbikes in traffic; buy one and ride it (G). */
  async motos({ page, shot, wait }) {
    await startLife(page, wait);
    const info = await page.evaluate(() => {
      const g = window.__game;
      g.settings.set('autoQuality', false);
      g.settings.set('graphics', 'medium');
      g.weather.force = 'clear';
      g.state.time.total = 13 * 60;
      const t = g.traffic;
      const kinds = {};
      for (const m of t.meshes) kinds[m.type] = m.body.count;
      // stand by a scooter or motorbike in traffic
      const mi = t.meshes.findIndex((m) => m.type === 'motorbike' || m.type === 'scooter');
      let i = -1;
      for (let k = 0; k < t.n; k++) if (t.alive[k] && t.slotMesh[k] === mi) i = k;
      if (i >= 0) {
        const hx = Math.sin(t.ry[i]);
        const hz = Math.cos(t.ry[i]);
        g.player.teleport(t.x[i] + hx * 6 + hz * 3, t.z[i] + hz * 6 - hx * 3, 0);
        const face = Math.atan2(t.x[i] - g.player.pos.x, t.z[i] - g.player.pos.z);
        g.cam.snapBehind(face);
        g.cam.pitch = 0.12;
        g.cam.dist = 3.5;
        t.speed[i] = 0;
      }
      return { kinds, found: i >= 0 };
    });
    console.log('traffic', JSON.stringify(info));
    await wait(800);
    await shot('moto-traffic');
    // your own motorbike
    await page.evaluate(() => {
      const g = window.__game;
      g.state.bike = { model: 'motorbike' };
      g.player.teleport(g.player.pos.x + 3, g.player.pos.z, Math.PI / 2);
    });
    await page.keyboard.down('KeyG');
    await page.waitForFunction(() => window.__game.player.riding?.moto, null, { timeout: 10000 * SLOW });
    await page.keyboard.up('KeyG');
    await page.keyboard.down('KeyW');
    await wait(3000);
    await page.keyboard.up('KeyW');
    const r = await page.evaluate(() => {
      const g = window.__game;
      g.cam.snapBehind(g.player.heading + 0.9);
      g.cam.pitch = 0.15;
      g.cam.dist = 4;
      return { moto: g.player.riding?.moto, v: g.player.riding?.v.toFixed(1), helmet: !!g.helmetMesh };
    });
    console.log('riding', JSON.stringify(r));
    await wait(800);
    await shot('moto-ride');
  },
  /** Render cost (draw calls, triangles) at a few busy places. */
  async perf({ page, wait }) {
    await startLife(page, wait);
    const spots = await page.evaluate(() => {
      const g = window.__game;
      g.settings.set('autoQuality', false);
      g.settings.set('graphics', 'medium');
      const c = g.city;
      const out = [['home', g.player.pos.x, g.player.pos.z]];
      if (c.timesSquare) out.push(['times', c.timesSquare.x, c.timesSquare.z + 22]);
      if (c.beach) {
        const [x, z] = c.beach.at(c.beach.ac, 5);
        out.push(['beach', x, z]);
      }
      const md = c.districts.find((d) => d.id === 'midtown');
      if (md) out.push(['midtown', md.cx + 7, md.cz + 2]);
      if (c.zoo) out.push(['zoo', c.zoo.cx, c.zoo.cz]);
      return out;
    });
    console.log('chunks', JSON.stringify(await page.evaluate(() => window.__game.city.chunkStats)));
    // SPOTS=home,zoo limits the tour
    for (const [name, x, z] of spots.filter(([n]) => !process.env.SPOTS || process.env.SPOTS.split(',').includes(n))) {
      await page.evaluate(([x2, z2]) => {
        const g = window.__game;
        g.player.teleport(x2, z2, 0);
        g.cam.snapBehind(0.4);
        g.cam.pitch = 0.2;
      }, [x, z]);
      await wait(2500);
      const info = await page.evaluate(async () => {
        const info = window.__game.renderer.info;
        info.autoReset = false;
        await new Promise((r) => requestAnimationFrame(() => r()));
        info.reset();
        await new Promise((r) => requestAnimationFrame(() => r()));
        const out = { calls: info.render.calls, tris: Math.round(info.render.triangles / 1000) + 'k', geos: info.memory.geometries, tex: info.memory.textures };
        info.autoReset = true;
        return out;
      });
      // frame rate and where the CPU time goes (each system's update, ms per frame)
      const prof = await page.evaluate(async () => {
        const g = window.__game;
        const acc = {};
        const undo = [];
        for (const k of Object.keys(g)) {
          const o = g[k];
          if (!o || typeof o !== 'object' || typeof o.update !== 'function' || k === 'loop') continue;
          const orig = o.update;
          o.update = function (...args) {
            const t0 = performance.now();
            const r = orig.apply(this, args);
            acc[k] = (acc[k] || 0) + performance.now() - t0;
            return r;
          };
          undo.push(() => (o.update = orig));
        }
        const draw = g.draw;
        g.draw = function (...args) {
          const t0 = performance.now();
          const r = draw.apply(this, args);
          acc.render = (acc.render || 0) + performance.now() - t0;
          return r;
        };
        const heap0 = performance.memory?.usedJSHeapSize || 0;
        let frames = 0;
        const t0 = performance.now();
        await new Promise((res) => {
          const tick = () => (++frames >= 40 ? res() : requestAnimationFrame(tick));
          requestAnimationFrame(tick);
        });
        const ms = performance.now() - t0;
        for (const u of undo) u();
        g.draw = draw;
        const per = Object.entries(acc).map(([k, v]) => [k, v / frames]).sort((x, y) => y[1] - x[1]);
        return { fps: +((frames * 1000) / ms).toFixed(1), heapKB: Math.round(((performance.memory?.usedJSHeapSize || 0) - heap0) / 1024), top: per.slice(0, 9).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(' | ') };
      });
      console.log('perf', name, JSON.stringify(info), 'fps', prof.fps, 'heap+', prof.heapKB + 'KB');
      console.log('  cpu ms/frame:', prof.top);
      if (process.env.CALLS) {
        // visible meshes (≈ draw calls before shadows) per system group
        const rows = await page.evaluate(() => {
          const g = window.__game;
          const owner = new Map();
          for (const k of Object.keys(g)) if (g[k]?.group?.isObject3D) owner.set(g[k].group, k);
          if (g.city?.group) owner.set(g.city.group, 'city');
          const agg = {};
          g.scene.traverseVisible((o) => {
            if (!o.isMesh && !o.isPoints && !o.isLine && !o.isSprite) return;
            let p = o;
            let key = null;
            while (p && !key) {
              key = owner.get(p) || null;
              if (!key && p.parent === g.scene) key = p.name || p.type;
              p = p.parent;
            }
            if (key === 'city') {
              let q = o;
              while (q.parent && q.parent !== g.city.group) q = q.parent;
              key = 'city/' + (q.name || q.userData?.kind || q.type);
            }
            agg[key] = (agg[key] || 0) + 1;
          });
          return Object.entries(agg).sort((x, y) => y[1] - x[1]).slice(0, 14).map(([k, n]) => k + ' ' + n).join(' | ');
        });
        console.log('  meshes:', rows);
      }
      if (process.env.HEAVY && name === 'home') {
        const top = await page.evaluate(() => {
          const g = window.__game;
          const rows = [];
          g.city.group.traverse((o) => {
            if (!o.isMesh || !o.geometry) return;
            const geo = o.geometry;
            const t = (geo.index ? geo.index.count : geo.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1);
            geo.computeBoundingSphere();
            const m = Array.isArray(o.material) ? o.material[0] : o.material;
            rows.push([Math.round(t / 1000), o.isInstancedMesh ? 'inst' + o.count : 'mesh', m.type + (m.vertexColors ? ':vc' : '') + (m.map ? ':map' : '') + ':' + (m.color ? m.color.getHexString() : ''), Math.round(geo.boundingSphere.radius), Object.keys(geo.attributes).join(',')]);
          });
          return rows.sort((x, y) => y[0] - x[0]).slice(0, 16).map((r) => r.join('  '));
        });
        console.log(top.join(String.fromCharCode(10)));
      }
      if (process.env.BREAKDOWN) {
        const top = await page.evaluate(() => {
          const g = window.__game;
          const rows = [];
          g.scene.traverseVisible((o) => {
            if (!o.isMesh || !o.geometry) return;
            const geo = o.geometry;
            const t = (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
            const n = o.isInstancedMesh ? o.count : 1;
            let p = o;
            let path = o.name || o.type;
            while (p.parent && p.parent !== g.scene) { p = p.parent; path = (p.name || p.type) + '/' + path; }
            rows.push([path.slice(-60), Math.round(t * n), n, o.castShadow ? 'S' : '']);
          });
          const agg = {};
          for (const [k, t, n, sh] of rows) { const key = k + ' ' + sh; agg[key] = agg[key] || [0, 0]; agg[key][0] += t; agg[key][1] += 1; }
          return Object.entries(agg).sort((x, y) => y[1][0] - x[1][0]).slice(0, 14).map(([k, [t, c]]) => k + '  tris=' + Math.round(t / 1000) + 'k meshes=' + c);
        });
        console.log(top.join(String.fromCharCode(10)));
      }
    }
  },
  /** Emergency services: firehouses, precincts, fire engines and ambulances in traffic. */
  async emergency({ page, shot, wait }) {
    await startLife(page, wait);
    const info = await page.evaluate(() => {
      const g = window.__game;
      g.settings.set('autoQuality', false);
      g.settings.set('graphics', 'medium');
      g.weather.force = 'clear';
      g.state.time.total = 14 * 60;
      const fh = g.city.places.find((p) => p.type === 'firehouse');
      const face = Math.atan2(-fh.nx, -fh.nz);
      g.player.teleport(fh.doorX + fh.nx * 9 + fh.nz * 2, fh.doorZ + fh.nz * 9 - fh.nx * 2, face);
      g.cam.snapBehind(face);
      g.cam.pitch = 0.18;
      g.cam.dist = 6;
      const t = g.traffic;
      const kinds = {};
      for (const m of t.meshes) kinds[m.type] = m.body.count;
      return { firehouses: g.city.places.filter((p) => p.type === 'firehouse').map((p) => p.name), precincts: g.city.places.filter((p) => p.type === 'precinct').map((p) => p.name), kinds };
    });
    console.log('emergency', JSON.stringify(info));
    await wait(2500);
    await shot('emergency-firehouse');
    // a fire engine in traffic, up close
    await page.evaluate(() => {
      const g = window.__game;
      const t = g.traffic;
      const mi = t.meshes.findIndex((m) => m.type === 'firetruck');
      let i = -1;
      for (let k = 0; k < t.n; k++) if (t.alive[k] && t.slotMesh[k] === mi) i = k;
      if (i < 0) return;
      const hx = Math.sin(t.ry[i]);
      const hz = Math.cos(t.ry[i]);
      g.player.teleport(t.x[i] + hx * 9 + hz * 4, t.z[i] + hz * 9 - hx * 4, 0);
      const face = Math.atan2(t.x[i] - g.player.pos.x, t.z[i] - g.player.pos.z);
      g.cam.snapBehind(face);
      g.cam.pitch = 0.15;
      g.cam.dist = 4;
    });
    await wait(1200);
    await shot('emergency-engine');
    // inside the firehouse
    await page.evaluate(() => {
      const g = window.__game;
      g.enterPlace(g.city.places.find((p) => p.type === 'firehouse'), true);
    });
    await page.waitForFunction(() => window.__game.inside?.place.type === 'firehouse', null, { timeout: 15000 * SLOW });
    await page.evaluate(() => {
      const g = window.__game;
      const L = g.interior.layout;
      g.player.teleport(L.w / 2 + 2, L.d - 1.4, Math.PI);
      g.cam.snapBehind(Math.PI + 0.3);
      g.cam.pitch = 0.4;
      g.cam.dist = 7;
    });
    await wait(1800);
    await shot('emergency-inside');
  },
  /** New York's six boroughs/districts, Harlem and the Bronx, the ballpark. */
  async boroughs({ page, shot, wait }) {
    await startLife(page, wait);
    const info = await page.evaluate(() => {
      const g = window.__game;
      g.settings.set('autoQuality', false);
      g.settings.set('graphics', 'medium');
      g.weather.force = 'clear';
      g.state.time.total = 15 * 60;
      const c = g.city;
      const ds = c.districts.map((d) => ({ id: d.id, blocks: c.blocks.filter((b) => b.district === d).length, homes: c.places.filter((p) => p.type === 'home' && p.district === d).length, station: c.places.some((p) => p.station && p.district === d), at: c.districtAt(d.cx, d.cz).id }));
      const zoo = c.blocks.find((b) => b.kind === 'zoo');
      return { N: c.N, ds, zoo: zoo && zoo.district.id };
    });
    console.log('districts', JSON.stringify(info));
    for (const id of ['harlem', 'bronx']) {
      await page.evaluate((d0) => {
        const g = window.__game;
        const d = g.city.districts.find((q) => q.id === d0);
        g.player.teleport(d.cx + 7, d.cz + 2, Math.PI / 2);
        g.cam.snapBehind(Math.PI / 2 + 0.3);
        g.cam.pitch = 0.22;
        g.cam.dist = 7;
      }, id);
      await wait(3000);
      await shot('borough-' + id);
    }
    const bp = await page.evaluate(() => {
      const g = window.__game;
      const lm = g.city.landmarks.find((l) => l.type === 'ballpark');
      if (!lm) return null;
      // in the outfield, looking back at home plate and the stands
      const face = Math.atan2(-1, 1);
      g.player.teleport(lm.x + 12, lm.z - 12, face);
      g.cam.snapBehind(face);
      g.cam.pitch = 0.3;
      g.cam.dist = 9;
      return { name: lm.name, district: lm.district?.id };
    });
    console.log('ballpark', JSON.stringify(bp));
    await wait(3000);
    await shot('borough-ballpark');
  },
  /** Building details: fire escapes, rooftop billboards, warning lights, roof gardens. */
  async facades({ page, shot, wait }) {
    await startLife(page, wait);
    const st = await page.evaluate(() => {
      const g = window.__game;
      g.settings.set('autoQuality', false);
      g.settings.set('graphics', 'medium');
      g.weather.force = 'clear';
      g.state.time.total = 16 * 60;
      // a brownstone street in Brooklyn
      const d = g.city.districts.find((q) => q.id === 'brooklyn') || g.city.districts[3];
      g.player.teleport(d.cx + 7, d.cz + 2, Math.PI / 2);
      g.cam.snapBehind(Math.PI / 2 + 0.4);
      g.cam.pitch = 0.25;
      g.cam.dist = 7;
      return g.city.facadeStats;
    });
    console.log('details', JSON.stringify(st));
    await page.evaluate(() => {
      const g = window.__game;
      const e = g.city.facadeStats.sample[0];
      const face = Math.atan2(-e.nx, -e.nz);
      g.player.teleport(e.x + e.nx * 6 + e.nz * 2, e.z + e.nz * 6 - e.nx * 2, face);
      g.cam.snapBehind(face + 0.3);
      g.cam.pitch = 0.12;
      g.cam.dist = 4;
      console.log('entrance ' + e.name);
    });
    await wait(3000);
    await shot('facades-street');
    await page.evaluate(() => {
      const g = window.__game;
      g.state.time.total = 22 * 60;
      const d = g.city.districts.find((q) => q.id === 'midtown') || g.city.districts[0];
      g.player.teleport(d.cx + 7, d.cz + 2, 0);
      g.cam.snapBehind(0.5);
      g.cam.pitch = -0.25;
      g.cam.dist = 6;
    });
    await wait(3000);
    await shot('facades-night');
  },
  /** Libraries, art and natural history museums, car showrooms. */
  async culture({ page, shot, wait }) {
    await startLife(page, wait);
    const found = await page.evaluate(() => {
      const g = window.__game;
      g.settings.set('autoQuality', false);
      g.settings.set('graphics', 'medium');
      g.state.time.total = 12 * 60;
      const n = {};
      for (const p of g.city.places) if (['library', 'artmuseum', 'historymuseum', 'autoshow'].includes(p.type)) n[p.type] = (n[p.type] || []).concat(p.name);
      return n;
    });
    console.log('places', JSON.stringify(found));
    for (const type of ['library', 'artmuseum', 'historymuseum', 'autoshow']) {
      const ok = await page.evaluate((t) => {
        const g = window.__game;
        const p = g.city.places.find((q) => q.type === t);
        if (!p) return false;
        g.leaveInterior(true);
        g.enterPlace(p, true);
        return true;
      }, type);
      if (!ok) {
        console.log('missing', type);
        continue;
      }
      await page.waitForFunction((t) => window.__game.inside?.place.type === t, type, { timeout: 15000 * SLOW });
      await page.evaluate(() => {
        const g = window.__game;
        const L = g.interior.layout;
        g.player.teleport(L.w / 2, L.d - 1.4, Math.PI);
        g.cam.snapBehind(Math.PI);
        g.cam.pitch = 0.42;
        g.cam.dist = 7;
      });
      await wait(2000);
      await shot('culture-' + type);
    }
    // study at the library
    const before = await page.evaluate(() => window.__game.state.skills.coding || 0);
    await page.evaluate(() => {
      const g = window.__game;
      g.leaveInterior(true);
      const p = g.city.places.find((q) => q.type === 'library');
      if (p) g.enterPlace(p, true);
    });
    await page.waitForFunction(() => window.__game.inside?.place.type === 'library', null, { timeout: 15000 * SLOW });
    await page.evaluate(() => {
      const g = window.__game;
      const r = g.interior.layout.items.find((it) => it.id === 'reception');
      g.player.teleport(r.x, r.z - 1.2, 0);
    });
    await page.waitForFunction(() => /counter/i.test(window.__game.interactable?.label || ''), null, { timeout: 10000 * SLOW });
    await page.evaluate(() => window.__game.interactable.action());
    await page.waitForSelector('.dialog:has-text("programming")');
    await page.click('.dialog .slot:has-text("programming") .btn');
    await wait(800);
    console.log('coding skill', before, '->', await page.evaluate(() => window.__game.state.skills.coding || 0));
  },
  /** Subway entrances: stairs down from the sidewalk; the station hall with tickets and police. */
  async stairs({ page, shot, wait }) {
    await startLife(page, wait);
    const info = await page.evaluate(() => {
      const g = window.__game;
      g.settings.set('autoQuality', false);
      g.settings.set('graphics', 'medium');
      g.weather.force = 'clear';
      g.state.time.total = 11 * 60;
      const w = g.city.wells?.[0] || null;
      if (!w) return null;
      // stand on the sidewalk past the top of the steps, looking down them
      const ax = Math.cos(w.ry);
      const az = -Math.sin(w.ry);
      // beside the railing, looking down into the stairwell
      const sx = w.x + ax * 0.6 + az * 3.2;
      const sz = w.z + az * 0.6 - ax * 3.2;
      const face = Math.atan2(w.x - sx, w.z - sz);
      g.player.teleport(sx, sz, face);
      g.playerRig.group.visible = false;
      g.cam.snapBehind(face);
      g.cam.pitch = 0.95;
      g.cam.dist = 4.5;
      return { wells: g.city.wells.length, w };
    });
    console.log('wells', JSON.stringify(info));
    if (!info) throw new Error('no stairwells');
    await wait(2500);
    await shot('stairs-top');
    await page.evaluate(() => {
      const g = window.__game;
      const w = g.city.wells[0];
      const ax = Math.cos(w.ry);
      const az = -Math.sin(w.ry);
      const face = Math.atan2(-ax, -az);
      g.playerRig.group.visible = true;
      g.player.teleport(w.x + ax * 3.4, w.z + az * 3.4, face);
      g.cam.snapBehind(face);
      g.cam.pitch = 0.4;
      g.cam.dist = 4;
    });
    await page.keyboard.down('KeyW');
    await page.waitForFunction(() => window.__game.player.pos.y < -2, null, { timeout: 60000 * SLOW });
    await page.keyboard.up('KeyW');
    const down = await page.evaluate(() => {
      const g = window.__game;
      g.cam.pitch = 0.35;
      return { y: g.player.pos.y.toFixed(2), label: g.interactable?.label };
    });
    console.log('at the bottom', JSON.stringify(down));
    await wait(1500);
    await shot('stairs-bottom');
    // a wide street view of the entrance
    await page.evaluate(() => {
      const g = window.__game;
      const w = g.city.wells[0];
      const ax = Math.cos(w.ry);
      const az = -Math.sin(w.ry);
      const x = w.x + ax * 7 + az * 3;
      const z = w.z + az * 7 - ax * 3;
      const face = Math.atan2(w.x - x, w.z - z);
      g.player.teleport(x, z, face);
      g.cam.snapBehind(face);
      g.cam.pitch = 0.32;
      g.cam.dist = 6;
    });
    await wait(2000);
    await shot('stairs-street');
    // inside: the hall, the ticket machine, transit police
    const hall = await page.evaluate(() => {
      const g = window.__game;
      const st = g.city.places.find((p) => p.station);
      g.enterPlace(st, true);
      return st.name;
    });
    await page.waitForFunction(() => window.__game.inside?.place.station, null, { timeout: 15000 * SLOW });
    await wait(2000);
    const npc = await page.evaluate(() => {
      const g = window.__game;
      const cops = g.npcs.indoor.filter((a) => a.rig.appearance?.role === 'police').length;
      const tm = g.interior.layout.items.find((it) => it.id === 'ticket_machine');
      g.player.teleport(tm.x, tm.z - 1.1, Math.PI);
      g.cam.snapBehind(Math.PI + 0.6);
      g.cam.pitch = 0.3;
      g.cam.dist = 5;
      return { hall: g.interior.layout.w + 'x' + g.interior.layout.d, cops };
    });
    console.log('station', hall, JSON.stringify(npc));
    await page.waitForFunction(() => /Ticket/.test(window.__game.interactable?.label || ''), null, { timeout: 10000 * SLOW });
    await wait(1200);
    await shot('stairs-hall');
    await page.evaluate(() => window.__game.interactable.action());
    await page.waitForSelector('.dialog:has-text("7-day")');
    await page.click('.dialog .btn:has-text("7-day")');
    await wait(500);
    console.log('pass until day', await page.evaluate(() => [window.__game.state.transitPass, window.__game.sim.day]));
  },
  /** The sports block: basketball and soccer pickup games; join in. */
  async sports({ page, shot, wait }) {
    await startLife(page, wait);
    const info = await page.evaluate(() => {
      const g = window.__game;
      g.settings.set('autoQuality', false);
      g.settings.set('graphics', 'medium');
      g.weather.force = 'clear';
      g.state.time.total = 16 * 60;
      const S = g.city.sports;
      if (!S) return null;
      // outside the fence at the south gate, looking north over both courts
      g.player.teleport(S.x - 6, S.z + 27, Math.PI);
      g.cam.snapBehind(Math.PI);
      g.cam.pitch = 0.42;
      g.cam.dist = 12;
      return { x: S.x, z: S.z, district: g.city.districtAt(S.x, S.z).name };
    });
    console.log('sports', JSON.stringify(info));
    if (!info) throw new Error('no sports block');
    await page.waitForFunction(() => window.__game.sports.people.length > 0, null, { timeout: 20000 * SLOW });
    await wait(3000);
    await shot('sports-overview');
    await page.evaluate(() => {
      const g = window.__game;
      const S = g.city.sports;
      g.player.teleport(S.bb.x + 6, S.bb.z + 2, Math.PI / 2);
    });
    await page.waitForFunction(() => /pickup/.test(window.__game.interactable?.label || ''), null, { timeout: 10000 * SLOW });
    await page.evaluate(() => window.__game.interactable.action());
    await page.evaluate(() => {
      const g = window.__game;
      g.cam.snapBehind(Math.PI / 2 + 0.3);
      g.cam.pitch = 0.2;
      g.cam.dist = 7;
    });
    // pass it to the player near the hoop, and watch the shot go up
    await page.evaluate(() => {
      const g = window.__game;
      const h = g.sports.hoops;
      const M = g.sports.members(h);
      const hoop = g.city.sports.bb.hoops[1];
      g.player.teleport(hoop[0] - 4, hoop[1] + 1, Math.PI / 2);
      h.flight = null;
      h.holder = M.length - 1;
      h.hold = 0.6;
    });
    await page.waitForFunction(() => window.__game.sports.hoops.flight?.shot, null, { timeout: 30000 * SLOW });
    console.log('got the ball', await page.evaluate(() => ({ emote: window.__game.player.emote?.id, players: window.__game.sports.members(window.__game.sports.hoops).length })));
    await wait(1200);
    await shot('sports-hoops');
  },
  /** Live street events: a crash with police and an ambulance; a purse snatcher to chase. */
  async live({ page, shot, wait }) {
    await startLife(page, wait);
    const acc = await page.evaluate(() => {
      const g = window.__game;
      g.settings.set('autoQuality', false);
      g.settings.set('graphics', 'medium');
      g.weather.force = 'clear';
      g.state.time.total = 15 * 60;
      const ev = g.liveEvents.trigger('accident');
      if (!ev) return null;
      const s = ev.spot;
      // on the sidewalk opposite-ish, looking at the wreck
      const x = s.x + s.nx * 3.4 + Math.sin(s.ry) * 11;
      const z = s.z + s.nz * 3.4 + Math.cos(s.ry) * 11;
      const ry = Math.atan2(s.x - x, s.z - z);
      g.player.teleport(x, z, ry);
      g.cam.snapBehind(ry);
      g.cam.pitch = 0.28;
      g.cam.dist = 5;
      return { x: s.x.toFixed(0), z: s.z.toFixed(0), people: ev.people.length };
    });
    console.log('accident', JSON.stringify(acc));
    if (!acc) throw new Error('no accident spot');
    await wait(2500);
    await shot('live-crash');
    await page.evaluate(() => {
      const g = window.__game;
      const ev = g.liveEvents.ev;
      g.player.teleport(ev.x + ev.spot.nx * 3, ev.z + ev.spot.nz * 3, 0);
    });
    await page.waitForFunction(() => /911/.test(window.__game.interactable?.label || ''), null, { timeout: 10000 * SLOW });
    await page.evaluate(() => window.__game.interactable.action());
    // fast-forward the response
    await page.evaluate(() => (window.__game.liveEvents.ev.t = 60));
    await page.waitForFunction(() => window.__game.liveEvents.ev?.amb, null, { timeout: 20000 * SLOW });
    await page.evaluate(() => {
      const g = window.__game;
      const ev = g.liveEvents.ev;
      const s = ev.spot;
      const x = s.x + s.nx * 3.4 - Math.sin(s.ry) * 16;
      const z = s.z + s.nz * 3.4 - Math.cos(s.ry) * 16;
      const ry = Math.atan2(s.x - x, s.z - z);
      g.player.teleport(x, z, ry);
      g.cam.snapBehind(ry);
      g.cam.pitch = 0.3;
      g.cam.dist = 5;
      g.player.emote = null;
    });
    await wait(2500);
    await shot('live-response');
    // the thief
    const th = await page.evaluate(() => {
      const g = window.__game;
      const ev = g.liveEvents.trigger('thief');
      if (!ev) return null;
      ev.thief.x = ev.victim.x + 0.5;
      ev.thief.z = ev.victim.z + 0.3;
      return { x: ev.x.toFixed(0), z: ev.z.toFixed(0) };
    });
    console.log('thief', JSON.stringify(th));
    if (!th) throw new Error('no thief spot');
    await page.waitForFunction(() => window.__game.liveEvents.ev?.phase === 'run', null, { timeout: 20000 * SLOW });
    await wait(1500);
    await page.evaluate(() => {
      const g = window.__game;
      const t = g.liveEvents.ev.thief;
      const ry = t.ry;
      g.player.teleport(t.x - Math.sin(ry) * 5, t.z - Math.cos(ry) * 5, ry);
      g.cam.snapBehind(ry);
      g.cam.dist = 5;
    });
    await wait(600);
    await shot('live-chase');
    // catch: get right up to them
    await page.evaluate(() => {
      const g = window.__game;
      const t = g.liveEvents.ev.thief;
      g.player.teleport(t.x - Math.sin(t.ry) * 1, t.z - Math.cos(t.ry) * 1, t.ry);
    });
    await page.waitForFunction(() => window.__game.liveEvents.ev?.phase === 'caught', null, { timeout: 10000 * SLOW });
    await page.evaluate(() => {
      const g = window.__game;
      const b = g.liveEvents.ev.bag.position;
      g.player.teleport(b.x, b.z + 0.5, 0);
    });
    await page.waitForFunction(() => window.__game.liveEvents.ev?.hasBag, null, { timeout: 10000 * SLOW });
    const cash0 = await page.evaluate(() => window.__game.state.finance?.checking ?? 0);
    await page.evaluate(() => {
      const g = window.__game;
      const v = g.liveEvents.ev.victim;
      g.player.teleport(v.x + 1, v.z, -Math.PI / 2);
    });
    await page.waitForFunction(() => window.__game.liveEvents.ev?.phase === 'returned', null, { timeout: 15000 * SLOW });
    console.log('returned', await page.evaluate(() => window.__game.state.stats.thievesCaught));
  },
  /** Ducks and swans on the harbor; feed them from the railing. */
  async ducks({ page, shot, wait }) {
    await startLife(page, wait);
    const info = await page.evaluate(() => {
      const g = window.__game;
      g.settings.set('autoQuality', false);
      g.settings.set('graphics', 'medium');
      g.weather.force = 'clear';
      g.state.time.total = 10 * 60;
      const D = g.ducks;
      const c = D.clusters.find((q) => q.ducks.length > 3 && q.ducks[0].kind === 'hen') || D.clusters[0];
      const edge = g.city.half + g.city.K.PROM;
      const x = c.ox ? c.ox * (edge - 1.5) : c.x;
      const z = c.oz ? c.oz * (edge - 1.5) : c.z;
      const face = Math.atan2(c.ox, c.oz);
      g.player.teleport(x, z, face);
      g.cam.snapBehind(face + 0.5);
      g.cam.pitch = 0.32;
      g.cam.dist = 6;
      const kinds = {};
      for (const d of D.ducks) kinds[d.kind] = (kinds[d.kind] || 0) + 1;
      return { clusters: D.clusters.length, kinds };
    });
    console.log('ducks', JSON.stringify(info));
    await page.waitForFunction(() => /ducks|swans/.test(window.__game.interactable?.label || ''), null, { timeout: 15000 * SLOW });
    await page.evaluate(() => window.__game.interactable.action());
    const dist = () => page.evaluate(() => {
      const g = window.__game;
      const c = g.ducks.clusters.find((q) => q.feed);
      return c ? Math.min(...c.ducks.map((d) => Math.hypot(d.x - c.feed.x, d.z - c.feed.z))) : -1;
    });
    const d0 = await dist();
    await page.waitForFunction((start) => {
      const g = window.__game;
      const c = g.ducks.clusters.find((q) => q.feed);
      return c && Math.min(...c.ducks.map((d) => Math.hypot(d.x - c.feed.x, d.z - c.feed.z))) < start - 2;
    }, d0, { timeout: 90000 * SLOW });
    console.log('closer', d0.toFixed(1), '->', (await dist()).toFixed(1));
    console.log('fed', await page.evaluate(() => window.__game.state.stats.ducksFed));
    await wait(1500);
    await shot('ducks-feed');
  },
  /** The beach: sand into the water, swimmers, sunbathers, volleyball; swim, sunbathe, play. */
  async beach({ page, shot, wait }) {
    await startLife(page, wait, process.env.CITY || 'New York');
    const info = await page.evaluate(() => {
      const g = window.__game;
      g.settings.set('autoQuality', false);
      g.settings.set('graphics', 'medium');
      g.weather.force = 'clear';
      g.state.time.total = 13 * 60;
      const B = g.city.beach;
      if (!B) return null;
      // stand on the promenade at the entrance, looking out to sea
      const [x, z] = B.at(B.ac - 10, -6);
      g.player.teleport(x, z, B.sea + 0.35);
      g.cam.snapBehind(B.sea + 0.35);
      g.cam.pitch = 0.18;
      g.cam.dist = 8;
      return { name: B.name, side: B.side, towels: B.towels.length, loungers: B.loungers.length, shore: B.shoreD.toFixed(1), y: g.city.groundY(x, z).toFixed(2) };
    });
    console.log('beach', JSON.stringify(info));
    if (!info) throw new Error('no beach');
    await page.waitForFunction(() => window.__game.beachLife.people.length > 0, null, { timeout: 20000 * SLOW });
    await wait(3000);
    await shot('beach-overview');
    // walk down the sand into the sea until swimming
    await page.evaluate(() => {
      const g = window.__game;
      const B = g.city.beach;
      const [x, z] = B.at(B.ac + 40, B.shoreD + 11);
      g.player.teleport(x, z, B.sea);
      g.cam.snapBehind(B.sea);
    });
    await page.keyboard.down('KeyW');
    await page.waitForFunction(() => window.__game.player.swimming, null, { timeout: 60000 * SLOW });
    await wait(1500);
    await page.keyboard.up('KeyW');
    const sw = await page.evaluate(() => {
      const g = window.__game;
      g.cam.snapBehind(g.city.beach.land + 0.5);
      g.cam.pitch = 0.12;
      g.cam.dist = 6;
      return { swimming: g.player.swimming, y: g.player.pos.y.toFixed(2), rigY: g.player.rig.group.position.y.toFixed(2) };
    });
    console.log('swim', JSON.stringify(sw));
    await wait(1800);
    await shot('beach-swim');
    // back to shore: no longer swimming
    await page.evaluate(() => {
      const g = window.__game;
      const B = g.city.beach;
      const t = B.towels.find((q) => !B.taken?.has(q));
      g.player.teleport(t.x + 0.5, t.z + 0.5, 0);
    });
    await page.waitForFunction(() => !window.__game.player.swimming, null, { timeout: 10000 * SLOW });
    await page.waitForFunction(() => /sun/.test(window.__game.interactable?.label || ''), null, { timeout: 10000 * SLOW });
    await page.evaluate(() => window.__game.interactable.action());
    await wait(1200);
    const lying = await page.evaluate(() => {
      const g = window.__game;
      g.cam.snapBehind(g.city.beach.sea + 2.2);
      g.cam.pitch = 0.45;
      g.cam.dist = 5;
      return { sitting: g.player.sitting, lying: g.player.lying, rx: g.player.rig.group.rotation.x.toFixed(2) };
    });
    console.log('sunbathe', JSON.stringify(lying));
    await wait(1500);
    await shot('beach-sunbathe');
    await page.keyboard.down('KeyS');
    await page.waitForFunction(() => !window.__game.player.sitting, null, { timeout: 10000 * SLOW });
    await page.keyboard.up('KeyS');
    // volleyball
    await page.evaluate(() => {
      const g = window.__game;
      const c = g.city.beach.court;
      g.player.teleport(c.x + 2, c.z + 2, 0);
    });
    await page.waitForFunction(() => /volleyball/.test(window.__game.interactable?.label || ''), null, { timeout: 10000 * SLOW });
    await page.evaluate(() => window.__game.interactable.action());
    await page.waitForFunction(() => window.__game.beachLife.volley.toss.to === window.__game.beachLife.members(window.__game.beachLife.volley).length - 1 || window.__game.player.emote?.hit > 0, null, { timeout: 60000 * SLOW }).catch(() => {});
    const vb = await page.evaluate(() => {
      const g = window.__game;
      const B = g.city.beach;
      g.cam.snapBehind(B.sea);
      g.cam.pitch = 0.25;
      g.cam.dist = 11;
      return { emote: g.player.emote?.id, players: g.beachLife.members(g.beachLife.volley).length };
    });
    console.log('volley', JSON.stringify(vb));
    await wait(2000);
    await shot('beach-volley');
  },
  /** Street food carts on corners: halal, hot dogs, pretzels, ice cream, coffee... */
  async carts({ page, shot, wait }) {
    await startLife(page, wait);
    const info = await page.evaluate(() => {
      const g = window.__game;
      g.settings.set('autoQuality', false);
      g.settings.set('graphics', 'medium');
      g.weather.force = 'clear';
      g.state.time.total = 12 * 60;
      const v = g.city.vendors;
      const kinds = {};
      for (const c of v) kinds[c.cart] = (kinds[c.cart] || 0) + 1;
      const c = v.find((x) => x.corner && x.cart === 'halal') || v.find((x) => x.corner);
      g.player.teleport(c.x + Math.sin(c.ry) * 2.2 + Math.cos(c.ry) * 1.2, c.z + Math.cos(c.ry) * 2.2 - Math.sin(c.ry) * 1.2, c.ry + Math.PI - 0.5);
      g.cam.snapBehind(c.ry + Math.PI - 0.5);
      g.cam.pitch = 0.05;
      g.cam.dist = 4.5;
      return { total: v.length, corners: v.filter((x) => x.corner).length, kinds, cart: c.cart };
    });
    console.log('carts', JSON.stringify(info));
    await page.waitForFunction(() => /buy something/.test(window.__game.interactable?.label || ''), null, { timeout: 15000 * SLOW });
    await wait(2000);
    // a wider look from along the sidewalk
    await page.evaluate(() => {
      const g = window.__game;
      const c = g.city.vendors.find((x) => x.corner && x.cart === 'halal') || g.city.vendors.find((x) => x.corner);
      const tx = Math.cos(c.ry);
      const tz = -Math.sin(c.ry);
      const x = c.x + tx * 6 + Math.sin(c.ry) * 2.5;
      const z = c.z + tz * 6 + Math.cos(c.ry) * 2.5;
      const ry = Math.atan2(c.x - x, c.z - z);
      g.player.teleport(x, z, ry);
      g.cam.snapBehind(ry);
      g.cam.dist = 5;
      g.cam.pitch = 0.12;
    });
    await wait(2500);
    await shot('cart-corner');
    await page.evaluate(() => {
      const g = window.__game;
      const c = g.city.vendors.find((x) => x.corner && x.cart === 'halal') || g.city.vendors.find((x) => x.corner);
      g.player.teleport(c.x + Math.sin(c.ry) * 2.2, c.z + Math.cos(c.ry) * 2.2, c.ry + Math.PI);
    });
    await page.waitForFunction(() => /buy something/.test(window.__game.interactable?.label || ''), null, { timeout: 15000 * SLOW });
    const before = await page.evaluate(() => window.__game.state.needs.hunger);
    await page.evaluate(() => window.__game.interactable.action());
    await page.waitForSelector('.dialog');
    await wait(600);
    await shot('cart-menu');
    await page.click('.dialog .menu-col .btn >> nth=0');
    await wait(800);
    const after = await page.evaluate(() => window.__game.state.needs.hunger);
    console.log('hunger', before.toFixed(1), '->', after.toFixed(1));
  },
  /** Times Square: billboard towers, tickers, the red steps, tourists. */
  async times({ page, shot, wait }) {
    await startLife(page, wait);
    const info = await page.evaluate(() => {
      const g = window.__game;
      g.settings.set('autoQuality', false);
      g.settings.set('graphics', 'medium');
      g.weather.force = 'clear';
      g.state.time.total = 14 * 60;
      const ts = g.city.timesSquare;
      if (!ts) return null;
      g.player.teleport(ts.x, ts.z + 22, Math.PI);
      g.cam.snapBehind(Math.PI);
      g.cam.pitch = -0.05;
      g.cam.dist = 7;
      return { x: ts.x, z: ts.z, seats: ts.seats.length };
    });
    console.log('times square', JSON.stringify(info));
    if (!info) throw new Error('no Times Square');
    await page.waitForFunction(() => window.__game.timesSquare.people.length > 0, null, { timeout: 20000 * SLOW });
    await wait(2500);
    await shot('times-day');
    // walk to the steps and sit
    await page.evaluate(() => {
      const g = window.__game;
      const ts = g.city.timesSquare;
      g.player.teleport(ts.front.x, ts.front.z + 1, Math.PI);
    });
    await page.waitForFunction(() => /red steps/.test(window.__game.interactable?.label || ''), null, { timeout: 10000 * SLOW });
    await page.evaluate(() => window.__game.interactable.action());
    await wait(1200);
    const sat = await page.evaluate(() => {
      const g = window.__game;
      g.cam.snapBehind(Math.PI);
      g.cam.pitch = 0.1;
      g.cam.dist = 9;
      return { sitting: g.player.sitting, lift: g.player.sitLift.toFixed(2), y: g.player.rig.group.position.y.toFixed(2) };
    });
    console.log('sat', JSON.stringify(sat));
    await wait(1500);
    await shot('times-steps');
    await page.keyboard.down('KeyS');
    await page.waitForFunction(() => !window.__game.player.sitting, null, { timeout: 10000 * SLOW });
    await page.keyboard.up('KeyS');
    const up = await page.evaluate(() => {
      const g = window.__game;
      const ts = g.city.timesSquare;
      return { sitting: g.player.sitting, dz: (g.player.pos.z - ts.z).toFixed(2), blocked: g.city.colliders.pointBlocked(g.player.pos.x, 0.5, g.player.pos.z, 0.25) };
    });
    console.log('stood up', JSON.stringify(up));
    // night: the screens glow
    await page.evaluate(() => {
      const g = window.__game;
      g.state.time.total = 22 * 60;
      const ts = g.city.timesSquare;
      g.player.teleport(ts.x - 4, ts.z + 26, Math.PI - 0.15);
      g.cam.snapBehind(Math.PI - 0.15);
      g.cam.pitch = -0.12;
      g.cam.dist = 6;
    });
    await wait(3500);
    await shot('times-night');
    const ads = await page.evaluate(() => window.__game.city.group.getObjectsByProperty('type', 'Mesh').filter((m) => m.material?.map?.image?.width === 512).length);
    console.log('screens', ads);
  },
  /** World food and drink: pho, Korean BBQ, ramen, sushi, dumplings, tacos, boba... */
  async food({ page, shot, wait }) {
    await startLife(page, wait);
    const counts = await page.evaluate(() => {
      const g = window.__game;
      g.weather.force = 'clear';
      g.state.money.checking = 2000;
      const out = {};
      for (const p of g.city.places) if (p.minor) out[p.type] = (out[p.type] || 0) + 1;
      return out;
    });
    console.log('places', JSON.stringify(counts));
    for (const t of ['kbbq', 'dumplings', 'pho', 'sushi', 'boba', 'taqueria']) {
      const r = await page.evaluate((type) => {
        const g = window.__game;
        const p = g.city.places.find((q) => q.type === type);
        if (!p) return null;
        g.state.time.total = Math.floor(g.state.time.total / 1440) * 1440 + 1440 + 19 * 60;
        g.leaveInterior(true);
        g.placePlayerAt(p);
        g.enterPlace(p, true);
        const L = g.inside.layout;
        g.player.teleport(L.w / 2, L.d - 1.3, Math.PI);
        g.cam.snapBehind(Math.PI + 0.4);
        g.cam.pitch = 0.6;
        return { type, name: p.name, counter: g.interior.points.some((q) => q.use === 'service') };
      }, t);
      console.log(t, JSON.stringify(r));
      if (r && ['kbbq', 'dumplings', 'sushi'].includes(t)) {
        await wait(1200);
        await shot('food-' + t);
      }
    }
    await page.evaluate(() => {
      const g = window.__game;
      const p = g.city.places.find((q) => q.type === 'pho');
      g.leaveInterior(true);
      g.placePlayerAt(p);
      g.enterPlace(p, true);
      const c = g.interior.points.find((q) => q.use === 'service');
      g.player.teleport(c.x, c.z, Math.PI);
      g.state.needs.hunger = 30;
    });
    await page.waitForFunction(() => window.__game.interactable && /counter/.test(window.__game.interactable.label), null, { timeout: 8000 * SLOW });
    await page.evaluate(() => window.__game.interactable.action());
    await page.waitForSelector('.dialog:has-text("Pho bo")');
    await shot('food-menu');
    await page.locator('.dialog .slot:has-text("Pho bo") button').click();
    await wait(2000);
    console.log('hunger after pho', await page.evaluate(() => Math.round(window.__game.state.needs.hunger)));
  },
  /** Rain: umbrellas over the crowd, residents and you. */
  async rain({ page, shot, wait }) {
    await startLife(page, wait);
    await page.evaluate(() => {
      const g = window.__game;
      g.weather.force = 'rain';
      g.state.time.total = 13 * 60;
      g.cam.pitch = 0.12;
      g.cam.dist = 5;
    });
    await wait(6000);
    const r = await page.evaluate(() => {
      const g = window.__game;
      const c = g.crowd;
      let far = 0;
      const m = new (g.traffic._m.constructor)();
      for (let i = 0; i < c.n; i++) {
        c.umb.getMatrixAt(i, m);
        if (m.elements[0] !== 0) far++;
      }
      const near = c.rigs.filter((rg) => rg.umbrella && rg.umbrella.visible).length;
      return { raining: c.raining, far, near, player: !!(g.playerRig.umbrella && g.playerRig.umbrella.visible) };
    });
    console.log('umbrellas', JSON.stringify(r));
    await page.evaluate(() => {
      const g = window.__game;
      g.cam.snapBehind(g.player.heading + 0.5);
    });
    await wait(800);
    await shot('rain-street');
  },
  /** Bicycles: cyclists in traffic, bike-share docks, riding, your own bike. */
  async bikes({ page, shot, wait }) {
    await startLife(page, wait);
    const info = await page.evaluate(() => {
      const g = window.__game;
      g.weather.force = 'clear';
      g.state.time.total = 11 * 60;
      g.state.money.checking = 3000;
      const t = g.traffic;
      const bikeMesh = t.meshes.find((M) => M.type === 'bike');
      return { docks: g.city.bikeDocks.length, cyclists: bikeMesh ? bikeMesh.body.count : 0, bikeshops: g.city.places.filter((p) => p.type === 'bikeshop').length };
    });
    console.log('bikes', JSON.stringify(info));
    await wait(4000);
    // look at a cyclist
    const cy = await page.evaluate(() => {
      const g = window.__game;
      const t = g.traffic;
      for (let i = 0; i < t.bus0; i++) {
        if (t.alive[i] && t.typeOf(i) === 'bike' && t.speed[i] > 0.5) {
          // hold this rider still for the photo (legs keep their last pedal pose)
          t.max[i] = 0.001;
          const ry = t.ry[i];
          g.player.teleport(t.x[i] + Math.sin(ry) * 5 + Math.cos(ry) * 3, t.z[i] + Math.cos(ry) * 5 - Math.sin(ry) * 3, ry + Math.PI);
          g.playerRig.group.visible = false;
          g.cam.snapBehind(Math.atan2(t.x[i] - g.player.pos.x, t.z[i] - g.player.pos.z));
          g.cam.pitch = 0.08;
          g.cam.dist = 4;
          return { lane: t.lane[i], speed: t.speed[i].toFixed(1) };
        }
      }
      return null;
    });
    console.log('cyclist', JSON.stringify(cy));
    await wait(1500);
    await shot('bikes-cyclist');
    await page.evaluate(() => (window.__game.playerRig.group.visible = true));
    // rent a share bike
    await page.evaluate(() => {
      const g = window.__game;
      const d = g.city.bikeDocks[0];
      g.player.teleport(d.x, d.z, 0);
    });
    await page.waitForFunction(() => window.__game.interactable && /CityCycle/.test(window.__game.interactable.label), null, { timeout: 8000 * SLOW });
    await page.evaluate(() => window.__game.interactable.action());
    const p0 = await page.evaluate(() => ({ x: window.__game.player.pos.x, z: window.__game.player.pos.z, riding: !!window.__game.player.riding }));
    await page.keyboard.down('KeyW');
    await wait(4000);
    const r1 = await page.evaluate((p) => ({ moved: Math.hypot(window.__game.player.pos.x - p.x, window.__game.player.pos.z - p.z).toFixed(1), v: window.__game.player.riding?.v.toFixed(1) }), p0);
    await page.evaluate(() => {
      const g = window.__game;
      g.cam.snapBehind(g.player.heading + 0.7);
      g.cam.dist = 3.5;
      g.cam.pitch = 0.15;
    });
    await wait(500);
    await shot('bikes-riding');
    await page.keyboard.up('KeyW');
    console.log('rented', JSON.stringify(p0), JSON.stringify(r1));
    // dock it again
    const dock = await page.evaluate(() => {
      const g = window.__game;
      const d = g.city.bikeDocks[0];
      g.state.time.total += 70;
      g.player.teleport(d.x, d.z, 0);
      const m0 = g.state.money.checking;
      g.dismountBike(true);
      return { charged: (m0 - g.state.money.checking).toFixed(2), riding: !!g.player.riding };
    });
    console.log('docked', JSON.stringify(dock));
    // your own e-bike with G
    await page.evaluate(() => {
      const g = window.__game;
      g.state.bike = { model: 'ebike' };
    });
    await page.keyboard.down('KeyG');
    await wait(400);
    await page.keyboard.up('KeyG');
    await wait(600);
    const own = await page.evaluate(() => ({ riding: window.__game.player.riding && window.__game.player.riding.kind }));
    console.log('own bike', JSON.stringify(own));
  },
  /** Vehicle variety: every body style side by side, mixed traffic, a supercar of your own. */
  async cars({ page, shot, wait }) {
    await startLife(page, wait);
    await page.evaluate(async () => {
      const g = window.__game;
      g.weather.force = 'clear';
      g.state.time.total = 12 * 60;
      const { vehicleGeometry, carMaterial, glassMaterial, BODIES } = await import('/src/world/CarModel.js');
      const p = g.player.pos;
      const h = g.player.heading;
      const fx = Math.sin(h);
      const fz = Math.cos(h);
      const mat = carMaterial({ signals: true });
      const gmat = glassMaterial();
      const colors = ['#c53a3a', '#f4f4f2', '#27406b', '#3fbf5a', '#e9c04c', '#1d1f24', '#8a8d92', '#e07b39', '#f2c230', '#f4f4f2'];
      window.__lineup = Object.keys(BODIES).map((t, k) => ({ t, ...vehicleGeometry(t), color: colors[k % colors.length] }));
      const group = new (g.playerRig.group.constructor)();
      window.__lineGroup = group;
      g.scene.add(group);
      window.__lineup.forEach((c, k) => {
        const IM = g.traffic.meshes[0].body.constructor;
        const bodyMesh = new IM(c.body, mat, 1);
        bodyMesh.setColorAt(0, new (g._winColor.constructor)(c.color));
        const glassMesh = c.glass ? new IM(c.glass, gmat, 1) : null; // two-wheelers have no glass
        const off = (k - (window.__lineup.length - 1) / 2) * 2.6;
        const x = p.x + fx * 9 + fz * off;
        const z = p.z + fz * 9 - fx * off;
        for (const m of [bodyMesh, glassMesh].filter(Boolean)) {
          const M = new (g.traffic._m.constructor)();
          M.makeRotationY(h + Math.PI / 2);
          M.setPosition(x, 0.0, z);
          m.setMatrixAt(0, M);
          group.add(m);
        }
      });
      g.cam.snapBehind(h);
      g.cam.pitch = 0.12;
      g.cam.dist = 6;
    });
    await wait(2000);
    await shot('cars-lineup');
    await page.evaluate(() => window.__lineGroup.removeFromParent());
    const mix = await page.evaluate(() => {
      const t = window.__game.traffic;
      const out = {};
      for (const M of t.meshes) out[M.type] = M.body.count;
      return { mix: out, sirens: [...t.siren].filter(Boolean).length };
    });
    console.log('traffic', JSON.stringify(mix));
    await wait(5000);
    await shot('cars-street');
    // buy the supercar and take it for a spin
    const own = await page.evaluate(() => {
      const g = window.__game;
      g.state.money.checking = 500000;
      const v = { id: 'v_test', model: 'furia', color: '#3fbf5a', value: 340000, condition: 1, bought: 0 };
      g.state.vehicles.push(v);
      g.vehicles.sync();
      const car = g.vehicles.cars.get('v_test');
      g.vehicles.enter(car);
      return !!g.vehicles.driving;
    });
    console.log('driving supercar', own);
    await page.keyboard.down('KeyW');
    await wait(3000);
    await page.keyboard.down('KeyA');
    await wait(1200);
    await shot('cars-supercar');
    await page.keyboard.up('KeyA');
    await page.keyboard.up('KeyW');
  },
  /** Airport visuals: terminal front, airfield with a landing plane. */
  async airfield({ page, shot, wait }) {
    await startLife(page, wait);
    await page.evaluate(() => {
      const g = window.__game;
      g.weather.force = 'clear';
      g.state.time.total = 10 * 60;
      const ap = g.city.placeById.airport;
      // forecourt, looking at the terminal entrance
      const face = Math.atan2(-ap.nx, -ap.nz);
      g.player.teleport(ap.x + ap.nx * 26, ap.z + ap.nz * 26, face);
      g.cam.snapBehind(face);
      g.cam.pitch = 0.18;
      g.cam.dist = 10;
    });
    await wait(2500);
    await shot('airport-front');
    await page.evaluate(() => {
      const g = window.__game;
      const a = g.city.airport;
      const A = g.airTraffic.active;
      A.phase = 'landing';
      A.t = 24;
      A.plane.visible = true;
      // stand on the far side of the edge road and look out over the airfield
      const ex = a.ox ? a.ox * (a.edge - 2) : g.player.pos.x;
      const ez = a.ox ? a.place.doorZ - 40 : a.oz * (a.edge - 2);
      const face = Math.atan2(a.ox, a.oz) + 0.35;
      g.player.teleport(ex, ez, face);
      g.playerRig.group.visible = false;
      g.cam.snapBehind(face);
      g.cam.pitch = -0.05;
      g.cam.dist = g.cam.minDist;
    });
    await wait(2000);
    await shot('airport-field');
    await page.evaluate(() => (window.__game.playerRig.group.visible = true));
  },
  /** Airport and flights: visit another city, stay at the hotel, fly home. */
  async travel({ page, shot, wait }) {
    await startLife(page, wait);
    const info = await page.evaluate(() => {
      const g = window.__game;
      g.weather.force = 'clear';
      g.state.time.total = 10 * 60;
      g.state.money.checking = 5000;
      const ap = g.city.placeById.airport;
      const ho = g.city.placeById.hotel;
      g.player.teleport(ap.x - ap.nx * 14, ap.z - ap.nz * 14, Math.atan2(ap.nx, ap.nz) + Math.PI);
      g.cam.snapBehind(Math.atan2(ap.nx, ap.nz) + Math.PI);
      g.cam.pitch = 0.05;
      g.cam.dist = 8;
      return { airport: ap && ap.name, hotel: ho && ho.name, side: g.city.airport.side };
    });
    console.log('nyc', JSON.stringify(info));
    await wait(2500);
    await shot('travel-airport');
    // look out over the airfield as a plane lands
    await page.evaluate(() => {
      const g = window.__game;
      const a = g.city.airport;
      const A = g.airTraffic.active;
      A.phase = 'landing';
      A.t = 22;
      A.plane.visible = true;
      g.player.teleport(a.place.doorX + a.ox * 20 + a.oz * 22, a.place.doorZ + a.oz * 20 - a.ox * 22, Math.atan2(a.ox, a.oz));
      g.cam.snapBehind(Math.atan2(a.ox, a.oz) + 0.3);
      g.cam.pitch = 0.02;
    });
    await wait(1500);
    await shot('travel-airfield');
    // check in and fly to Chicago
    await page.evaluate(() => {
      const g = window.__game;
      const ap = g.city.placeById.airport;
      g.placePlayerAt(ap);
      g.enterPlace(ap, true);
      const c = g.interior.points.find((p) => p.use === 'service');
      g.player.teleport(c.x, c.z, Math.PI);
    });
    await page.waitForFunction(() => window.__game.interactable && /counter/.test(window.__game.interactable.label), null, { timeout: 8000 * SLOW });
    await page.evaluate(() => window.__game.interactable.action());
    await page.waitForSelector('.dialog:has-text("Departures")');
    await shot('travel-departures');
    await page.locator('.dialog .slot:has-text("Chicago") button').click();
    await wait(800);
    await shot('travel-flying');
    await page.waitForFunction(() => window.__game.city.cfg.id === 'chicago' && !window.__game.fading, null, { timeout: 60000 * SLOW });
    await wait(1500);
    const s1 = await page.evaluate(() => {
      const g = window.__game;
      return { city: g.city.cfg.id, trip: g.state.trip, home: g.homePlace().name, simCity: g.sim.city.id, cars: g.vehicles.cars.size, money: Math.round(g.state.money.checking) };
    });
    console.log('arrived', JSON.stringify(s1));
    await shot('travel-arrived');
    // the hotel room
    const room = await page.evaluate(() => {
      const g = window.__game;
      const ho = g.city.placeById.hotel;
      g.placePlayerAt(ho);
      g.enterPlace(ho, true);
      return { inside: !!g.inside, uses: g.interior.points.map((p) => p.use) };
    });
    console.log('hotel room', JSON.stringify(room));
    await wait(1000);
    await shot('travel-hotel');
    const night = await page.evaluate(() => {
      const g = window.__game;
      const m0 = g.state.money.checking;
      g.sim.advance(1440, { noDecay: true, noCollapse: true });
      return { charged: Math.round(m0 - g.state.money.checking), tx: g.state.money.txs.slice(-6).map((t) => t.label).filter((l) => /Hotel/.test(l)) };
    });
    console.log('hotel night', JSON.stringify(night));
    // save and load while away
    const loaded = await page.evaluate(async () => {
      const g = window.__game;
      g.leaveInterior(true);
      g.saveNow();
      g.loadGame(g.slot);
      await new Promise((r) => setTimeout(r, 4000));
      return { city: g.city.cfg.id, trip: g.state.trip && g.state.trip.cityId, sim: g.sim.city.id };
    });
    console.log('reloaded', JSON.stringify(loaded));
    // fly home
    await page.evaluate(() => {
      const g = window.__game;
      g.travelTo('newyork', 120);
    });
    await page.waitForFunction(() => window.__game.city.cfg.id === 'newyork' && !window.__game.fading, null, { timeout: 60000 * SLOW });
    await wait(1000);
    console.log('home', JSON.stringify(await page.evaluate(() => ({ city: window.__game.city.cfg.id, trip: window.__game.state.trip, cars: window.__game.vehicles.cars.size, flights: window.__game.state.stats.flights }))));
  },
  /** University campus and a neighbourhood school. */
  async campus({ page, shot, wait }) {
    await startLife(page, wait);
    const info = await page.evaluate(() => {
      const g = window.__game;
      g.weather.force = 'clear';
      g.state.time.total = 12 * 60 + 15; // Monday lunchtime recess
      const c = g.city.campus;
      g.player.teleport(c.cx, c.cz + 20, Math.PI);
      g.cam.snapBehind(Math.PI);
      g.cam.pitch = -0.05;
      g.cam.dist = 7;
      return { campus: c && c.name, school: g.city.school && g.city.school.name };
    });
    console.log('names', JSON.stringify(info));
    await wait(2500);
    await shot('campus-quad');
    const people = await page.evaluate(() => window.__game.campusLife.people.length);
    console.log('students', people);
    // into the main hall: the admissions desk is the college service
    await page.evaluate(() => {
      const g = window.__game;
      g.enterPlace(g.city.campus.place, true);
      const c = g.interior.points.find((p) => p.use === 'service');
      g.player.teleport(c.x, c.z, -Math.PI / 2);
      g.cam.snapBehind(Math.PI + 0.5);
      g.cam.pitch = 0.6;
    });
    await wait(1200);
    await shot('campus-lecture');
    await page.waitForFunction(() => window.__game.interactable && /counter/.test(window.__game.interactable.label), null, { timeout: 8000 * SLOW });
    await page.evaluate(() => window.__game.interactable.action());
    await page.waitForSelector('.dialog');
    console.log('college dialog', await page.evaluate(() => document.querySelector('.dialog-title').textContent));
    await page.evaluate(() => {
      const g = window.__game;
      g.closeAllOverlays();
      g.leaveInterior(true);
      const s = g.city.school;
      g.player.teleport(s.cx + 6, s.cz + 27, Math.PI);
      g.cam.snapBehind(Math.PI + 0.3);
      g.cam.pitch = 0.2;
      g.cam.dist = 7;
    });
    await wait(2500);
    await shot('school-recess');
    console.log('kids', await page.evaluate(() => window.__game.campusLife.people.filter((p) => p.speed > 1.5).length));
    await page.evaluate(() => {
      const g = window.__game;
      g.enterPlace(g.city.school.place, true);
      const c = g.interior.points.find((p) => p.use === 'service');
      g.player.teleport(c.x, c.z, -Math.PI / 2);
      g.cam.snapBehind(Math.PI + 0.5);
      g.cam.pitch = 0.6;
    });
    await wait(1000);
    await shot('school-classroom');
    await page.waitForFunction(() => window.__game.interactable && /counter/.test(window.__game.interactable.label), null, { timeout: 8000 * SLOW });
    await page.evaluate(() => window.__game.interactable.action());
    await page.click('text=reading buddy');
    await wait(1500);
    console.log('volunteered', await page.evaluate(() => window.__game.state.stats.volunteered));
  },
  /** The zoo: gate needs a ticket, animals wander, watch an enclosure. */
  async zoo({ page, shot, wait }) {
    await startLife(page, wait);
    const info = await page.evaluate(() => {
      const g = window.__game;
      g.settings.set('autoQuality', false);
      g.settings.set('graphics', 'medium');
      g.weather.force = 'clear';
      g.state.time.total = 11 * 60;
      g.state.money.checking = 500;
      const z = g.city.zoo;
      const pl = z.place;
      // across the road, looking at the gate
      const inward = Math.atan2(-pl.nx, -pl.nz);
      g.player.teleport(z.outside.x + pl.nx * 9, z.outside.z + pl.nz * 9, inward);
      g.cam.snapBehind(inward);
      g.cam.pitch = 0.2;
      g.cam.dist = 8;
      return { name: z.name, animals: g.zooLife.animals.length, kinds: [...new Set(g.zooLife.animals.map((q) => q.kind))], enclosures: z.enclosures.length };
    });
    console.log('zoo', JSON.stringify(info));
    await wait(2500);
    await shot('zoo-gate');
    // walk into the gate without a ticket
    const walkIn = async (ms) => {
      await page.evaluate(() => {
        const g = window.__game;
        const z = g.city.zoo;
        const inward = Math.atan2(-z.place.nx, -z.place.nz);
        g.player.teleport(z.outside.x, z.outside.z, inward);
        g.cam.snapBehind(inward);
      });
      await page.keyboard.down('KeyW');
      await wait(ms);
      await page.keyboard.up('KeyW');
      return page.evaluate(() => window.__game.zooLife.inside(window.__game.player.pos));
    };
    console.log('no ticket: inside =', await walkIn(3000));
    // buy a ticket at the booth
    await page.evaluate(() => {
      const g = window.__game;
      const pl = g.city.zoo.place;
      g.player.teleport(pl.x, pl.z, Math.PI);
    });
    await page.waitForFunction(() => window.__game.interactable && /tickets/.test(window.__game.interactable.label), null, { timeout: 8000 * SLOW });
    await page.evaluate(() => window.__game.interactable.action());
    await page.waitForSelector('.dialog:has-text("Day ticket")');
    await page.click('text=Day ticket');
    await wait(300);
    await page.waitForFunction(() => window.__game.zooLife.hasTicket(), null, { timeout: 5000 * SLOW });
    console.log('with ticket: inside =', await walkIn(9000));
    // the habitats
    for (const id of ['savanna', 'pandas', 'gorillas', 'aviary', 'crocodiles', 'tigers']) {
      await page.evaluate((eid) => {
        const g = window.__game;
        const e = g.city.zoo.enclosures.find((q) => q.id === eid);
        const cx = (e.rect[0] + e.rect[2]) / 2;
        const cz = (e.rect[1] + e.rect[3]) / 2;
        const hd = Math.atan2(cx - e.sign.x, cz - e.sign.z);
        g.player.teleport(e.sign.x, e.sign.z, hd);
        g.cam.snapBehind(hd);
        g.cam.pitch = 0.3;
        g.cam.dist = 7;
      }, id);
      await wait(1800);
      await shot('zoo-' + id);
    }
    await page.waitForFunction(() => window.__game.interactable && /Watch/.test(window.__game.interactable.label), null, { timeout: 8000 * SLOW });
    await page.evaluate(() => window.__game.interactable.action());
    await wait(1500);
    console.log('watched', await page.evaluate(() => window.__game.state.stats.zooAnimals));
    console.log('staff', await page.evaluate(() => { const st = window.__game.zooLife.staff; return st ? st.keepers.map((k) => k.phase + ':' + k.e.id).join(' ') : 'none'; }));
  },
  /** Neighbourhood businesses: named storefronts, hours, interiors, menus, barber, map filters. */
  async shops({ page, shot, wait }) {
    await startLife(page, wait);
    const info = await page.evaluate(() => {
      const g = window.__game;
      g.weather.force = 'clear';
      g.state.money.checking = 3000;
      const minor = g.city.places.filter((p) => p.minor);
      const types = {};
      for (const p of minor) types[p.type] = (types[p.type] || 0) + 1;
      const names = new Set(minor.map((p) => p.name));
      return { total: g.city.places.length, minor: minor.length, uniqueNames: names.size, types };
    });
    console.log('businesses', JSON.stringify(info));
    // a street of storefronts at dusk
    await page.evaluate(() => {
      const g = window.__game;
      g.state.time.total = 19.5 * 60;
      const p = g.city.places.find((q) => q.type === 'pub') || g.city.places.find((q) => q.minor);
      g.placePlayerAt(p);
      const tx = -p.nz;
      const tz = p.nx;
      g.player.teleport(p.x + p.nx * 3 + tx * 10, p.z + p.nz * 3 + tz * 10, Math.atan2(-tx, -tz));
      g.cam.snapBehind(Math.atan2(-tx, -tz) - 0.35);
      g.cam.pitch = 0.12;
      window.__pub = p;
    });
    await wait(1800);
    await shot('shops-street');
    const types = ['pub', 'club', 'pizza', 'deli', 'barber', 'laundromat', 'cinema', 'arcade', 'bookstore', 'diner', 'bakery', 'pharmacy', 'salon', 'florist'];
    for (const t of types) {
      const ok = await page.evaluate((type) => {
        const g = window.__game;
        const p = g.city.places.find((q) => q.type === type);
        if (!p) return null;
        const hrs = { club: 23, pub: 20, cinema: 20, arcade: 20 }[type] || 12;
        g.state.time.total = Math.floor(g.state.time.total / 1440) * 1440 + 1440 + hrs * 60;
        g.leaveInterior(true);
        g.placePlayerAt(p);
        g.enterPlace(p, true);
        const L = g.inside.layout;
        g.player.teleport(L.w / 2, L.d - 1.4, Math.PI);
        g.cam.snapBehind(Math.PI + 0.4);
        g.cam.pitch = 0.6;
        return { type, name: p.name, counters: g.interior.points.filter((q) => q.use === 'service').length, points: g.interior.points.map((q) => q.use) };
      }, t);
      console.log(t, JSON.stringify(ok));
      if (ok && ['pub', 'club', 'laundromat', 'arcade', 'cinema', 'barber'].includes(t)) {
        await wait(1200);
        await shot('shops-in-' + t);
      }
    }
    // buy a beer at the pub
    await page.evaluate(() => {
      const g = window.__game;
      const p = g.city.places.find((q) => q.type === 'pub');
      g.state.time.total = Math.floor(g.state.time.total / 1440) * 1440 + 1440 + 20 * 60;
      g.leaveInterior(true);
      g.placePlayerAt(p);
      g.enterPlace(p, true);
      const c = g.interior.points.find((q) => q.use === 'service');
      g.player.teleport(c.x, c.z, Math.PI);
    });
    await page.waitForFunction(() => window.__game.interactable && /counter/.test(window.__game.interactable.label), null, { timeout: 8000 * SLOW });
    await page.evaluate(() => window.__game.interactable.action());
    await page.waitForSelector('.dialog:has-text("Draft beer")');
    await shot('shops-menu');
    const fun0 = await page.evaluate(() => window.__game.state.needs.fun);
    await page.locator('.dialog .slot:has-text("Draft beer") button').click();
    await wait(1500);
    console.log('beer', JSON.stringify(await page.evaluate((f0) => ({ funBefore: Math.round(f0), funAfter: Math.round(window.__game.state.needs.fun) }), fun0)));
    // closed at night: the bakery door
    const closed = await page.evaluate(() => {
      const g = window.__game;
      g.leaveInterior(true);
      const p = g.city.places.find((q) => q.type === 'bakery');
      g.state.time.total = Math.floor(g.state.time.total / 1440) * 1440 + 23 * 60;
      g.placePlayerAt(p);
      return p.name;
    });
    await wait(800);
    console.log('closed door', closed, await page.evaluate(() => window.__game.interactable && window.__game.interactable.label));
    // barber: new hairstyle
    await page.evaluate(() => {
      const g = window.__game;
      const p = g.city.places.find((q) => q.type === 'barber');
      g.state.time.total = Math.floor(g.state.time.total / 1440) * 1440 + 1440 + 11 * 60;
      g.placePlayerAt(p);
      g.enterPlace(p, true);
      const c = g.interior.points.find((q) => q.use === 'service');
      g.player.teleport(c.x, c.z, Math.PI);
      window.__hair0 = g.state.profile.appearance.hair;
    });
    await page.waitForFunction(() => window.__game.interactable && /counter/.test(window.__game.interactable.label), null, { timeout: 8000 * SLOW });
    await page.evaluate(() => window.__game.interactable.action());
    await page.click('.dialog .slot:has-text("Haircut") button');
    await page.waitForSelector('.dialog:has-text("What are we doing today")');
    await page.click('.dialog .chip:has-text("Mohawk")');
    await shot('shops-barber');
    await page.click('text=Get the cut');
    await wait(1500);
    console.log('hair', await page.evaluate(() => [window.__hair0, window.__game.state.profile.appearance.hair]));
    // map filter
    await page.evaluate(() => {
      const g = window.__game;
      g.closeAllOverlays();
      g.state.events.pending = null;
      g.leaveInterior(true);
    });
    await wait(800);
    await page.evaluate(() => window.__game.map.open());
    await wait(500);
    console.log('map state', JSON.stringify(await page.evaluate(() => ({ open: window.__game.map.isOpen(), overlays: window.__game.overlays.length, chips: document.querySelectorAll('.map-filter .chip').length, side: !!document.querySelector('.map-side-title'), dialogs: [...document.querySelectorAll('.dialog-title')].map((d) => d.textContent) }))));
    await page.click('.map-filter .chip:has-text("Nightlife")');
    await wait(600);
    await shot('shops-map');
    console.log('map nightlife rows', await page.evaluate(() => document.querySelectorAll('.map-place').length));
  },
  /** Pedestrians meet: step closer, shake hands, chat, wave goodbye; others keep right to pass. */
  async meet({ page, shot, wait }) {
    await startLife(page, wait);
    await page.evaluate(() => {
      const g = window.__game;
      g.weather.force = 'clear';
      g.state.time.total = 12 * 60;
    });
    await wait(3000);
    // two near agents on the same sidewalk line, walking towards each other
    const setup = await page.evaluate(() => {
      const g = window.__game;
      const c = g.crowd;
      let i = -1;
      for (let k = 0; k < c.n; k++) if (c.alive[k] && !c.crossAxis[k] && c.rigOf[k] >= 0 && c.left[k] > 12) { i = k; break; }
      let j = -1;
      for (let k = 0; k < c.n; k++) if (k !== i && c.alive[k] && c.rigOf[k] >= 0) { j = k; break; }
      if (i < 0 || j < 0) return null;
      c.x[j] = c.x[i] + c.hx[i] * 2.2;
      c.z[j] = c.z[i] + c.hz[i] * 2.2;
      c.hx[j] = -c.hx[i];
      c.hz[j] = -c.hz[i];
      c.bi[j] = c.bi[i];
      c.bj[j] = c.bj[i];
      c.left[j] = 20;
      c.crossAxis[j] = 0;
      c.waitSig[j] = 0;
      for (const p of [i, j]) {
        c.pause[p] = 0;
        c.meetCD[p] = 0;
        c.off[p] = c.tOff[p] = 0;
        c.hold[p] = 0;
      }
      c.ry[j] = Math.atan2(c.hx[j], c.hz[j]);
      // force the greeting (normally a 35% chance)
      const r = c.rng;
      c.rng = () => 0.01;
      c.socialize(g.player.pos.x, g.player.pos.z);
      c.rng = r;
      const mx = (c.x[i] + c.x[j]) / 2;
      const mz = (c.z[i] + c.z[j]) / 2;
      // stand on whichever side of them is open pavement
      let side = Math.atan2(-c.hz[i], c.hx[i]);
      const blocked = (an) => g.city.colliders.pointBlocked(mx + Math.sin(an) * 3, 0.6, mz + Math.cos(an) * 3, 0.6);
      if (blocked(side)) side += Math.PI;
      g.player.teleport(mx + Math.sin(side) * 2.6, mz + Math.cos(side) * 2.6, side + Math.PI);
      g.cam.snapBehind(side + Math.PI);
      g.cam.pitch = 0.12;
      g.cam.dist = g.cam.minDist;
      g.playerRig.group.visible = false;
      window.__pair = [i, j];
      return { i, j, meet: [c.meet[i], c.meet[j]] };
    });
    console.log('pair', JSON.stringify(setup));
    await page.waitForFunction(() => window.__game.crowd.meetT[window.__pair[0]] > 0.4, null, { timeout: 20000 * SLOW });
    const s1 = await page.evaluate(() => {
      const c = window.__game.crowd;
      const [i, j] = window.__pair;
      return { dist: Math.hypot(c.x[i] - c.x[j], c.z[i] - c.z[j]).toFixed(2), shakeAnim: c.rigs[c.rigOf[i]]?.anim.shake?.toFixed(2) };
    });
    console.log('greeting', JSON.stringify(s1));
    await shot('meet-handshake');
    await wait(4000);
    await shot('meet-chat');
    await page.waitForFunction(() => window.__game.crowd.meet[window.__pair[0]] < 0, null, { timeout: 120000 * SLOW });
    await wait(2500);
    const s2 = await page.evaluate(() => {
      const c = window.__game.crowd;
      const [i, j] = window.__pair;
      return { dist: Math.hypot(c.x[i] - c.x[j], c.z[i] - c.z[j]).toFixed(2), moving: [c.cur[i] > 0, c.cur[j] > 0] };
    });
    console.log('parted', JSON.stringify(s2));
    await page.evaluate(() => (window.__game.playerRig.group.visible = true));
    // background: how many greetings happen on their own
    const n = await page.evaluate(async () => {
      const c = window.__game.crowd;
      let count = 0;
      const seen = new Set();
      for (let k = 0; k < 40; k++) {
        for (let i = 0; i < c.n; i++) if (c.meet[i] >= 0 && !seen.has(i)) (seen.add(i), count++);
        await new Promise((r) => setTimeout(r, 500));
      }
      return count / 2;
    });
    console.log('greetings in 20s', n);
  },
  /** People with jobs and styles; someone sitting on the pavement. */
  async people({ page, shot, wait }) {
    await startLife(page, wait);
    // a lineup of every role (or ROLES=a,b,c), built with the same factory the crowd uses
    await page.evaluate(async (only) => {
      const g = window.__game;
      g.weather.force = 'clear';
      g.state.time.total = 12 * 60;
      const { roleAppearance, ROLE_IDS } = await import('/src/characters/Customization.js');
      const { createRig } = await import('/src/characters/CharacterFactory.js');
      const { animateRig } = await import('/src/characters/Animation.js');
      const p = g.player.pos;
      const h = g.player.heading;
      const fx = Math.sin(h);
      const fz = Math.cos(h);
      const ids = only ? only.split(',') : ROLE_IDS.filter((r) => r !== 'civilian');
      window.__lineup = ids.map((role, k) => {
        const rig = createRig(roleAppearance(role, Math.random));
        const per = Math.ceil(ids.length / 2);
        const off = ((k % per) - (per - 1) / 2) * 0.8;
        const fwd = 6 + Math.floor(k / per) * 2.2;
        rig.group.position.set(p.x + fx * fwd + fz * off, p.y, p.z + fz * fwd - fx * off);
        rig.group.rotation.y = h + Math.PI;
        g.scene.add(rig.group);
        animateRig(rig, 0.016, { speed: 0, grounded: true, floor: role === 'homeless', pushing: role === 'parent', cane: role === 'elderly' });
        return rig;
      });
      g.cam.snapBehind(h);
      g.cam.pitch = 0.2;
      g.cam.dist = 3;
      g.playerRig.group.visible = false;
    }, process.env.ROLES || '');
    await wait(1500);
    await shot('people-lineup');
    await page.evaluate(() => (window.__game.playerRig.group.visible = true));
    await page.evaluate(() => window.__lineup.forEach((r) => r.group.removeFromParent()));
    await wait(6000);
    const roles = await page.evaluate(() => {
      const g = window.__game;
      const c = g.crowd;
      const counts = {};
      import('/src/characters/Customization.js').then(() => 0);
      for (let i = 0; i < c.n; i++) if (c.alive[i]) counts[c.role[i]] = (counts[c.role[i]] || 0) + 1;
      return { counts, rigs: c.rigs.map((r) => r.role) };
    });
    console.log('crowd roles', JSON.stringify(roles));
    await shot('people-street');
    const sit = await page.evaluate(() => {
      const g = window.__game;
      const s = g.city.sitters[0];
      if (!s) return null;
      g.player.teleport(s.x + Math.sin(s.ry) * 2.2, s.z + Math.cos(s.ry) * 2.2, s.ry + Math.PI);
      g.cam.snapBehind(s.ry + Math.PI + 0.6);
      g.cam.pitch = 0.3;
      g.cam.dist = 3.5;
      return { n: g.city.sitters.length, s };
    });
    console.log('sitters', JSON.stringify(sit));
    await wait(1500);
    await shot('people-sitter');
    await page.waitForFunction(() => window.__game.interactable && /say hello/.test(window.__game.interactable.label), null, { timeout: 8000 * SLOW });
    await page.evaluate(() => window.__game.interactable.action());
    await page.waitForSelector('.dialog:has-text("Someone in need")');
    await shot('people-sitter-dialog');
    await page.click('text=Buy them a hot meal');
    await wait(400);
    console.log('kindness', await page.evaluate(() => window.__game.state.stats.kindness));
  },
  /** Traffic turns: curved paths, indicators, body lean; player car steering. */
  async turns({ page, shot, wait }) {
    await startLife(page, wait);
    await page.evaluate(() => {
      const g = window.__game;
      g.weather.force = 'clear';
      g.state.time.total = 12 * 60;
      // sample every frame: biggest heading jump and lean while turning
      const t = g.traffic;
      window.__turnLog = { maxJump: 0, maxRoll: 0, signals: 0, turns: 0, frames: 0 };
      const prev = new Float32Array(t.n);
      const was = new Uint8Array(t.n);
      for (let i = 0; i < t.n; i++) prev[i] = t.ry[i];
      const orig = t.update.bind(t);
      t.update = (...a) => {
        orig(...a);
        const L = window.__turnLog;
        L.frames++;
        for (let i = 0; i < t.n; i++) {
          if (!t.alive[i]) continue;
          let d = Math.abs(t.ry[i] - prev[i]);
          if (d > Math.PI) d = Math.PI * 2 - d;
          if (t.turnT[i] > 0) {
            L.maxJump = Math.max(L.maxJump, d);
            L.maxRoll = Math.max(L.maxRoll, Math.abs(t.roll[i]));
            if (!was[i]) L.turns++;
          }
          was[i] = t.turnT[i] > 0 ? 1 : 0;
          if (t.signal.getX(i) !== 0) L.signals++;
          prev[i] = t.ry[i];
        }
      };
    });
    await wait(20000);
    const log = await page.evaluate(() => window.__turnLog);
    console.log('traffic', JSON.stringify(log));
    // find a car mid-turn and look at it
    for (let k = 0; k < 30; k++) {
      const found = await page.evaluate(() => {
        const g = window.__game;
        const t = g.traffic;
        for (let i = 0; i < t.bus0; i++) {
          if (t.alive[i] && t.turnT[i] > 0.15 && t.turnT[i] < 0.5 && t.turnSide(i) === 0 && t.nhx[i] !== undefined) {
            g.player.teleport(t.x[i] + 9, t.z[i] + 9, 0);
            g.cam.yaw = Math.atan2(9, 9);
            g.cam.pitch = 0.25;
            g.cam.dist = 3;
            g.cam._init = false;
            return { i, t: t.turnT[i].toFixed(2), roll: t.roll[i].toFixed(3) };
          }
        }
        return null;
      });
      if (found) {
        console.log('mid-turn', JSON.stringify(found));
        break;
      }
      await wait(300);
    }
    await wait(300);
    await shot('turns-traffic');
    // player car: smooth steering + lean
    const drive = await page.evaluate(async () => {
      const g = window.__game;
      g.state.money.checking = 50000;
      g.sim.garage.buy ? null : null;
      return !!g.vehicles;
    });
    console.log('player car', drive);
  },
  /** Pedestrians stay on the pavement: never inside hedges, props or on park lawns. */
  async walkers({ page, shot, wait }) {
    await startLife(page, wait);
    await page.evaluate(() => {
      const g = window.__game;
      g.weather.force = 'clear';
      g.state.time.total = 12 * 60;
      const park = g.city.blocks.find((b) => b.kind === 'park');
      g.player.teleport(park.cx + 30, park.cz + 30, -2.35);
      g.cam.snapBehind(-2.35);
      g.cam.pitch = 0.3;
      g.cam.dist = 9;
    });
    let worst = { blocked: 0, lawn: 0 };
    let samples = 0;
    for (let k = 0; k < 25; k++) {
      const r = await page.evaluate(() => {
        const g = window.__game;
        const c = g.crowd;
        const parks = g.city.blocks.filter((b) => b.kind === 'park');
        let blocked = 0;
        let lawn = 0;
        let alive = 0;
        for (let i = 0; i < c.n; i++) {
          if (!c.alive[i]) continue;
          alive++;
          if (g.city.colliders.pointBlocked(c.x[i], 0.55, c.z[i], 0.0)) blocked++;
          for (const b of parks) if (Math.abs(c.x[i] - b.cx) < 23.8 && Math.abs(c.z[i] - b.cz) < 23.8) lawn++;
        }
        return { alive, blocked, lawn };
      });
      samples += r.alive;
      worst = { blocked: Math.max(worst.blocked, r.blocked), lawn: Math.max(worst.lawn, r.lawn) };
      await wait(500);
    }
    console.log('walkers', JSON.stringify({ samples, worst }));
    await shot('walkers-park');
  },
  /** City buses: running routes and pulling up at shelters. */
  async buses({ page, shot, wait }) {
    await startLife(page, wait);
    await page.evaluate(() => {
      const g = window.__game;
      g.weather.force = 'clear';
      g.state.time.total = 11 * 60;
      g.settings.set('autoQuality', false);
    });
    await wait(2000);
    const info = await page.evaluate(() => {
      const t = window.__game.traffic;
      const out = [];
      for (let i = t.bus0; i < t.n; i++) out.push({ alive: t.alive[i], x: Math.round(t.x[i]), z: Math.round(t.z[i]), sp: t.speed[i].toFixed(1) });
      return { nb: t.nb, stops: window.__game.city.busStops.length, buses: out };
    });
    console.log('buses', JSON.stringify(info));
    // software rendering runs the sim slowly: put a bus 24 m before a stop on its route
    await page.evaluate(() => {
      const g = window.__game;
      const t = g.traffic;
      const c = g.city;
      const i = t.bus0;
      const [fi, fj, ti, tj] = [...t.stopSegs][3].split(',').map(Number);
      const hx = ti - fi;
      const hz = tj - fj;
      const s = c.busStops.find((b) => (hx ? Math.abs(b.z - c.roadCenter(tj)) < 9 && (b.x - c.roadCenter(fi)) * hx > 0 && (b.x - c.roadCenter(ti)) * hx < 0 : Math.abs(b.x - c.roadCenter(ti)) < 9 && (b.z - c.roadCenter(fj)) * hz > 0 && (b.z - c.roadCenter(tj)) * hz < 0));
      t.hx[i] = hx;
      t.hz[i] = hz;
      t.ti[i] = ti;
      t.tj[i] = tj;
      t.x[i] = hx ? s.x - hx * 24 : c.roadCenter(ti) - hz * 1.75;
      t.z[i] = hz ? s.z - hz * 24 : c.roadCenter(tj) + hx * 1.75;
      t.ry[i] = Math.atan2(hx, hz);
      t.turnT[i] = 0;
      t.alive[i] = 1;
      t.lastStop[i] = -1;
      g.player.teleport(s.x, s.z, 0);
    });
    // follow the first bus until it dwells at a stop
    let stopped = null;
    for (let k = 0; k < 60 && !stopped; k++) {
      stopped = await page.evaluate(() => {
        const g = window.__game;
        const t = g.traffic;
        for (let i = t.bus0; i < t.n; i++) {
          if (t.alive[i] && t.dwell[i] > 0) {
            const ry = t.ry[i];
            // stand on the pavement ahead of the bus, looking back at it
            const side = -1;
            g.player.teleport(t.x[i] + Math.sin(ry) * 12 + Math.cos(ry) * side * -4.5, t.z[i] + Math.cos(ry) * 12 - Math.sin(ry) * side * -4.5, ry + Math.PI);
            g.cam.snapBehind(ry + Math.PI + 0.5);
            g.cam.pitch = 0.1;
            g.cam._init = false;
            return { i, dwell: t.dwell[i].toFixed(1), stop: t.lastStop[i] };
          }
        }
        return null;
      });
      if (!stopped) await wait(1000);
    }
    console.log('dwelling', JSON.stringify(stopped));
    await wait(700);
    await shot('bus-stop');
  },
  /** Photo mode: hide the HUD, frame a landmark at golden hour with your dog, post and save. */
  async photo({ page, shot, wait }) {
    await startLife(page, wait);
    await page.evaluate(() => {
      const g = window.__game;
      g.weather.force = 'clear';
      g.state.time.total = 19 * 60;
      g.sim.pets.adopt(g.sim.pets.available()[1], 'Scout', true);
      const lm = g.city.landmarks[0];
      g.player.teleport(lm.x + 30, lm.z + 30, -2.35);
      g.syncPet();
      g.cam.snapBehind(-2.35);
      g.cam.pitch = 0.05;
    });
    await wait(1500);
    await key(page, 'KeyH', 800);
    const s = await page.evaluate(() => ({ active: window.__game.photoMode.active, hudHidden: getComputedStyle(document.querySelector('.hud')).display === 'none', tags: document.querySelector('.photo-tags').textContent, followers: window.__game.state.social.followers }));
    console.log('photo mode', JSON.stringify(s));
    await shot('photo-mode');
    await page.click('.photo-bar button:has-text("Post")');
    await wait(500);
    const post = await page.evaluate(() => ({ followers: window.__game.state.social.followers, last: window.__game.state.social.posts[0] }));
    console.log('posted', JSON.stringify(post));
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 10000 * SLOW }), page.click('.photo-bar button:has-text("Save photo")')]);
    console.log('download', dl.suggestedFilename());
    await key(page, 'Escape', 500);
    console.log('after exit', await page.evaluate(() => ({ active: window.__game.photoMode.active, paused: !!document.querySelector('.overlay') })));
  },
  /** Interiors: skyline windows by day and night, curtains, wall clock, door frame. */
  async rooms({ page, shot, wait }) {
    await startLife(page, wait);
    const look = async (name, hour, yaw, pitch = 0.5) => {
      await page.evaluate(
        ([hr, yw, pt]) => {
          const g = window.__game;
          g.state.time.total = Math.floor(g.state.time.total / 1440) * 1440 + hr * 60;
          const L = g.inside.layout;
          g.player.teleport(L.w / 2, L.d - 1.6, Math.PI);
          g.cam.yaw = yw;
          g.cam.pitch = pt;
          g.cam.dist = 6;
          g.cam._init = false;
        },
        [hour, yaw, pitch],
      );
      await wait(1500);
      await shot(name);
    };
    await page.evaluate(() => {
      const g = window.__game;
      g.weather.force = 'clear';
      g.state.home.type = 'apartment';
      g.state.home.layout = null;
      g.enterPlace(g.homePlace(), true);
    });
    await wait(800);
    await look('rooms-home-day', 13, 0.35);
    await look('rooms-home-night', 22, -0.6);
    const clock = await page.evaluate(() => {
      const c = window.__game.interior.clock;
      return c ? { hour: c.hourH.rotation.x.toFixed(2), min: c.minH.rotation.x.toFixed(2) } : null;
    });
    console.log('clock', JSON.stringify(clock));
    await page.evaluate(() => {
      const g = window.__game;
      g.leaveInterior(true);
      g.enterPlace(g.city.places.find((p) => p.type === 'restaurant'), true);
    });
    await wait(800);
    await look('rooms-restaurant', 19.5, 0.2, 0.45);
  },
  /** HUD: need meters, compass with waypoint, pet chip, toasts. */
  async hud({ page, shot, wait }) {
    await startLife(page, wait);
    const r = await page.evaluate(() => {
      const g = window.__game;
      g.weather.force = 'clear';
      g.state.time.total = 15 * 60;
      g.state.needs.hunger = 12;
      const cafe = g.city.places.find((p) => p.type === 'cafe');
      g.map.setWaypoint ? g.map.setWaypoint(cafe) : (g.map.waypoint = { x: cafe.x, z: cafe.z, label: cafe.name, id: cafe.id });
      // look straight at the café
      const p = g.player.pos;
      const h = Math.atan2(cafe.x - p.x, cafe.z - p.z);
      g.player.teleport(p.x, p.z, h);
      g.cam.snapBehind(h);
      g.sim.pets.adopt(g.sim.pets.available()[0], 'Mochi', true);
      g.events.emit('toast', { icon: '🧪', title: 'Toast test', text: 'Click me to dismiss.', kind: 'info' });
      return { way: g.map.waypoint && g.map.waypoint.label };
    });
    await wait(1200);
    const m = await page.evaluate(() => {
      const el = document.querySelector('.compass-mark.way');
      const c = document.querySelector('.compass');
      const a = el.getBoundingClientRect();
      const b = c.getBoundingClientRect();
      return { text: el.textContent, offsetFromCentre: Math.round(a.left + a.width / 2 - (b.left + b.width / 2)), hidden: el.classList.contains('hidden'), lowPips: document.querySelectorAll('.pip.low').length, pet: document.querySelector('.pet-chip').textContent };
    });
    console.log('hud', JSON.stringify(r), JSON.stringify(m));
    await shot('hud-compass');
    await page.click('.toast');
    await wait(600);
    console.log('toasts left', await page.evaluate(() => document.querySelectorAll('.toast:not(.out)').length));
  },
  /** Pet rescue: adopt a dog, it follows you, waits outside shops, plays fetch. */
  async pets({ page, shot, wait }) {
    await startLife(page, wait);
    await page.evaluate(() => {
      const g = window.__game;
      g.weather.force = 'clear';
      g.state.time.total = 11 * 60;
      g.state.money.checking = 2000;
      const pl = g.city.places.find((p) => p.type === 'shelter');
      g.placePlayerAt(pl);
      g.player.teleport(pl.x + pl.nx * 5, pl.z + pl.nz * 5, Math.atan2(-pl.nx, -pl.nz));
      g.cam.snapBehind(Math.atan2(-pl.nx, -pl.nz));
      g.cam.pitch = 0.15;
    });
    await wait(1500);
    await shot('pets-rescue-front');
    await page.evaluate(() => window.__game.enterPlace(window.__game.city.places.find((p) => p.type === 'shelter'), true));
    await wait(1200);
    await page.evaluate(() => {
      const g = window.__game;
      const c = g.interior.points.find((p) => p.use === 'service');
      g.player.teleport(c.x, c.z + 1.2, Math.PI);
      g.cam.snapBehind(Math.PI + 0.5);
      g.cam.pitch = 0.45;
    });
    await wait(800);
    await shot('pets-rescue-inside');
    await page.waitForFunction(() => window.__game.interactable && /counter/.test(window.__game.interactable.label));
    await page.evaluate(() => window.__game.interactable.action());
    await page.waitForSelector('.dialog .slot');
    await wait(400);
    await shot('pets-adopt');
    await page.locator('.dialog .slot input.text').first().fill('Biscuit');
    await page.locator('.dialog .slot button:has-text("Adopt")').first().click();
    await wait(400);
    await shot('pets-adopted');
    const s1 = await page.evaluate(() => ({ pet: window.__game.state.pet, active: window.__game.pet.active }));
    console.log('adopted', JSON.stringify(s1));
    await key(page, 'Escape');
    await page.evaluate(() => window.__game.leaveInterior(true));
    await wait(500);
    // walk with the dog
    await page.keyboard.down('KeyW');
    await wait(3500);
    await page.keyboard.up('KeyW');
    await wait(1500);
    const s2 = await page.evaluate(() => {
      const g = window.__game;
      const d = Math.hypot(g.pet.pos.x - g.player.pos.x, g.pet.pos.z - g.player.pos.z);
      g.cam.snapBehind(g.player.heading + 2.4);
      g.cam.pitch = 0.2;
      g.cam.dist = 4;
      return { dist: d.toFixed(2), walked: g.state.pet.walked.toFixed(1), visible: g.pet.mesh.visible };
    });
    console.log('after walk', JSON.stringify(s2));
    await wait(800);
    await shot('pets-heel');
    // turn around to face the dog -> prompt
    await page.evaluate(() => {
      const g = window.__game;
      const h = Math.atan2(g.pet.pos.x - g.player.pos.x, g.pet.pos.z - g.player.pos.z);
      g.player.teleport(g.player.pos.x, g.player.pos.z, h);
    });
    await page.waitForFunction(() => window.__game.interactable && /Play with/.test(window.__game.interactable.label), null, { timeout: 8000 * SLOW });
    await page.evaluate(() => window.__game.interactable.action());
    await page.waitForSelector('.dialog:has-text("Play fetch")');
    await wait(300);
    await shot('pets-dialog');
    await page.click('text=Play fetch');
    await wait(700);
    await page.evaluate(() => {
      const g = window.__game;
      g.cam.snapBehind(g.player.heading + 0.9);
      g.cam.dist = 7;
    });
    await wait(500);
    await shot('pets-fetch');
    await page.waitForFunction(() => !window.__game.pet.fetch, null, { timeout: 20000 * SLOW });
    const s3 = await page.evaluate(() => ({ happy: window.__game.state.pet.happy, mode: window.__game.pet.mode }));
    console.log('after fetch', JSON.stringify(s3));
    // shops: the dog waits by the door
    await page.evaluate(() => {
      const g = window.__game;
      const cafe = g.city.places.find((p) => p.type === 'cafe');
      g.placePlayerAt(cafe);
      g.enterPlace(cafe, true);
    });
    await wait(500);
    const s4 = await page.evaluate(() => ({ mode: window.__game.pet.mode, inScene: window.__game.pet.mesh.parent === window.__game.scene }));
    await page.evaluate(() => window.__game.leaveInterior(true));
    await wait(1500);
    await page.evaluate(() => {
      const g = window.__game;
      g.cam.snapBehind(g.player.heading + Math.PI);
      g.cam.pitch = 0.2;
    });
    await wait(600);
    await shot('pets-waited');
    // home: the dog comes inside
    await page.evaluate(() => window.__game.enterPlace(window.__game.homePlace(), true));
    await wait(2000);
    const s5 = await page.evaluate(() => ({ inHome: window.__game.pet.mesh.parent === window.__game.interior.scene, mode: window.__game.pet.mode }));
    await shot('pets-home');
    console.log('shop', JSON.stringify(s4), 'home', JSON.stringify(s5));
  },
  async animals({ page, shot, wait }) {
    await startLife(page, wait);
    await page.evaluate(() => {
      const g = window.__game;
      g.settings.set('autoQuality', false);
      g.settings.set('graphics', 'medium');
      g.weather.force = 'clear';
      g.state.time.total = 10 * 60;
    });
    await wait(4000);
    // follow a dog walker
    const dog = await page.evaluate(() => {
      const g = window.__game;
      const cr = g.crowd;
      for (let k = 0; k < 40; k++) {
        const a = k * 8 + 3;
        if (cr.alive[a] && cr.cur[a] > 0) {
          const ry = cr.ry[a];
          g.player.teleport(cr.x[a] + Math.sin(ry) * 6 + Math.cos(ry) * 2.5, cr.z[a] + Math.cos(ry) * 6 - Math.sin(ry) * 2.5, ry + Math.PI);
          g.cam.snapBehind(ry + Math.PI - 0.5);
          g.cam.pitch = 0.12;
          g.cam.dist = 5;
          g.cam._init = false;
          return k;
        }
      }
      return -1;
    });
    console.log('dog walker', dog);
    await wait(1500);
    await shot('animals-dog');
    // walk into a pigeon flock
    const fl = await page.evaluate(() => {
      const g = window.__game;
      const an = g.animals;
      const f = an.flock.findIndex((x) => x.state === 'ground');
      if (f < 0) return null;
      const F = an.flock[f];
      g.player.teleport(F.x + 6, F.z, -Math.PI / 2);
      g.cam.snapBehind(-Math.PI / 2);
      g.cam.pitch = 0.2;
      g.cam._init = false;
      return f;
    });
    console.log('flock', fl);
    await wait(1200);
    await shot('animals-pigeons');
    await page.keyboard.down('KeyW');
    await wait(2400);
    await page.keyboard.up('KeyW');
    await wait(500);
    await shot('animals-pigeons-fly');
    const st = await page.evaluate((f) => window.__game.animals.flock[f].state, fl);
    console.log('flock state after approach', st);
    // park with ducks, looking up at birds
    await page.evaluate(() => {
      const g = window.__game;
      const b = g.animals.parks[0];
      g.player.teleport(b.cx + 4.5, b.cz + 1.5, -Math.PI / 2);
      g.cam.snapBehind(-Math.PI / 2 + 0.3);
      g.cam.pitch = 0.35;
      g.cam.dist = 6;
      g.cam._init = false;
    });
    await wait(2000);
    await shot('animals-ducks');
  },
  /** Photograph storefronts of several place types, day and night. */
  async fronts({ page, shot, wait }) {
    await startLife(page, wait);
    await page.evaluate(() => {
      const g = window.__game;
      g.settings.set('autoQuality', false);
      g.settings.set('graphics', 'medium');
      g.weather.force = 'clear';
      g.state.time.total = 15 * 60;
    });
    const look = async (type, name, tod) => {
      const ok = await page.evaluate(([t, tod2]) => {
        const g = window.__game;
        const p = g.city.places.find((q) => q.type === t);
        if (!p) return false;
        if (tod2) g.state.time.total = tod2 * 60;
        const ry = Math.atan2(p.nx, p.nz);
        // stand across the sidewalk and look back at the facade
        g.player.teleport(p.x + p.nx * 7.5 + p.nz * 2.5, p.z + p.nz * 7.5 - p.nx * 2.5, ry + Math.PI);
        g.cam.snapBehind(ry + Math.PI);
        g.cam.yaw = ry - 0.25;
        g.cam.pitch = 0.08;
        g.cam.dist = 7;
        g.cam._init = false;
        return true;
      }, [type, tod]);
      if (!ok) return console.log('no place', type);
      await wait(2600);
      await shot('front-' + name);
    };
    await look('cafe', 'cafe');
    await look('bank', 'bank');
    await look('office_finance', 'finance');
    await look('clothing', 'clothing');
    await look('mall', 'mall');
    await look('restaurant', 'restaurant-night', 21);
    await look('bar', 'bar-night', 22);
    await look('electronics', 'electronics-night', 21);
    // mall interior + counters
    await page.evaluate(() => {
      const g = window.__game;
      g.state.time.total = 13 * 60;
      g.enterPlace(g.city.places.find((q) => q.type === 'mall'));
    });
    await wait(1800);
    const pts = await page.evaluate(() => window.__game.interior.points.filter((p) => p.use === 'service').map((p) => p.label));
    console.log('mall counters', JSON.stringify(pts));
    await shot('mall-inside');
  },
  /** Close-ups of procedural characters (face, body, outfits). */
  async faces({ page, shot, wait }) {
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.waitForSelector('.title-menu');
    await page.click('text=New Life');
    await page.waitForSelector('.creator-panel');
    await wait(900);
    await shot('char-body');
    await page.click('.tab:nth-child(2)');
    await wait(1400);
    await shot('char-face');
    for (let i = 0; i < 3; i++) {
      await page.click('text=🎲 Random');
      await wait(900);
      await shot('char-face-' + i);
    }
    await page.click('.tab:nth-child(3)');
    await wait(1200);
    await page.evaluate(() => {
      const c = window.__game.creator;
      c.spin = Math.PI;
      c.spinVel = 0;
    });
    await wait(300);
    await shot('char-back');
  },
  /** Busy streets: crowd density, signal waiting, pauses (Medium preset). */
  async crowd({ page, shot, wait }) {
    await startLife(page, wait);
    await page.evaluate(() => {
      const g = window.__game;
      g.settings.set('autoQuality', false);
      g.settings.set('graphics', 'medium');
      g.state.time.total = 12.5 * 60;
      g.weather.force = 'clear';
      // stand at a sidewalk corner of an inner block, looking down the street
      const c = g.city;
      const x = c.blockMin(3) + 2.6;
      const z = c.blockMin(3) + 2.6;
      g.player.teleport(x + 1, z + 6, Math.PI);
      g.cam.snapBehind(Math.PI + 0.35);
      g.cam.pitch = 0.18;
      g.cam.dist = 8;
    });
    await wait(9000);
    await shot('crowd-noon');
    const info = await page.evaluate(() => {
      const g = window.__game;
      const cr = g.crowd;
      let alive = 0;
      let waiting = 0;
      let paused = 0;
      let near = 0;
      for (let i = 0; i < cr.n; i++) {
        if (!cr.alive[i]) continue;
        alive++;
        if (cr.cur[i] === 0 && cr.waitSig[i]) waiting++;
        if (cr.pause[i] > 0) paused++;
        if (Math.hypot(cr.x[i] - g.player.pos.x, cr.z[i] - g.player.pos.z) < 60) near++;
      }
      return { n: cr.n, alive, near60m: near, waitingAtSignal: waiting, paused, rigs: cr.rigs.filter((r) => r.agent >= 0).length, calls: g.renderer.info.render.calls };
    });
    console.log('crowd', JSON.stringify(info));
    await page.evaluate(() => (window.__game.state.time.total = 21.5 * 60));
    await wait(4000);
    await shot('crowd-night');
  },
  /** Cars are solid: walking into a parked car, into traffic, and driving into a car. */
  async collide({ page, shot, wait }) {
    await startLife(page, wait);
    const setup = await page.evaluate(() => {
      const g = window.__game;
      g.state.money.checking = 80000;
      g.sim.garage.buy('metro', '#c53a3a', 'cash');
      g.sim.garage.buy('dart', '#3f5f8a', 'cash');
      g.vehicles.sync();
      const [a, b] = [...g.vehicles.cars.values()];
      // second car parked 7 m behind the first, same lane
      const ga = a.group;
      b.v.pos = { x: ga.position.x - Math.sin(ga.rotation.y) * 7, z: ga.position.z - Math.cos(ga.rotation.y) * 7, ry: ga.rotation.y };
      g.vehicles.sync();
      // stand 4 m to the side of car A, facing it
      const rx = Math.cos(ga.rotation.y);
      const rz = -Math.sin(ga.rotation.y);
      const sx = ga.position.x + rx * 4;
      const sz = ga.position.z + rz * 4;
      const head = Math.atan2(-rx, -rz);
      g.player.teleport(sx, sz, head);
      g.cam.snapBehind(head);
      g.cam._init = false;
      return { car: [ga.position.x, ga.position.z], start: [sx, sz] };
    });
    await page.keyboard.down('KeyW');
    await wait(3500);
    await page.keyboard.up('KeyW');
    await shot('fix-walk-into-car');
    const walk = await page.evaluate(([cx, cz]) => {
      const g = window.__game;
      return { distToCarCentre: +Math.hypot(g.player.pos.x - cx, g.player.pos.z - cz).toFixed(2) };
    }, setup.car);
    console.log('walk into parked car', JSON.stringify(walk), walk.distToCarCentre > 1.1 ? 'OK (blocked)' : 'FAIL (walked through)');
    // drive car A backwards into car B
    await page.evaluate(() => {
      const g = window.__game;
      const a = [...g.vehicles.cars.values()][0];
      g.vehicles.enter(a);
    });
    await page.keyboard.down('KeyS');
    await wait(4000);
    await page.keyboard.up('KeyS');
    const drive = await page.evaluate(() => {
      const g = window.__game;
      const [a, b] = [...g.vehicles.cars.values()];
      return { gap: +Math.hypot(a.group.position.x - b.group.position.x, a.group.position.z - b.group.position.z).toFixed(2) };
    });
    console.log('reverse into parked car', JSON.stringify(drive), drive.gap > 4.2 ? 'OK (blocked)' : 'FAIL (overlap)');
    await shot('fix-drive-into-car');
    // walk into a traffic car
    await page.evaluate(() => {
      const g = window.__game;
      g.vehicles.exit(true);
    });
    const t = await page.evaluate(() => {
      const g = window.__game;
      const tr = g.traffic;
      let best = -1;
      for (let i = 0; i < tr.n; i++) if (tr.alive[i] && (best < 0 || Math.hypot(tr.x[i] - g.player.pos.x, tr.z[i] - g.player.pos.z) < Math.hypot(tr.x[best] - g.player.pos.x, tr.z[best] - g.player.pos.z))) best = i;
      // freeze it and put the player right inside it
      tr.max[best] = 0;
      tr.speed[best] = 0;
      g.player.teleport(tr.x[best] + 0.2, tr.z[best] + 0.1, 0);
      return best;
    });
    await wait(600);
    const inside = await page.evaluate((i) => {
      const g = window.__game;
      return +Math.hypot(g.player.pos.x - g.traffic.x[i], g.player.pos.z - g.traffic.z[i]).toFixed(2);
    }, t);
    console.log('player inside traffic car pushed out to', inside, inside > 1.1 ? 'OK' : 'FAIL');
  },
  /** Phase 12: post-processing on Medium, audio engine running, dev debug panel. */
  async polish({ page, shot, wait }) {
    await startLife(page, wait);
    await page.evaluate(() => {
      const g = window.__game;
      g.settings.set('autoQuality', false);
      g.settings.set('graphics', 'medium');
      g.state.time.total = 19.2 * 60;
      const lm = g.city.landmarks[0];
      g.player.teleport(lm.x + 36, lm.z + 36, -2.3);
      g.cam.snapBehind(-2.3);
      g.cam.pitch = 0.05;
    });
    await wait(4000);
    await shot('p12-sunset-fx');
    await page.evaluate(() => (window.__game.state.time.total = 22.5 * 60));
    await wait(4000);
    await shot('p12-night-fx');
    await page.keyboard.down('KeyW');
    await wait(2500);
    await page.keyboard.up('KeyW');
    await page.keyboard.press('F1');
    await wait(500);
    await shot('p12-debug');
    await page.click('.dbg >> text=+$50,000');
    await page.click('.dbg >> text=Max skills');
    await page.keyboard.press('F1');
    const info = await page.evaluate(() => {
      const g = window.__game;
      return { audio: g.audio.ctx && g.audio.ctx.state, music: !!g.audio.music, fx: g.postfx.enabled, cash: g.state.money.checking, coding: g.state.skills.coding, calls: g.renderer.info.render.calls, tris: g.renderer.info.render.triangles };
    });
    console.log('info', JSON.stringify(info));
  },
  /** Phase 11: buy a car at the dealer, drive it, park it, traffic on the roads. */
  async drive({ page, shot, wait }) {
    await startLife(page, wait);
    await page.evaluate(() => {
      const g = window.__game;
      g.state.money.checking = 60000;
      g.state.time.total = 9 * 60;
      g.enterPlace(g.city.placeById.dealer);
    });
    await page.waitForFunction(() => window.__game.inside && !window.__game.fading, null, { timeout: 30000 * SLOW });
    await wait(400);
    await page.evaluate(() => {
      const g = window.__game;
      g.npcs.clearIndoor();
      const pt = g.interior.points.find((p) => p.use === 'service');
      g.player.teleport(pt.x, pt.z, Math.PI);
    });
    await wait(400);
    await key(page, 'KeyE');
    await shot('p11-dealer');
    await page.locator('.card.job').nth(1).locator('.btn.primary').click();
    await wait(400);
    await page.evaluate(() => window.__game.leaveInterior());
    await wait(1500);
    const car = await page.evaluate(() => {
      const g = window.__game;
      const c = [...g.vehicles.cars.values()][0];
      const p = c.group.position;
      g.player.teleport(p.x + 2.4, p.z, 0);
      g.cam.snapBehind(c.group.rotation.y + 0.5);
      return { cars: g.state.vehicles.length, cash: g.state.money.checking, pos: [Math.round(p.x), Math.round(p.z)], traffic: g.traffic.alive.reduce((a, b) => a + b, 0) };
    });
    console.log('bought', JSON.stringify(car));
    await wait(700);
    await shot('p11-car');
    await key(page, 'KeyF');
    await page.keyboard.down('KeyW');
    await wait(3500);
    await shot('p11-driving');
    await page.keyboard.down('KeyA');
    await wait(900);
    await page.keyboard.up('KeyA');
    await wait(1200);
    await page.keyboard.up('KeyW');
    await page.keyboard.down('KeyS');
    await wait(2500);
    await page.keyboard.up('KeyS');
    const d = await page.evaluate(() => {
      const g = window.__game;
      const c = g.vehicles.driving;
      return c ? { speed: +c.speed.toFixed(1), pos: [Math.round(c.group.position.x), Math.round(c.group.position.z)], onRoad: g.vehicles.onRoad(c.group.position.x, c.group.position.z) } : null;
    });
    console.log('driving', JSON.stringify(d));
    await page.evaluate(() => window.__game.vehicles.driving && (window.__game.vehicles.driving.speed = 0));
    await key(page, 'KeyF');
    const e = await page.evaluate(() => {
      const g = window.__game;
      const v = g.state.vehicles[0];
      return { driving: !!g.vehicles.driving, parked: v.pos && [Math.round(v.pos.x), Math.round(v.pos.z)], playerOnKerb: g.city.groundY(g.player.pos.x, g.player.pos.z) > 0, bills: g.sim.finance.monthlyBills().map((b) => b.label.split(' — ')[0]) };
    });
    console.log('parked', JSON.stringify(e));
    await page.evaluate(() => {
      const g = window.__game;
      g.state.time.total = 21 * 60;
      g.cam.pitch = 0.25;
    });
    await wait(2500);
    await shot('p11-night-traffic');
  },
  /** Phase 10: tutorial, life events, Goals / Rankings / Calendar apps, achievements. */
  async life({ page, shot, wait }) {
    await startLife(page, wait, 'Austin', null, { tutorial: true });
    await wait(600);
    await shot('p10-tutorial-offer');
    await page.click('text=Start "First Day"');
    await wait(500);
    const s0 = await page.evaluate(() => ({ inside: !!window.__game.inside, step: window.__game.state.flags.tutorial.step, obj: window.__game.tutorial.objective() }));
    console.log('start', JSON.stringify(s0));
    await page.keyboard.down('KeyW');
    await wait(2500);
    await page.keyboard.up('KeyW');
    await page.keyboard.down('KeyS');
    await wait(2500);
    await page.keyboard.up('KeyS');
    await wait(600);
    await shot('p10-step-phone');
    await key(page, 'Tab');
    await page.click('.app-icon:has-text("Goals")');
    await wait(300);
    await shot('p10-goals');
    await page.click('.seg-btn:has-text("Achievements")');
    await wait(200);
    await page.click('.app-back');
    await page.click('.app-icon:has-text("Rankings")');
    await wait(300);
    await shot('p10-rankings');
    await page.click('.seg-btn:has-text("National")');
    await page.click('.chip:has-text("Popularity")');
    await page.click('.seg-btn:has-text("Hall of Fame")');
    await wait(200);
    await page.click('.app-back');
    await page.click('.app-icon:has-text("Calendar")');
    await wait(300);
    await shot('p10-calendar');
    await key(page, 'Escape');
    const s1 = await page.evaluate(() => {
      const g = window.__game;
      const out = { step: g.state.flags.tutorial.step, waypoint: g.map.waypoint && g.map.waypoint.label };
      g.sim.events.trigger('inheritance');
      g.state.time.total = Math.floor(g.state.time.total / 1440) * 1440 + 11 * 60;
      return out;
    });
    console.log('after phone', JSON.stringify(s1));
    await page.waitForSelector('.event-text', { timeout: 15000 * SLOW });
    await wait(400);
    await shot('p10-event');
    await page.locator('.btn.answer').nth(1).click();
    await wait(300);
    await shot('p10-event-result');
    await page.click('text=Continue');
    const s2 = await page.evaluate(() => {
      const g = window.__game;
      g.sim.advance(1440 * 30, { noDecay: true, noCollapse: true });
      return { holdings: Object.keys(g.state.portfolio.holdings), ach: Object.keys(g.state.achievements), events: g.state.stats.eventsSeen, pending: g.state.events.pending && g.state.events.pending.id, rank: g.sim.rankings.rank('netWorth', 'city') };
    });
    console.log('month later', JSON.stringify(s2));
  },
  /** Phase 9: city select, every city generates, weather, transit and taxi. */
  async cities({ page, shot, wait }) {
    for (const [name, id] of [['Los Angeles', 'la'], ['Chicago', 'chi'], ['Miami', 'mia'], ['Austin', 'aus']]) {
      await startLife(page, wait, name, id === 'la' ? shot : null);
      const info = await page.evaluate(() => {
        const g = window.__game;
        const lm = g.city.landmarks[0];
        g.player.teleport(lm.x + 34, lm.z + 34, -2.3);
        g.cam.snapBehind(-2.3);
        g.cam.pitch = 0.12;
        g.state.time.total = 12 * 60;
        return { city: g.city.cfg.id, places: g.city.places.length, landmarks: g.city.landmarks.map((l) => l.name), npcs: g.npcs.list.length, rent: g.state.home.rent };
      });
      console.log(JSON.stringify(info));
      await wait(1800);
      await shot('p9-' + id);
    }
    // Chicago winter: find a snowy and a rainy block
    await startLife(page, wait, 'Chicago');
    const found = await page.evaluate(() => {
      const g = window.__game;
      const out = {};
      for (let d = 84; d < 112 && !out.snow; d++) {
        g.state.time.total = d * 1440 + 13 * 60;
        g.weather.update(0, g.city.cfg, g.state.time.total, g.camera.position, true);
        if (g.weather.kind === 'snow') out.snow = d;
      }
      return out;
    });
    console.log('snow day', JSON.stringify(found));
    await wait(5000);
    await shot('p9-snow');
    await page.evaluate(() => {
      const g = window.__game;
      for (let d = 0; d < 60; d++) {
        g.state.time.total = d * 1440 + 13 * 60;
        g.weather.update(0, g.city.cfg, g.state.time.total, g.camera.position, true);
        if (g.weather.kind === 'rain') break;
      }
    });
    await wait(5000);
    await shot('p9-rain');
    // transit
    await page.evaluate(() => {
      const g = window.__game;
      const s = g.city.places.find((p) => p.station);
      g.placePlayerAt(s);
    });
    await wait(500);
    await key(page, 'KeyE');
    await shot('p9-station');
    const before = await page.evaluate(() => window.__game.locationLabel());
    await page.locator('.menu-col .btn').first().click();
    await wait(1500);
    const after = await page.evaluate(() => ({ at: window.__game.locationLabel(), cash: window.__game.state.money.checking }));
    console.log('transit', before, '->', JSON.stringify(after));
    await key(page, 'KeyM');
    await shot('p9-map');
    await page.locator('.btn.taxi').nth(3).click();
    await wait(1500);
    console.log('taxi ->', await page.evaluate(() => window.__game.locationLabel() + ' $' + window.__game.state.money.checking));
  },
  /** Phase 8: build mode — place, rotate, move, store, undo; renovate an owned two-storey home. */
  async build({ page, shot, wait }) {
    await startLife(page, wait);
    const toScreen = (x, z) =>
      page.evaluate(
        ([wx, wz]) => {
          const g = window.__game;
          const v = new g.build.point.constructor(wx, 0, wz).project(g.build.camera);
          return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight];
        },
        [x, z],
      );
    const clickAt = async (x, z) => {
      const [sx, sy] = await toScreen(x, z);
      await page.mouse.move(sx, sy);
      await wait(250);
      await page.mouse.down();
      await page.mouse.up();
      await wait(350);
    };
    await page.evaluate(() => {
      const g = window.__game;
      g.state.money.checking = 30000;
      g.enterPlace(g.homePlace());
    });
    await wait(1500);
    await key(page, 'KeyB');
    await wait(600);
    await shot('p8-build');
    await page.click('.chip:has-text("Sofas")');
    await page.click('.build-item:has-text("Loveseat")');
    await clickAt(2.5, 3.5);
    await page.click('.chip:has-text("Plants")');
    await page.click('.build-item:has-text("Fiddle")');
    await clickAt(4.5, 4.4);
    await page.click('.build-bar >> text=Cancel');
    await page.click('.chip:has-text("Decor")');
    await page.click('.build-item:has-text("Framed Print")');
    await clickAt(2.5, 0.2);
    await page.click('.build-bar >> text=Cancel');
    await wait(300);
    await shot('p8-furnished');
    await page.click('.seg-btn:has-text("Renovate")');
    await wait(200);
    await shot('p8-renter');
    await page.click('text=Done');
    await wait(900);
    const a = await page.evaluate(() => ({ style: window.__game.state.home.styleScore, items: window.__game.state.home.layout.items.length, cash: Math.round(window.__game.state.money.checking) }));
    console.log('rented', JSON.stringify(a));
    await shot('p8-after');
    // own a two-storey home
    await page.evaluate(() => {
      const g = window.__game;
      const st = g.state;
      st.money.checking = 900000;
      g.leaveInterior(true);
      const ls = st.listings.find((l) => l.type === 'townhouse');
      g.sim.re.buy(ls.id, { downPct: 1, years: 30, use: 'live' });
    });
    await wait(1800);
    await page.evaluate(() => window.__game.enterPlace(window.__game.homePlace()));
    await wait(1500);
    await key(page, 'KeyB');
    await wait(500);
    await page.click('.seg-btn:has-text("Renovate")');
    await page.click('text=Draw wall');
    await clickAt(4, 0);
    await clickAt(4, 5);
    await page.mouse.click(640, 400, { button: 'right' });
    await page.click('text=Doorway');
    await clickAt(4, 2.5);
    await page.click('.chip:has-text("Wood")').catch(() => {});
    await page.click('.chip:has-text("Tile")').catch(() => {});
    await page.locator('.swatch').nth(7).click();
    await page.click('text=Panorama windows');
    await wait(300);
    await shot('p8-renovate');
    await page.click('.seg-btn:has-text("Upstairs")');
    await wait(400);
    await page.click('.seg-btn:has-text("Storage")');
    await wait(200);
    await shot('p8-upstairs');
    await page.keyboard.down('Control');
    await page.keyboard.press('KeyZ');
    await page.keyboard.up('Control');
    await page.click('text=Done');
    await wait(900);
    await page.evaluate(() => {
      const g = window.__game;
      g.player.teleport(g.interior.lift.x, g.interior.lift.z - 0.6, 0);
    });
    await wait(400);
    const label = await page.evaluate(() => window.__game.interactable && window.__game.interactable.label);
    await key(page, 'KeyE');
    await wait(900);
    const b = await page.evaluate(() => {
      const g = window.__game;
      return { level: g.inside.level, walls: g.state.home.layout.walls.length, floor: g.state.home.layout.floor, windows: g.state.home.layout.windows, style: g.state.home.styleScore, stash: g.state.inventory.furniture };
    });
    console.log('owned', label, JSON.stringify(b));
    await shot('p8-upstairs-play');
  },
  /** Phase 7: Invest + News apps, Homes app (rent, buy with mortgage), loans in the Bank app. */
  async finance({ page, shot, wait }) {
    await startLife(page, wait);
    await page.evaluate(() => {
      const g = window.__game;
      g.state.money.checking = 250000;
      g.sim.jobs.hire('tech', 0);
      g.state.job.level = 3;
      g.state.credit.score = 720;
      g.sim.advance(1440 * 3, { noDecay: true, noCollapse: true });
    });
    await key(page, 'Tab');
    await page.click('.app-icon:has-text("Invest")');
    await wait(300);
    await page.click('.seg-btn:has-text("Markets")');
    await wait(200);
    await shot('p7-markets');
    await page.click('.lrow:has-text("CITY500")');
    await wait(200);
    await page.click('.btn:has-text("Buy")');
    await page.click('.chip:has-text("$10,000")');
    await page.click('.amount .btn.primary');
    await wait(200);
    await shot('p7-asset');
    await page.click('text=‹ Back');
    await page.click('.seg-btn:has-text("Portfolio")');
    await wait(200);
    await shot('p7-portfolio');
    await page.click('.app-back');
    await page.click('.app-icon:has-text("Homes")');
    await wait(300);
    await shot('p7-myhome');
    await page.click('.seg-btn:has-text("Rent")');
    await wait(200);
    await shot('p7-rent');
    await page.click('.seg-btn:has-text("Buy")');
    await wait(200);
    await page.locator('.lrow').first().click();
    await wait(300);
    await shot('p7-listing');
    await page.click('text=Buy to rent out');
    await page.click('.dialog-foot >> text=Buy it');
    await wait(400);
    await shot('p7-owned');
    await page.click('.app-back');
    await page.click('.app-icon:has-text("Bank")');
    await wait(300);
    await page.click('text=Apply for a personal loan');
    await page.click('.chip:has-text("$5,000")');
    await wait(200);
    await shot('p7-loan');
    await page.click('.app-back');
    await page.click('.app-icon:has-text("News")');
    await wait(300);
    await shot('p7-news');
    const info = await page.evaluate(() => {
      const g = window.__game;
      return { holdings: Object.keys(g.state.portfolio.holdings), props: g.state.properties.length, loans: g.state.loans.map((l) => l.kind), nw: Math.round(g.sim.finance.netWorth()) };
    });
    console.log('info', JSON.stringify(info));
  },
  /** Phase 6: Learn app, college class, gigs, ventures, the four new mini-games. */
  async learn({ page, shot, wait }) {
    await startLife(page, wait);
    await page.evaluate(() => {
      const g = window.__game;
      g.state.money.checking = 90000;
      g.state.skills.coding = 5;
      g.state.inventory.items.laptop = 1;
      g.sim.advance(120, { noDecay: true });
    });
    await key(page, 'Tab');
    await page.click('.app-icon:has-text("Learn")');
    await wait(300);
    await shot('p6-skills');
    await page.click('.seg-btn:has-text("College")');
    await wait(200);
    await shot('p6-college');
    await page.locator('.card.job').nth(8).locator('text=Student loan').click();
    await page.click('.seg-btn:has-text("Online")');
    await page.locator('.lrow .btn').first().click();
    await wait(200);
    await page.click('text=Study 1 h');
    await wait(1200);
    await shot('p6-online');
    await page.click('.seg-btn:has-text("Books")');
    await page.locator('.lrow .btn').first().click();
    await page.click('text=Read 1 h');
    await wait(1200);
    await page.click('.app-back');
    await page.click('.app-icon:has-text("Gigs")');
    await wait(300);
    await shot('p6-gigs');
    await page.locator('.card.job').first().locator('text=Start').click();
    await wait(1400);
    await key(page, 'Tab');
    await page.click('.app-icon:has-text("Ventures")');
    await wait(300);
    await page.locator('.card.job').first().locator('text=Launch').click();
    await page.click('.dialog-foot >> text=Launch');
    await wait(300);
    await page.click('text=Hire');
    await page.evaluate(() => window.__game.sim.advance(1440 * 6, { noDecay: true, noCollapse: true }));
    await page.click('.app-back');
    await page.click('.app-icon:has-text("Ventures")');
    await wait(300);
    await shot('p6-ventures');
    await key(page, 'Escape');
    await page.evaluate(() => {
      const g = window.__game;
      g.state.time.total = Math.floor(g.state.time.total / 1440) * 1440 + 10 * 60;
      // a random life event from the six skipped days must not cover the class desk
      g.closeAllOverlays();
      g.state.events.pending = null;
      g.state.events.nextDay = g.sim.day + 30;
      g.enterPlace(g.city.placeById.college);
    });
    await wait(1500);
    await page.evaluate(() => {
      const g = window.__game;
      g.npcs.clearIndoor();
      const pt = g.interior.points.find((p) => p.use === 'service');
      g.player.teleport(pt.x, pt.z, Math.PI);
    });
    await wait(400);
    await key(page, 'KeyE');
    await shot('p6-class');
    await page.click('text=Attend today');
    await wait(1500);
    for (const id of ['trading', 'triage', 'beatcut', 'matchhome']) {
      await page.evaluate((x) => void window.__mg(x, 2), id);
      await wait(3400);
      await shot('p6-' + id);
      await page.click('text=Skip — auto-resolve');
      await wait(300);
    }
    const info = await page.evaluate(() => {
      const g = window.__game;
      return { enrolled: g.state.education.enrolled, loans: g.state.loans.length, biz: g.state.businesses.map((b) => Math.round(b.cash)), coding: +g.state.skills.coding.toFixed(2), gigs: g.state.hustles.total };
    });
    console.log('info', JSON.stringify(info));
  },
  /** Phase 5: crowd, meeting an NPC, talk actions, Contacts + Social apps, NPCs indoors. */
  async social({ page, shot, wait }) {
    await startLife(page, wait);
    await page.evaluate(() => window.__game.sim.advance(90, { noDecay: true }));
    await wait(1500);
    await shot('p5-crowd');
    const who = await page.evaluate(() => {
      const g = window.__game;
      g.sim.advance(9.5 * 60, { noDecay: true }); // ~6 PM: office workers are out
      for (const n of g.npcs.list) {
        const w = g.npcs.where(n);
        if (w.kind !== 'out') continue;
        const s = g.npcs.outdoorSpot(n, w.slot);
        g.player.teleport(s.x + Math.sin(s.ry) * 1.5, s.z + Math.cos(s.ry) * 1.5, s.ry + Math.PI);
        g.cam.snapBehind(s.ry + Math.PI + 0.7);
        return n.name;
      }
      return null;
    });
    console.log('npc', who);
    await wait(1800);
    await shot('p5-npc');
    await key(page, 'KeyE');
    await shot('p5-talk');
    await page.click('text=Chat');
    await page.click('text=Tell a joke');
    await page.click('text=Compliment');
    await page.click('text=Hang out');
    await wait(200);
    await shot('p5-hangout');
    await page.click('text=Back');
    await page.click('text=Give a gift');
    await page.click('text=Flowers');
    await wait(200);
    await shot('p5-talk2');
    await page.click('text=Goodbye');
    await key(page, 'Tab');
    await page.click('.app-icon:has-text("Contacts")');
    await wait(300);
    await shot('p5-contacts');
    await page.click('.lrow');
    await wait(200);
    await page.click('text=Send a friendly text');
    await shot('p5-person');
    await page.click('.app-back');
    await page.click('.app-icon:has-text("Pulse")');
    await wait(300);
    await page.click('.lrow:has-text("Selfie") >> text=Post');
    await wait(300);
    await shot('p5-social');
    await key(page, 'Escape');
    const inCafe = await page.evaluate(() => {
      const g = window.__game;
      g.state.time.total = 1440 * 1 + 12.4 * 60; // Tuesday lunch
      g.enterPlace(g.city.placeById.cafe);
      return true;
    });
    await wait(1600);
    const info = await page.evaluate(() => {
      const g = window.__game;
      return { indoor: g.npcs.indoor.map((a) => (a.npc ? a.npc.first : 'staff')), known: Object.keys(g.state.relationships).length, followers: g.state.social.followers, pop: Math.round(g.state.social.popularity), calls: g.renderer.info.render.calls };
    });
    console.log('info', JSON.stringify(info), inCafe);
    await shot('p5-cafe-npcs');
  },
  /** Phase 4: home interior, sleep, Jobs app + interview, shift + mini-games, café. */
  async work({ page, shot, wait }) {
    await startLife(page, wait);
    await page.evaluate(() => window.__game.enterPlace(window.__game.homePlace()));
    await wait(1400);
    await shot('p4-home');
    await page.evaluate(() => {
      const g = window.__game;
      const pt = g.interior.points.find((p) => p.use === 'sleep');
      g.player.teleport(pt.x, pt.z, 0);
    });
    await wait(500);
    await key(page, 'KeyE');
    await shot('p4-sleep');
    await key(page, 'Escape');
    await page.evaluate(() => window.__game.leaveInterior());
    await wait(1200);
    await key(page, 'Tab');
    await page.click('.app-icon:has-text("Jobs")');
    await wait(300);
    await shot('p4-jobs');
    await page.locator('.card.job').nth(1).locator('text=Apply').click();
    await wait(300);
    await shot('p4-interview');
    for (let i = 0; i < 3; i++) {
      await page.click('.btn.answer');
      await wait(150);
    }
    await shot('p4-verdict');
    await page.click('text=Continue');
    await key(page, 'Escape');
    await page.evaluate(() => {
      const g = window.__game;
      if (!g.state.job) g.sim.jobs.hire('hospitality', 0);
      g.sim.advance(4 * 60, { noDecay: true });
      g.enterPlace(g.city.placeById.restaurant);
    });
    await wait(1400);
    await shot('p4-restaurant');
    await page.evaluate(() => {
      const g = window.__game;
      g.npcs.clearIndoor(); // keep staff out of the way of the scripted interaction
      const pt = g.interior.points.find((p) => p.use === 'work');
      g.player.teleport(pt.x, pt.z, 0);
    });
    await wait(400);
    await key(page, 'KeyE');
    await shot('p4-shift');
    await page.click('text=Play shift');
    await wait(2800);
    for (const f of ['🍔', '🍟', '🥤']) await page.click('.or-btn:has-text("' + f + '")').catch(() => {});
    await shot('p4-orderrush');
    await page.click('text=Skip — auto-resolve');
    await wait(1500);
    await shot('p4-summary');
    await page.click('text=Continue');
    for (const id of ['bugsquash', 'wiring']) {
      await page.evaluate((x) => void window.__mg(x, 2), id);
      await wait(3600);
      await shot('p4-' + id);
      await page.click('text=Skip — auto-resolve');
      await wait(300);
    }
    await page.evaluate(() => {
      const g = window.__game;
      g.leaveInterior(true);
      g.enterPlace(g.city.placeById.cafe);
    });
    await wait(1400);
    await page.evaluate(() => {
      const g = window.__game;
      g.npcs.clearIndoor();
      const pt = g.interior.points.find((p) => p.use === 'service');
      g.player.teleport(pt.x, pt.z, Math.PI);
    });
    await wait(400);
    await key(page, 'KeyE');
    await shot('p4-cafe');
    await page.click('.slot .btn');
    await wait(1200);
    const info = await page.evaluate(() => ({ cash: Math.round(window.__game.state.money.checking), job: window.__game.sim.jobs.title(), energy: Math.round(window.__game.state.needs.energy), inside: !!window.__game.inside }));
    console.log('info', JSON.stringify(info));
    await shot('p4-after-coffee');
  },

  /** Phase 3: HUD, phone + bank, map, pause, settings, save/load round trip. */
  async core({ page, shot, wait }) {
    await startLife(page, wait);
    await wait(800);
    await shot('p3-hud');
    await key(page, 'Tab');
    await shot('p3-phone');
    await page.click('.app-icon');
    await wait(400);
    await shot('p3-bank');
    await page.click('text=Budget');
    await page.click('text=Activity');
    await key(page, 'Escape');
    await page.waitForFunction(() => window.__game.overlays.length === 0);
    await key(page, 'KeyM');
    await page.waitForSelector('.map-place', { timeout: 20000 * SLOW });
    await shot('p3-map');
    await page.click('.map-place');
    await key(page, 'Escape');
    await page.evaluate(() => window.__game.sim.advance(60 * 24 * 30, { noDecay: true, noCollapse: true }));
    await key(page, 'Escape');
    await shot('p3-pause');
    await page.click('text=Settings');
    await wait(300);
    await shot('p3-settings');
    await key(page, 'Escape');
    await page.click('text=Quit to title');
    await page.click('text=Save & quit');
    await page.waitForSelector('.title-menu');
    await page.click('text=Continue');
    await page.waitForFunction(() => window.__game.mode === 'play');
    await wait(900);
    const info = await page.evaluate(() => ({ day: window.__game.sim.day, cash: Math.round(window.__game.state.money.checking), overlays: window.__game.overlays.length }));
    console.log('after reload', JSON.stringify(info));
    await shot('p3-loaded');
  },

  /** Phase 2: title, character creator tabs, random, start. */
  async creator({ page, shot, wait }) {
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.waitForSelector('.title-menu');
    await wait(1200);
    await shot('p3-title');
    await page.click('text=New Life');
    await page.waitForSelector('.creator-panel');
    await wait(700);
    await shot('p2-background');
    await page.click('.tab:nth-child(2)');
    await wait(900);
    await shot('p2-look');
    await page.click('text=🎲 Random');
    // the preview twirls, then turns to face the camera
    await page.waitForFunction(() => {
      const r = window.__game.creator.holder.rotation.y;
      return Math.abs(Math.atan2(Math.sin(r), Math.cos(r))) < 0.1;
    }, null, { timeout: 30000 * SLOW }).catch(() => {});
    const facing = await page.evaluate(() => {
      const r = window.__game.creator.holder.rotation.y;
      return Math.abs(Math.atan2(Math.sin(r), Math.cos(r)));
    });
    console.log('creator facing after Random', facing.toFixed(3));
    if (facing > 0.15) throw new Error('creator preview not facing the camera');
    await shot('p2-random-front');
    await page.click('.tab:nth-child(3)');
    await wait(900);
    await shot('p2-outfit');
    await page.click('text=🎲 Random');
    await page.click('.tab:nth-child(4)');
    await wait(400);
    await shot('p2-traits');
    await page.click('.tab:nth-child(5)');
    await wait(400);
    await shot('p10-creator-goals');
    await page.click('text=Choose a city');
    await page.waitForSelector('.city-panel');
    await page.click('text=Move to');
    await wait(1500);
    await shot('p2-inworld');
  },

  /** Phase 1: walk around the city at a few times of day. */
  async default({ page, shot, wait }) {
    await startLife(page, wait);
    await wait(1500);
    await shot('p1-day');
    await page.keyboard.down('KeyW');
    await page.keyboard.down('ShiftLeft');
    await wait(1500);
    await shot('p1-run');
    await page.keyboard.up('KeyW');
    await page.keyboard.up('ShiftLeft');
    await page.evaluate(() => {
      const g = window.__game;
      g.state.time.total = 19.3 * 60;
      g.cam.pitch = 0.1;
      g.cam.yaw += 2;
    });
    await wait(800);
    await shot('p1-sunset');
    await page.evaluate(() => {
      const g = window.__game;
      g.state.time.total = 23 * 60;
    });
    await wait(800);
    await shot('p1-night');
    const info = await page.evaluate(() => {
      const g = window.__game;
      return { fps: Math.round(g.loop.fps), calls: g.renderer.info.render.calls, tris: g.renderer.info.render.triangles, places: g.city.places.length };
    });
    console.log('info', JSON.stringify(info));
  },
};
