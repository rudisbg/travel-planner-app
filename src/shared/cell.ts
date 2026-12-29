import type { Point } from './spots'

// How a cell is split into four, in each of the four ways the curve through them can be turned.
const ORDER = [[0, 1, 3, 2], [0, 2, 3, 1], [3, 2, 0, 1], [3, 1, 0, 2]]
const TURN = [1, 0, 0, 3]
const onFace = (n: number): number => {
  const s = (n + 0.5) / 2 ** 30
  return s >= 0.5 ? (4 * s * s - 1) / 3 : (1 - 4 * (1 - s) ** 2) / 3
}

/**
 * Where a place is, from the number Google gives it ("0x47872640a51fd051:0x1f66..."). The first half is a cell of the S2 grid
 * (s2geometry.io), mostly within some tens of metres of the pin. Null when it holds no cell.
 */
export function pointOfId(id: string): Point | null {
  const hex = id.match(/^0x([0-9a-f]{12,16}):0x[0-9a-f]+$/i)?.[1]
  if (!hex) return null
  const cell = BigInt('0x' + hex)
  const face = Number(cell >> 61n)
  if (face > 5) return null
  let turn = face & 1, i = 0, j = 0
  for (let k = 29n; k >= 0n; k--) {
    const step = Number((cell >> (2n * k + 1n)) & 3n)
    const ij = ORDER[turn]![step]!
    i = i * 2 + (ij >> 1)
    j = j * 2 + (ij & 1)
    turn ^= TURN[step]!
  }
  const u = onFace(i), v = onFace(j)
  const [x, y, z] = ([[1, u, v], [-u, 1, v], [-u, -v, 1], [-1, -v, -u], [v, -1, -u], [v, u, -1]] as const)[face]!
  const degrees = (n: number): number => Math.round((n * 180 / Math.PI) * 1e5) / 1e5
  return { lat: degrees(Math.atan2(z, Math.hypot(x, y))), lon: degrees(Math.atan2(y, x)) }
}
