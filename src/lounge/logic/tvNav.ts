// Remote-control movement for the TV layout. Pure, so it can be tested.
export type Dir = 'up' | 'down' | 'left' | 'right';
export interface Row { id: string; length: number }
export interface Nav {
  zone: 'menu' | 'rows';
  menu: number;
  row: string;                    // active row's id: rows can load in above it
  cols: Record<string, number>;   // each row remembers its place
}

export const start = (row = ''): Nav => ({ zone: 'rows', menu: 0, row, cols: {} });

const clamp = (n: number, max: number) => Math.max(0, Math.min(max, n));

// The active row, falling back to the first when it has gone (or none is set).
export function activeRow(nav: Nav, rows: Row[]): number {
  const i = rows.findIndex(r => r.id === nav.row);
  return i < 0 ? 0 : i;
}
export function activeCol(nav: Nav, row?: Row): number {
  return row ? clamp(nav.cols[row.id] || 0, Math.max(0, row.length - 1)) : 0;
}

export function moveNav(nav: Nav, dir: Dir, rows: Row[], menuLength: number): Nav {
  if (nav.zone === 'menu') {
    if (dir === 'right') return { ...nav, zone: 'rows' };
    if (dir === 'left') return nav;
    return { ...nav, menu: clamp(nav.menu + (dir === 'down' ? 1 : -1), menuLength - 1) };
  }
  if (!rows.length) return dir === 'left' ? { ...nav, zone: 'menu' } : nav;
  const r = activeRow(nav, rows);
  const row = rows[r];
  const col = activeCol(nav, row);
  if (dir === 'left') return col === 0 ? { ...nav, row: row.id, zone: 'menu' } : { ...nav, row: row.id, cols: { ...nav.cols, [row.id]: col - 1 } };
  if (dir === 'right') return { ...nav, row: row.id, cols: { ...nav.cols, [row.id]: clamp(col + 1, row.length - 1) } };
  return { ...nav, row: rows[clamp(r + (dir === 'down' ? 1 : -1), rows.length - 1)].id };
}

// Grids are rows that share a column, so moving down stays in line.
export function moveGrid(nav: Nav, dir: Dir, rows: Row[], menuLength: number): Nav {
  const from = rows[activeRow(nav, rows)];
  const next = moveNav(nav, dir, rows, menuLength);
  if (nav.zone !== 'rows' || next.row === nav.row || !from || (dir !== 'up' && dir !== 'down')) return next;
  return { ...next, cols: { ...next.cols, [next.row]: activeCol(nav, from) } };
}

// How far to shift a strip so the focused card keeps its place on screen.
export function stripShift(col: number, length: number, visible: number): number {
  return Math.max(0, Math.min(col, Math.max(0, length - visible)));
}
