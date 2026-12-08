export const SEP = " › ";

export const decode = (s) => s.replace(/#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replaceAll("⁠", "");
const SAFE = /^[\p{L}\p{N} !'()+,\-./=?[\]"_|@{}:\\^%<>]$/u;
export const encode = (s) => [...s].map((c) => (SAFE.test(c) ? c : `#${c.codePointAt(0)};`)).join("");

export function parseChart(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  const title = (text.match(/^title: (.*)$/m) || [])[1];
  const titleText = title ? decode(title.startsWith('"') ? JSON.parse(title) : title) : undefined;

  const containers = new Set();
  {
    const stack = [];
    for (const line of lines) {
      const g = line.match(/^state "(.*)" as (\w+) \{$/) || line.match(/^state (\w+) \{$/);
      if (g) stack.push(g[2] ?? g[1]);
      else if (line === "}") stack.pop();
      else if (line === "--" && stack.length) containers.add(stack[stack.length - 1]);
    }
  }

  const caption = new Map();
  const kinds = new Map();
  const stack = [];
  const steps = [];
  const starts = [];
  const classes = [];
  const order = [];
  const regions = [];
  let inLegend = false;
  const where = () => {
    const path = [];
    let region = null;
    for (const f of stack) {
      if (f.container) continue;
      if (f.region) region = f.title;
      path.push(f.title);
    }
    return { path, region };
  };
  const labelled = new Set();
  const notes = new Map();
  const declare = (id, label) => {
    if (label !== undefined) label = decode(label);
    if (label !== undefined && labelled.has(id)) {
      if (!notes.has(id)) notes.set(id, []);
      notes.get(id).push(label);
    } else if (label !== undefined) {
      caption.set(id, label);
      labelled.add(id);
    } else if (!caption.has(id)) caption.set(id, id);
    if (!kinds.has(id)) {
      kinds.set(id, where());
      order.push(id);
    }
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let m;
    if (!line || line === "stateDiagram-v2" || line.startsWith("direction ") || line === "---" || line.startsWith("title:")) continue;
    if ((m = line.match(/^state "(.*)" as (\w+) \{$/) || line.match(/^state (\w+) \{$/))) {
      const id = m[2] ?? m[1];
      const titleOf = decode(m[1]);
      if (id === "legend") { inLegend = true; continue; }
      const parent = stack[stack.length - 1];
      const region = Boolean(parent?.container);
      if (region && !regions.includes(titleOf)) regions.push(titleOf);
      stack.push({ id, title: titleOf, container: containers.has(id), region });
      continue;
    }
    if (line === "}") {
      if (inLegend) inLegend = false;
      else stack.pop();
      continue;
    }
    if (inLegend || line === "--") continue;
    if ((m = line.match(/^state "(.*)" as (\w+)$/))) { declare(m[2], m[1]); continue; }
    if ((m = line.match(/^\[\*\] --> (\w+)$/))) { declare(m[1]); starts.push(m[1]); continue; }
    if ((m = line.match(/^(\w+) --> \[\*\]/))) throw new Error(`final states are not supported (${line})`);
    if ((m = line.match(/^(\w+) --> (\w+)(?:\s*:\s*(.*))?$/))) {
      declare(m[1]);
      declare(m[2]);
      steps.push({ from: m[1], to: m[2], label: decode((m[3] ?? "").trim()) });
      continue;
    }
    if ((m = line.match(/^class (\w+) (\w+)$/))) { classes.push([m[1], m[2]]); continue; }
    if (line.startsWith("classDef ")) continue;
    if ((m = line.match(/^(\w+)\s*:\s*(.*)$/))) { declare(m[1], m[2]); continue; }
    if ((m = line.match(/^(\w+)$/))) { declare(m[1]); continue; }
    throw new Error(`cannot read line: ${line}`);
  }

  const key = (id) => [...kinds.get(id).path, caption.get(id)].join(SEP);
  const states = new Map();
  for (const id of order) {
    const k = key(id);
    if (!states.has(k)) states.set(k, { id, label: caption.get(id), path: [...kinds.get(id).path, caption.get(id)], region: kinds.get(id).region, notes: notes.get(id) ?? [], marks: new Set(), color: undefined });
  }
  const MARKS = new Set(["breaks", "mayBreak", "bugPath", "repeats"]);
  for (const [id, cls] of classes) {
    const s = kinds.has(id) && states.get(key(id));
    if (!s) continue;
    if (MARKS.has(cls)) s.marks.add(cls);
    else s.color = cls;
  }
  return {
    title: titleText,
    regions,
    order: [...states.keys()],
    states,
    idKey: key,
    ids: order,
    caption,
    starts: new Set(starts.map(key)),
    steps: steps.map((s) => ({ from: key(s.from), to: key(s.to), label: s.label, fromId: s.from, toId: s.to })),
  };
}

export function parseRules(text, chart) {
  const nevers = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    let m;
    if (!line) return;
    if ((m = line.match(/^never (\S+?):\s*(.+?)\s+--\s+(.+)$/))) {
      nevers.push({ name: m[1], parts: m[2].split("&").map((s) => s.trim()), sentence: m[3] });
      return;
    }
    if ((m = line.match(/^when (\w+) --> (\w+):\s*(not )?(.+)$/))) {
      const hits = chart.steps.filter((s) => s.fromId === m[1] && s.toId === m[2]);
      if (hits.length !== 1) throw new Error(`line ${i + 1}: ${hits.length} steps go ${m[1]} --> ${m[2]}; a guard needs exactly one`);
      hits[0].when = { not: Boolean(m[3]), ids: m[4].split(",").map((s) => s.trim()) };
      return;
    }
    throw new Error(`line ${i + 1}: cannot read ${line}`);
  });
  return nevers;
}

export const bareLabel = (label) => label.replace(/\s*\[[^\]]*\]\s*$/, "");
