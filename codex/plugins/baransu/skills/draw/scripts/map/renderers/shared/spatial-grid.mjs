const DEFAULT_MAX_CELLS = 4096;

export function createSpatialGrid(cellSize, { maxCells = DEFAULT_MAX_CELLS } = {}) {
  const buckets = new Map();
  const items = [];
  const overflow = [];
  const keyOf = (x, y) => x + ':' + y;
  const rangeOf = (box) => ({
    x0: Math.floor(box.minX / cellSize), x1: Math.floor(box.maxX / cellSize),
    y0: Math.floor(box.minY / cellSize), y1: Math.floor(box.maxY / cellSize),
  });
  const walkable = (range) => Number.isSafeInteger(range.x0) && Number.isSafeInteger(range.x1)
    && Number.isSafeInteger(range.y0) && Number.isSafeInteger(range.y1)
    && (range.x1 - range.x0 + 1) * (range.y1 - range.y0 + 1) <= maxCells;

  return {
    insert(box, item) {
      items.push(item);
      const range = rangeOf(box);
      if (!walkable(range)) {
        overflow.push(item);
        return;
      }
      for (let x = range.x0; x <= range.x1; x += 1) {
        for (let y = range.y0; y <= range.y1; y += 1) {
          const key = keyOf(x, y);
          let bucket = buckets.get(key);
          if (!bucket) { bucket = []; buckets.set(key, bucket); }
          bucket.push(item);
        }
      }
    },
    query(box) {
      const range = rangeOf(box);
      if (!walkable(range)) return items.slice();
      const seen = new Set();
      const found = [];
      for (let x = range.x0; x <= range.x1; x += 1) {
        for (let y = range.y0; y <= range.y1; y += 1) {
          const bucket = buckets.get(keyOf(x, y));
          if (!bucket) continue;
          for (const item of bucket) {
            if (seen.has(item)) continue;
            seen.add(item);
            found.push(item);
          }
        }
      }
      for (const item of overflow) {
        if (seen.has(item)) continue;
        seen.add(item);
        found.push(item);
      }
      return found;
    },
  };
}
