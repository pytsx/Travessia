// A bounded topological portal in a single authoritative river world. The host
// resolves its normal KCC motion exactly once, then supplies the accepted body
// and a native destination support/occupancy query. No alternate physics.
const smooth=t=>{t=Math.min(1,Math.max(0,t));return t*t*(3-2*t)}
const finite=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b
export function riverLoopProfile(input){
 if(!input||Object.keys(input).some(k=>!['version','channelInset','rearmDistance','arrivalInset','mistDistance','minDepth'].includes(k))||input.version!==1||!finite(input.channelInset,.2,1.5)||!finite(input.rearmDistance,.5,3)||!finite(input.arrivalInset,.03,.4)||input.rearmDistance<=input.arrivalInset||!finite(input.mistDistance,2,10)||!finite(input.minDepth,.15,.8))throw new TypeError('Invalid cyclic river profile')
 return Object.freeze({...input})
}
export function createRiverLoop(field,input){
 const recipe=riverLoopProfile(input)
 if(!field?.bounds||!finite(field.bounds.x,8,256)||!finite(field.bounds.z,8,256)||!['river','radius','depth','height'].every(k=>typeof field[k]==='function'))throw new TypeError('Expected authoritative river field')
 let blockedSide=0,revision=0,last=null
 const sideOf=x=>x<0?-1:1
 function wetChannel(x,z,r=0){
  const radius=field.radius(x)
  return Number.isFinite(radius)&&radius>recipe.channelInset+r&&Math.abs(z-field.river(x))<=radius-recipe.channelInset-r&&field.depth(x,z)>=recipe.minDepth
 }
 // Local to the river mouth. Existing fog renderer applies this amount; dry
 // boundaries and other regions get zero. Symmetric at both endpoints, so a
 // fixed-step topological wrap cannot create an immediate fog opacity jump.
 function mist(body){
  if(!body||![body.x,body.z,body.r].every(Number.isFinite))return 0
  const gate=field.bounds.x-body.r,edge=field.radius(body.x)-Math.abs(body.z-field.river(body.x))
  // Fade laterally as well, reaching full strength before a legal capsule
  // can cross. Non-channel / dry terrain remains unaffected.
  const cross=smooth((edge-.08)/Math.max(.01,recipe.channelInset+body.r-.08))
  const wet=smooth((field.depth(body.x,body.z)-.04)/Math.max(.01,recipe.minDepth-.04))
  return cross*wet*smooth(1-(gate-Math.abs(body.x))/recipe.mistDistance)
 }
 function resolve(body,{previous,dx,eligible=true,validate}={}){
  if(!body||!previous||![body.x,body.z,body.r,dx,previous.x,previous.z].every(Number.isFinite)||!finite(body.r,.1,1)||typeof validate!=='function')throw new TypeError('Invalid native river-loop movement')
  const gate=field.bounds.x-body.r,side=sideOf(body.x)
  if(blockedSide&&Math.abs(body.x)<gate-recipe.rearmDistance)blockedSide=0
  // One accepted normal move, at the actual KCC clamp, with outward motion.
  // A body already stopped at the clamp can continue after release; an
  // arrival is latched until it walks inland sufficiently to re-arm.
  if(!eligible||blockedSide===side||!body.grounded||Math.abs(body.y??0)>.025||side*dx<=1e-5||side*body.x<gate-1e-5||side*(body.x-previous.x)<-1e-5||!wetChannel(body.x,body.z,body.r))return null
  const targetX=-side*(gate-recipe.arrivalInset)
  const sourceRadius=field.radius(body.x),targetRadius=field.radius(targetX)
  const a=(body.z-field.river(body.x))/sourceRadius, targetZ=field.river(targetX)+a*targetRadius
  if(!wetChannel(targetX,targetZ,body.r)||Math.abs(targetZ)+body.r>=field.bounds.z||field.depth(targetX,targetZ)<recipe.minDepth)return null
  const target={x:targetX,z:targetZ,y:field.height(targetX,targetZ),lateral:a,side:-side}
  const support=validate(target)
  if(!support||!finite(support.offset,-.2,.2)||!finite(support.normal?.y,.7,1.001))return null
  const source={x:body.x,z:body.z,y:field.height(body.x,body.z)}
  // Only coordinate topology/support changes; velocity, heading, phase,
  // ownership and all other player/entity/game state remain untouched.
  body.x=target.x;body.z=target.z;body.support=support.offset
  blockedSide=-side;revision++
  last=Object.freeze({revision,from:Object.freeze(source),to:Object.freeze({...target}),normal:Object.freeze({...support.normal})})
  return last
 }
 return Object.freeze({resolve,mist,get revision(){return revision},get last(){return last},get blockedSide(){return blockedSide}})
}
