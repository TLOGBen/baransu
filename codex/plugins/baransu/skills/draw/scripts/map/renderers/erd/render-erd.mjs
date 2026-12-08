import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { esc, renderDefinitions, renderSemanticSigil, textUnits } from '../shared/utils.mjs';
import {
  animateAttr,
  focusEdgeAttrs,
  focusNodeAttrs,
  focusNodeTitle,
  loadDiagram,
  svgAccessibleText,
  svgRootAttrs,
  writeDiagram,
} from '../shared/cli.mjs';
import { throwDiagnosticProblems } from '../shared/diagnostics.mjs';
import {
  legendFootprint,
  measureLegend,
  relationshipLegendObstacles,
  resolveLegend,
  renderLegend as renderResolvedLegend,
} from '../shared/legend.mjs';
import { nodeTextFit, fittedNodeFontSize } from '../shared/text-fit.mjs';
import { translateMessage as i18nText } from '../shared/i18n.mjs';
import {
  DEFAULT_ER_GRID,
  bandedLayout,
  entityHeight,
  erGridLayout,
  resolveEntityPos,
  resolvedEntityWidth,
  validateErGridPlacement,
} from './grid.mjs';
import {
  asArray,
  arrowClassMap,
  cleanAmbiguousCorridorProblems,
  cleanCrossingProblems,
  cleanEndpointSideProblems,
  cleanFlowProblems,
  cleanLabelRouteClearanceProblems,
  cleanRouteRhythmProblems,
  labelPoint,
  legacyDefaultFromSide,
  legacyDefaultToSide,
  rectsOverlap,
  roundedPath,
  routePointsValue,
  segmentIntersectsRect,
  suggestComponentSeparation,
  suggestLabelObstacleFix,
  variantAccent,
} from '../shared/geometry.mjs';
import { createRouter } from '../architecture/routing.mjs';
import { placeAutomaticLabels } from '../shared/automatic-labels.mjs';
import { entityBox, connectionPath as relationshipPath } from '../shared/layout-report.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const layoutJsonMode = process.argv.includes('--layout-json');
const cliArgs = process.argv.filter((arg) => arg !== '--layout-json');
const { diagram: er, template, outPath, sourceEvidence } = loadDiagram({
  rendererDir: __dirname,
  diagramType: 'erd',
  defaultExample: 'orders.erd.json',
  argv: cliArgs,
});

const grid = erGridLayout(er);

const layout = {
  margin: 24,
  legendH: 34,
  padX: 12,
  keyWidth: 30,
  keyFont: 9,
  headerFont: 13,
  headerFontMinimum: 10,
  rowFont: 11,
  rowFontMinimum: 9,
  typeFont: 10.5,
  typeFontMinimum: 9,
  minRelationshipLength: 24,
};

const KEY_ACCENT = { pk: 't-database', fk: 't-messagebus', uk: 't-muted' };
const KEY_BADGE_W = 22;
const KEY_BADGE_GAP = 3;
const KEY_BADGE_INSET = 2;

const KEY_ROLE_GAP = 5;

function keyRoles(attribute) {
  const key = attribute?.key;
  const roles = typeof key === 'string' ? [key] : asArray(key);
  return [...new Set(roles)];
}

function keyGlyphWidth(roles) {
  if (!roles.length) return 0;
  return roles.length * KEY_BADGE_W + (roles.length - 1) * KEY_BADGE_GAP - KEY_BADGE_INSET;
}

function keyColumnWidth(entity) {
  const widest = asArray(entity?.attributes)
    .reduce((max, attribute) => Math.max(max, keyGlyphWidth(keyRoles(attribute))), 0);
  return Math.max(layout.keyWidth, widest ? widest + KEY_ROLE_GAP : 0);
}

function renderKeyBadge(role, x, baseline) {
  return `<rect x="${x}" y="${baseline - 10}" width="${KEY_BADGE_W}" height="13" rx="3" class="er-key-badge" data-er-badge="${esc(role)}"/><text data-detail="context" x="${x + KEY_BADGE_W / 2}" y="${baseline}" class="${KEY_ACCENT[role] || 't-muted'}" font-size="${layout.keyFont}" font-weight="600">${esc(role.toUpperCase())}</text>`;
}

function renderKeyGlyphs(attribute, x0, baseline) {
  return keyRoles(attribute)
    .map((role, index) => renderKeyBadge(role, x0 - KEY_BADGE_INSET + index * (KEY_BADGE_W + KEY_BADGE_GAP), baseline))
    .join('');
}

const metrics = grid ?? DEFAULT_ER_GRID;

const entityWidth = (entity) => resolvedEntityWidth(entity, grid);

const measuredEntities = asArray(er.entities).map((entity) => {
  const attributes = asArray(entity.attributes);
  const width = entityWidth(entity);
  return {
    ...entity,
    attributes,
    width,
    height: entityHeight({ ...entity, attributes }, grid ?? DEFAULT_ER_GRID),
  };
});

const RELATIONSHIP_LABEL_FONT = 9;
const RELATIONSHIP_LABEL_ADVANCE = 0.62;
const relationshipLabelWidth = (label) => Math.max(30, textUnits(label) * RELATIONSHIP_LABEL_FONT * RELATIONSHIP_LABEL_ADVANCE + 10);

const LABEL_GLYPH_CLEARANCE = 24 + 4;
function labelColumnGaps() {
  if (!grid || Array.isArray(er.meta?.viewBox)) return null;
  const rawEntities = asArray(er.entities);
  const rawRelationships = asArray(er.relationships);
  const absolute = rawEntities.some((entity) => Array.isArray(entity.pos))
    || rawRelationships.some((relationship) => relationship.via?.length || relationship.labelAt
      || (relationship.route && relationship.route !== 'auto')
      || relationship.channelX !== undefined || relationship.channelY !== undefined);
  if (absolute) return null;
  const byId = new Map(rawEntities.map((entity) => [entity.id, entity]));
  const gaps = new Map();
  for (const relationship of rawRelationships) {
    if (!relationship.label) continue;
    const from = byId.get(relationship.from);
    const to = byId.get(relationship.to);
    if (![from?.col, to?.col].every(Number.isInteger) || Math.abs(from.col - to.col) !== 1) continue;
    const gap = Math.min(from.col, to.col);
    const demand = Math.ceil(relationshipLabelWidth(relationship.label) + LABEL_GLYPH_CLEARANCE * 2);
    gaps.set(gap, Math.max(gaps.get(gap) || 0, demand));
  }
  return gaps.size ? gaps : null;
}

const bands = grid ? bandedLayout(measuredEntities, grid, { columnGaps: labelColumnGaps() }) : null;

const entities = new Map(measuredEntities.map((entity) => {
  const [x, y] = resolveEntityPos(entity, grid, bands);
  return [entity.id, { ...entity, x, y, cx: x + entity.width / 2, cy: y + entity.height / 2 }];
}));

const relationships = asArray(er.relationships);

const DOMAIN_PAD_X = 12;
const DOMAIN_PAD_TOP = 18;
const DOMAIN_PAD_BOTTOM = 8;

function gridRunIsContiguous(members) {
  const cols = members.map((entity) => entity.col);
  const rows = members.map((entity) => entity.row);
  const cells = new Set(members.map((entity) => `${entity.row}:${entity.col}`));
  if (cells.size !== members.length) return false;
  const box = (Math.max(...cols) - Math.min(...cols) + 1) * (Math.max(...rows) - Math.min(...rows) + 1);
  return cells.size === box;
}

function placedByGrid(entity) {
  return Number.isInteger(entity.row) && Number.isInteger(entity.col)
    && !(Array.isArray(entity.pos) && entity.pos.length === 2);
}

const domainGroups = (() => {
  const byTag = new Map();
  for (const entity of entities.values()) {
    if (!entity.tag) continue;
    if (!byTag.has(entity.tag)) byTag.set(entity.tag, []);
    byTag.get(entity.tag).push(entity);
  }
  const groups = [];
  for (const [tag, members] of byTag) {
    if (!members.every(placedByGrid)) continue;
    if (!gridRunIsContiguous(members)) continue;
    groups.push({ tag, members });
  }
  return groups;
})();

const unlabelableDomains = (() => {
  const banded = new Set(domainGroups.map((group) => group.tag));
  const byTag = new Map();
  for (const entity of entities.values()) {
    if (!entity.tag || banded.has(entity.tag)) continue;
    if (!byTag.has(entity.tag)) byTag.set(entity.tag, []);
    byTag.get(entity.tag).push(entity);
  }
  return [...byTag.entries()].map(([tag, members]) => {
    const gridPlaced = members.every(placedByGrid);
    const sharedCell = gridPlaced
      && new Set(members.map((entity) => `${entity.row}:${entity.col}`)).size !== members.length;
    return {
      tag,
      members,
      reason: sharedCell ? 'shared-cell' : gridPlaced ? 'scattered' : 'no-grid',
      offGrid: members.filter((entity) => !placedByGrid(entity)).map((entity) => entity.id),
    };
  });
})();

function domainBandBox(members) {
  const minX = Math.min(...members.map((entity) => entity.x));
  const minY = Math.min(...members.map((entity) => entity.y));
  const maxX = Math.max(...members.map((entity) => entity.x + entity.width));
  const maxY = Math.max(...members.map((entity) => entity.y + entity.height));
  return {
    x: minX - DOMAIN_PAD_X,
    y: minY - DOMAIN_PAD_TOP,
    width: maxX - minX + DOMAIN_PAD_X * 2,
    height: maxY - minY + DOMAIN_PAD_TOP + DOMAIN_PAD_BOTTOM,
  };
}

function domainBandCaption(box) {
  return { x: box.x + 10, y: box.y + 13 };
}

const DOMAIN_HUES = ['database', 'frontend', 'backend', 'cloud', 'messagebus', 'security'];
const domainHue = new Map();
for (const entity of entities.values()) {
  if (entity.tag && !domainHue.has(entity.tag)) domainHue.set(entity.tag, DOMAIN_HUES[domainHue.size % DOMAIN_HUES.length]);
}
const hueClassOf = (tag) => `er-hue-${(tag && domainHue.get(tag)) || 'database'}`;

function renderDomainBands() {
  if (!domainGroups.length) return '';
  return domainGroups.map(({ tag, members }) => {
    const box = domainBandBox(members);
    const caption = domainBandCaption(box);
    const pillWidth = Math.ceil(textUnits(tag) * (9 * nodeTextFit.widthFactor + 0.8) + 14);
    return `        <g data-domain-band="${esc(tag)}" class="${hueClassOf(tag)}">
          <rect x="${box.x}" y="${box.y}" width="${box.width}" height="${box.height}" rx="12" class="c-lane er-band" stroke-width="1"/>
          <rect x="${caption.x - 2}" y="${box.y - 7}" width="${pillWidth}" height="15" rx="7.5" class="c-mask"/>
          <rect x="${caption.x - 2}" y="${box.y - 7}" width="${pillWidth}" height="15" rx="7.5" class="er-band-pill"/>
          <text data-domain-label="" x="${caption.x + 5}" y="${box.y + 3.6}" class="t-muted er-band-label" font-size="9" font-weight="700">${esc(tag)}</text>
        </g>`;
  }).join('\n');
}

const entitySteps = new Map();
for (const [index, relationship] of relationships.entries()) {
  if (!entitySteps.has(relationship.from)) entitySteps.set(relationship.from, index);
  if (!entitySteps.has(relationship.to)) entitySteps.set(relationship.to, index + 1);
}
for (const [index, entity] of asArray(er.entities).entries()) {
  if (!entitySteps.has(entity.id)) entitySteps.set(entity.id, index);
}

function cardinalityOf(relationship, endpoint) {
  const value = endpoint === 'from' ? relationship.fromCardinality : relationship.toCardinality;
  if (value === 'one' || value === 'many') return value;
  return endpoint === 'from' ? 'many' : 'one';
}

function optionalOf(relationship, endpoint) {
  return (endpoint === 'from' ? relationship.fromOptional : relationship.toOptional) === true;
}

function markerStyleOf(relationship) {
  if (relationship.identifying === false) return 'dashed';
  return relationship.variant ?? 'default';
}

function cardinalityMarkerId(relationship, endpoint) {
  const cardinality = cardinalityOf(relationship, endpoint);
  const optional = optionalOf(relationship, endpoint) ? '-optional' : '';
  return `er-${cardinality}${optional}-${endpoint === 'from' ? 'start' : 'end'}`;
}

const MARKER_GLYPH_WIDTH = 24;
const MARKER_TOE_X = 22;
const MARKER_APEX_X = 8;
const MARKER_CIRCLE_X = 3.5;
const MARKER_HEIGHT = 14;
function cardinalityGlyphParts({ cardinality, optional, mirror = false }) {
  const flip = (x) => (mirror ? MARKER_TOE_X - x : x);
  const parts = [];
  if (cardinality === 'many') {
    parts.push(`<path d="M ${flip(MARKER_APEX_X)} 8 L ${flip(MARKER_TOE_X)} 1 M ${flip(MARKER_APEX_X)} 8 L ${flip(MARKER_TOE_X)} 8 M ${flip(MARKER_APEX_X)} 8 L ${flip(MARKER_TOE_X)} 15"/>`);
  } else if (cardinality === 'one') {
    parts.push(`<path d="M ${flip(17)} 1 L ${flip(17)} 15"/>`);
  }
  if (optional) {
    parts.push(`<circle cx="${flip(MARKER_CIRCLE_X)}" cy="8" r="2.6" class="c-mask"/>`);
    parts.push(`<circle cx="${flip(MARKER_CIRCLE_X)}" cy="8" r="2.6"/>`);
  }
  return parts;
}

function cardinalityMarkerMarkup(id, { cardinality, optional, mirror }) {
  const refX = mirror ? 0 : MARKER_TOE_X;
  return `          <marker id="${esc(id)}" markerWidth="${MARKER_GLYPH_WIDTH}" markerHeight="18" refX="${refX}" refY="8" orient="auto" markerUnits="userSpaceOnUse" class="a-default" style="stroke: var(--text-muted)" stroke-width="1.75">
            ${cardinalityGlyphParts({ cardinality, optional, mirror }).join('\n            ')}
          </marker>`;
}

function renderCardinalityDefs() {
  const used = new Set();
  for (const relationship of relationships) {
    used.add(`${cardinalityOf(relationship, 'from')}|${optionalOf(relationship, 'from')}|start`);
    used.add(`${cardinalityOf(relationship, 'to')}|${optionalOf(relationship, 'to')}|end`);
  }
  const ids = [];
  for (const cardinality of ['one', 'many']) {
    for (const optional of [false, true]) {
      for (const end of ['start', 'end']) {
        ids.push({ id: `er-${cardinality}${optional ? '-optional' : ''}-${end}`, cardinality, optional, mirror: end === 'start', key: `${cardinality}|${optional}|${end}` });
      }
    }
  }
  const markup = ids.filter((entry) => used.has(entry.key))
    .map((entry) => cardinalityMarkerMarkup(entry.id, entry));
  if (!markup.length) return '';
  return `\n          <!-- Cardinality symbols -->\n${markup.join('\n')}`;
}

const LEGEND_CATALOG = ['pk', 'fk', 'uk', 'one', 'many', 'optional']
  .map((kind) => ({ kind, label: i18nText(er.meta.locale, `legend.erd.${kind}`), interactive: false }));
const KEY_KINDS = new Set(['pk', 'fk', 'uk']);

function relationshipEnds(relationship) {
  const ends = new Set([cardinalityOf(relationship, 'from'), cardinalityOf(relationship, 'to')]);
  if (optionalOf(relationship, 'from') || optionalOf(relationship, 'to')) ends.add('optional');
  return [...ends];
}

const presentKinds = new Set();
for (const entity of entities.values()) {
  for (const attribute of entity.attributes) {
    for (const role of keyRoles(attribute)) presentKinds.add(role);
  }
}
for (const relationship of relationships) {
  for (const kind of relationshipEnds(relationship)) presentKinds.add(kind);
}

const LEGEND_BASELINE_GAP = 16;
const LEGEND_FONT_SIZE = 10;
const LEGEND_KEY_SWATCH = 22;
const LEGEND_END_SWATCH = 30;
const LEGEND_GROUP_LEAD = 10;

const erLegendEntries = resolveLegend(er.meta?.legend, LEGEND_CATALOG, presentKinds).map((entry, index, all) => {
  const isKey = KEY_KINDS.has(entry.kind);
  const lead = !isKey && index > 0 && KEY_KINDS.has(all[index - 1].kind) ? LEGEND_GROUP_LEAD : 0;
  return {
    ...entry,
    lead,
    swatchWidth: (isKey ? LEGEND_KEY_SWATCH : LEGEND_END_SWATCH) + lead,
    trailingWidth: Math.ceil(textUnits(entry.label) * 2 * 0.62),
  };
});

function legendLayout(width, height, { obstacles = [], unfit = 'error' } = {}) {
  const contentBottom = Math.max(0, ...[...entities.values()].map((entity) => entity.y + entity.height));
  return {
    x: layout.margin,
    baselineY: height - LEGEND_BASELINE_GAP,
    width: width - layout.margin * 2,
    fontSize: LEGEND_FONT_SIZE,
    minTitleY: contentBottom + 8,
    obstacles,
    unfit,
    diagramType: 'erd',
  };
}

function autoViewBox() {
  const maxX = Math.max(0, ...[...entities.values()].map((entity) => entity.x + entity.width));
  const maxY = Math.max(0, ...[...entities.values()].map((entity) => entity.y + entity.height));
  let width = Math.ceil(maxX + layout.margin);
  let footprint = legendFootprint(erLegendEntries, { width: Math.max(1, width - layout.margin * 2) });
  if (footprint.minWidth > width - layout.margin * 2) {
    width = Math.ceil(footprint.minWidth + layout.margin * 2);
    footprint = legendFootprint(erLegendEntries, { width: width - layout.margin * 2 });
  }
  let height = Math.ceil(maxY + layout.margin + layout.legendH + footprint.extraHeight);
  for (let attempt = 0; attempt < 4; attempt += 1) {
    if (measureLegend(erLegendEntries, legendLayout(width, height, { unfit: 'hide' }))) break;
    height += layout.legendH;
  }
  return [width, height];
}

const viewBox = Array.isArray(er.meta?.viewBox) ? er.meta.viewBox : autoViewBox();

const LANE_STEP = 12;

function relationshipLabelBox(relationship) {
  const [lx, ly] = erLabelPoint(relationship);
  const width = relationshipLabelWidth(relationship.label);
  return { x: lx - width / 2, y: ly - 10, width, height: 14 };
}

const ERD_PORT_SPACING = 24;

const bandKey = (entity) => (
  Number.isInteger(entity.row) && Number.isInteger(entity.col)
    ? `i${entity.row},${entity.col}`
    : `p${Math.round(entity.x || 0)},${Math.round(entity.y || 0)}`
);

const { ports, pathFor, inferredSides, connectionEndpointSide } = createRouter(entities, relationships, {
  sideFor: (relationship, endpoint) => {
    const from = entities.get(relationship.from);
    const to = entities.get(relationship.to);
    if (!from || !to) return undefined;
    return endpoint === 'source' ? legacyDefaultFromSide(from, to) : legacyDefaultToSide(from, to);
  },
  preferredCandidates: (context) => [...trunkCandidates(context), ...laneCandidates(context)],
  compositionFloors: false,
  maxPortSpacing: ERD_PORT_SPACING,
  preferReadableRoutes: true,
  crossingFreeGridFirst: true,
  componentGapPx: 10,
  minimumTerminalSegmentPx: 14,
});

function corridorKey(relationship) {
  const from = entities.get(relationship.from);
  const to = entities.get(relationship.to);
  if (!from || !to) return null;
  const { fromSide, toSide } = inferredSides(relationship);
  const horizontalPorts = (fromSide === 'left' || fromSide === 'right');
  const verticalPorts = (fromSide === 'top' || fromSide === 'bottom');
  if (horizontalPorts === verticalPorts) return null;
  const ordered = horizontalPorts
    ? [from, to].sort((left, right) => left.cx - right.cx)
    : [from, to].sort((left, right) => left.cy - right.cy);
  return `${horizontalPorts ? 'h' : 'v'}:${bandKey(ordered[0])}|${bandKey(ordered[1])}`;
}

const laneOffsets = new Map();
{
  const groups = new Map();
  for (const relationship of relationships) {
    const key = corridorKey(relationship);
    if (!key) continue;
    const list = groups.get(key) || [];
    list.push(relationship);
    groups.set(key, list);
  }
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    list.sort((left, right) => {
      const leftKey = `${left.from}\u0000${left.to}\u0000${left.id || ''}`;
      const rightKey = `${right.from}\u0000${right.to}\u0000${right.id || ''}`;
      return leftKey < rightKey ? -1 : leftKey > rightKey ? 1 : 0;
    });
    for (const [index, relationship] of list.entries()) {
      laneOffsets.set(relationship, index - (list.length - 1) / 2);
    }
  }
}

const TRUNK_OFFSETS = [16, 22, 12, 28];
const TRUNK_SNAP = LANE_STEP;
const TRUNK_BRIDGE = ERD_PORT_SPACING + 8;
const TRUNK_CAP = 10;
const TRUNK_LEG = 12;
const DEFAULT_RELATIONSHIP_STROKE_WIDTH = 1.5;

function relationshipStrokeWidth(relationship) {
  return Number.isFinite(relationship.width) ? relationship.width : DEFAULT_RELATIONSHIP_STROKE_WIDTH;
}

const isHorizontalSide = (side) => (side === 'left' || side === 'right');

function relationshipAutoRouted(relationship) {
  return renderableRelationship(relationship)
    && !relationship.via
    && (!relationship.route || relationship.route === 'auto')
    && relationship.channelX === undefined
    && relationship.channelY === undefined
    && !relationship.labelAt;
}

function sideAnchor(entity, side) {
  if (side === 'left') return [entity.x, entity.cy];
  if (side === 'right') return [entity.x + entity.width, entity.cy];
  if (side === 'top') return [entity.cx, entity.y];
  return [entity.cx, entity.y + entity.height];
}

const trunkGroups = [];
const trunkAssignments = new Map();
{
  const fanIn = new Map();
  const fanOut = new Map();
  const resolvedSides = new Map();
  const push = (map, key, entry) => {
    const list = map.get(key) || [];
    list.push(entry);
    map.set(key, list);
  };
  for (const [index, relationship] of relationships.entries()) {
    if (!relationshipAutoRouted(relationship)) continue;
    const { fromSide, toSide } = inferredSides(relationship);
    resolvedSides.set(relationship, { fromSide, toSide });
    const styleKey = markerStyleOf(relationship);
    push(fanIn, `${relationship.to}\u0000${toSide}\u0000${styleKey}`, { index, relationship });
    push(fanOut, `${relationship.from}\u0000${fromSide}\u0000${styleKey}`, { index, relationship });
  }
  const taken = new Set();
  const buildGroups = (map, role) => {
    const grouped = [...map.values()]
      .filter((list) => list.length >= 2)
      .sort((left, right) => left[0].index - right[0].index);
    for (const list of grouped) {
      const members = list.filter((entry) => !taken.has(entry.relationship));
      if (members.length < 2) continue;
      const head = members[0].relationship;
      const sides = resolvedSides.get(head);
      const group = {
        role,
        entity: entities.get(role === 'in' ? head.to : head.from),
        side: role === 'in' ? sides.toSide : sides.fromSide,
        styleKey: markerStyleOf(head),
        members: members.map((entry) => entry.relationship),
      };
      for (const entry of members) {
        taken.add(entry.relationship);
        trunkAssignments.set(entry.relationship, { group });
      }
      trunkGroups.push(group);
    }
  };
  buildGroups(fanIn, 'in');
  buildGroups(fanOut, 'out');

  const chosenLines = [];
  for (const group of trunkGroups) {
    group.axis = isHorizontalSide(group.side) ? 0 : 1;
    const portAxis = group.axis === 0 ? 1 : 0;
    const coordinates = group.members.map((relationship) => {
      const port = ports.get(relationship)?.[group.role === 'in' ? 'to' : 'from'];
      return (port || sideAnchor(group.entity, group.side))[portAxis];
    });
    const low = Math.min(...coordinates) - TRUNK_CAP;
    const high = Math.max(...coordinates) + TRUNK_CAP;
    const clearsSpan = (coordinate) => {
      const segment = group.axis === 0
        ? { start: [coordinate, low], end: [coordinate, high] }
        : { start: [low, coordinate], end: [high, coordinate] };
      return [...entities.values()].every((entity) => !segmentIntersectsRect(segment, entity));
    };
    const base = isHorizontalSide(group.side)
      ? (group.side === 'left' ? group.entity.x : group.entity.x + group.entity.width)
      : (group.side === 'top' ? group.entity.y : group.entity.y + group.entity.height);
    const outward = group.side === 'left' || group.side === 'top' ? -1 : 1;
    for (const offset of TRUNK_OFFSETS) {
      const candidate = base + outward * offset;
      if (!clearsSpan(candidate)) continue;
      const near = chosenLines.find((line) => line.axis === group.axis
        && line.styleKey === group.styleKey
        && Math.abs(line.coordinate - candidate) < TRUNK_SNAP);
      if (near && !clearsSpan(near.coordinate)) continue;
      const clashing = chosenLines.some((line) => line.axis === group.axis
        && line.styleKey !== group.styleKey
        && Math.abs(line.coordinate - candidate) < TRUNK_SNAP);
      if (clashing) continue;
      group.coordinate = near ? near.coordinate : candidate;
      break;
    }
    if (group.coordinate === undefined) {
      for (const relationship of group.members) trunkAssignments.delete(relationship);
      continue;
    }
    chosenLines.push({ axis: group.axis, coordinate: group.coordinate, styleKey: group.styleKey });
  }
}

function trunkCandidates(context) {
  const candidate = trunkCandidateShape(context);
  return candidate ? [candidate] : [];
}

function trunkCandidateShape({ conn, start, end, fromSide, toSide }) {
  const assignment = trunkAssignments.get(conn);
  if (!assignment) return null;
  const { axis, coordinate } = assignment.group;
  const sideOffset = (side) => (side === 'right' || side === 'bottom' ? 1 : -1);
  if (axis === 0) {
    const startHorizontal = isHorizontalSide(fromSide);
    const endHorizontal = isHorizontalSide(toSide);
    if (startHorizontal && endHorizontal) return [[coordinate, start[1]], [coordinate, end[1]]];
    if (startHorizontal) {
      const approachY = end[1] + sideOffset(toSide) * TRUNK_LEG;
      return [[coordinate, start[1]], [coordinate, approachY], [end[0], approachY]];
    }
    if (endHorizontal) {
      const exitY = start[1] + sideOffset(fromSide) * TRUNK_LEG;
      return [[start[0], exitY], [coordinate, exitY], [coordinate, end[1]]];
    }
    return null;
  }
  const startHorizontal = isHorizontalSide(fromSide);
  const endHorizontal = isHorizontalSide(toSide);
  if (!startHorizontal && !endHorizontal) return [[start[0], coordinate], [end[0], coordinate]];
  if (!startHorizontal) {
    const approachX = end[0] + sideOffset(toSide) * TRUNK_LEG;
    return [[start[0], coordinate], [approachX, coordinate], [approachX, end[1]]];
  }
  if (!endHorizontal) {
    const exitX = start[0] + sideOffset(fromSide) * TRUNK_LEG;
    return [[exitX, start[1]], [exitX, coordinate], [end[0], coordinate]];
  }
  return null;
}

const trunkRunCache = new Map();
function relationshipTrunkRuns(relationship) {
  const assignment = trunkAssignments.get(relationship);
  if (!assignment) return [];
  if (trunkRunCache.has(relationship)) return trunkRunCache.get(relationship);
  const { axis, coordinate, role, side } = assignment.group;
  if (connectionEndpointSide(relationship, role === 'in' ? 'target' : 'source') !== side) {
    trunkRunCache.set(relationship, []);
    return [];
  }
  const points = pathFor(relationship).points;
  const runs = [];
  for (let index = 0; index < points.length - 1; index += 1) {
    const [a, b] = [points[index], points[index + 1]];
    if (Math.abs(a[axis] - coordinate) > 0.5 || Math.abs(b[axis] - coordinate) > 0.5) continue;
    const low = Math.min(a[1 - axis], b[1 - axis]);
    const high = Math.max(a[1 - axis], b[1 - axis]);
    if (high - low < 1) continue;
    const last = runs[runs.length - 1];
    if (last && last.endIndex === index) {
      last.endIndex = index + 1;
      last.high = high;
    } else {
      runs.push({ startIndex: index, endIndex: index + 1, low, high });
    }
  }
  trunkRunCache.set(relationship, runs);
  return runs;
}

function bundledRelationshipD(routed, runs) {
  if (!runs.length) return routed.d;
  const inRun = new Set();
  for (const run of runs) {
    for (let index = run.startIndex; index < run.endIndex; index += 1) inRun.add(index);
  }
  const pieces = [];
  let current = [routed.points[0]];
  for (let index = 0; index < routed.points.length - 1; index += 1) {
    if (inRun.has(index)) {
      pieces.push(current);
      current = null;
      continue;
    }
    if (current === null) current = [routed.points[index]];
    current.push(routed.points[index + 1]);
  }
  if (current) pieces.push(current);
  return pieces
    .filter((piece) => piece.length >= 2)
    .map((piece) => roundedPath(piece, 8))
    .join(' ');
}

function bundledTrunkPaths() {
  const clusters = new Map();
  for (const relationship of relationships) {
    const runs = relationshipTrunkRuns(relationship);
    if (!runs.length) continue;
    const { axis, coordinate } = trunkAssignments.get(relationship).group;
    const styleKey = markerStyleOf(relationship);
    const key = `${axis}:${coordinate}:${styleKey}`;
    const list = clusters.get(key) || [];
    for (const run of runs) {
      list.push({ low: run.low, high: run.high, styleKey, relationship });
    }
    clusters.set(key, list);
  }
  const paths = [];
  const bridged = [];
  const routed = relationships.filter(renderableRelationship)
    .map((relationship) => ({ relationship, points: pathFor(relationship).points, width: relationshipStrokeWidth(relationship) }));
  for (const [key, runs] of clusters) {
    const [axis, coordinate] = key.split(':').slice(0, 2).map(Number);
    const members = new Set(runs.map((run) => run.relationship));
    runs.sort((left, right) => left.low - right.low);
    const merged = [];
    for (const run of runs) {
      const last = merged[merged.length - 1];
      if (last && run.low <= last.high + 0.5) last.high = Math.max(last.high, run.high);
      else merged.push({ ...run });
    }
    const segments = [];
    for (const segment of merged) {
      const last = segments[segments.length - 1];
      const gap = last ? segment.low - last.high : Infinity;
      if (last && gap > 0.5 && gap <= TRUNK_BRIDGE) {
        const probe = axis === 0
          ? { start: [coordinate, last.high], end: [coordinate, segment.low] }
          : { start: [last.high, coordinate], end: [segment.low, coordinate] };
        const box = {
          x: probe.start[0], y: probe.start[1],
          width: probe.end[0] - probe.start[0], height: probe.end[1] - probe.start[1],
        };
        const conflicts = routed.some(({ relationship, points, width }) => !members.has(relationship)
          && points.slice(1).some((end, index) => segmentIntersectsRect(
            { start: points[index], end }, box, (DEFAULT_RELATIONSHIP_STROKE_WIDTH + width) / 2,
          )))
          || bridged.some((other) => segmentIntersectsRect(other, box, DEFAULT_RELATIONSHIP_STROKE_WIDTH));
        if (!conflicts && ![...entities.values()].some((entity) => segmentIntersectsRect(probe, entity))) {
          bridged.push(probe);
          last.high = segment.high;
          continue;
        }
      }
      segments.push({ ...segment });
    }
    for (const segment of segments) {
      const [cls] = arrowClassMap[segment.styleKey] || arrowClassMap.default;
      const points = axis === 0
        ? [[coordinate, segment.low], [coordinate, segment.high]]
        : [[segment.low, coordinate], [segment.high, coordinate]];
      paths.push(`        <path data-er-trunk="" data-composition-points="${routePointsValue(points)}" d="${roundedPath(points, 8)}" class="${cls}" stroke-width="${DEFAULT_RELATIONSHIP_STROKE_WIDTH}"/>`);
    }
  }
  return paths.join('\n');
}

function defaultErLabelPoint(relationship) {
  const points = pathFor(relationship).points;
  if (!trunkAssignments.get(relationship)) return labelPoint(relationship, points);
  return labelPoint({ ...relationship, labelSegment: relationship.labelSegment ?? 0 }, points);
}

const resolvedLabelPoints = new Map();
function erLabelPoint(relationship) {
  return resolvedLabelPoints.get(relationship) ?? defaultErLabelPoint(relationship);
}

const GLYPH_HALF_HEIGHT = 10;
function cardinalityGlyphBox(point, side) {
  const [x, y] = point;
  const reach = MARKER_GLYPH_WIDTH;
  if (side === 'left') return { x: x - reach, y: y - GLYPH_HALF_HEIGHT, width: reach, height: GLYPH_HALF_HEIGHT * 2 };
  if (side === 'right') return { x, y: y - GLYPH_HALF_HEIGHT, width: reach, height: GLYPH_HALF_HEIGHT * 2 };
  if (side === 'top') return { x: x - GLYPH_HALF_HEIGHT, y: y - reach, width: GLYPH_HALF_HEIGHT * 2, height: reach };
  return { x: x - GLYPH_HALF_HEIGHT, y, width: GLYPH_HALF_HEIGHT * 2, height: reach };
}

{
  const placeable = relationships.filter(renderableRelationship);
  const labels = placeable.filter((relationship) => relationship.label).map((relationship) => {
    const [lx, ly] = defaultErLabelPoint(relationship);
    const width = relationshipLabelWidth(relationship.label);
    return {
      relation: relationship, relationIndex: relationships.indexOf(relationship), label: relationship.label,
      x: lx - width / 2, y: ly - 10, width, height: 14, lx, ly,
    };
  });
  if (labels.length) {
    const routes = [];
    const glyphs = [];
    placeable.forEach((relationship) => {
      const relationIndex = relationships.indexOf(relationship);
      const { points } = pathFor(relationship);
      glyphs.push(cardinalityGlyphBox(points[0], connectionEndpointSide(relationship, 'source')));
      glyphs.push(cardinalityGlyphBox(points.at(-1), connectionEndpointSide(relationship, 'target')));
      const runs = relationshipTrunkRuns(relationship);
      if (!runs.length) {
        routes.push({ relationIndex, points });
        return;
      }
      const inRun = new Set(runs.flatMap((run) => Array.from({ length: run.endIndex - run.startIndex }, (_, step) => run.startIndex + step)));
      let piece = [points[0]];
      for (let index = 0; index < points.length - 1; index += 1) {
        if (inRun.has(index)) {
          if (piece.length > 1) routes.push({ relationIndex, points: piece });
          routes.push({ relationIndex: -1 - routes.length, points: [points[index], points[index + 1]] });
          piece = [points[index + 1]];
        } else {
          piece.push(points[index + 1]);
        }
      }
      if (piece.length > 1) routes.push({ relationIndex, points: piece });
    });
    const titles = domainGroups.map(({ tag, members }) => {
      const caption = domainBandCaption(domainBandBox(members));
      return { x: caption.x - 2, y: caption.y - 10, width: textUnits(tag) * 9 * 0.65 + 4, height: 13 };
    });
    const footprint = legendFootprint(erLegendEntries, { width: Math.max(1, viewBox[0] - layout.margin * 2) });
    const placed = placeAutomaticLabels({
      labels,
      routes,
      components: [...entities.values(), ...glyphs],
      titles,
      viewBox,
      placementBottom: viewBox[1] - layout.legendH - footprint.extraHeight,
      keepFallbackNearRoute: true,
    });
    placed.forEach((rect, index) => {
      if (rect !== labels[index]) resolvedLabelPoints.set(rect.relation, [rect.lx, rect.ly]);
    });
  }
}

function channelFallback({ conn, start, end, fromSide, toSide }) {
  const horizontalPorts = fromSide === 'left' || fromSide === 'right';
  const verticalPorts = fromSide === 'top' || fromSide === 'bottom';
  if (horizontalPorts === verticalPorts) return null;
  const axis = horizontalPorts ? 0 : 1;
  const toPoints = (channel) => (horizontalPorts
    ? [[channel, start[1]], [channel, end[1]]]
    : [[start[0], channel], [end[0], channel]]);
  return { axis, toPoints, low: Math.min(start[axis], end[axis]), high: Math.max(start[axis], end[axis]) };
}

function laneCandidates(context) {
  const lane = laneOffsets.get(context.conn);
  if (lane === undefined) return [];
  const channel = channelFallback(context);
  if (!channel) return [];
  const base = (context.start[channel.axis] + context.end[channel.axis]) / 2;
  return [channel.toPoints(base + lane * LANE_STEP)];
}

function renderableRelationship(relationship) {
  return entities.has(relationship.from) && entities.has(relationship.to);
}

function rowTextWidths(attribute) {
  const name = textUnits(attribute.name) * nodeTextFit.widthFactor;
  const type = attribute.type ? textUnits(attribute.type) * nodeTextFit.widthFactor : 0;
  return { name, type };
}

function entityHeader(entity) {
  const titleInset = 30;
  const titleWidth = entity.width - titleInset - layout.padX;
  const labelFont = fittedNodeFontSize(entity.label, titleWidth + nodeTextFit.horizontalPadding, layout.headerFont, layout.headerFontMinimum);
  const labelWidth = textUnits(entity.label) * labelFont * nodeTextFit.widthFactor;
  if (labelWidth > titleWidth) return { problem: true, titleWidth };
  const leftEdge = entity.x + titleInset;
  const rightEdge = leftEdge + titleWidth;
  const labelX = Math.round(Math.min(Math.max(entity.x + entity.width / 2, leftEdge + labelWidth / 2), rightEdge - labelWidth / 2) * 10) / 10;
  return { labelFont, labelY: 19, labelX };
}

function validateEr() {
  const problems = [];
  const routableRelationships = relationships.map((relationship) => (
    relationship.from === relationship.to ? null : relationship));
  const headerDetails = [];
  const domainDetails = [];
  const attributeDetails = [];
  for (const entity of entities.values()) {
    const header = entityHeader(entity);
    if (!header.problem) continue;
    const message = `Entity "${entity.id}" title does not fit the header at a readable size — widen the entity or shorten the title.`;
    problems.push(message);
    headerDetails.push({
      code: 'erd/header-text-capacity', severity: 'error', message,
      subject: { diagramType: 'erd', entityId: entity.id },
      evidence: { label: entity.label, availableWidth: header.titleWidth, headerHeight: metrics.headerH },
      supportedFixes: ['Widen the entity.', 'Shorten the title.'],
    });
  }
  for (const domain of unlabelableDomains) {
    if (domain.reason === 'shared-cell') continue;
    const members = domain.members.map((entity) => entity.id);
    const listed = members.map((id) => `"${id}"`).join(', ');
    const offGrid = domain.offGrid.map((id) => `"${id}"`).join(', ');
    const message = domain.reason === 'no-grid'
      ? `Domain "${domain.tag}" is named but cannot be drawn: ${offGrid} have no grid cells, and a band is measured from them. Give every member row/col cells, or drop the tag.`
      : `Domain "${domain.tag}" is named but cannot be drawn: ${listed} do not fill a solid rectangle of grid cells (a row, a column, or a filled block — not an L or diagonal), and a band around them would enclose cells the domain does not own. Move them into one block, or split the tag.`;
    problems.push(message);
    domainDetails.push({
      code: 'erd/domain-not-drawn', severity: 'error', message,
      subject: { diagramType: 'erd', entityId: members[0], domain: domain.tag },
      evidence: { domain: domain.tag, entities: members, reason: domain.reason, offGrid: domain.offGrid },
      supportedFixes: domain.reason === 'no-grid'
        ? ['Give every domain member row/col cells.', 'Drop the tag to group nothing.']
        : ['Give the domain members one solid rectangle of grid cells (a row, a column, or a filled block — not an L).', 'Split the tag so each domain can be drawn as a band.', 'Drop the tag to group nothing.'],
    });
  }
  for (const { tag, members } of domainGroups) {
    const caption = domainBandCaption(domainBandBox(members));
    if (caption.x >= 4 && caption.y >= 4 && caption.y <= viewBox[1] - 4 && caption.x <= viewBox[0] - 4) continue;
    const listed = members.map((entity) => `"${entity.id}"`).join(', ');
    const message = `Domain "${tag}" is named but cannot be drawn: the canvas does not reach the band caption for ${listed} at (${caption.x}, ${caption.y}). Move the domain clear of the canvas edge, or drop the tag.`;
    problems.push(message);
    domainDetails.push({
      code: 'erd/domain-not-drawn', severity: 'error', message,
      subject: { diagramType: 'erd', entityId: members[0].id, domain: tag },
      evidence: { domain: tag, entities: members.map((entity) => entity.id), reason: 'off-canvas', caption, viewBox },
      supportedFixes: ['Move the domain clear of the canvas edge.', 'Drop the tag to group nothing.'],
    });
  }
  for (const { tag, members } of domainGroups) {
    const memberIds = new Set(members.map((entity) => entity.id));
    const box = domainBandBox(members);
    const intruder = [...entities.values()].find((entity) => !memberIds.has(entity.id)
      && entity.x < box.x + box.width && entity.x + entity.width > box.x
      && entity.y < box.y + box.height && entity.y + entity.height > box.y);
    if (!intruder) continue;
    const listed = members.map((entity) => `"${entity.id}"`).join(', ');
    const message = `Domain "${tag}" is named but cannot be drawn: its band would cover the unrelated table "${intruder.id}". Widen layout.gapX/gapY past the band padding, or split the tag.`;
    problems.push(message);
    domainDetails.push({
      code: 'erd/domain-not-drawn', severity: 'error', message,
      subject: { diagramType: 'erd', entityId: members[0].id, domain: tag },
      evidence: { domain: tag, entities: members.map((entity) => entity.id), reason: 'band-covers-entity', band: box, coveredEntity: intruder.id },
      supportedFixes: ['Widen layout.gapX/gapY past the band padding.', 'Split the tag so each band covers only its own tables.'],
    });
  }
  validateErGridPlacement(er, grid, bands, problems);
  const seenEntityIds = new Set();
  for (const [entityIndex, entity] of asArray(er.entities).entries()) {
    if (seenEntityIds.has(entity.id)) problems.push(`Entity ids must be unique; "${entity.id}" is declared twice.`);
    seenEntityIds.add(entity.id);

    if (!Number.isFinite(entity.width) && entity.width !== undefined) {
      problems.push(`Entity "${entity.id}" width must be a finite number.`);
    }
    const seenColumns = new Set();
    for (const [attributeIndex, attribute] of asArray(entity.attributes).entries()) {
      if (seenColumns.has(attribute.name)) {
        problems.push(`Entity "${entity.id}" declares attribute "${attribute.name}" twice.`);
      }
      seenColumns.add(attribute.name);
      const { name: nameUnits, type: typeUnits } = rowTextWidths(attribute);
      const available = entityWidth(entity) - layout.padX * 2 - keyColumnWidth(entity);
      const needed = nameUnits * layout.rowFont + (typeUnits ? typeUnits * layout.typeFont + 8 : 0);
      if (needed > available) {
        const requiredEntityWidth = Math.ceil(needed + layout.padX * 2 + keyColumnWidth(entity));
        const fix = `For this attribute row's text capacity, set entities[${entityIndex}].width to at least ${requiredEntityWidth}px, preserving the attribute name, type and key roles.`;
        const message = `Entity "${entity.id}" attribute ${attributeIndex} "${attribute.name}" needs ${Math.ceil(needed)}px of text but only ${Math.floor(available)}px is available — ${fix}`;
        problems.push(message);
        attributeDetails.push({
          code: 'erd/attribute-text-capacity', severity: 'error', message,
          subject: { diagramType: 'erd', entityId: entity.id, attributeIndex, attributeName: attribute.name },
          evidence: {
            entityWidth: entityWidth(entity), requiredEntityWidth,
            availableTextWidth: available, requiredTextWidth: needed,
            paddingWidth: layout.padX * 2, keyColumnWidth: keyColumnWidth(entity),
            nameFontSize: layout.rowFont, typeFontSize: layout.typeFont,
          },
          supportedFixes: [fix],
        });
      }
    }
  }

  for (const entity of entities.values()) {
    for (const other of entities.values()) {
      if (entity.id >= other.id) continue;
      if (!rectsOverlap(entity, other, 0)) continue;
      problems.push(`Entity "${entity.id}" overlaps entity "${other.id}".\n${suggestComponentSeparation(entity, other)}`);
    }
  }

  for (const [index, relationship] of relationships.entries()) {
    const id = relationship.id ? ` id "${relationship.id}"` : '';
    if (!entities.has(relationship.from)) {
      problems.push(`Relationship ${index}${id} references unknown source entity "${relationship.from}".`);
      continue;
    }
    if (!entities.has(relationship.to)) {
      problems.push(`Relationship ${index}${id} references unknown target entity "${relationship.to}".`);
      continue;
    }
    if (relationship.from === relationship.to) {
      problems.push(`Relationship ${index}${id} connects entity "${relationship.from}" to itself — draw it between two entities or describe the self-reference in a card.`);
      continue;
    }
    const routed = pathFor(relationship);
    const [start, end] = [routed.points[0], routed.points[routed.points.length - 1]];
    const distance = Math.hypot(end[0] - start[0], end[1] - start[1]);
    if (distance < layout.minRelationshipLength) {
      problems.push(`Relationship ${index}${id} "${relationship.from}" -> "${relationship.to}" is too short (${Math.round(distance)}px; minimum ${layout.minRelationshipLength}px) — place the entities farther apart.`);
    }
  }

  for (const [index, entity] of asArray(er.entities).entries()) {
    for (const [attributeIndex, attribute] of asArray(entity.attributes).entries()) {
      if (typeof attribute.references !== 'string') continue;
      const [targetId, targetColumn] = attribute.references.split('.');
      const target = entities.get(targetId);
      if (!target) {
        problems.push(`Entity "${entity.id}" attribute ${attributeIndex} "${attribute.name}" references unknown entity "${targetId}" in "${attribute.references}".`);
        continue;
      }
      if (!asArray(target.attributes).some((candidate) => candidate.name === targetColumn)) {
        problems.push(`Entity "${entity.id}" attribute ${attributeIndex} "${attribute.name}" references unknown attribute "${attribute.references}" — "${targetId}" has no attribute "${targetColumn}".`);
      }
    }
  }

  const portSpacingDetails = [];
  for (const [entityId, entity] of entities) {
    const sides = new Map();
    for (const relationship of relationships) {
      if (!relationshipAutoRouted(relationship)) continue;
      const { fromSide, toSide } = inferredSides(relationship);
      if (relationship.from === entityId) sides.set(fromSide, (sides.get(fromSide) || 0) + 1);
      if (relationship.to === entityId) sides.set(toSide, (sides.get(toSide) || 0) + 1);
    }
    for (const [side, count] of sides) {
      if (count < 2) continue;
      const extent = side === 'left' || side === 'right' ? entity.height : entity.width;
      const spacing = Math.min(ERD_PORT_SPACING, Math.max(0, extent - 32) / (count - 1));
      if (spacing >= MARKER_HEIGHT) continue;
      const message = `Entity "${entityId}" shares its ${side} side with ${count} relationship ends: their ports would sit ${Math.round(spacing)}px apart, under the ${MARKER_HEIGHT}px a cardinality glyph is tall, so the symbols overlap. Give the table more rows so that side is taller, spread the relationships across sides with room, or reduce the fan-in.`;
      problems.push(message);
      portSpacingDetails.push({
        code: 'layout/marker-capacity',
        severity: 'error',
        message,
        subject: { diagramType: 'erd', path: `/entities/${entityId}` },
        evidence: { entity: entityId, side, relationshipEnds: count, spacingPx: Math.round(spacing), markerHeightPx: MARKER_HEIGHT, sideExtentPx: extent },
        supportedFixes: [
          `add fields to "${entityId}" so its ${side} side is taller`,
          'spread the relationships across the sides that have room',
          'reduce the fan-in by modelling the shared parent instead of pointing every child at this table',
        ],
      });
    }
  }

  problems.push(...cleanEndpointSideProblems({
    relations: routableRelationships,
    endpointIds: new Set(entities.keys()),
    pathFor,
    diagramType: 'erd',
    relationCollection: 'relationships',
    fromSideFor: (relationship) => connectionEndpointSide(relationship, 'source'),
    toSideFor: (relationship) => connectionEndpointSide(relationship, 'target'),
    routeHint: 'keep automatic routing so the renderer can use a side-aware bridge, or set truthful fromSide/toSide',
  }));
  problems.push(...cleanFlowProblems({
    relations: routableRelationships,
    obstacles: entities.values(),
    pathFor,
    diagramType: 'erd',
    relationCollection: 'relationships',
    obstacleKind: 'entity',
    routeHint: 'adjust fromSide/toSide, set route/via, or move the entity',
  }));
  problems.push(...cleanCrossingProblems({
    relations: routableRelationships,
    endpointIds: new Set(entities.keys()),
    pathFor,
    diagramType: 'erd',
    relationCollection: 'relationships',
    profile: er.meta?.quality_profile,
    routeHint: 'move the entities so unrelated relationships use separate corridors — put a junction beside both parents inside one solid domain rectangle',
  }));
  problems.push(...cleanAmbiguousCorridorProblems({
    relations: routableRelationships,
    endpointIds: new Set(entities.keys()),
    pathFor,
    diagramType: 'erd',
    relationCollection: 'relationships',
    profile: er.meta?.quality_profile,
    routeHint: 'give the relationships different fromSide/toSide targets, or move an entity so their corridors differ',
  }));
  problems.push(...cleanRouteRhythmProblems({
    relations: routableRelationships,
    endpointIds: new Set(entities.keys()),
    pathFor,
    diagramType: 'erd',
    relationCollection: 'relationships',
    profile: er.meta?.quality_profile,
    routeHint: 'widen the gap between bands so every turn has room to read',
  }));

  const labelRects = [];
  for (const [index, relationship] of relationships.entries()) {
    if (!relationship.label || !renderableRelationship(relationship)) continue;
    const [lx, ly] = erLabelPoint(relationship);
    labelRects.push({
      relation: relationship,
      relationIndex: index,
      label: relationship.label,
      ...relationshipLabelBox(relationship),
      lx,
      ly,
    });
  }
  for (const rect of labelRects) {
    for (const entity of entities.values()) {
      if (!rectsOverlap(rect, entity, -2)) continue;
      problems.push(`Label "${rect.label}" overlaps entity "${entity.id}" — adjust labelDx/labelDy/labelSegment or set labelAt.\n${suggestLabelObstacleFix(rect, rect.lx, rect.ly, entity, 'entity')}`);
    }
  }
  problems.push(...cleanLabelRouteClearanceProblems({
    relations: routableRelationships,
    labels: labelRects,
    endpointIds: new Set(entities.keys()),
    pathFor,
    diagramType: 'erd',
    relationCollection: 'relationships',
    profile: er.meta?.quality_profile,
  }));

  if (problems.length) {
    throwDiagnosticProblems('Entity-relationship layout validation failed', problems, {
      code: 'layout/constraint',
      subject: { diagramType: 'erd' },
      diagnostics: [...headerDetails, ...domainDetails, ...portSpacingDetails, ...attributeDetails],
    });
  }
}

function buildLayoutReport() {
  return {
    diagram_type: 'erd',
    viewBox,
    layout,
    entities: [...entities.values()].map(entityBox),
    relationships: relationships
      .filter(renderableRelationship)
      .map((relationship) => ({
        ...relationshipPath(relationship, pathFor(relationship), relationship.labelAt || resolvedLabelPoints.get(relationship)),
        fromCardinality: cardinalityOf(relationship, 'from'),
        toCardinality: cardinalityOf(relationship, 'to'),
      })),
  };
}

function renderEntityColumnRows(entity) {
  const keyColumn = keyColumnWidth(entity);
  return entity.attributes.map((attribute, index) => {
    const rowTop = entity.y + metrics.headerH + index * metrics.rowH;
    const baseline = rowTop + metrics.rowH - 5;
    const keyGlyph = renderKeyGlyphs(attribute, entity.x + layout.padX, baseline);
    const nameX = entity.x + layout.padX + keyColumn;
    const typeSpace = attribute.type ? Math.min(96, textUnits(attribute.type) * layout.typeFont * nodeTextFit.widthFactor) : 0;
    const nameFontSize = fittedNodeFontSize(
      attribute.name,
      Math.max(40, entity.x + entity.width - layout.padX - typeSpace - nameX),
      layout.rowFont,
      layout.rowFontMinimum,
    );
    const type = attribute.type
      ? `<text data-detail="context" x="${entity.x + entity.width - layout.padX}" y="${baseline}" class="er-type" font-size="${layout.typeFont}" text-anchor="end">${esc(attribute.type)}</text>`
      : '';
    const zebra = index % 2
      ? `<rect x="${entity.x + 4}" y="${rowTop + 1}" width="${entity.width - 8}" height="${metrics.rowH - 2}" rx="4" class="er-zebra"/>`
      : '';
    const primary = keyRoles(attribute).includes('pk');
    return `          <g data-detail="context" data-er-row="${index}">
            <line x1="${entity.x}" y1="${rowTop}" x2="${entity.x + entity.width}" y2="${rowTop}" class="c-grid er-row-rule" stroke-width="0.5"/>
            ${zebra}
            ${keyGlyph}
            <text data-detail="context" x="${nameX}" y="${baseline}" class="t-primary${primary ? ' er-name-pk' : ''}" font-size="${nameFontSize}">${esc(attribute.name)}</text>
            ${type}
          </g>`.replace(/[ \t]+$/gm, '');
  }).join('\n');
}

function renderEntity(entity) {
  const header = entity.y + metrics.headerH;
  const { labelFont, labelY, labelX } = entityHeader(entity);
  const passport = {
    kind: 'database',
    sublabel: entity.sublabel,
    tag: entity.tag,
    context: i18nText(er.meta.locale, 'node.context.erd'),
  };
  const rows = renderEntityColumnRows(entity);
  const r = 8;
  return `        <g ${focusNodeAttrs(entity.id, entity.label, passport, er.meta.locale)} class="${hueClassOf(entity.tag)}">
          ${focusNodeTitle(entity.label, passport)}
          <rect x="${entity.x}" y="${entity.y}" width="${entity.width}" height="${entity.height}" rx="${r}" class="c-mask"/>
          <rect x="${entity.x}" y="${entity.y}" width="${entity.width}" height="${entity.height}" rx="${r}" class="c-database er-table"${animateAttr(er.meta, 'node', entitySteps.get(entity.id))} stroke-width="1.2"/>
          <path class="er-table-header" d="M ${entity.x + r} ${entity.y} H ${entity.x + entity.width - r} A ${r} ${r} 0 0 1 ${entity.x + entity.width} ${entity.y + r} V ${header} H ${entity.x} V ${entity.y + r} A ${r} ${r} 0 0 1 ${entity.x + r} ${entity.y} Z"/>
          <path class="er-table-cap" d="M ${entity.x + 12} ${entity.y + 1.4} H ${entity.x + entity.width - 12}" stroke-width="2.6" stroke-linecap="round" fill="none"/>
          ${renderSemanticSigil('database', { x: entity.x + 8, y: entity.y + 7, size: 14 })}
          <text data-node-label="" x="${labelX}" y="${entity.y + labelY}" class="t-primary er-title" font-size="${labelFont}" font-weight="700" text-anchor="middle">${esc(entity.label)}</text>
          <line x1="${entity.x}" y1="${header}" x2="${entity.x + entity.width}" y2="${header}" class="c-grid er-header-rule" stroke-width="1"/>
${rows}
        </g>`;
}

function renderRelationshipPath(relationship, index) {
  const [cls] = arrowClassMap[markerStyleOf(relationship)] || arrowClassMap.default;
  const routed = pathFor(relationship);
  const d = bundledRelationshipD(routed, relationshipTrunkRuns(relationship));
  const strokeWidth = relationshipStrokeWidth(relationship);
  return `        <path ${focusEdgeAttrs(relationship.from, relationship.to, relationship.label, index, relationship.id)} data-er-ends="${relationshipEnds(relationship).join(' ')}" data-composition-points="${routePointsValue(routed.points)}" d="${d}" class="${cls}"${animateAttr(er.meta, 'edge', index)} stroke-width="${strokeWidth}" marker-start="url(#${cardinalityMarkerId(relationship, 'from')})" marker-end="url(#${cardinalityMarkerId(relationship, 'to')})"/>`;
}

function renderRelationshipLabel(relationship, index) {
  if (!relationship.label) return '';
  const [lx, ly] = erLabelPoint(relationship);
  const box = relationshipLabelBox(relationship);
  return `        <g data-detail="context" ${focusEdgeAttrs(relationship.from, relationship.to, relationship.label, index, relationship.id)} data-er-ends="${relationshipEnds(relationship).join(' ')}">
          <rect x="${box.x}" y="${box.y}" width="${box.width}" height="${box.height}" rx="3" class="c-mask"/>
          <text x="${lx}" y="${ly}" class="${variantAccent(relationship.variant)}" font-size="${RELATIONSHIP_LABEL_FONT}" text-anchor="middle">${esc(relationship.label)}</text>
        </g>`;
}

function legendSwatch(entry) {
  const x = entry.x + entry.lead;
  const centerY = entry.baseline - 4;
  const hit = `<rect class="er-legend-hit" tabindex="0" role="img" aria-label="${esc(entry.label)}" x="${x - 6}" y="${entry.baseline - 15}" width="${entry.width - entry.lead + 12}" height="22" rx="11"/>`;
  const divider = entry.lead && entry.x > layout.margin
    ? `<line x1="${entry.x - 4}" y1="${centerY - 8}" x2="${entry.x - 4}" y2="${centerY + 8}" class="er-legend-divider" stroke-width="1"/>`
    : '';
  if (KEY_KINDS.has(entry.kind)) {
    return `${hit}<rect x="${x}" y="${entry.baseline - 10}" width="${LEGEND_KEY_SWATCH}" height="13" rx="3" class="er-key-badge" data-er-badge="${entry.kind}"/><text x="${x + LEGEND_KEY_SWATCH / 2}" y="${entry.baseline}" class="${KEY_ACCENT[entry.kind]}" text-anchor="middle" font-size="${layout.keyFont}" font-weight="600">${esc(entry.kind.toUpperCase())}</text>`;
  }
  const edgeX = x + LEGEND_END_SWATCH - 2;
  const glyph = cardinalityGlyphParts({
    cardinality: entry.kind === 'optional' ? null : entry.kind,
    optional: entry.kind === 'optional',
  });
  return `${divider}${hit}<line x1="${x}" y1="${centerY}" x2="${edgeX}" y2="${centerY}" class="er-legend-route" stroke-width="1.5"/><line x1="${edgeX}" y1="${centerY - 7}" x2="${edgeX}" y2="${centerY + 7}" class="er-legend-edge" stroke-width="2"/><g class="er-legend-glyph" transform="translate(${edgeX - MARKER_TOE_X} ${centerY - 8})" style="stroke: var(--text-muted)" stroke-width="1.75" fill="none">${glyph.join('')}</g>`;
}

const KEY_RING = { pk: 'var(--database-stroke)', fk: 'var(--messagebus-stroke)', uk: 'var(--text-muted)' };

const LEGEND_HOVER_RULES = [
  ...Object.entries(KEY_RING).map(([kind, ring]) => `          svg[data-erd-ui="cards"]:has([data-legend-semantic-kind="${kind}"]:is(:hover, :focus-within)) [data-er-row]:not(:has([data-er-badge="${kind}"])) { opacity: .22; }
          svg[data-erd-ui="cards"]:has([data-legend-semantic-kind="${kind}"]:is(:hover, :focus-within)) [data-er-row] [data-er-badge="${kind}"] { stroke: ${ring}; stroke-width: 1.25; }`),
  ...Object.entries({ one: '[id^="er-one"]', many: '[id^="er-many"]', optional: '[id*="-optional"]' }).map(([kind, marker]) => `          svg[data-erd-ui="cards"]:has([data-legend-semantic-kind="${kind}"]:is(:hover, :focus-within)) [data-er-ends]:not([data-er-ends~="${kind}"]) { opacity: .12; }
          svg[data-erd-ui="cards"]:has([data-legend-semantic-kind="${kind}"]:is(:hover, :focus-within)) marker${marker} { stroke: var(--database-stroke) !important; stroke-width: 2.25; }`),
].join('\n');

function renderLegend() {
  const relationshipObstacles = relationshipLegendObstacles(relationships, {
    pointsFor: (relationship) => (renderableRelationship(relationship) ? pathFor(relationship).points : []),
    labelRectFor: (relationship) => (
      relationship.label && renderableRelationship(relationship)
        ? relationshipLabelBox(relationship)
        : null
    ),
  });
  return renderResolvedLegend({
    entries: erLegendEntries,
    locale: er.meta.locale,
    layout: legendLayout(viewBox[0], viewBox[1], { obstacles: relationshipObstacles }),
    renderSwatch: legendSwatch,
    labelClass: 't-primary',
    labelWeight: 600,
  });
}

function renderSvg() {
  const readerFit = er.meta?.viewBox ? '' : ' data-reader-fit="intrinsic-height"';
  const readerMinimumText = er.meta?.viewBox ? '' : ' data-reader-min-text="7.5"';
  return `      <svg viewBox="0 0 ${viewBox[0]} ${viewBox[1]}" ${svgRootAttrs(er.meta)} data-erd-ui="cards"${readerFit}${readerMinimumText}>
${svgAccessibleText(er.meta, 'erd')}
${renderDefinitions(renderCardinalityDefs())}
        <style>
${DOMAIN_HUES.map((hue) => `          svg[data-erd-ui="cards"] .er-hue-${hue} { --er-hue: var(--${hue}-stroke); --er-wash: var(--${hue}-fill); }`).join('\n')}
          svg[data-erd-ui="cards"] .er-band { fill: color-mix(in srgb, var(--er-hue) 4%, transparent); stroke: color-mix(in srgb, var(--er-hue) 20%, transparent); stroke-dasharray: none; }
          svg[data-erd-ui="cards"] .er-band-pill { fill: var(--er-wash); stroke: color-mix(in srgb, var(--er-hue) 30%, transparent); stroke-width: .8; }
          svg[data-erd-ui="cards"] .er-band-label { fill: var(--er-hue); letter-spacing: .08em; text-transform: uppercase; }
          svg[data-erd-ui="cards"] .er-table { fill: var(--mask); stroke: color-mix(in srgb, var(--er-hue) 34%, var(--lane-stroke)); }
          svg[data-erd-ui="cards"] .er-table-header { fill: var(--er-wash); stroke: none; }
          svg[data-erd-ui="cards"] .er-table-cap { stroke: var(--er-hue); pointer-events: none; }
          svg[data-erd-ui="cards"] .er-header-rule { stroke: color-mix(in srgb, var(--er-hue) 30%, var(--lane-stroke)); }
          svg[data-erd-ui="cards"] [class*="er-hue-"] .semantic-sigil { color: var(--er-hue); }
          svg[data-erd-ui="cards"] .er-row-rule { stroke-opacity: 0; }
          svg[data-erd-ui="cards"] .er-zebra { fill: color-mix(in srgb, var(--er-hue) 6%, transparent); }
          svg[data-erd-ui="cards"] .er-name-pk { font-weight: 700; }
          svg[data-erd-ui="cards"] .er-type { fill: var(--text-muted); opacity: .86; }
          svg[data-erd-ui="cards"] .er-key-badge { fill: var(--database-fill); stroke: none; }
          svg[data-erd-ui="cards"] .er-key-badge[data-er-badge="fk"] { fill: var(--messagebus-fill); }
          svg[data-erd-ui="cards"] .er-key-badge[data-er-badge="uk"] { fill: none; stroke: var(--lane-stroke); }
          svg[data-erd-ui="cards"] .er-key-badge + text { text-anchor: middle; }
          svg[data-erd-ui="cards"] [data-legend] text.t-primary { fill: var(--text); }
          svg[data-erd-ui="cards"] [data-legend] > text.t-primary { fill: var(--text-muted); font-size: 10px; letter-spacing: .08em; text-transform: uppercase; }
          svg[data-erd-ui="cards"] .er-legend-hit { fill: transparent; transition: fill .15s; }
          svg[data-erd-ui="cards"] .er-legend-hit:focus { outline: none; }
          svg[data-erd-ui="cards"] .er-legend-hit:focus-visible { stroke: var(--database-stroke); stroke-width: 1.5; }
          svg[data-erd-ui="cards"] [data-legend-semantic-kind]:is(:hover, :focus-within) .er-legend-hit { fill: var(--database-fill); }
          svg[data-erd-ui="cards"] [data-legend-semantic-kind]:is(:hover, :focus-within) .er-legend-glyph { stroke: var(--database-stroke) !important; }
          svg[data-erd-ui="cards"] .er-legend-route { stroke: var(--text-muted); stroke-opacity: .55; }
          svg[data-erd-ui="cards"] .er-legend-edge { stroke: var(--lane-stroke); stroke-linecap: round; }
          svg[data-erd-ui="cards"] .er-legend-divider { stroke: var(--lane-stroke); }
          svg[data-erd-ui="cards"] [data-er-row], svg[data-erd-ui="cards"] [data-er-ends] { transition: opacity .15s; }
${LEGEND_HOVER_RULES}
          @media (prefers-reduced-motion: reduce) { svg[data-erd-ui="cards"] * { transition: none !important; } }
        </style>

        <!-- Background Grid -->
        <rect width="100%" height="100%" fill="url(#grid)" />

        <!-- Domain bands (behind the routes so a channel is never washed out) -->
${renderDomainBands()}

        <!-- Bundled relationship trunks (under the branches: a bus runs close
             to the shared side, so a cardinality glyph that reaches further out
             has to stay readable over it, and the ring's mask has to be able to
             punch through) -->
${bundledTrunkPaths()}

        <!-- Relationship paths (before entities for correct z-order) -->
${relationships.map((relationship, index) => (renderableRelationship(relationship) ? renderRelationshipPath(relationship, index) : '')).filter(Boolean).join('\n')}

        <!-- Entities -->
${[...entities.values()].map(renderEntity).join('\n\n')}

        <!-- Relationship labels -->
${relationships.map((relationship, index) => (renderableRelationship(relationship) ? renderRelationshipLabel(relationship, index) : '')).filter(Boolean).join('\n')}

        <!-- Legend -->
${renderLegend()}
      </svg>`;
}

validateEr();
if (layoutJsonMode) {
  console.log(JSON.stringify(buildLayoutReport(), null, 2));
  process.exit(0);
}
writeDiagram({
  outPath,
  template,
  diagramType: 'erd',
  meta: er.meta,
  svg: renderSvg(),
  cards: er.cards,
  sourceEvidence,
});
