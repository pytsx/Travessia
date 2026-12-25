// Ignore isolated stalls. Require sustained pressure, then allow the targets
// and temporal history to settle before another change.
export function resolution() {
  let last,
    slow = 0,
    fast = 0,
    cooldown = 0,
    scale = 1
  return (now) => {
    const dt = now - last
    last = now
    if (!(dt > 0 && dt < 200)) {
      slow = fast = cooldown = 0
      return scale
    }
    if (cooldown > 0) {
      cooldown--
      return scale
    }
    slow = dt > 20 ? slow + 1 : 0
    fast = dt < 18 ? fast + 1 : 0
    if (slow >= 5 && scale > 0.75) {
      scale = Math.max(0.75, scale - (dt >= 33 ? 0.125 : 0.0625))
      cooldown = 12
      slow = fast = 0
    } else if (fast >= 90 && scale < 1) {
      scale = Math.min(1, scale + 0.0625)
      cooldown = 12
      slow = fast = 0
    }
    return scale
  }
}
