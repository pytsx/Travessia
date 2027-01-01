import { waves, wade, wadingPace } from './waves.js'

const clamp01=n=>Math.max(0,Math.min(1,n))
const ease=n=>{const x=clamp01(n);return x*x*(3-2*x)}
const zero=()=>({dx:0,dz:0})

// A bounded, shallow basin in the same authoritative height grid. The host
// supplies the authored footprint, wave coefficients and current. Deep water,
// swimming, buoyant bodies and ice are deliberately not this contract.
export function shallowBasin(field,{x,z,width,length=width,depth,current=[0,0],components=[],sharpness=0,freeboard=.08,maxDepth=.62,maxSwell=1.37}={}){
  const {resolution,step,heights,height}=field??{}
  if(!Number.isInteger(resolution)||resolution<1||!(step>0)||heights?.length!==(resolution+1)**2||typeof height!=='function'||
    ![x,z,width,length,depth,freeboard,maxDepth,maxSwell].every(Number.isFinite)||width<step*4||length<step*4||
    depth<=0||maxDepth<=0||maxDepth>.62||freeboard<=0||maxSwell<1||
    !Array.isArray(current)||current.length!==2||!Number.isFinite(current[0])||!Number.isFinite(current[1])||Math.hypot(...current)>1)
    throw new RangeError('Invalid shallow basin')
  const flow=Object.freeze([...current])
  const wave=waves(components,sharpness)
  const waveBound=components.reduce((sum,c)=>sum+Math.abs(c[3]),0)*(1+sharpness*.5)*maxSwell
  if(waveBound>=freeboard||depth+waveBound>maxDepth)throw new RangeError('Shallow basin exceeds wave/depth budget')
  const extent=step*resolution/2,stride=resolution+1
  const toGrid=value=>{
    const grid=(value+extent)/step,index=Math.round(grid)
    if(Math.abs(grid-index)>1e-6||index<1||index>resolution-1)throw new RangeError('Basin footprint must align inside terrain grid')
    return index
  }
  const left=toGrid(x-width/2),right=toGrid(x+width/2),top=toGrid(z-length/2),bottom=toGrid(z+length/2)
  const minX=left*step-extent,maxX=right*step-extent,minZ=top*step-extent,maxZ=bottom*step-extent
  const rim=(i,j)=>i===left||i===right||j===top||j===bottom
  let rimFloor=Infinity
  for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++)if(rim(i,j)){
    const value=heights[j*stride+i]
    if(!Number.isFinite(value))throw new RangeError('Invalid basin rim height')
    rimFloor=Math.min(rimFloor,value)
  }
  const level=rimFloor-freeboard
  // Refuse deep existing depressions before carving anything; never invent
  // swimming/respawn rules for the host. Base rim remains unmodified.
  for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++)
    if(!Number.isFinite(heights[j*stride+i])||level-heights[j*stride+i]+waveBound>maxDepth+1e-6)throw new RangeError('Existing bed is too deep for shallow water')
  const ramp=Math.min(width/2,length/2,Math.max(step*2,depth*3))
  for(let j=top+1;j<bottom;j++)for(let i=left+1;i<right;i++){
    const edge=Math.min(i-left,right-i,j-top,bottom-j)*step
    const bed=level+freeboard-(depth+freeboard)*ease(edge/ramp)
    const k=j*stride+i
    heights[k]=Math.min(heights[k],bed)
  }
  function seal(){
    // Call again after host foundations/terrain edits, before physics/render.
    // A breached rim or oversized depth fails closed, not as a fake pool.
    for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++){
      const value=heights[j*stride+i]
      if(!Number.isFinite(value))throw new RangeError('Invalid basin bed height')
      if(rim(i,j)&&value<level+waveBound-1e-6)throw new RangeError('Shallow basin rim breached')
      if(level-value+waveBound>maxDepth+1e-6)throw new RangeError('Shallow basin bed too deep')
    }
  }
  seal()
  const inside=(px,pz)=>px>=minX&&px<=maxX&&pz>=minZ&&pz<=maxZ
  const bedDepth=(px,pz)=>inside(px,pz)?Math.max(0,level-height(px,pz)):0
  const surface=(px,pz,t,swell=1)=>{
    if(![px,pz,t,swell].every(Number.isFinite)||swell<0||swell>maxSwell+1e-9)throw new RangeError('Invalid water clock')
    return level+wave.at(px,pz,t,swell)*ease((bedDepth(px,pz)-.01)/.37)
  }
  function submerged(body,t,swell=1){
    if(body.grounded===false||body.vy>0||!inside(body.x,body.z))return 0
    if(bedDepth(body.x,body.z)<=0)return 0
    // KCC split-support hosts report support separately; non-split hosts
    // report the same relative feet height in both. Never add it twice.
    const feet=height(body.x,body.z)+Math.max(0,body.y||0,body.support||0)
    return Math.max(0,surface(body.x,body.z,t,swell)-feet)
  }
  return Object.freeze({
    level,minX,maxX,minZ,maxZ,width,length,columns:right-left,rows:bottom-top,current:flow,
    wave,seal,depth:bedDepth,surface,submerged,
    pace:(body,t,swell=1)=>wadingPace(submerged(body,t,swell)),
    drift(body,t,dt,swell=1){if(!Number.isFinite(dt)||dt<0)throw new RangeError('Invalid water step');return dt>0?wade(submerged(body,t,swell),flow,dt):zero()},
  })
}
