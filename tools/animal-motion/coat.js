import { Color, Vector3 } from 'three'
import { foxSkin } from '../creatures/skin.js'

// Refit the original procedural sections in bind space, before the first
// pose. No motion logic or external model. Preserve skin indices and pads.
export function coat(rig, recipe, animal) {
  const skin = foxSkin(rig, recipe)
  if (animal === 'fox') return skin
  const { geometry } = skin.mesh
  const { position, color, skinIndex } = geometry.attributes
  const pivot = rig.skeleton.boneInverses.map((m) => new Vector3().setFromMatrixPosition(m.clone().invert()))
  const p = new Vector3(),
    c = new Color()
  const pads = new Set(skin.pads.map(({ slot }) => recipe.legs[slot][3]))
  for (let i = 0; i < position.count; i++) {
    const j = skinIndex.getX(i),
      id = rig.skeleton.bones[j].name
    const base = pivot[j]
    p.fromBufferAttribute(position, i).sub(base)
    const pale = color.getY(i) > 0.44
    const dark = color.getX(i) < 0.12
    let tone = pale ? 0xffedcc : dark ? 0x241f22 : 0x34313a
    if (id === recipe.body) {
      p.x *= 1.36
      p.y *= 1.17
      p.z *= 1.14
      if (p.z > 0.3 && p.y < -0.02) tone = 0xffedcc
    } else if (id === recipe.neck) {
      p.x *= 1.28
      p.y *= 1.08
      if (p.y < 0.015) tone = 0xffedcc
    } else if (id === recipe.head) {
      p.x *= 1.16
      // Drooped ears, broad short muzzle, a narrow blaze between the eyes.
      if (p.y > 0.12 && p.z < 0.035) {
        const t = p.y - 0.12
        p.y -= t * 1.67
        p.x += Math.sign(p.x) * t * 0.38
        tone = 0x312425
      } else if (p.z > 0.11) {
        p.z = 0.11 + (p.z - 0.11) * 0.79
      }
      if (p.z > 0.055 && Math.abs(p.x) < 0.047 && !dark) tone = 0xffedcc
      if (p.y > 0.062 && p.z > 0.05 && Math.abs(p.x) > 0.081 && pale) tone = 0xc0743a
      if (p.y > 0.016 && p.z > 0.121) continue
    } else if (recipe.tail.includes(id)) {
      p.x *= 0.6
      p.z *= 0.69
      p.y *= 0.78
    } else if (pads.has(id)) {
      p.x *= 1.16
      p.z *= 1.12
      tone = 0xffedcc
    } else {
      p.x *= 1.22
      if (/Elbow|Stifle|Hock|Carpus/.test(id)) tone = 0xa95b2c
    }
    p.add(base)
    position.setXYZ(i, p.x, p.y, p.z)
    c.setHex(tone)
    color.setXYZ(i, c.r, c.g, c.b)
  }
  geometry.computeVertexNormals()
  return skin
}
