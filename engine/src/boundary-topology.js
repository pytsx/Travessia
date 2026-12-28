// Declarative boundary pairs on one authoritative bounded field. Call only
// after one accepted native character-controller step. The host supplies
// existing destination support/clearance; this module owns no physics world.
const smooth=t=>{t=Math.min(1,Math.max(0,t));return t*t*(3-2*t)}
const finite=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b
const identity=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,48}$/.test(v)
const keys=(v,allowed)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>allowed.includes(k))
const transverse=axis=>axis==='x'?'z':'x'
const tangentSign=gate=>gate.axis==='x'?gate.side:-gate.side
const angle=gate=>gate.axis==='x'?(gate.side>0?0:Math.PI):(gate.side>0?Math.PI/2:-Math.PI/2)
const opposite=(a,b)=>a.axis===b.axis&&a.side===-b.side
function gateProfile(gate){
 if(!keys(gate,['id','axis','side','center','halfWidth'])||!identity(gate.id)||!['x','z'].includes(gate.axis)||![-1,1].includes(gate.side)||!finite(gate.center,-256,256)||!finite(gate.halfWidth,.55,64))throw new TypeError('Invalid paired boundary gate')
 return Object.freeze({...gate})
}
export function boundaryTopologyProfile(input){
 if(!keys(input,['version','pairs'])||input.version!==1||!Array.isArray(input.pairs)||!input.pairs.length||input.pairs.length>8)throw new TypeError('Invalid boundary topology')
 const ids=new Set(),pairs=input.pairs.map(pair=>{
  if(!keys(pair,['id','a','b','transform','inset','rearmDistance','arrivalInset','mistDistance'])||!identity(pair.id)||ids.has(pair.id)||!['preserve','rotate'].includes(pair.transform)||!finite(pair.inset,.2,1.5)||!finite(pair.rearmDistance,.5,3)||!finite(pair.arrivalInset,.03,.4)||pair.rearmDistance<=pair.arrivalInset||!finite(pair.mistDistance,2,10))throw new TypeError('Invalid boundary pair')
  ids.add(pair.id);const a=gateProfile(pair.a),b=gateProfile(pair.b)
  if(a.id===b.id||ids.has(a.id)||ids.has(b.id)||pair.transform==='preserve'&&!opposite(a,b))throw new TypeError('Boundary pair requires distinct compatible endpoints')
  ids.add(a.id);ids.add(b.id)
  return Object.freeze({...pair,a,b})
 })
 // Static aperture overlaps are never ambiguous across separately authored pairs.
 const gates=pairs.flatMap(pair=>[pair.a,pair.b])
 for(let i=0;i<gates.length;i++)for(let j=i+1;j<gates.length;j++){
  const a=gates[i],b=gates[j]
  if(a.axis===b.axis&&a.side===b.side&&Math.abs(a.center-b.center)<a.halfWidth+b.halfWidth)throw new TypeError('Overlapping boundary gates')
 }
 return Object.freeze({version:1,pairs:Object.freeze(pairs)})
}
export function createBoundaryTopology(field,input,{aperture=gate=>gate,accepts=()=>true,mistWeight=()=>1}={}){
 const recipe=boundaryTopologyProfile(input)
 if(!field?.bounds||!finite(field.bounds.x,8,256)||!finite(field.bounds.z,8,256)||typeof field.height!=='function'||[aperture,accepts,mistWeight].some(fn=>typeof fn!=='function'))throw new TypeError('Expected authoritative boundary field and ports')
 const entries=recipe.pairs.flatMap(pair=>[{pair,gate:pair.a,destination:pair.b},{pair,gate:pair.b,destination:pair.a}])
 for(const {gate,pair} of entries)if(Math.abs(gate.center)+gate.halfWidth>field.bounds[transverse(gate.axis)]||gate.halfWidth<=pair.inset)throw new TypeError('Gate outside authoritative boundary')
 let blocked=null,revision=0,last=null
 function mouth(gate,at){
  const value=aperture(gate,at[gate.axis])
  if(!value||!finite(value.center,-256,256)||!finite(value.halfWidth,.55,64)||Math.abs(value.center)+value.halfWidth>field.bounds[transverse(gate.axis)])return null
  return value
 }
 function inside(entry,body,m=mouth(entry.gate,body)){
  const {pair,gate}=entry
  return m&&m.halfWidth>pair.inset+body.r&&Math.abs(body[transverse(gate.axis)]-m.center)<=m.halfWidth-pair.inset-body.r&&accepts(gate,body)
 }
 function mist(body){
  if(!body||![body.x,body.z,body.r].every(Number.isFinite))return 0
  let amount=0
  for(const {pair,gate} of entries){
   const limit=field.bounds[gate.axis]-body.r
   const reach=smooth(1-(limit-gate.side*body[gate.axis])/pair.mistDistance)
   if(!reach)continue
   const m=mouth(gate,body);if(!m)continue
   const edge=m.halfWidth-Math.abs(body[transverse(gate.axis)]-m.center)
   const across=smooth((edge-.08)/Math.max(.01,pair.inset+body.r-.08))
   const weight=mistWeight(gate,body)
   if(Number.isFinite(weight))amount=Math.max(amount,across*smooth(weight)*reach)
  }
  return amount
 }
 function resolve(body,{previous,delta,eligible=true,validate}={}){
  if(!body||!previous||!delta||![body.x,body.z,body.r,delta.x,delta.z,previous.x,previous.z].every(Number.isFinite)||!finite(body.r,.1,1)||typeof validate!=='function')throw new TypeError('Invalid native boundary movement')
  if(blocked){
   const {gate,pair,destination}=blocked,limit=field.bounds[gate.axis]-body.r
   const depth=opposite(gate,destination)?Math.abs(body[gate.axis]):gate.side*body[gate.axis]
   if(depth<limit-pair.rearmDistance)blocked=null
  }
  if(!eligible||!body.grounded||Math.abs(body.y??0)>.025)return null
  for(const entry of entries){
   const {gate,destination,pair}=entry,axis=gate.axis,side=gate.side,limit=field.bounds[axis]-body.r
   if(blocked===entry||side*delta[axis]<=1e-5||side*body[axis]<limit-1e-5||side*(body[axis]-previous[axis])<-1e-5)continue
   const fromMouth=mouth(gate,body)
   if(!inside(entry,body,fromMouth))continue
   const targetAxis=destination.axis,targetSide=destination.side,targetTrans=transverse(targetAxis)
   const target={[targetAxis]:targetSide*(field.bounds[targetAxis]-body.r-pair.arrivalInset),r:body.r}
   const toMouth=mouth(destination,target);if(!toMouth)continue
   const lateral=(body[transverse(axis)]-fromMouth.center)/fromMouth.halfWidth
   target[targetTrans]=toMouth.center+lateral*tangentSign(gate)*-tangentSign(destination)*toMouth.halfWidth
   if(Math.abs(target[targetTrans])+body.r>=field.bounds[targetTrans]||!inside({gate:destination,pair},target,toMouth))continue
   const y=field.height(target.x,target.z);if(!Number.isFinite(y))continue
   const arrival={x:target.x,z:target.z,y,lateral,side:targetSide,gate:destination.id}
   const support=validate(arrival,{pair:pair.id,source:gate.id,destination:destination.id})
   if(!support||!finite(support.offset,-.2,.2)||!finite(support.normal?.y,.7,1.001))continue
   // Rotated Gate pairs explicitly transform heading and planar velocity.
   // Opposite pairs preserve the existing exact control and velocity values.
   const rotate=opposite(gate,destination)?0:Math.atan2(Math.sin(angle(destination)+Math.PI-angle(gate)),Math.cos(angle(destination)+Math.PI-angle(gate)))
   const source={x:body.x,z:body.z,y:field.height(body.x,body.z),gate:gate.id}
   if(!Number.isFinite(source.y))continue
   if(rotate){
    if(![body.yaw,body.vx,body.vz].every(Number.isFinite))continue
    const cos=Math.cos(rotate),sin=Math.sin(rotate),vx=body.vx,vz=body.vz
    body.vx=cos*vx-sin*vz;body.vz=sin*vx+cos*vz;body.yaw+=rotate
   }
   body.x=arrival.x;body.z=arrival.z;body.support=support.offset
   blocked=entries.find(e=>e.gate===destination);revision++
   last=Object.freeze({revision,pair:pair.id,from:Object.freeze(source),to:Object.freeze(arrival),rotation:rotate,normal:Object.freeze({...support.normal})})
   return last
  }
  return null
 }
 return Object.freeze({recipe,resolve,mist,get revision(){return revision},get last(){return last},get blockedGate(){return blocked?.gate??null}})
}
