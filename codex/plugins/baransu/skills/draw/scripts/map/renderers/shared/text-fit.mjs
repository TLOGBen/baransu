import { textUnits, SEMANTIC_SIGIL_INSET, SEMANTIC_SIGIL_SIZE, SEMANTIC_SIGIL_FOOTPRINT, SOURCE_BADGE_FOOTPRINT } from './utils.mjs';

export const nodeTextFit = {
  widthFactor: 0.6,
  horizontalPadding: 8,
};

export function fittedNodeFontSize(text, width, preferred, minimum) {
  const units = Math.max(1, textUnits(text));
  const available = Math.max(1, width - nodeTextFit.horizontalPadding);
  const fitted = Math.min(preferred, available / (units * nodeTextFit.widthFactor));
  return Math.max(minimum, Math.floor(fitted * 10) / 10);
}

export function minimumNodeTextWidth(text, minimum) {
  return textUnits(text) * minimum * nodeTextFit.widthFactor;
}

export function availableNodeTextWidth(width) {
  return width - nodeTextFit.horizontalPadding;
}

export function nodeLabelLayout({ width, height, rows, side = 'left', brand = false, source = false, step = '' }) {
  const result = { x: width / 2, ys: rows.map(row => row.y), sigilY: SEMANTIC_SIGIL_INSET, sigilSize: SEMANTIC_SIGIL_SIZE };
  const labelWidth = minimumNodeTextWidth(rows[0].text, rows[0].font);
  const stepEnd = step ? (side === 'left' ? 23 : 10) + minimumNodeTextWidth(step, 8) + 3 : 0;
  const left = Math.max(side === 'left' ? SEMANTIC_SIGIL_FOOTPRINT + 2 : 4, stepEnd);
  const right = width - (brand ? 26 : side === 'right' ? SEMANTIC_SIGIL_FOOTPRINT + 2 : 4)
    - (source ? SOURCE_BADGE_FOOTPRINT : 0);
  if (result.x - labelWidth / 2 >= left && result.x + labelWidth / 2 <= right) return result;
  if (labelWidth <= right - left) {
    result.x = Math.min(Math.floor((right - labelWidth / 2) * 10) / 10,
      Math.max(result.x, Math.ceil((left + labelWidth / 2) * 10) / 10));
    return result;
  }
  let bottom = Math.max(brand ? 22 : SEMANTIC_SIGIL_FOOTPRINT, source ? 19 : 0);
  const ys = rows.map(row => {
    const y = Math.max(row.y, Math.ceil((bottom + 2 + row.font * 1.2) * 10) / 10);
    bottom = y + row.font * 0.3;
    return y;
  });
  if (bottom <= height - 2) {
    result.ys = ys;
    return result;
  }
  if (source) {
    let compactBottom = Math.max(brand ? 22 : SEMANTIC_SIGIL_FOOTPRINT, 19) + 1;
    const compactYs = rows.map(row => {
      const y = Math.ceil((compactBottom + 1 + row.font) * 10) / 10;
      compactBottom = y + row.font * 0.3;
      return y;
    });
    if (compactBottom <= height - 0.5) {
      result.ys = compactYs;
      return result;
    }
  }
  result.sigilY = 1;
  result.sigilSize = Math.max(1, Math.min(SEMANTIC_SIGIL_SIZE,
    Math.floor(rows[0].y - rows[0].font * 1.2 - 3)));
  return result;
}
