import {random} from './mundo.js'
import {finishSteps} from '@travessia/engine'
import {campaignTreeVariant} from './campaign-tree-visual.js'
import {vegetationTreeObstacles} from './vegetation-response.js'

// Pure authoring: the emitter applies the host's placement policy. Keep
// the authored RNG order, including conditional short-circuit calls.
export function authorForestCover(f,i,rand,emit,area){
 return finishSteps(authorForestCoverSteps(f,i,rand,emit,area))
}
export function* authorForestCoverSteps(f,i,rand,emit,area){
 if(![0,4,5].includes(i))return
 const recruitment=random(f.seed^0x42ed)
 const size=area?.size??114,ratio=(size/114)**2
 for(let k=0;k<24000*ratio;k++){
  if(area&&k&&k%1024===0)yield
  const x=rand()*size-size/2+(area?.cx??0),z=rand()*size-size/2+(area?.cz??0),bank=f.bank(x,z)
  if(bank<.26||Math.abs(x-f.path(z))<1.85||(Math.abs(x)<5&&Math.abs(z-f.crossing)<10))continue
  if(f.genesis){
   const site=f.genesis.sampleAt(x,z)
   if(site.reserve>.65||recruitment()>.2+site.pioneer+.38*site.canopy)continue
  }
  const y=f.bed(x,z)
  if(k<580*ratio&&Math.abs(x)>4&&(area||Math.abs(z)<54)){
   const s=(.49+rand()*.76)*(i===4?.72:1)
   emit('bush',x,y-.14*s,z,s,s,s,rand()*6.28,s*1.7)
  }else if(Math.sin(x*.9+z*.42)+Math.cos(z*1.64)>-.54||bank<2){
   const s=4.4+rand()*4
   emit('grass',x,y-.045,z,s,s,s,rand()*6.28,.66)
   if(bank<2.4||rand()<.29)for(let j=0;j<3;j++){
    const u=x+rand()*.64-.32,v=z+rand()*.64-.32
    emit('grass',u,f.bed(u,v)-.04,v,s,s*.84,s,rand()*6.28,.7)
   }
  }
 }
}

// One pure normal Selva manifest: exact authored source identity, leaf
// choice, and compact cover rows. No render resources or reaction state.
export function campaignForestManifest({field,seed,chapter,scenery,obstacles}){
 if(chapter!==0||!Number.isInteger(seed)||seed<0||seed>0xffffffff||!Array.isArray(scenery)||!Array.isArray(obstacles))throw TypeError('Normal Selva only')
 const rand=random(seed^927489),resolve=vegetationTreeObstacles(obstacles),trees=[],bushes=[],patches=new Map(),ownerOrdinals=field.geologyExposure?new Set():null
 for(const [index,source] of scenery.entries()){
  if(source.kind!=='tree'&&source.kind!=='cypress')continue
  const ordinal=ownerOrdinals?source.formationOrdinal:index
  if(ownerOrdinals){
    if(!Number.isSafeInteger(ordinal)||ordinal<0||ownerOrdinals.has(ordinal))throw RangeError('Invalid canonical forest owner ordinal')
    ownerOrdinals.add(ordinal)
  }
  const variant=campaignTreeVariant(seed,source.canonical??source),leaf=source.leaf??(rand()<.76)
  trees.push(Object.freeze({index,id:'t:'+ordinal,source,obstacle:resolve(source),variant,leaf}))
 }
 // Persistent resource keys contain signed world coordinates and commas.
 // Reaction IDs belong to the local visit and follow the native grammar.
 if(field.cover)return {trees,bushes:field.cover.bushes.map((b,i)=>({id:'b:'+i,args:b.args})),patches:field.cover.patches}
 authorForestCover(field,chapter,rand,(kind,x,y,z,sx,sy,sz,angle,r)=>{
  if(kind==='bush'){bushes.push(Object.freeze({id:'b:'+bushes.length,args:Object.freeze([x,y,z,sx,sy,sz,angle,r])}));return}
  const key=Math.floor(x/8)+','+Math.floor(z/8)
  if(!patches.has(key))patches.set(key,[])
  patches.get(key).push(x,y,z,sx,sy,angle,r)
 })
 for(const [key,rows] of patches)patches.set(key,Float32Array.from(rows))
 return {trees:Object.freeze(trees),bushes:Object.freeze(bushes),patches}
}
