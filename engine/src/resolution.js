// Ignore pauses, background tabs and single shader compilation stalls.
export function resolution() {
  let last,
    frames = 0,
    total = 0,
    scale = 1,
    fast = 0
  return (now) => {
    const dt = now - last
    last = now
    if (!(dt > 0 && dt < 200)) {
      frames = total = fast = 0
      return scale
    }
    total += dt
    if (++frames === 60) {
      const mean = total / frames
      fast = mean < 18 ? fast + 1 : 0
      if (mean > 25) scale = Math.max(0.75, scale - 0.0625)
      else if (fast >= 2) {
        scale = Math.min(1, scale + 0.0625)
        fast = 0
      }
      frames = total = 0
    }
    return scale
  }
}
