const LIMITS = {
  contrastBody: 4.5, contrastLarge: 3, target: 44,
  latinLine: 80, hanLine: 45, latinLeading: [1.3, 1.8], hanLeading: [1.5, 2], displayLeading: 1.45,
  latinSmallest: 11, hanSmallest: 12, perKind: 12,
};

function measureInPage({ limits, touch, contrastOnly }) {
  const HAN = /[\u3400-\u9fff\uf900-\ufaff]/g;
  const PUNCT = /[\s\u3000-\u303f\uff00-\uffef.,!?:;'"()\u2014\u2026]/g;
  const found = {};
  const seen = new Set();
  const unmeasured = { contrast: 0 };
  const round = (n) => Math.round(n * 100) / 100;
  const label = (el) => {
    const cls = typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/)[0]}` : '';
    const words = (el.textContent || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 24);
    return `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : cls}${words ? ` "${words}"` : ''}`;
  };
  const add = (kind, el, detail) => {
    if (contrastOnly && kind !== 'contrast') return;
    const cls = typeof el.className === 'string' ? el.className : '';
    const key = `${kind}|${el.tagName}|${cls}|${JSON.stringify(detail)}`;
    if (seen.has(key)) return;
    seen.add(key);
    (found[kind] ||= []).push({ at: label(el), ...detail });
  };

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const cache = new Map();
  const rgba = (css) => {
    if (!cache.has(css)) {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = css;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      cache.set(css, [r, g, b, a / 255]);
    }
    return cache.get(css);
  };
  const over = (top, bottom) => [0, 1, 2].map((i) => top[i] * top[3] + bottom[i] * (1 - top[3])).concat(1);
  const luminance = (c) => {
    const [r, g, b] = c.slice(0, 3).map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  const paints = (s) => s.backgroundImage !== 'none' || rgba(s.backgroundColor)[3] > 0;
  const painted = [...document.body.querySelectorAll('*')]
    .filter((n) => !n.ownerSVGElement && (/^(svg|IMG|VIDEO|CANVAS|IFRAME)$/.test(n.tagName) || paints(getComputedStyle(n))))
    .map((n) => ({ n, r: n.getBoundingClientRect() }));
  const pseudoPaints = (n) => ['::before', '::after'].some((which) => {
    const s = getComputedStyle(n, which);
    return s.content !== 'none' && /absolute|fixed/.test(s.position) && paints(s);
  });
  const contrastOf = (el, color) => {
    const box = el.getBoundingClientRect(), x = (box.left + box.right) / 2, y = (box.top + box.bottom) / 2;
    if (painted.some(({ n, r }) => !n.contains(el) && !el.contains(n) && r.left <= x && r.right >= x && r.top <= y && r.bottom >= y)) return null;
    const layers = [];
    let opacity = 1;
    for (let n = el; n; n = n.parentElement) {
      const s = getComputedStyle(n);
      opacity *= Number(s.opacity);
      if (s.backgroundImage !== 'none' || s.backdropFilter !== 'none' || s.mixBlendMode !== 'normal') return null;
      if (n !== document.body && n !== document.documentElement && pseudoPaints(n)) return null;
      const c = rgba(s.backgroundColor);
      if (c[3] > 0) layers.push(c);
      if (c[3] === 1) break;
    }
    let ground = [255, 255, 255, 1];
    if (!layers.length || layers.at(-1)[3] < 1) ground = rgba(getComputedStyle(document.documentElement).colorScheme.includes('dark') && matchMedia('(prefers-color-scheme: dark)').matches ? '#121212' : '#ffffff');
    for (const l of layers.reverse()) ground = over(l, ground);
    const ink = [...rgba(color)];
    ink[3] *= opacity;
    return ratio(over(ink, ground), ground);
  };
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1 && el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  };

  let han = 0, all = 0;
  const kana = /[\u3040-\u30ff]/.test(document.body.innerText);
  const blocks = new Map();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement;
    if (!n.data.trim() || el.closest('svg,script,style,noscript,template') || !visible(el)) continue;
    han += (n.data.match(HAN) || []).length;
    all += n.data.replace(/\s/g, '').length;
    const s = getComputedStyle(el);
    const size = parseFloat(s.fontSize);
    const c = contrastOf(el, s.color);
    if (c === null) unmeasured.contrast++;
    else if (!el.closest('[disabled],[aria-disabled="true"]')) {
      const large = size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700);
      const need = large ? limits.contrastLarge : limits.contrastBody;
      if (c < need) add('contrast', el, { ratio: round(c), need });
    }
    const smallest = (n.data.match(HAN) || []).length ? limits.hanSmallest : limits.latinSmallest;
    if (size < smallest) add('tooSmall', el, { px: round(size), smallest });
    let block = el;
    while (getComputedStyle(block).display.startsWith('inline') && block.parentElement) block = block.parentElement;
    if (!blocks.has(block)) blocks.set(block, []);
    blocks.get(block).push(n);
  }

  for (const [block, nodes] of blocks) {
    if (block.closest('pre,code,table')) continue;
    const s = getComputedStyle(block);
    const size = parseFloat(s.fontSize);
    const lines = [];
    const range = document.createRange();
    for (const n of nodes) {
      for (let i = 0; i < n.data.length; i++) {
        if (/\s/.test(n.data[i])) continue;
        range.setStart(n, i);
        range.setEnd(n, i + 1);
        const r = range.getBoundingClientRect();
        if (!r.width) continue;
        const mid = (r.top + r.bottom) / 2;
        const line = lines.find((l) => Math.abs(l.mid - mid) < size * 0.6);
        if (line) { line.text += n.data[i]; line.count++; line.right = Math.max(line.right, r.right); line.left = Math.min(line.left, r.left); }
        else lines.push({ mid, text: n.data[i], count: 1, left: r.left, right: r.right });
      }
    }
    if (lines.length < 2) continue;
    lines.sort((a, b) => a.mid - b.mid);
    const text = lines.map((l) => l.text).join('');
    const isHan = (text.match(HAN) || []).length / text.length > 0.3;
    const leading = parseFloat(s.lineHeight) / size;
    if (size >= 28) {
      if (leading > limits.displayLeading) add('displayTooLoose', block, { lineHeight: round(leading), px: round(size) });
    } else if (lines.length >= 3 && text.length >= 40) {
      const [lo, hi] = isHan ? limits.hanLeading : limits.latinLeading;
      if (leading < lo || leading > hi) add('lineHeight', block, { lineHeight: round(leading), expected: `${lo}\u2013${hi}` });
      const longest = Math.max(...lines.map((l) => l.right - l.left));
      const spaces = isHan ? 1 : 1.18;
      const chars = Math.max(...lines.map((l) => l.count)) * spaces;
      const limit = isHan ? limits.hanLine : limits.latinLine;
      if (chars > limit * 1.05) add('lineTooLong', block, { characters: Math.round(chars), limit, px: Math.round(longest) });
    }
    const last = lines.at(-1).text.replace(PUNCT, '');
    if (isHan && last.length <= 1) add('strandedLastLine', block, { lastLine: lines.at(-1).text, lines: lines.length });
  }

  if (touch) {
    const hits = 'a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=tab],[role=switch],[role=checkbox],[onclick]';
    const need = limits.target;
    for (const el of document.querySelectorAll(hits)) {
      if (!visible(el)) continue;
      const box = /^(checkbox|radio)$/.test(el.type) && el.labels?.[0] ? el.labels[0] : el;
      const inSentence = el.tagName === 'A' && getComputedStyle(el).display === 'inline'
        && [...el.parentElement.childNodes].some((n) => n.nodeType === 3 && n.data.replace(PUNCT, '').length > 1);
      if (inSentence) continue;
      box.scrollIntoView({ block: 'center', behavior: 'instant' });
      const r = box.getBoundingClientRect();
      if (r.width >= need - 0.5 && r.height >= need - 0.5) continue;
      const cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2, reach = need / 2 - 1;
      const owns = (x, y) => { const t = document.elementFromPoint(x, y); return !!t && (box.contains(t) || el.contains(t) || t.closest('label')?.control === el); };
      const wide = r.width >= need - 0.5 || (owns(cx - reach, cy) && owns(cx + reach, cy));
      const tall = r.height >= need - 0.5 || (owns(cx, cy - reach) && owns(cx, cy + reach));
      if (!wide || !tall) add('touchTarget', el, { size: `${Math.round(r.width)}\u00d7${Math.round(r.height)}`, need });
    }
    scrollTo(0, 0);
  }

  const lang = document.documentElement.lang || '';
  if (!contrastOnly && all && han / all > 0.3 && !kana && !/^zh-(Hant|TW|HK|MO|Hans|CN|SG)/i.test(lang)) (found.pageLanguage ||= []).push({ lang: lang || '(none)', expected: 'zh-Hant-TW' });

  const findings = {}, more = {};
  for (const [kind, list] of Object.entries(found)) {
    findings[kind] = list.slice(0, limits.perKind);
    if (list.length > limits.perKind) more[kind] = list.length - limits.perKind;
  }
  return { lang, findings, ...(Object.keys(more).length ? { more } : {}), contrastNotMeasured: unmeasured.contrast };
}

export const measureText = (page, { touch = false, contrastOnly = false } = {}) => page.evaluate(measureInPage, { limits: LIMITS, touch, contrastOnly });
