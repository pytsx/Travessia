// The growth pass owns every attachment. Bucket once by parent limb and
// secondary, never by the traversal index or camera. A lobe has a permanent
// core, smaller sprays and, on exposed tips only, one directional cohort.
import {Vector3} from 'three'

const tau=2*Math.PI
const direction=a=>new Vector3(Math.cos(a),0,Math.sin(a))
const whole=[.003,.003,.997,.997]
// Isolated islands (including transparent gutters) in tree_small_02, flipY=false.
const blades=[[364,27,406,49],[101,103,140,130],[371,67,425,105],
  [93,376,130,406],[327,697,379,732],[381,724,456,765]].map(rect=>rect.map(x=>x/768))
const corners=[[-1,-1],[1,-1],[1,1],[-1,1]]
const buffer=capture=>[[],[],{lobes:[],colors:[],...(capture?{parents:[]}:{})}]
function spray(out,p,width,length,angle,pitch,twist,role,light,uv=whole,parent=-1){
  const [data,index,{lobes,colors,parents}]=out,base=data.length/5
  const axis=direction(angle),side=direction(angle+Math.PI/2)
  axis.multiplyScalar(Math.cos(pitch));axis.y=Math.sin(pitch)
  const normal=side.clone().cross(axis)
  const [u0,v0,u1,v1]=uv
  // Asymmetric fan: the two tips leave the insertion plane in opposite
  // directions. Smooth lighting comes from the growth direction, not a
  // single flat normal shared by every leaf of this spray.
  for(const [x,y] of corners){
    const delta=axis.clone().multiplyScalar(y*length*.5)
      .addScaledVector(side,x*width*(.48+y*.045))
      .addScaledVector(normal,twist*x*y*width)
    data.push(p.x+delta.x,p.y+delta.y,p.z+delta.z,x<0?u0:u1,y<0?v1:v0)
    lobes.push(delta.x,delta.y,delta.z,role);parents?.push(parent)
    const shade=light*(1+.10*y+.035*x)
    colors.push(shade*.97,shade*1.12,shade*.93)
  }
  index.push(base,base+1,base+2,base,base+2,base+3)
}

export function growCanopy(crowns,random,captureParents=false){
  const limbs=new Map(),tiers=[buffer(captureParents),buffer(captureParents),buffer(captureParents)]
  const sectors=Array.from({length:4},()=>buffer(captureParents)),limit=Math.floor(crowns.length/4)
  for(const c of crowns){
    const key=c.parent*8+c.secondary
    if(!limbs.has(key))limbs.set(key,[])
    limbs.get(key).push(c)
  }
  const tips=[],gaps=[]
  for(const group of limbs.values()){
    const center=new Vector3(),tip=group.at(-1)
    let scale=0
    for(const c of group){center.add(c.p);scale+=c.size}
    center.multiplyScalar(1/group.length);scale/=group.length
    const heading=tip.angle+(random()-.5)*.9
    const core=group.length===1?1:2
    // Keep asymmetric, displaced shoulders at every LOD. One slopes out
    // from the twig, the other covers the underside from a distinct origin.
    for(let j=0;j<core;j++){
      const angle=heading+(j?1.33:-.42)+random()*.5
      const p=center.clone().lerp(group[j?0:group.length-1].p,.56)
        .addScaledVector(direction(angle),scale*(j?.14:-.09))
      p.y+=(j?-.13:.12)*scale
      const size=scale*(core===1?1.32:1.59)
      spray(tiers[0],p,size*1.06,size*1.19,angle,j?.13+random()*.42:.89+random()*.47,
        (random()-.5)*.23,0,.76+random()*.22,whole,group[0].parent)
    }
    if(group.length>1){
      gaps.push({center,scale,heading,parent:group[0].parent,spread:tip.p.distanceTo(group[0].p)/scale})
    }
    for(const [i,c] of group.entries()){
      const radial=Math.hypot(c.p.x,c.p.z)
      const exposed=c.p.distanceTo(center)/scale+.34*radial/scale
      const phase=c.angle+(random()-.5)*1.75
      const p=c.p.clone().addScaledVector(direction(phase),c.size*(.12+random()*.21))
      p.y+=c.size*(random()-.44)*.54
      const shade=.78+.14*Math.min(exposed,1.4)+random()*.18
      if(i===0||i===2||i===3){
        spray(tiers[1],p,c.size*1.12,c.size*1.26,phase,.15+random()*1.13,
          (random()-.5)*.26,1,shade,whole,c.parent)
      }
      // Nearby infill stays rooted even when its sector is behind the eye.
      for(let j=0;j<(i===1||i===2?2:1);j++){
        const a=phase+(j?-1.08:.98)+random()*.68
        const q=c.p.clone().addScaledVector(direction(a),c.size*(.22+.24*random()))
        q.y+=c.size*(random()-.38)*.79
        const size=c.size*(.79+random()*.28)
        spray(tiers[2],q,size,size*1.09,a,random()*1.83-.42,(random()-.5)*.24,2,shade,whole,c.parent)
      }
      if(exposed>.68)tips.push({p,c,phase,shade,exposed})
    }
  }
  // Fill only the widest forks, inset towards the limb. Keep these in the
  // distant prefix too. The remaining forks retain their small light gaps.
  gaps.sort((a,b)=>b.spread-a.spread)
  for(const {center,scale,heading,parent} of gaps.slice(0,Math.floor(gaps.length/2))){
    const p=center.clone().addScaledVector(direction(heading),-.40*scale)
    p.y-=.21*scale
    spray(tiers[0],p,scale*1.39,scale*1.48,heading-.95,.58,-.085,0,.81,whole,parent)
  }
  // Generation-time prioritisation bounds even an extremely lopsided tree.
  tips.sort((a,b)=>b.exposed-a.exposed)
  for(const {p,c,phase,shade} of tips){
    const s=(Math.round(Math.atan2(p.z,p.x)*4/tau)+4)%4,out=sectors[s]
    if(out[1].length>=limit*18)continue
    const angle=phase+(random()-.5)*1.7,size=c.size*(.47+.23*random())
    const q=p.clone().addScaledVector(direction(angle),.43*size)
    q.y+=(random()-.38)*size
    spray(out,q,size,size*1.16,angle,random()*1.54-.24,.09,3+s,shade*1.08,whole,c.parent)
    for(const sign of [-1,1]){
      const a=angle+sign*(.32+random()*.85)
      const b=q.clone().addScaledVector(direction(a),size*.35)
      b.y+=size*(random()-.33)*.59
      const uv=blades[Math.floor(random()*blades.length)]
      const w=c.size*(.097+random()*.07)
      spray(out,b,w,w*(uv[3]-uv[1])/(uv[2]-uv[0]),a,random()*1.95-.73,
        .075*sign,7+s,shade*1.16,uv,c.parent)
    }
  }
  // The three index prefixes reference one vertex store. During rendering
  // there is only one support mesh per tree, plus at most two half-axes.
  const near=buffer(captureParents),ends=[]
  for(const [data,indices,attributes] of tiers){
    const offset=near[0].length/5
    near[0].push(...data);near[1].push(...indices.map(i=>i+offset))
    near[2].lobes.push(...attributes.lobes);near[2].colors.push(...attributes.colors);if(captureParents)near[2].parents.push(...attributes.parents)
    ends.push(near[1].length)
  }
  const leaf=ends.reverse().map(end=>[near[0],near[1].slice(0,end),near[2]])
  const sizes=sectors.map(part=>part[1].length/3)
  const peak=Math.max(sizes[0],sizes[2])+Math.max(sizes[1],sizes[3])
  return {leaf,sectors,peak,limbs:limbs.size}
}

// A sector mask holds one local X and one local Z half-axis. Matrix columns
// include the authored yaw and scale. Schmitt band is strictly inside the
// shader's zero-weight region so a handoff cannot swap two visible sprays.
export function canopyMask(matrix,camera,previous=0){
  const m=matrix.elements,dx=camera.x-m[12],dz=camera.z-m[14]
  const x=dx*m[0]+dz*m[2],z=dx*m[8]+dz*m[10]
  const band=.15*Math.sqrt(x*x+z*z)
  const a=x>band?1:x< -band?4:(previous&5)||1
  const b=z>band?2:z< -band?8:(previous&10)||2
  return a|b
}

// Use the host policy as the upper bound, retaining the cheaper tier on
// re-entry until its successor still has zero weight. No extra LOD draw.
export function canopyLod(lod,previous,distance2,near,mid){
  if(lod<2&&previous===2&&distance2>=(mid*.96)**2)return 2
  if(lod===0&&previous>0&&distance2>=(near*.96)**2)return 1
  return lod
}
