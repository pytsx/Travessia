// All points are in boat space, shared by the seat geometry and the rig.
export function handhold(seat, side, out) {
  return out.set(
    ((seat % 3) - 1) * 0.55 + (side === 'l' ? 0.222 : -0.222),
    0.973,
    1.01 + Math.floor(seat / 3) * 0.67,
  )
}
