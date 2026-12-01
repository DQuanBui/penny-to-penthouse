// Run every smoke scenario (or a list) against a running dev/preview server,
// a few at a time, and print one pass/fail line each plus a summary.
//   node scripts/smoke-all.mjs [url]          JOBS=4 (parallel runs)  ONLY=a,b  SKIP=perf
// Each run gets SLOW=JOBS so its timeouts stretch with the shared CPU.
import { spawn } from 'node:child_process';
import { scenarios } from './scenarios.mjs';

const url = process.argv[2] || 'http://localhost:5173/';
const jobs = Math.max(1, +process.env.JOBS || 4);
const only = process.env.ONLY?.split(',').map((s) => s.trim());
const skip = new Set((process.env.SKIP || 'perf').split(',').map((s) => s.trim()));
const names = (only || Object.keys(scenarios)).filter((n) => !skip.has(n));

const results = [];
let next = 0;
const t0 = Date.now();

function runOne(name) {
  return new Promise((resolve) => {
    const t = Date.now();
    const p = spawn(process.execPath, [new URL('./smoke.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'), name, url], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, SLOW: process.env.SLOW || String(jobs) } });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    p.on('close', (code) => {
      const secs = Math.round((Date.now() - t) / 1000);
      const why = code ? out.split('\n').filter((l) => /✗|SCENARIO|PAGEERROR|Error/.test(l)).slice(0, 3).join(' | ') : '';
      results.push({ name, ok: !code, secs, why });
      console.log(`${code ? '✗' : '✓'} ${name.padEnd(12)} ${String(secs).padStart(4)} s${why ? '  ' + why.slice(0, 300) : ''}`);
      resolve();
    });
  });
}

async function worker(i) {
  // stagger the first launches so the browsers don't all boot the city at once
  await new Promise((r) => setTimeout(r, i * 20000));
  while (next < names.length) await runOne(names[next++]);
}
await Promise.all(Array.from({ length: Math.min(jobs, names.length) }, (_, i) => worker(i)));
const bad = results.filter((r) => !r.ok);
console.log(`\n${results.length - bad.length}/${results.length} scenarios passed in ${Math.round((Date.now() - t0) / 60000)} min${bad.length ? ' — failed: ' + bad.map((r) => r.name).join(', ') : ''}`);
process.exit(bad.length ? 1 : 0);
