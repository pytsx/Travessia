// A bounded topological portal in a single authoritative river world. The host
// resolves its normal KCC motion exactly once, then supplies the accepted body
// and a native destination support/occupancy query. No alternate physics.
import {createBoundaryTopology} from './boundary-topology.js'
const finite=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b
export function riverLoopProfile(input,{surface='liquid'}={}){
 if(!input||Object.keys(input).some(k=>!['version','channelInset','rearmDistance','arrivalInset','mistDistance','minDepth'].includes(k))||input.version!==1||!finite(input.channelInset,.2,1.5)||!finite(input.rearmDistance,.5,3)||!finite(input.arrivalInset,.03,.4)||input.rearmDistance<=input.arrivalInset||!finite(input.mistDistance,2,10)||!['liquid','frozen'].includes(surface)||!finite(input.minDepth,surface==='frozen' ? .025 : .15,surface==='frozen' ? .15 : .8))throw new TypeError('Invalid cyclic river profile')
 return Object.freeze({...input})
}
// Backwards-compatible wet channel adapter; dynamic aperture comes from the
// exact same field. The generic topology has no awareness of rivers.
export function createRiverLoop(field,input,{surface='liquid'}={}){
 const recipe=riverLoopProfile(input,{surface})
 if(!field?.bounds||!finite(field.bounds.x,8,256)||!finite(field.bounds.z,8,256)||!['river','radius','depth','height'].every(k=>typeof field[k]==='function'))throw new TypeError('Expected authoritative river field')
 const ice=surface==='frozen'
 if(ice&&(!field.frozen||typeof field.surface!=='function'))throw new TypeError('Expected native frozen river')
 // The native split-support KCC places relative feet elevation in support,
 // while y stays zero on a solid. Check actual feet against the same rest
 // surface, not just the wet footprint beneath the support. Older liquid
 // fields lacking a surface port retain their original aperture contract.
 const contact=(x,feet)=>{
  if(typeof field.surface!=='function')return true
  const level=field.surface(x)
  return Number.isFinite(feet)&&Number.isFinite(level)&&(ice?Math.abs(feet-level)<.055:feet<level)
 }
 const sourceContact=body=>{
  const y=body.y??0,support=body.support??0
  if(typeof field.surface!=='function')return true
  if(!Number.isFinite(y)||!Number.isFinite(support))return false
  return contact(body.x,field.height(body.x,body.z)+Math.max(y,support,0))
 }
 const makeGate=side=>({id:side<0?'west':'east',axis:'x',side,center:field.river(side*field.bounds.x),halfWidth:field.radius(side*field.bounds.x)})
 const topology=createBoundaryTopology(field,{version:1,pairs:[{id:'river',a:makeGate(-1),b:makeGate(1),transform:'preserve',inset:recipe.channelInset,rearmDistance:recipe.rearmDistance,arrivalInset:recipe.arrivalInset,mistDistance:recipe.mistDistance}]},{
  aperture:(_,x)=>({center:field.river(x),halfWidth:field.radius(x)}),
  accepts:(_,body)=>field.depth(body.x,body.z)>=recipe.minDepth&&(!ice||Math.abs(field.height(body.x,body.z)-field.surface(body.x))<.055)&&sourceContact(body),
  mistWeight:(_,body)=>ice?(field.depth(body.x,body.z)-.01)/Math.max(.01,recipe.minDepth-.01):(field.depth(body.x,body.z)-.04)/Math.max(.01,recipe.minDepth-.04)
 })
 let last=null
 function resolve(body,{previous,dx,eligible=true,validate}={}){
  if(!Number.isFinite(dx)||typeof validate!=='function')throw new TypeError('Invalid native river-loop movement')
  const event=topology.resolve(body,{previous,delta:{x:dx,z:0},eligible,validate:({gate,...target})=>{
   const support=validate(target)
   return support&&contact(target.x,target.y+support.offset)?support:null
  }})
  if(!event)return null
  const {gate:fromGate,...from}=event.from,{gate:toGate,...to}=event.to
  last=Object.freeze({revision:event.revision,from:Object.freeze(from),to:Object.freeze(to),normal:event.normal})
  return last
 }
 return Object.freeze({resolve,mist:topology.mist,get revision(){return topology.revision},get last(){return last},get blockedSide(){return topology.blockedGate?.side??0}})
}
