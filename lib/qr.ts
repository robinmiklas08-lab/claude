/**
 * Deterministic demo matrix for the "verification" screen.
 * This is a decorative QR-style grid, NOT a scannable QR code. Replace with a
 * real QR encoder (e.g. the `qrcode` package) when verification goes live.
 */
export function demoMatrix(seed: string, size = 21): boolean[][] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const rand = () => {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    return (h >>> 0) / 4294967295;
  };
  const grid: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
  const finder = (r0: number, c0: number) => {
    for (let r = 0; r < 7; r++)
      for (let c = 0; c < 7; c++) {
        const edge = r === 0 || r === 6 || c === 0 || c === 6;
        const core = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        grid[r0 + r][c0 + c] = edge || core;
      }
  };
  for (let r = 0; r < size; r++)
    for (let c = 0; c < size; c++) grid[r][c] = rand() > 0.52;
  finder(0, 0);
  finder(0, size - 7);
  finder(size - 7, 0);
  return grid;
}
