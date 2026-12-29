// Periodic coordinates throughout. The two nearest jittered sites give
// irregular fracture boundaries, interrupted by the local rock matrix.
import { clamp, fract, hash, mix, noise, ramp, tau } from './pbr-fields.js'
import {barkMacroFields,sampleBarkPlateFields} from './bark-morphology.js'

function cleft(u, v, cols, rows, s) {
  const x = u * cols,
    y = v * rows,
    X = Math.floor(x),
    Y = Math.floor(y)
  let first = Infinity,
    second = Infinity
  for (let j = Y - 1; j <= Y + 1; j++)
    for (let i = X - 1; i <= X + 1; i++) {
      const a = (i + cols) % cols,
        b = (j + rows) % rows
      const dx = x - i - 0.19 - 0.62 * hash(a, b, s)
      const dy = y - j - 0.19 - 0.62 * hash(a, b, s + 91)
      const dist = dx * dx + dy * dy
      if (dist < first) {
        second = first
        first = dist
      } else if (dist < second) second = dist
    }
  return Math.sqrt(second) - Math.sqrt(first)
}

function structure(id, u, v, s, d, large, mid, grain, grit, out) {
  let cavity = 0,
    tone = 0,
    height = 0,
    polish = 0,
    mortar = 0
  const layer = d.meso
  if (id === 'stone') {
    const x = u + 0.086 * large + 0.028 * mid + 0.009 * grain + 0.003 * grit
    const y =
      v + 0.17 * (noise(u, v, 4, 4, s + 32) - 0.5) * d.macro + 0.041 * mid + 0.011 * grain + 0.004 * grit
    const strata = noise(x, y, 6, 28, s + 16) - 0.5
    const seam = cleft(x, y, 4, 8, s + 19)
    const broken = ramp(0.16, 0.52, noise(u, v, 9, 11, s + 18) + 0.34 * mid)
    const split = (1 - ramp(0.006, 0.075, seam)) * broken
    const edge = (1 - ramp(0.015, 0.18, seam)) * broken
    const mineral = ramp(0.7, 0.97, noise(x, y, 10, 52, s + 61) + 0.32 * grain + 0.27 * grit)
    const bands = noise(x, y, 8, 74, s + 88) - 0.5
    const natural = 0.29 * strata + 0.18 * bands + 0.43 * mineral - 0.75 * split - 0.12 * edge
    tone = natural
    height = 0.29 * strata + 0.075 * bands + 0.09 * mineral - 0.33 * split - 0.17 * edge
    cavity = 0.84 * split + 0.21 * edge
    polish = 0.13 * mineral
    if (d.cut) {
      const row = Math.floor(v * 8),
        fx = u * 4 + (row % 2) * 0.5
      const block = hash(Math.floor(fx) % 4, row, s + 12) - 0.5
      const gap = Math.min((0.5 - Math.abs(fract(fx) - 0.5)) * 2, 0.5 - Math.abs(fract(v * 8) - 0.5))
      const lip =
        gap + 0.026 * grain + 0.012 * grit - 0.13 * d.chips * ramp(0.04, 0.32, mid + 0.4 * grain)
      mortar = d.cut * (1 - ramp(0.013, 0.045, lip))
      const bevel = d.cut * (1 - ramp(0, 0.106, lip))
      tone = mix(natural, 0.34 * block + 0.27 * natural, d.cut) - 0.39 * mortar - 0.1 * bevel
      height = mix(height, 0.14 * block + 0.27 * height, d.cut) - 0.29 * bevel - 0.16 * mortar
      cavity = mix(cavity, 0.24 * cavity, d.cut) + bevel
    }
  } else if (id === 'wood') {
    const knot = Math.pow(noise(u, v, 6, 10, s + 31), 12)
    const t = v + 0.075 * large + 0.015 * mid + 0.048 * knot
    const ring = fract(32 * t + 1.12 * noise(u, t, 3, 14, s + 54) + 0.16 * grain)
    const late = Math.exp(-42 * (ring - 0.65) ** 2)
    const fibre = noise(u, t, 7, 185, s + 87) - 0.5
    const checks = ramp(0.73, 0.97, noise(u, t, 12, 103, s + 17) + 0.09 * grain) * ramp(-0.15, 0.15, mid)
    tone = 0.075 - 0.17 * late + 0.57 * fibre - 0.34 * knot - 0.35 * checks
    height = 0.05 * late + 0.045 * fibre - 0.23 * checks - 0.07 * knot
    cavity = checks + 0.36 * knot
    polish = 0.09 * late
    if (d.bark > 0) {
      // Growth follows V (along a trunk/branch). Anisotropic, periodically
      // warped cells have long interrupted fissures, smaller weather checks,
      // and finer fibers. No uniform brick grid or baked directional lights.
      // The surface is optical; geometric flakes have their own explicit
      // thickness and collider descriptors and can reuse these same UVs.
      sampleBarkPlateFields(u,v,s,d,large,mid,grain,out)
      const crack=out[2],rim=out[3],x=out[5],y=out[6]
      // Rough bark has a bundle of parallel fibers, split/peeling edges,
      // short transverse checks and interrupted longitudinal fractures.
      const fiber = .62*noise(x,y,63,9,s+214)+.38*noise(x,y,109,17,s+221)-0.5
      const broad = noise(x,y,27,5,s+215)-0.5
      const check = (1-ramp(0.010,0.049,cleft(x,y,35,23,s+216)))
        * ramp(0.48,0.76,noise(x,y,19,11,s+217)+0.12*grain)
      const furrow = ramp(0.61,0.89,noise(x,y,81,7,s+218)+0.19*grain)
      const weathering = ramp(0.25,0.83,noise(u,v,8,6,s+219)+0.16*mid)
      const barkTone = 0.32*broad + 0.54*fiber - 0.67*crack - 0.18*rim
        - 0.30*check - 0.31*furrow + 0.11*weathering
      const barkHeight = 0.21*broad + 0.17*fiber - 0.23*crack - 0.12*rim
        - 0.10*check - 0.09*furrow
      const barkVoids = clamp(0.75*crack + 0.28*rim + 0.28*check + 0.15*furrow)
      tone = mix(tone,barkTone,d.bark)
      height = mix(height,barkHeight,d.bark)
      cavity = mix(cavity,barkVoids,d.bark)
      polish = mix(polish,0.016*weathering*(1-barkVoids),d.bark)
    }
  } else if (id === 'metal' || id === 'aged') {
    const scratch = noise(u, v, 4, 173, s + 88) - 0.5
    cavity = ramp(0.18, 0.42, grain - 0.29 * mid + 0.18 * grit)
    tone = 0.28 * scratch - 0.3 * cavity
    height = 0.036 * scratch - 0.14 * cavity
    polish = 0.05 * scratch
  } else if (id === 'brick' || id === 'ceramic') {
    const fired = id === 'brick',
      cols = fired ? 6 : 8,
      rows = fired ? 14 : 8
    const row = Math.floor(v * rows),
      x = u * cols + (fired && row % 2 ? 0.5 : 0)
    const block = hash(Math.floor(x) % cols, row, s + 112)
    const edge = Math.min(
      ((0.5 - Math.abs(fract(x) - 0.5)) * rows) / cols,
      0.5 - Math.abs(fract(v * rows) - 0.5),
    )
    const lip = edge + 0.02 * grain - d.chips * 0.13 * ramp(0.06, 0.3, mid + 0.4 * grain)
    mortar = 1 - ramp(0.012, 0.053, lip)
    cavity = 1 - ramp(0.023, 0.103, lip)
    tone = 0.37 * (block - 0.5) + 0.14 * mid - 0.19 * cavity
    height = 0.08 * block - 0.28 * cavity - 0.09 * mortar
    polish = (1 - cavity) * 0.04
  } else if (id === 'fabric') {
    const x = u * tau * 25,
      y = v * tau * 25
    const cross = 0.5 + 0.5 * Math.cos(x) * Math.cos(y)
    const thread = mix(Math.cos(2 * x), Math.cos(2 * y), cross)
    tone = 0.25 * thread + 0.17 * grain
    height = 0.14 * thread
    cavity = 0.16 * (1 - thread)
  } else if (id === 'soil' || id === 'concrete') {
    cavity = ramp(0.22, 0.42, grain + 0.36 * grit)
    tone = -0.31 * cavity
    height = -0.18 * cavity
  }
  out[0] = tone * layer
  out[1] = height * layer
  out[2] = clamp(cavity * layer)
  out[3] = polish * layer
  out[4] = clamp(mortar * layer)
  out[5] = out[4] * (id === 'stone' ? 0.18 : 0.83)
}

// Periodic jittered sites with variable size, aspect and mineral colour.
// A single footprint and rounded height drive colour, normal and roughness.
// No image input, per-frame work, or authored silhouettes.
function gravelField(u,v,seed,amount,out){
  const cells=24,x=u*cells,y=v*cells,X=Math.floor(x),Y=Math.floor(y)
  let cover=0,cap=0,tone=0,rough=0
  const patch=.58+.42*noise(u,v,5,5,seed+701)
  for(let j=Y-1;j<=Y+1;j++)for(let i=X-1;i<=X+1;i++){
    const a=((i%cells)+cells)%cells,b=((j%cells)+cells)%cells
    if(hash(a,b,seed+702)>amount*patch)continue
    const rx=x-i-.16-.68*hash(a,b,seed+703),ry=y-j-.16-.68*hash(a,b,seed+704)
    const radius=.16+.30*hash(a,b,seed+705)
    const angle=tau*hash(a,b,seed+706),c=Math.cos(angle),s=Math.sin(angle)
    const px=(rx*c+ry*s)/radius,py=(-rx*s+ry*c)/(radius*(.54+.46*hash(a,b,seed+707)))
    const radial=Math.hypot(px,py),theta=Math.atan2(py,px)
    const shape=radial*(1+.10*Math.sin(3*theta+angle)+.055*Math.sin(5*theta-angle))
    const footprint=1-ramp(.78,1.04,shape)
    if(footprint<=0)continue
    const dome=footprint*Math.sqrt(Math.max(0,1-Math.min(1,shape)**2))
    const height=dome*(.32+.25*hash(a,b,seed+708))
    if(footprint>cover){
      cover=footprint;cap=height
      tone=.18+.64*hash(a,b,seed+709)+.07*(1-shape)
      rough=.55+.27*hash(a,b,seed+710)+.10*(1-dome)
    }
  }
  out[0]=cover;out[1]=cap;out[2]=clamp(tone);out[3]=clamp(rough)
}

// Analytic periodic ornaments, not image-derived artwork. The common line
// coverage contributes to mineral color, a shallow scored edge, and roughness.
// All paths remain inside the tile; corner medallions wrap continuously.
function inlayCoverage(u,v,p){
  const x=u-.5,y=v-.5,r=Math.hypot(x,y),theta=Math.atan2(y,x)
  let distance=Math.min(Math.abs(r-.365),Math.abs(r-.397))
  if(p.pattern==='orbit'){
    distance=Math.min(distance,Math.abs(r-.058))
    for(let i=0;i<3;i++){
      const a=i*Math.PI/3,c=Math.cos(a),s=Math.sin(a)
      const ex=(x*c+y*s)/.325,ey=(-x*s+y*c)/.16
      distance=Math.min(distance,Math.abs(Math.hypot(ex,ey)-1)*.16)
    }
    // Eight small terminal cabochons, balanced around the outer orbit.
    const radial=Math.hypot(r-.335,.335*Math.sin(theta*4))-.018
    distance=Math.min(distance,Math.max(0,radial))
  }else{
    // Doubled petal contour and central rosette, not a copied image motif.
    const petal=.205+.122*Math.cos(theta*8)
    distance=Math.min(distance,Math.abs(r-petal),Math.abs(r-petal-.026),Math.abs(r-.07))
    const bead=Math.hypot(r-.345,.345*Math.sin(theta*4))-.012
    distance=Math.min(distance,Math.max(0,bead))
  }
  const corner=Math.hypot(Math.min(u,1-u),Math.min(v,1-v))
  distance=Math.min(distance,Math.abs(corner-.075))
  return p.strength*(1-ramp(p.width*.45,p.width*1.18,distance))
}

const oxide = [139, 64, 29],
  sediment = [201, 181, 141],
  dust = [48, 37, 26],
  joint = [170, 162, 147]
export function detailPixel(r, u, v, a, b, dark, light, color, orm, heights, i) {
  const d = r.detail,
    s = r.seed,
    k = i * 4
  barkMacroFields(u,v,s,d,a)
  const [large,mid,grain]=a
  const grit =
    (0.62 * noise(u, v, 213, 229, s + 6) + 0.38 * noise(u, v, 411, 389, s + 7) - 0.5) * d.micro
  structure(r.preset, u, v, s, d, large, mid, grain, grit, a)
  if (r.amount) {
    structure(r.blend, u, v, s, d, large, mid, grain, grit, b)
    for (let j = 0; j < 6; j++) a[j] = mix(a[j], b[j], r.amount)
  }
  const [pattern, relief, voids, polish, mortar] = a
  const corrosion = 0.69 * large + 0.57 * mid + 0.29 * grain + 0.24 * grit + 0.26 * voids
  const rust =
    clamp(5 * d.oxidation) * ramp(0.35 - 0.69 * d.oxidation, 0.49 - 0.69 * d.oxidation, corrosion)
  const chip = d.chips * ramp(0.16, 0.38, mid + 0.6 * grain + 0.22 * grit + 0.14 * voids)
  const pore = ramp(0.19, 0.41, grit + 0.37 * grain)
  const ridge = clamp(0.43 + relief + 0.24 * large + 0.17 * mid + 0.12 * grain)
  const worn = r.wear * ramp(0.41, 0.72, ridge + 0.19 * grit)
  const deposit = d.deposits * ramp(0.38, 0.78, voids + 0.34 + mid + 0.56 * grit)
  const stain = d.stains * ramp(0.44, 0.73, noise(u, v, 18, 4, s + 15) + 0.35 * mid + 0.22 * grain)
  const dirt = clamp(r.dirt * (0.65 + voids + mid - 0.45 * ridge) + 0.68 * stain)
  const texture =
    pattern + 0.35 * large + 0.22 * mid + 0.41 * grain + 0.56 * grit - 0.19 * pore - 0.18 * chip
  const amplitude = d.contrast * texture * (0.45 + 0.7 * r.variation) + 0.28 * worn
  const tone = 0.5 + amplitude / Math.sqrt(1 + 4 * amplitude * amplitude)
  const rustLight = clamp(0.55 + 0.62 * grain + 0.59 * grit + 0.25 * mid - 0.32 * voids)
  for (let c = 0; c < 3; c++) {
    let value = mix(dark[c], light[c], tone)
    value = mix(value, joint[c] * (0.82 + 0.22 * grain), a[5])
    value = mix(value, oxide[c] * (0.36 + 1.17 * rustLight), rust)
    value = mix(value, sediment[c], deposit * 0.74)
    color[k + c] = Math.round(clamp(mix(value, dust[c], dirt * 0.78) / 255) * 255)
  }
  heights[i] =
    relief +
    0.39 * large +
    0.21 * mid +
    0.084 * grain +
    0.049 * grit -
    0.055 * pore -
    0.16 * chip +
    0.13 * rust +
    0.065 * deposit -
    0.05 * worn
  orm[k] = 255
  const rough =
    r.roughness +
    0.19 * voids +
    0.14 * pore +
    0.2 * chip +
    0.16 * dirt +
    0.19 * deposit -
    0.18 * worn -
    polish -
    0.09 * grain
  orm[k + 1] = Math.round(255 * clamp(mix(rough, 0.88 + 0.15 * grain, rust)))
  orm[k + 2] = Math.round(255 * r.metalness * (1 - rust) * (1 - deposit) * (1 - dirt) * (1 - mortar))
  if(d.gravel>0){
    gravelField(u,v,s,d.gravel,a)
    const [cover,cap,stoneTone,stoneRough]=a
    if(cover>0){
      // Exposed stone is less porous/darker than loose dust at its edge.
      // All channels follow the same footprint; no baked specular highlight.
      const rim=.76+.24*ramp(.02,.26,cap)
      for(let c=0;c<3;c++)color[k+c]=Math.round(mix(color[k+c],mix(dark[c],light[c],stoneTone)*rim,cover))
      heights[i]+=cap
      orm[k+1]=Math.round(mix(orm[k+1],255*stoneRough,cover))
      orm[k+2]=Math.round(orm[k+2]*(1-cover))
    }
  }
  if(d.inlay){
    const p=d.inlay,cover=inlayCoverage(u,v,p)
    if(cover>0){
      const rgb=parseInt(p.color.slice(1),16),tone=.88+.20*(.5+mid+grain*.25)
      for(let c=0;c<3;c++)color[k+c]=Math.round(mix(color[k+c],clamp(((rgb>>(16-c*8))&255)*tone/255)*255,cover))
      // Mineral insertion is opaque and near-flush, never fake metal glow.
      heights[i]-=p.depth*cover
      orm[k+1]=Math.round(mix(orm[k+1],255*p.roughness,cover))
    }
  }
}
