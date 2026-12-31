// Deterministic, bounded geometric growth pilot. Concepts: branch taper and
// architectural variation (Weber/Penn), competition for canopy space
// (Runions/Lane/Prusinkiewicz). Original implementation, no imported algorithms.
// Drawing, wind, atlas, LOD ownership and shadow policy remain the vegetation host.
import { Ray,Vector3, CatmullRomCurve3 } from 'three'
import { growCanopy } from './procedural-canopy.js'
import {graftPrimaryJunctions} from './procedural-grafts.js'
import { appendBarkShell,appendBarkExposure,carryBarkSilhouette } from './procedural-bark.js'
export { barkPlateAtTriangle,treeBarkProfile } from './procedural-bark.js'
export { canopyMask, canopyLod } from './procedural-canopy.js'
import {createTreeArticulation,bindWoodArticulation,bindLeafArticulation} from './procedural-articulation.js'
import {bindRootGrounding} from './root-grounding.js'
import {graftRootButtresses,rootOpticalChart} from './procedural-root-union.js'
const TAU=Math.PI*2,GOLDEN=Math.PI*(3-Math.sqrt(5))
const up=new Vector3(0,1,0)
const mix=(a,b,t)=>a+(b-a)*t
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
function rng(seed){let state=seed>>>0;return()=>{state=(state+0x6d2b79f5)>>>0;let t=state;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296}}
const vec=(x,y,z)=>new Vector3(x,y,z)
const radial=(a)=>vec(Math.cos(a),0,Math.sin(a))
export const proceduralTreeVariants=Object.freeze(Object.fromEntries([
 ['forest_oak_young',{label:'Carvalho jovem',seed:4182,age:.68}],
 ['forest_oak_crooked',{label:'Carvalho sinuoso',seed:7129,age:.93}],
 ['forest_oak_mature',{label:'Carvalho adulto',seed:9031,age:1.15}],
 ['forest_oak_spreading',{label:'Carvalho aberto',seed:16547,age:1.26}],
].map(([id,p])=>[id,Object.freeze({version:1,species:'forest-oak',...p})])))
export function treeRecipe(value){
 if(!value||Object.keys(value).some(k=>!['version','species','seed','age','label'].includes(k))||value.version!==1||value.species!=='forest-oak'||!Number.isInteger(value.seed)||value.seed<0||value.seed>0xffffffff||!Number.isFinite(value.age)||value.age<.6||value.age>1.4)throw new TypeError('Invalid procedural tree recipe')
 return Object.freeze({version:1,species:'forest-oak',seed:value.seed,age:value.age})
}
function pointOn(points,t){const s=clamp(t,0,1)*(points.length-1),k=Math.min(points.length-2,Math.floor(s));return points[k].clone().lerp(points[k+1],s-k)}
function branchLine(origin,angle,length,rise,curve,lift,steps){
 const dir=radial(angle),side=radial(angle+Math.PI/2),points=[]
 for(let k=0;k<=steps;k++){const t=k/steps;points.push(origin.clone().addScaledVector(dir,length*(t-.14*t*t)).addScaledVector(side,curve*length*t*t).addScaledVector(up,length*(rise*t+lift*t*t)))}
 return points
}
function growth(recipe){
 const rand=rng(recipe.seed),age=recipe.age,h=4.5*age**.45*(.94+rand()*.12),radius=.19*age**.9*(.83+rand()*.3),heading=rand()*TAU,lean=radial(heading),bend=radial(heading+Math.PI/2),trunk=[]
 for(let i=0;i<=9;i++){const t=i/9;trunk.push(vec(0,h*t,0).addScaledVector(lean,h*(.035+.08*rand())*t*t).addScaledVector(bend,h*.045*Math.sin(t*4.7)*t))}
 const wood=[{level:0,points:trunk,r0:radius,r1:.025*age}],crowns=[]
 // Buttress roots are short tapered branches and sink underground at tips.
 for(let k=0;k<5;k++){const a=heading+k*TAU/5+(rand()-.5)*.5;wood.push({level:0,points:branchLine(vec(0,.12*age,0),a,radius*(2+rand()*1.2),-.36,(rand()-.5)*.28,-.18,3),r0:radius*.48,r1:.009})}
 const count=7+Math.floor(age*2.4),phase=rand()*TAU
 for(let i=0;i<count;i++){
  const t=.23+.67*(i+.22+rand()*.5)/count,origin=pointOn(trunk,t),angle=phase+i*GOLDEN+(rand()-.5)*.8
  // Crown is wider below its top, tributary branches compete for available
  // angular space. Jitter affects curvature and vigour, not random cylinders.
  const vigor=(.74+rand()*.48),envelope=Math.sin((t-.12)/.9*Math.PI)*.7+.38
  const length=h*.49*envelope*vigor*(.87+age*.10),r0=radius*(.44-.18*t)*vigor
  const points=branchLine(origin,angle,length,.28+rand()*.25,(rand()-.5)*.42,.13+rand()*.22,5)
  const limb={level:1,points,r0,r1:.014*age,parent:wood[0],attach:t}
  wood.push(limb)
  const secondaries=3+(rand()<.35?1:0)
  for(let j=0;j<secondaries;j++){
    const q=.28+.65*(j+.30+rand()*.4)/secondaries,base=pointOn(points,q),a=angle+(j%2?1:-1)*(.48+rand()*.8),len=length*(.34+.24*rand())*(1-.33*q)
    const sub=branchLine(base,a,len,.28+rand()*.5,(rand()-.5)*.48,.2,3)
    const secondary={level:2,points:sub,r0:r0*(.36-.08*q),r1:.006,parent:limb,attach:q}
    wood.push(secondary)
    for(let k=0;k<3;k++){
      const f=.55+.2*k,twigBase=pointOn(sub,f),twAngle=a+(k%2?1:-1)*(.35+rand()*.65),twLen=len*(.28+.35*rand())
      const twig=branchLine(twigBase,twAngle,twLen,.34+rand()*.35,(rand()-.5)*.4,.1,2)
      wood.push({level:3,points:twig,r0:r0*.095,r1:.0018,parent:secondary,attach:f})
      crowns.push({p:twig.at(-1),angle:twAngle,size:h*(.105+rand()*.085),parent:i,secondary:j})
    }
    // Additional leaves on secondary tips fill the canopy without erasing
    // gaps between individual branch systems.
    crowns.push({p:sub.at(-1),angle:a,size:h*(.13+rand()*.07),parent:i,secondary:j})
  }
  crowns.push({p:points.at(-1),angle,size:h*.18,parent:i,secondary:secondaries})
 }
 // Sparse apical leaves; apex isn't a perfect sphere.
 for(let j=0;j<5;j++){const a=phase+j*GOLDEN,p=pointOn(trunk,.9+j*.022).addScaledVector(radial(a),h*(.055+rand()*.10));crowns.push({p,angle:a,size:h*.12,parent:count,secondary:j})}
 return {h,radius,wood,crowns}
}
// Redistribute wood-only interior growth. The leaf-bearing endpoint of
// every limb stays EXACTLY the existing endpoint. Descendants follow the
// moved parent attachment, then recover toward their original terminal bud.
// No random calls, changed canopy data, collider or animation state.
function roundedGrowth(wood){
 const result=[],moved=new Map()
 for(const branch of wood){
  if(branch.level===0){moved.set(branch,branch);result.push(branch);continue}
  const parent=moved.get(branch.parent),origin=pointOn(parent.points,branch.attach),original=branch.points[0],offset=origin.clone().sub(original)
  const tip=branch.points.at(-1),ax=tip.clone().sub(original),length=ax.length(),side=vec(-ax.z,0,ax.x).normalize()
  const sign=Math.sin(original.x*31+original.y*17+original.z*23)>0?1:-1
  const lateral=branch.level===1?.115:branch.level===2?.07:.025
  const rise=branch.level===1?.105:branch.level===2?.06:.025
  const points=branch.points.map((p,i,list)=>{
   if(i===0)return origin.clone()
   if(i===list.length-1)return p.clone()
   const t=i/(list.length-1),arc=Math.sin(Math.PI*t)
   return p.clone().addScaledVector(offset,(1-t)**2).addScaledVector(side,sign*length*lateral*arc).addScaledVector(up,length*rise*arc*(1-.4*t))
  })
  const next={...branch,points,parent};moved.set(branch,next);result.push(next)
 }
 return result
}

// Keep the selected growth knots, leaf RNG and collision radius.
// Refine only near wood rings, with a transported frame and a smooth curved
// path. Native wind still deforms the usual shared bend attribute.
// Integrate the longitudinal optical chart over the canonical growth knots,
// independent of render LOD/refinement. U still wraps exactly once; branch
// radius determines V texel density, rather than squeezing the same tall
// plates onto increasingly narrow tubes. Stem/root charts stay untouched.
function branchMetricV(branch){
 const knots=[0],last=branch.points.length-1
 for(let i=1;i<=last;i++){
  const t=(i-.5)/last,r=mix(branch.r0,branch.r1,t**.8)
  const tiles=Math.max(.75,Math.min(8,.60/(TAU*Math.max(.001,r))))
  knots.push(knots.at(-1)+branch.points[i].distanceTo(branch.points[i-1])*tiles)
 }
 return index=>{const i=Math.min(last-1,Math.floor(index));return mix(knots[i],knots[i+1],index-i)}
}
function tube(out,branch,sides,skip,refine=0,rounded=false,children=[],organic=false,metric=false){
 const originalIndices=branch.points.map((_,i)=>i).filter((i)=>i===0||i===branch.points.length-1||i%skip===0)
 const original=originalIndices.map(i=>branch.points[i]),parameters=originalIndices.slice()
 const optical=metric&&branch.level>0?branchMetricV(branch):null,wearTravel=[]
 let points=original
 if(refine){
  const curve=new CatmullRomCurve3(original,false,'centripetal');let where=(Math.floor((original.length-1)*.42)+.5)/(original.length-1)
  if(organic&&branch.parent&&branch.level===1){const pr=mix(branch.parent.r0,branch.parent.r1,branch.attach**.8)*1.28+branch.r0*.15,axis=pointOn(branch.parent.points,branch.attach+.03).sub(pointOn(branch.parent.points,branch.attach-.03)).normalize(),origin=original[0];let previous=0;for(let k=1;k<original.length;k++){const d=original[k].clone().sub(origin),r=d.addScaledVector(axis,-d.dot(axis)).length();if(r>=pr&&r>previous){where=(k-1+clamp((pr-previous)/(r-previous),.12,.88))/(original.length-1);break}previous=r}}
  const insert=Math.min(original.length-2,Math.floor(where*(original.length-1)))
  points=original.slice();points.splice(insert+1,0,curve.getPoint(where));parameters.splice(insert+1,0,mix(originalIndices[insert],originalIndices[insert+1],where*(original.length-1)-insert))
 }
 const firstTriangle=out[1].length/3,base=out[0].length/5,angles=Array.from({length:sides+1},(_,i)=>i*TAU/sides)
 let normal=null,travel=0
 for(let i=0;i<points.length;i++){
  const p=points[i],axis=points[Math.min(i+1,points.length-1)].clone().sub(points[Math.max(i-1,0)]).normalize()
  if(i)travel+=p.distanceTo(points[i-1]);wearTravel.push(travel*.75)
  // Use the least-aligned basis only at the initial ring. Transport the
  // previous frame through every subsequent ring to prevent rolling seams.
  if(!normal)normal=rounded&&Math.abs(axis.x)>.85?vec(0,0,1):vec(1,0,0)
  normal.addScaledVector(axis,-normal.dot(axis));if(normal.lengthSq()<1e-6)normal=vec(0,0,1).addScaledVector(axis,-axis.z);normal.normalize()
  const binormal=axis.clone().cross(normal).normalize(),t=i/(points.length-1)
  let r=mix(branch.r0,branch.r1,t**.80)
  if(rounded&&branch.level===1)r*=1+.12*Math.sin(Math.PI*t)*Math.exp(-4*t)
  if(organic&&branch.parent&&branch.level<=2){const pr=mix(branch.parent.r0,branch.parent.r1,branch.attach**.8),width=Math.max(.025,pr*1.5),d=(travel-pr)/width;r*=1+.18*Math.exp(-d*d)}
  const ringBase=base+i*(sides+1)
  for(const [j,a] of angles.entries()){
   // Broad natural fluting, fading to zero at both attachment and tip;
   // preserves exact base radius and never moves the growth centerline.
   const f=rounded?1+Math.sin(Math.PI*t)*(.046*Math.cos(3*a+t*2.4)+.028*Math.sin(5*a-t*3.1)):1
   const dir=normal.clone().multiplyScalar(Math.cos(a)).addScaledVector(binormal,Math.sin(a));let junction=0
   if(organic)for(const child of children){if(child.level>2)continue;const d=p.distanceTo(child.points[0]),width=Math.max(.035,r*2.8,child.r0*3.4);if(d>width*2.5)continue;const axisChild=child.points[1].clone().sub(child.points[0]);axisChild.addScaledVector(axis,-axisChild.dot(axis)).normalize();junction+=Math.exp(-((d/width)**2))*Math.max(0,dir.dot(axisChild))**3*(branch.level===0?.29:.22)}
   const ring=organic?p.clone().addScaledVector(dir,r*f*(1+Math.min(.34,junction))):p.clone().addScaledVector(normal,r*f*Math.cos(a)).addScaledVector(binormal,r*f*Math.sin(a));out[0].push(ring.x,ring.y,ring.z,j/sides,optical?optical(parameters[i]):travel*.75)
  }
  if(rounded)out[2].seams.push(ringBase,ringBase+sides)
 }
 for(let i=0;i<points.length-1;i++)for(let j=0;j<sides;j++){const a=base+i*(sides+1)+j,b=a+sides+1;out[1].push(a,a+1,b,a+1,b+1,b)}
 return {firstTriangle,base,points,sides,branch,parameters,travel:points.map((_,i)=>out[0][(base+i*(sides+1))*5+4]),...(optical?{wearTravel,metricUV:true}:{})}
}
function card(out,center,size,angle,tilt){
 const side=radial(angle).multiplyScalar(size*.61),top=vec(Math.cos(angle+Math.PI/2)*Math.sin(tilt),Math.cos(tilt),Math.sin(angle+Math.PI/2)*Math.sin(tilt)).multiplyScalar(size*.52),base=out[0].length/5
 for(const [x,y,u,v] of [[-1,-1,0,1],[1,-1,1,1],[1,1,1,0],[-1,1,0,0]]){const p=center.clone().addScaledVector(side,x).addScaledVector(top,y);out[0].push(p.x,p.y,p.z,u,v)}
 out[1].push(base,base+1,base+2,base,base+2,base+3)
}
function seatBranchBases(w,tubes){
 const [data,,profile]=w,byBranch=new Map(tubes.map(t=>[t.branch,t])),read=i=>new Vector3().fromArray(data,i*5),ray=new Ray(),hit=new Vector3(),seated=[];
 for(const tube of tubes){const parent=byBranch.get(tube.branch.parent);if(!parent||tube.skipBefore)continue;
 let axisPoint=null,best=Infinity;
 for(let row=parent.skipBefore??0;row<parent.points.length-1;row++){const a=parent.points[row],b=parent.points[row+1],d=b.clone().sub(a),t=Math.max(.015,Math.min(.985,tube.points[0].clone().sub(a).dot(d)/Math.max(1e-12,d.lengthSq()))),p=a.clone().addScaledVector(d,t),distance=p.distanceToSquared(tube.points[0]);if(distance<best){best=distance;axisPoint=p}}
 if(!axisPoint)continue;let moved=0,miss=0;
 for(let j=0;j<tube.sides;j++){const i=tube.base+j,p=read(i),d=p.clone().sub(axisPoint),dist=d.length();if(dist<1e-9)continue;ray.set(axisPoint,d.normalize());let wall=Infinity;
 for(let row=parent.skipBefore??0;row<parent.points.length-1;row++)for(let k=0;k<parent.sides;k++){if(parent.holes?.has(row*parent.sides+k))continue;const a=parent.base+row*(parent.sides+1)+k,b=a+parent.sides+1;for(const tri of [[a,a+1,b],[a+1,b+1,b]])if(ray.intersectTriangle(...tri.map(read),false,hit))wall=Math.min(wall,hit.distanceTo(axisPoint))}
 if(!Number.isFinite(wall)){miss++;continue}if(dist>wall*.72){axisPoint.clone().addScaledVector(d,wall*.72).toArray(data,i*5);moved++}}
 for(let k=0;k<3;k++)data[(tube.base+tube.sides)*5+k]=data[tube.base*5+k];
 seated.push({child:tube.id,moved,miss})}
 profile.seated=seated;
}

export function generateProceduralTree(input,{directional=false,woodStyle='legacy',barkProfile,barkThickness,barkPeel=false,barkRim=false,barkEdge=false,articulated=false,barkUV='original',barkJunction='original',rootGrounding=false,rootUnion=false,rootChart='legacy'}={}){
 if(typeof barkRim!=='boolean'||typeof barkEdge!=='boolean'||(barkRim||barkEdge)&&woodStyle!=='weathered'||barkEdge&&!barkPeel)throw TypeError('Bark edge detail requires weathered shell')
 if(!['legacy','continuous'].includes(rootChart)||rootChart==='continuous'&&!rootUnion)throw TypeError('Continuous root chart requires root union')
 if((![false,true,'subtle','natural'].includes(barkPeel))||barkPeel&&woodStyle!=='weathered')throw TypeError('Bark peel requires weathered wood')
 if(typeof rootUnion!=='boolean'||rootUnion&&!rootGrounding)throw TypeError('Root union requires actual terrain pose')
 if(typeof rootGrounding!=='boolean'||rootGrounding&&woodStyle!=='weathered')throw TypeError('Root terrain requires weathered wood')
 if(!['original','fillet'].includes(barkJunction)||barkJunction==='fillet'&&barkUV!=='metric')throw TypeError('Invalid branch junction')
 if(!['original','metric'].includes(barkUV)||barkUV==='metric'&&woodStyle!=='weathered')throw TypeError('Invalid bark optical chart')
 if(!['legacy','rounded','plated','weathered'].includes(woodStyle))throw TypeError('Invalid procedural wood style')
 if(!['plated','weathered'].includes(woodStyle)&&(barkProfile!==undefined||barkThickness!==undefined))throw TypeError('Bark parameters require plated wood')
 if(articulated&&(!directional||woodStyle!=='weathered'))throw TypeError('Articulation requires weathered directional tree');let rig=null;const recipe=treeRecipe(input),g=growth(recipe),wood=[],leaf=[],trunkFaces=[]
 const canopy=directional?growCanopy(g.crowns,rng(recipe.seed^0x51db),articulated):null
 const branches=woodStyle!=='legacy'?roundedGrowth(g.wood):g.wood
 if(woodStyle==='weathered')for(const b of branches){if(!b.parent)continue;const pr=mix(b.parent.r0,b.parent.r1,b.attach**.8),limit=pr*.60,f=Math.min(1,limit/b.r0);b.r0*=f;b.r1*=f}
 const children=new Map();for(const child of branches)if(child.parent){if(!children.has(child.parent))children.set(child.parent,[]);children.get(child.parent).push(child)}
 for(let lod=0;lod<3;lod++){
  const rounded=woodStyle!=='legacy'&&lod===0,w=rounded||woodStyle==='weathered'?[[],[],{seams:[]}]:[[],[]],l=[[],[]],rand=rng(recipe.seed^0x51db),tubes=[]
  for(const [i,branch] of branches.entries()){
   if(branch.level>3-lod)continue
   const sides=rounded&&i===0?14:rounded&&branch.level===1?8:branch.level===0?[10,7,5][lod]:Math.max(3,7-branch.level-lod)
   const info=tube(w,branch,sides,lod===2&&!(rootUnion&&i===0)?2:1,rounded&&(i===0||branch.level===1)?1:0,rounded,children.get(branch)??[],woodStyle==='weathered'&&lod===0,barkUV==='metric')
   if(i===0)trunkFaces[lod]=w[1].length/3
   if(woodStyle==='weathered'||woodStyle==='plated'&&lod===0)tubes.push({...info,id:i})
  }
  if(barkPeel&&lod>0)carryBarkSilhouette(w,tubes,wood[0],lod,barkPeel)
  if(woodStyle==='weathered'&&lod===0)graftPrimaryJunctions(w,tubes,{fillet:barkJunction==='fillet'})
  if(woodStyle==='weathered'){seatBranchBases(w,tubes);if(rootUnion)graftRootButtresses(w,tubes);appendBarkExposure(w,tubes,recipe)};if(['plated','weathered'].includes(woodStyle)&&lod===0)appendBarkShell(w,tubes,recipe,{barkProfile,barkThickness,barkPeel,barkEdge,weathered:woodStyle==='weathered'})
  if(barkRim&&w[2].bark)w[2].barkRimChart=true
  if(rootChart==='continuous')rootOpticalChart(w)
  if(barkJunction==='fillet')w[2].graftBlendEntries??=[]
  if(rootGrounding)bindRootGrounding(w,tubes)
  if(articulated){if(lod===0)rig=createTreeArticulation(tubes,w);bindWoodArticulation(w,tubes,rig);bindLeafArticulation(canopy.leaf[lod],rig)};if(canopy){wood.push(w);leaf.push(canopy.leaf[lod]);continue}
  for(const [i,c] of g.crowns.entries()){
   const hit=rand(),phase=rand()*TAU,tilt=(rand()-.5)*1.25
   if(lod===1&&i%2===1||lod===2&&i%4!==0)continue
   const size=c.size*(lod===0?1:lod===1?1.23:1.55)
   const cards=lod===0?3:lod===1?2:2
   for(let j=0;j<cards;j++){const angle=c.angle+phase+j*Math.PI/cards,offset=radial(angle).multiplyScalar(size*(hit-.5)*.33),p=c.p.clone().add(offset);p.y+=size*(j%2?.14:-.07);card(l,p,size,angle,tilt+(j-1)*.28)}
  }
  wood.push(w);leaf.push(l)
 }
 if(articulated)for(const part of canopy.sectors)bindLeafArticulation(part,rig);const triangles=wood.map((w,i)=>w[1].length/3+leaf[i][1].length/3)
 if(canopy)triangles[0]+=canopy.peak
 return {...(woodStyle==='legacy'?{trunkFaces:Object.freeze(trunkFaces)}:{}),...(articulated?{articulation:rig.models}:{}),recipe,height:g.h,radius:g.radius,wood,leaf,...(canopy?{sectors:canopy.sectors}:{}),
  stats:{branches:g.wood.length,clumps:g.crowns.length,triangles,...(canopy?{limbs:canopy.limbs,peakDetail:canopy.peak}:{})}}
}
