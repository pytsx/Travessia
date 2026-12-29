import { clamp } from './physics.js'
import {finishSteps} from './preparation.js'

// Square height grid. Triangles share the diagonal between +X and +Z.
export function terrainGrid(extent, resolution, sample) {return finishSteps(terrainGridSteps(extent,resolution,sample))}
export function* terrainGridSteps(extent,resolution,sample,rows=8) {
  if (!(extent > 0 && Number.isFinite(extent) && Number.isInteger(resolution) && resolution > 0))
    throw new RangeError('Invalid terrain dimensions')
  const step = (2 * extent) / resolution,
    stride = resolution + 1
  const heights = new Float32Array(stride * stride)
  if(!Number.isInteger(rows)||rows<1)throw new RangeError('Invalid terrain row budget')
  for (let j = 0; j < stride; j++) {
    for (let i = 0; i < stride; i++)
      heights[j * stride + i] = sample(i * step - extent, j * step - extent)
    if((j+1)%rows===0)yield
  }

  function height(x, z) {
    const u = clamp((x + extent) / step, 0, resolution)
    const v = clamp((z + extent) / step, 0, resolution)
    const i = Math.min(resolution - 1, Math.floor(u)),
      j = Math.min(resolution - 1, Math.floor(v))
    const f = u - i,
      g = v - j,
      k = j * stride + i
    const a = heights[k],
      b = heights[k + 1],
      c = heights[k + stride],
      d = heights[k + stride + 1]
    return f + g <= 1 ? a + (b - a) * f + (c - a) * g : d + (c - d) * (1 - f) + (b - d) * (1 - g)
  }

  // Cut all vertices of intersecting triangles, including partial edge cells.
  // Leave low ground intact and size a continuous footing down to its lowest point.
  function foundation(x, z, width, depth, level = height(x, z), apron = step) {
    if (
      ![x, z, width, depth, level, apron].every(Number.isFinite) ||
      width <= 0 ||
      depth <= 0 ||
      apron < 0 ||
      Math.abs(x) + width / 2 > extent ||
      Math.abs(z) + depth / 2 > extent
    )
      throw new RangeError('Invalid footprint')
    const lo = (n) => Math.floor((extent + n) / step)
    const hi = (n) => Math.ceil((extent + n) / step)
    const left = lo(x - width / 2),
      right = hi(x + width / 2),
      top = lo(z - depth / 2),
      bottom = hi(z + depth / 2)
    const margin = Math.ceil(apron / step)
    let base = level
    for (let j = Math.max(0, top - margin); j <= Math.min(resolution, bottom + margin); j++)
      for (let i = Math.max(0, left - margin); i <= Math.min(resolution, right + margin); i++) {
        const k = j * stride + i
        const distance =
          Math.hypot(Math.max(0, left - i, i - right), Math.max(0, top - j, j - bottom)) * step
        const t = distance === 0 ? 1 : Math.max(0, 1 - distance / apron)
        if (!distance) base = Math.min(base, heights[k])
        heights[k] -= Math.max(0, heights[k] - level) * t * t * (3 - 2 * t)
      }
    return support(x, z, width, depth, level, base - 0.08)
  }
  return { height, heights, foundation, step, resolution }
}

// Material relief is a preparation-time geometric operation on the existing
// authoritative grid. Classify every vertex on the original field before any
// mutation, then apply bounded offsets in a separate pass. A negative mask
// means the original renderer policy remains authoritative at that vertex.
export function* terrainMaterialReliefSteps(field,{rockRelief=0,earthRelief=0,classify,alignment=1}) {
  const {resolution,step,heights}=field,stride=resolution+1,extent=resolution*step/2
  if(![rockRelief,earthRelief].every(v=>Number.isFinite(v)&&v>=0&&v<=.25)||
    typeof classify!=='function'||!Number.isInteger(resolution)||resolution<1||!(step>0)||
    heights?.length!==stride*stride||!Number.isInteger(alignment)||alignment<1||alignment>4||resolution%alignment)throw RangeError('Invalid terrain material relief')
  if(rockRelief===0&&earthRelief===0)return field
  const blend=new Float32Array(heights.length),strength=new Float32Array(heights.length),maxSlope=new Float32Array(heights.length),sample=[0,0]
  const ease=v=>{v=clamp(v,0,1);return v*v*(3-2*v)}
  // Every incident native triangle must retain a safe slope budget. An edit's
  // worst possible two-axis gradient is bounded by its full offset range.
  // Existing near-limit hills remain untouched rather than changing KCC
  // walkability simply to expose a new material. 5% reserve covers rounding.
  const safeLimit=Math.max(0,.95-Math.SQRT2*(rockRelief+earthRelief)/step)
  for(let j=0;j<resolution;j++){
    for(let i=0;i<resolution;i++){
      const k=j*stride+i,a=heights[k],b=heights[k+1],c=heights[k+stride],d=heights[k+stride+1]
      const left=Math.hypot(b-a,c-a)/step,right=Math.hypot(d-c,d-b)/step
      maxSlope[k]=Math.max(maxSlope[k],left)
      maxSlope[k+1]=Math.max(maxSlope[k+1],left,right)
      maxSlope[k+stride]=Math.max(maxSlope[k+stride],left,right)
      maxSlope[k+stride+1]=Math.max(maxSlope[k+stride+1],right)
    }
    if((j+1)%8===0)yield
  }
  for(let j=0;j<stride;j++){
    const z=j*step-extent,above=Math.max(0,j-1),below=Math.min(resolution,j+1)
    for(let i=0;i<stride;i++){
      const x=i*step-extent,k=j*stride+i,left=Math.max(0,i-1),right=Math.min(resolution,i+1)
      const dx=(heights[j*stride+right]-heights[j*stride+left])/((right-left)*step)
      const dz=(heights[below*stride+i]-heights[above*stride+i])/((below-above)*step)
      const safety=ease((safeLimit-maxSlope[k])/.2)
      classify(x,z,1/Math.hypot(dx,1,dz),sample,safety)
      const [mask,weight]=sample
      if(!Number.isFinite(mask)||mask<0||mask>1||!Number.isFinite(weight)||weight<0||weight>1)
        throw RangeError('Invalid terrain material classification')
      blend[k]=mask;strength[k]=weight*safety
    }
    if((j+1)%8===0)yield
  }
  // Form material deposits on a common aligned macro lattice, then commit
  // their piecewise-linear offsets into the one authoritative grid. If a host
  // samples this field on a second nested lattice (e.g. 192/288 over 96), both
  // interpolate identical offsets, instead of exaggerating the pre-existing
  // interpolation error in bed/collider. No extra terrain survives preparation.
  const cells=resolution/alignment,coarseStride=cells+1,count=coarseStride**2,
    exposedRock=new Float32Array(count),exposedEarth=new Float32Array(count)
  for(let j=0;j<=cells;j++){
    for(let i=0;i<=cells;i++){
      const x=i*alignment,z=j*alignment,k=z*stride+x,c=j*coarseStride+i
      let weight=strength[k]
      // Every fine vertex in the coarse vertex's support must be eligible.
      // This keeps even fractional interpolation of protected areas exact.
      if(alignment>1)for(let v=Math.max(0,z-alignment);v<=Math.min(resolution,z+alignment);v++)
        for(let u=Math.max(0,x-alignment);u<=Math.min(resolution,x+alignment);u++)weight=Math.min(weight,strength[v*stride+u])
      const rock=ease((blend[k]-.74)/.26)
      exposedRock[c]=weight*rock;exposedEarth[c]=weight*(1-rock)
    }
    if((j+1)%8===0)yield
  }
  const inter=(a,k,f,g)=>f+g<=1?a[k]+(a[k+1]-a[k])*f+(a[k+coarseStride]-a[k])*g:
    a[k+coarseStride+1]+(a[k+coarseStride]-a[k+coarseStride+1])*(1-f)+(a[k+1]-a[k+coarseStride+1])*(1-g)
  const inverseEase=v=>{let lo=0,hi=1;for(let k=0;k<14;k++){const m=(lo+hi)*.5;if(ease(m)<v)lo=m;else hi=m}return (lo+hi)*.5}
  for(let j=0;j<stride;j++){
    const v=j/alignment,y=Math.min(cells-1,Math.floor(v)),g=v-y
    for(let i=0;i<stride;i++){
      const u=i/alignment,x=Math.min(cells-1,Math.floor(u)),f=u-x,k=j*stride+i,c=y*coarseStride+x
      const r=inter(exposedRock,c,f,g),e=inter(exposedEarth,c,f,g),weight=r+e
      if(weight<=0){blend[k]=-1;continue}
      // This macro blend derives from the exact same rock/earth contributions
      // that add/subtract metres, not from the final deformed normal.
      blend[k]=r>0?.74+.26*inverseEase(r/weight):Math.min(.74,blend[k])
      heights[k]+=r*rockRelief-e*earthRelief
    }
    if((j+1)%8===0)yield
  }
  field.materialBlendAtVertex=k=>blend[k]??-1
  return field
}

export function support(x, z, width, depth, level, base) {
  if (!(level > base && width > 0 && depth > 0)) throw new RangeError('Invalid support')
  return { x, z, width, depth, level, y: (level + base) / 2, height: level - base }
}
