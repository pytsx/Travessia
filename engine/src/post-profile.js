// Data-only color grade. All bounds limit display-only changes and leave the
// established neutral pipeline intact when no profile is selected.
const ranges = Object.freeze({
  shadowLift: [0, .35], shadowSaturation: [.65, 1.2], saturation: [.8, 1.15],
  nearBloom: [.065, .16], farBloom: [.045, .18], vignette: [0, .15],
  distanceGrade: [0, .24], distanceStart: [5, 50], distanceEnd: [20, 160],
})
export function validatePostProfile(profile) {
  if (profile == null) return null
  if (Object.getPrototypeOf(profile) !== Object.prototype ||
      Object.keys(profile).length !== Object.keys(ranges).length ||
      Object.entries(ranges).some(([key, [min, max]]) =>
        !Object.hasOwn(profile, key) || !Number.isFinite(profile[key]) || profile[key] < min || profile[key] > max) ||
      profile.distanceEnd <= profile.distanceStart + 5) throw new TypeError('Invalid post profile')
  return Object.freeze({...profile})
}
