// Shared by the distant structures and the folds beside the car. Keep the
// original recursive voids: remove each central cross before subdividing.
export function createMengerCells(depth) {
  const cells = [];
  function split(x, y, z, size, remaining) {
    if (!remaining) {cells.push([x, y, z, size]); return;}
    const child = size / 3;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
      if ((a === 0) + (b === 0) + (c === 0) > 1) continue;
      split(x + a * child, y + b * child, z + c * child, child, remaining - 1);
    }
  }
  split(0, 0, 0, 1, depth); return cells;
}
