#!/usr/bin/env node
import { createRequire } from 'node:module';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadPlaywright as findPlaywright, chromiumPath, launchChromium, INSTALL_HINT } from './browser.mjs';

class Die extends Error {}
let launched = false;
function die(msg) { if (launched) throw new Die(msg); console.error(msg); process.exit(2); }

const argv = process.argv.slice(2);
const mode = argv[0] && !argv[0].startsWith('--') ? argv[0] : 'contact';
const opt = {};
for (let i = mode === argv[0] ? 1 : 0; i < argv.length; i++) {
  const a = argv[i];
  if (!a.startsWith('--')) continue;
  const k = a.slice(2);
  const v = argv[i + 1] !== undefined && !argv[i + 1].startsWith('--') ? argv[++i] : true;
  opt[k] = v;
}
const num = (k, d) => (opt[k] !== undefined ? Number(opt[k]) : d);

if (!opt.html) die('usage: render.mjs <still|stills|beats|contact|strip|phone|hash|animatic|full> --html <slug>.film.html [--name slug | --out-file path] [flags]');
const HTML = path.resolve(opt.html);
if (!fs.existsSync(HTML)) die(`html not found: ${HTML}`);
const OUT = path.resolve(opt.out || 'out');
const SLUG = typeof opt.name === 'string' && opt.name ? opt.name : path.basename(HTML).replace(/\.film\.html?$|\.html?$/i, '');
if (opt['out-file'] !== undefined && (typeof opt['out-file'] !== 'string' || opt.all)) die('--out-file takes one path and cannot be combined with --all');
const outPath = (kind, ext, fmt = fmtSuffix()) => (opt['out-file'] ? path.resolve(opt['out-file'])
  : path.join(OUT, `${SLUG}${fmt}${kind ? '.' + kind : ''}.${ext}`));
const fmtSuffix = () => (FORMAT && FORMAT !== PRIMARY ? '-' + FORMAT.replace(':', 'x') : '');
const FORMATS = { '9:16': [1080, 1920], '1:1': [1440, 1440], '16:9': [1920, 1080], '4:5': [1080, 1350] };
const ALL_FORMATS = ['9:16', '1:1', '16:9'];
if (opt.format && !FORMATS[opt.format]) die(`unknown --format ${opt.format}; use 9:16, 1:1, 16:9 or 4:5`);
if (opt.primary !== undefined && !FORMATS[opt.primary]) die(`unknown --primary ${opt.primary}; use 9:16, 1:1, 16:9 or 4:5`);
let FORMAT = opt.format;
let PRIMARY = opt.primary || opt.format || '9:16';
let primarySource = opt.primary ? '--primary' : opt.format ? '--format' : 'default';
const SIZED = opt.w !== undefined || opt.h !== undefined;
if (!FORMAT && !SIZED && opt.primary) FORMAT = opt.primary;
let W = num('w', FORMAT ? FORMATS[FORMAT][0] : 1080), H = num('h', FORMAT ? FORMATS[FORMAT][1] : 1920);
const SCALE = mode === 'animatic' ? num('scale', 0.5) : num('scale', 1);
const FPS = mode === 'animatic' ? num('fps', 24) : num('fps', 60), SUB = mode === 'animatic' ? 1 : num('sub', 4);
fs.mkdirSync(OUT, { recursive: true });

function haveFfmpeg() { return spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0; }

async function loadPlaywright() {
  const pw = await findPlaywright(opt.playwright);
  if (!pw) die(INSTALL_HINT);
  return pw;
}

async function openPage(browser) {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: SCALE });
  page.on('pageerror', (e) => console.error('[pageerror]', e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.error('[console]', m.text()); });
  await page.addInitScript(() => { window.__RENDER__ = true; });
  const url = pathToFileURL(HTML).href + (FORMAT ? `?f=${encodeURIComponent(FORMAT)}` : '');
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts && document.fonts.ready);
  const ok = await page.evaluate(() => typeof window.seek === 'function');
  if (!ok) die('page does not define window.seek(t)');
  await readPrimary(page);
  const sweepDur = num('dur', await page.evaluate(() => (typeof window.timeline === 'function' ? window.timeline().duration : window.DUR) || 10));
  await page.evaluate(async (d) => { for (let t = 0; t <= d; t += 0.25) await window.seek(t); }, sweepDur);
  await page.evaluate(() => document.fonts && document.fonts.ready);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.evaluate(() => window.seek(0));
  await (await target(page)).screenshot({ type: 'png', animations: 'disabled' });
  return page;
}

let primaryRead = false;
async function readPrimary(page) {
  if (primaryRead) return;
  primaryRead = true;
  const declared = await page.evaluate(() => {
    const tl = typeof window.timeline === 'function' ? window.timeline() : null;
    return (tl && tl.primary) || window.PRIMARY_FORMAT || null;
  });
  if (declared && !FORMATS[declared]) die(`the page declares primary format ${declared}; use 9:16, 1:1, 16:9 or 4:5`);
  if (declared && !opt.primary) { PRIMARY = declared; primarySource = 'declared by the page'; }
  console.log(`primary format ${PRIMARY} (${primarySource}): its files are unsuffixed, other formats are suffixed`);
}

async function target(page) {
  if (opt.selector) return page.locator(opt.selector).first();
  for (const sel of ['#stage', 'canvas', 'body']) {
    if (await page.locator(sel).count()) return page.locator(sel).first();
  }
  return page.locator('body');
}

async function shot(page, t) {
  await page.evaluate((tt) => window.seek(tt), t);
  return (await target(page)).screenshot({ type: 'png', animations: 'disabled' });
}

async function timeline(page) {
  const tl = await page.evaluate(() => (typeof window.timeline === 'function' ? window.timeline() : null));
  const duration = num('dur', tl?.duration ?? (await page.evaluate(() => window.DUR)) ?? NaN);
  if (!Number.isFinite(duration)) die('duration unknown: pass --dur or define window.timeline()/window.DUR');
  if (tl?.cues) fs.writeFileSync(path.join(OUT, 'cues.json'), JSON.stringify({ duration, cues: tl.cues }, null, 2));
  return { duration, cues: tl?.cues ?? [] };
}

function run(cmd, args) {
  return new Promise((res, rej) => {
    const p = spawn(cmd, args, { stdio: 'inherit' });
    p.on('exit', (c) => (c === 0 ? res() : rej(new Error(`${cmd} exited ${c}`))));
  });
}

function safeArea() {
  const vertical = FORMAT ? FORMAT === '9:16' : H > W * 1.5;
  return vertical ? { top: 220, bottom: 340, left: 60, right: 120 } : { top: H * 0.05, bottom: H * 0.05, left: W * 0.05, right: W * 0.05 };
}

async function tile(frames, dir, outFile, { scale = 270, cols = 6 }) {
  const rows = Math.max(1, Math.ceil(frames / cols));
  const s = safeArea(), k = SCALE;
  const safe = opt.safe ? `drawbox=x=${Math.round(s.left * k)}:y=${Math.round(s.top * k)}:w=${Math.round((W - s.left - s.right) * k)}:h=${Math.round((H - s.top - s.bottom) * k)}:color=red@0.7:t=6,` : '';
  await run('ffmpeg', ['-v', 'error', '-y', '-framerate', '1', '-i', path.join(dir, '%04d.png'),
    '-vf', `${safe}scale=${scale}:-1,tile=${cols}x${rows}`, '-frames:v', '1', outFile]);
  console.log(`wrote ${outFile} (${frames} frames)`);
}

async function renderSheet(page, suffix = fmtSuffix()) {
  const d = tmp();
  let sheet;
  if (mode === 'stills') {
    const times = String(opt.at || '0').split(',').map(Number).filter(Number.isFinite);
    if (!times.length) die('stills mode needs --at t1,t2,...');
    await framesTo(page, times, d);
    sheet = outPath('stills', 'png', suffix);
    await tile(times.length, d, sheet, { scale: 320, cols: Math.min(times.length, 6) });
  } else {
    const { duration } = await timeline(page);
    const per = num('per', mode === 'phone' ? 1 : 2);
    const times = []; for (let t = 0; t < duration; t += 1 / per) times.push(t);
    await framesTo(page, times, d);
    sheet = outPath(mode, 'png', suffix);
    await tile(times.length, d, sheet, mode === 'phone' ? { scale: 360, cols: 5 } : { scale: 270, cols: 6 });
  }
  fs.rmSync(d, { recursive: true, force: true });
  return sheet;
}

async function framesTo(page, times, dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  for (let i = 0; i < times.length; i++) {
    fs.writeFileSync(path.join(dir, `${String(i).padStart(4, '0')}.png`), await shot(page, times[i]));
  }
}

const TMPS = new Set();
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'draw-render-')); TMPS.add(d); return d; };

async function renderFull(browser, page) {
  const { duration } = await timeline(page);
  const from = num('from', 0), to = Math.min(num('to', duration), duration);
  if (!(to > from)) die(`empty range --from ${from} --to ${to}`);
  const first = Math.round(from * FPS * SUB), total = Math.round(to * FPS * SUB);
  const workers = Math.max(1, num('workers', 1));
  const pages = [page];
  for (let i = 1; i < workers; i++) pages.push(await openPage(browser));
  const d = opt.keep ? path.join(OUT, `frames-${from.toFixed(2)}-${to.toFixed(2)}`) : tmp();
  fs.mkdirSync(d, { recursive: true });
  let done = 0;
  await Promise.all(pages.map(async (p, w) => {
    for (let i = first + w; i < total; i += workers) {
      const t = (i - (SUB - 1) / 2) / (FPS * SUB);
      fs.writeFileSync(path.join(d, `${String(i - first).padStart(6, '0')}.png`), await shot(p, Math.max(0, t)));
      if (++done % (FPS * SUB) === 0) console.log(`rendered ${(from + done / (FPS * SUB)).toFixed(0)}s / ${to}s`);
    }
  }));
  const audio = opt.audio && !opt.from && !opt.to ? path.resolve(opt.audio) : null;
  const chunk = opt.from !== undefined || opt.to !== undefined;
  const kind = mode === 'animatic' ? 'animatic' : chunk ? `part-${from.toFixed(2)}-${to.toFixed(2)}` : '';
  const outFile = outPath(kind, 'mp4');
  const vf = SUB > 1 ? `tmix=frames=${SUB},select='eq(mod(n\\,${SUB})\\,${SUB - 1})',setpts=N/(${FPS}*TB)` : `setpts=N/(${FPS}*TB)`;
  await run('ffmpeg', ['-v', 'error', '-y', '-framerate', String(FPS * SUB), '-i', path.join(d, '%06d.png'),
    ...(audio ? ['-i', audio] : []),
    '-vf', vf, '-r', String(FPS), '-c:v', 'libx264', '-preset', opt.preset || 'medium', '-crf', String(num('crf', mode === 'animatic' ? 23 : 16)), '-pix_fmt', 'yuv420p',
    ...(audio ? ['-c:a', 'aac', '-b:a', '256k', '-shortest'] : []),
    '-movflags', '+faststart', outFile]);
  if (opt.keep) console.log(`kept frames in ${d}`); else fs.rmSync(d, { recursive: true, force: true });
  console.log(`wrote ${outFile}`);
  if (chunk) {
    const o = path.relative(process.cwd(), OUT).replace(/\\/g, '/') || '.', b = `${SLUG}${fmtSuffix()}`;
    console.log(`join chunks: cd ${o} && printf "file '%s'\\n" ${b}.part-*.mp4 > ${b}.parts.txt && ffmpeg -f concat -safe 0 -i ${b}.parts.txt -i mix.wav -c:v copy -c:a aac -shortest ${b}.mp4`);
  }
  return outFile;
}

async function main() {
  if (!haveFfmpeg() && mode !== 'still' && mode !== 'hash') die('ffmpeg not found on PATH.\n' + INSTALL_HINT);
  const pw = await loadPlaywright();
  const exe = chromiumPath();
  const browser = await launchChromium(pw, { executablePath: exe, deviceScaleFactor: SCALE });
  launched = true;
  try {
    if (opt.all && ['full', 'animatic', 'contact', 'phone', 'stills'].includes(mode)) {
      FORMAT = ALL_FORMATS[0]; [W, H] = FORMATS[FORMAT];
      let page = await openPage(browser);
      const formats = ALL_FORMATS.includes(PRIMARY) ? ALL_FORMATS : [...ALL_FORMATS, PRIMARY];
      for (const f of formats) {
        if (f !== FORMAT) { await page.close(); FORMAT = f; [W, H] = FORMATS[f]; page = await openPage(browser); }
        if (mode === 'full' || mode === 'animatic') await renderFull(browser, page); else await renderSheet(page);
      }
      await page.close();
      return;
    }
    let page = await openPage(browser);
    if (!FORMAT && !SIZED && PRIMARY !== '9:16') {
      await page.close();
      FORMAT = PRIMARY; [W, H] = FORMATS[PRIMARY];
      page = await openPage(browser);
    }
    if (mode === 'still') {
      const t = num('t', 0);
      const f = outPath(`still-${t.toFixed(2)}`, 'png');
      fs.writeFileSync(f, await shot(page, t));
      console.log(`wrote ${f}`);
    } else if (mode === 'hash') {
      const t = num('t', 0);
      const pa = await shot(page, t);
      await page.evaluate((tt) => window.seek(tt + 1), t);
      const pb = await shot(page, t);
      const a = createHash('md5').update(pa).digest('hex'), b = createHash('md5').update(pb).digest('hex');
      let verdict = a === b ? 'DETERMINISTIC' : 'NOT DETERMINISTIC — frame depends on history';
      let ok = a === b;
      if (!ok && haveFfmpeg()) {
        const d = tmp();
        fs.writeFileSync(path.join(d, 'a.png'), pa); fs.writeFileSync(path.join(d, 'b.png'), pb);
        const r = spawnSync('ffmpeg', ['-v', 'info', '-i', path.join(d, 'a.png'), '-i', path.join(d, 'b.png'), '-filter_complex', 'psnr', '-f', 'null', '-'], { encoding: 'utf8' });
        const m = /average:([\d.]+|inf)/.exec(r.stderr || '');
        const psnr = m ? (m[1] === 'inf' ? Infinity : Number(m[1])) : NaN;
        fs.rmSync(d, { recursive: true, force: true });
        if (psnr >= 80) { ok = true; verdict = `DETERMINISTIC (raster noise only, PSNR ${psnr.toFixed(1)} dB)`; }
        else if (Number.isFinite(psnr)) verdict += ` (PSNR ${psnr.toFixed(1)} dB)`;
      }
      console.log(`${a}\n${b}\n${verdict}`);
      process.exitCode = ok ? 0 : 1;
    } else if (mode === 'beats') {
      let beats;
      if (opt.beats) beats = JSON.parse(fs.readFileSync(path.resolve(opt.beats), 'utf8')).beats;
      else if (opt.bpm) { const { duration } = await timeline(page); beats = []; for (let b = 0; b < duration; b += 60 / num('bpm', 120)) beats.push(b); }
      else die('beats mode needs --beats beats.json or --bpm N');
      const offset = num('offset', 0.7);
      const beat = beats[1] - beats[0];
      const d = tmp();
      await framesTo(page, beats.map((b) => b + offset * beat), d);
      await tile(beats.length, d, outPath('beats', 'png'), { scale: 270, cols: num('cols', 8) });
    } else if (mode === 'contact' || mode === 'phone' || mode === 'stills') {
      await renderSheet(page);
    } else if (mode === 'strip') {
      const t = num('t', 0), n = num('n', 12);
      const times = []; for (let i = 0; i < n; i++) times.push(t + i / FPS);
      const d = tmp();
      await framesTo(page, times, d);
      await tile(n, d, outPath('strip', 'png'), { scale: 320, cols: n });
    } else if (mode === 'full' || mode === 'animatic') {
      await renderFull(browser, page);
    } else {
      die(`unknown mode: ${mode}`);
    }
  } finally {
    try { await browser.close(); } finally {
      for (const d of TMPS) { try { fs.rmSync(d, { recursive: true, force: true }); } catch {} }
    }
  }
}

main().catch((e) => {
  if (e instanceof Die) { console.error(e.message); process.exit(2); }
  console.error(e); process.exit(1);
});
