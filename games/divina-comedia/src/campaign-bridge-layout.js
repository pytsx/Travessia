// Game-owned first connection: original seeded Selva and Aqueronte remain
// intact except for a bounded road cut through their otherwise steep rims.
import { terrainGridSteps,finishSteps } from '@travessia/engine'
import { ribbonSurface } from '@travessia/engine/ribbon-surface'
import { sceneCollection } from '@travessia/engine/scene-transition'
import { extent } from './relevo.js'

// Campaign-owned declarative connection catalogue. The engine has no chapter knowledge.
const chapterIds=Object.freeze(['selva','aqueronte','vendaval','cocito','sete-marcas','eden','esferas','empireo'])
const connectionSpecs=[
  ['selva-aqueronte','selva','aqueronte','guarda','arauto'],
  ['aqueronte-vendaval','aqueronte','vendaval','guarda','arauto'],
  ['vendaval-cocito','vendaval','cocito','arauto','guarda'],
  ['cocito-sete-marcas','cocito','sete-marcas','guarda','arauto'],
  ['sete-marcas-eden','sete-marcas','eden','guarda','loba'],
  ['eden-esferas','eden','esferas','loba','onça'],
  ['esferas-empireo','esferas','empireo','arauto','guarda'],
]
// IDs and anchor references are neutral data. The host alone owns chapter
// seeds, terrain anchors, encounter/quest rules and actual bridge geometry.
export const CAMPAIGN_COLLECTION=sceneCollection({version:1,topology:'sequence',entry:chapterIds[0],
  scenes:chapterIds.map((id,i)=>({id,document:'chapter-'+i,anchors:['entrance','exit']})),
  transitions:connectionSpecs.map(([id,from,to])=>({id,from:{scene:from,anchor:'exit'},to:{scene:to,anchor:'entrance'},mode:'continuous'}))})
const actorsByLink=new Map(connectionSpecs.map(([id,,,a,b])=>[id,[a,b]]))
const chapterIndex=new Map(chapterIds.map((id,i)=>[id,i]))
export const CAMPAIGN_LINKS=Object.freeze(CAMPAIGN_COLLECTION.definition.transitions.map(reference=>{
  const {id}=reference,from=chapterIndex.get(reference.from.scene),to=chapterIndex.get(reference.to.scene),[a,b]=actorsByLink.get(id)
  return Object.freeze({id,from,to,offsetZ:-260,mouth:extent,entry:-43,arrival:43,width:6.4,
    farewell:from===4?'v10':null,
    encounter:Object.freeze([{id:8001+10*from,kind:a,fraction:.31},{id:8002+10*from,kind:b,fraction:.47}].map(Object.freeze)),
  })
}))
const linksById=new Map(CAMPAIGN_LINKS.map(link=>[link.id,link]))
// The campaign authors its route windows; native station indices remain the
// physical/visual chunk authority. The engine profile sees only route space.
export const CAMPAIGN_STREAMING=Object.freeze({cuts:Object.freeze([.33,.66]),ahead:44,behind:32,retention:2,milestones:Object.freeze({prepare:.50,forward:.64,return:.51})})
export function campaignRoutePlan(route){
  const cut=[0,...CAMPAIGN_STREAMING.cuts.map(f=>Math.round(route.count*f)),route.count]
  const chunks=cut.slice(0,-1).map((first,i)=>({id:'span-'+i,first,last:cut[i+1],start:route.stations[first].s,end:route.stations[cut[i+1]].s}))
  return {chunks,profile:{version:1,zones:chunks.map(({id,start,end})=>({id,start,end})),ahead:CAMPAIGN_STREAMING.ahead,behind:CAMPAIGN_STREAMING.behind,retention:CAMPAIGN_STREAMING.retention,milestones:CAMPAIGN_STREAMING.milestones}}
}
export const FIRST_LINK=CAMPAIGN_LINKS[0]
export const campaignLinkFor=chapter=>Number.isInteger(chapter)?linksById.get(CAMPAIGN_COLLECTION.successor(chapterIds[chapter])?.id)??null:null
const ease=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t)}
// Same source terrain and side must keep identity on normal chapter retry.
// Weak ownership follows the existing bounded map cache.
const mouths=new WeakMap(),mouthLineage=new WeakMap()
const terrainAuthority=f=>({f,heights:f.heights,height:f.height,bed:f.bed,step:f.step,resolution:f.resolution})
export function bridgeMouth(field,side){return finishSteps(bridgeMouthSteps(field,side))}
export function* bridgeMouthSteps(field, side) {
  if(side!==-1&&side!==1)throw new RangeError('Invalid mouth side')
  let bySide=mouths.get(field)
  if(!bySide)mouths.set(field,bySide=new Map())
  if(bySide.has(side))return bySide.get(side)
  const anchor=field.height(0,side*43)
  const cut=(x,z)=>ease((side*z-45)/9)*(1-ease((Math.abs(x)-4)/9))
  const bed=yield* terrainGridSteps(extent,field.resolution,(x,z)=>{
    const w=cut(x,z)
    return field.bed(x,z)*(1-w)+anchor*w
  })
  const height=(x,z)=>cut(x,z)>0?bed.height(x,z):field.height(x,z)
  const mouth={...field,...bed,bed:bed.height,height,cameraHeight:(x,z)=>cut(x,z)>0?height(x,z):field.cameraHeight(x,z)}
  if(bySide.has(side))return bySide.get(side)
  bySide.set(side,mouth)
  mouthLineage.set(mouth,[...(mouthLineage.get(field)??[terrainAuthority(field)]),terrainAuthority(mouth)])
  return mouth
}

// The staged destination uses at most the native base and two carved
// mouths. Height delegates through this exact chain; guard every underlying
// grid's bits and evaluation functions against a change before KCC adoption.
// Unknown/custom authority is deliberately ineligible rather than guessed.
export function bridgeDestinationTerrainGuard(field){
  const lineage=mouthLineage.get(field)
  if(!lineage||lineage.length<2||lineage.length>3)return null
  const same=({f,heights,height,bed,step,resolution})=>f.heights===heights&&f.height===height&&f.bed===bed&&f.step===step&&f.resolution===resolution
  const records=[]
  for(const entry of lineage){
    const {heights,resolution,height,bed}=entry
    if(!same(entry)||!(heights instanceof Float32Array)||heights.length!==(resolution+1)**2||typeof height!=='function'||typeof bed!=='function')return null
    const words=new Uint32Array(heights.buffer,heights.byteOffset,heights.length)
    records.push({...entry,words,saved:words.slice()})
  }
  return ()=>{
    for(const r of records){
      if(!same(r)||r.words.length!==r.saved.length)return false
      for(let i=0;i<r.words.length;i++)if(r.words[i]!==r.saved[i])return false
    }
    return true
  }
}

// Used by both rendered geometry and native colliders. In world coordinates
// the source's north rim and destination's south rim are 116 metres apart.
export function campaignChapterField(field,chapter){return finishSteps(campaignChapterFieldSteps(field,chapter))}
export function* campaignChapterFieldSteps(field,chapter){
  // Intermediate chapters have both mouths from their first preparation, so
  // the next outgoing link can attach to the live scene without rebuilding it.
  if(chapter>0)field=yield* bridgeMouthSteps(field,1)
  if(campaignLinkFor(chapter))field=yield* bridgeMouthSteps(field,-1)
  return field
}
export function campaignBridgeLayout(source,destination,link=FIRST_LINK){return finishSteps(campaignBridgeLayoutSteps(source,destination,link))}
export function* campaignBridgeLayoutSteps(source,destination,link=FIRST_LINK,{adaptSource}={}) {
  const base=yield* campaignChapterFieldSteps(source,link.from),a=adaptSource?.(base)??base,b=yield* campaignChapterFieldSteps(destination,link.to)
  const shift=link.offsetZ, far=shift+extent
  const y0=a.height(0,-extent), y1=b.height(0,extent)
  const route=ribbonSurface([
    [0,y0,-extent],[0,y0,-extent-12],[7,y0+4,-extent-32],
    [19,(y0+y1)/2+7,-extent-60],[15,y1+4,far+29],[0,y1,far+12],[0,y1,far],
  ],{step:.6,width:u=>link.width+3.2*Math.sin(Math.PI*u)**4})
  const height=(x,z)=>z>=-extent?a.height(x,z):z<=far?b.height(x,z-shift):(route.height(x,z)??-32)
  const region=(x,z)=>z>=-extent?a:z<=far?b:null
  function fieldAt(originZ) {
    const local=(x,z)=>({x,z:z+originZ})
    const map=(fn,fallback)=>(x,z)=>{const p=local(x,z),r=region(x,p.z);return r?r[fn](x,r===b?p.z-shift:p.z):fallback}
    return {...(originZ===0?a:b),height:(x,z)=>height(x,z+originZ),
      cameraHeight:(x,z)=>{const p=local(x,z),r=region(x,p.z);return r?r.cameraHeight(x,r===b?p.z-shift:p.z):height(x,p.z)},
      bank:map('bank',8),depth:map('depth',0),pace:map('pace',1),bridge:map('bridge',true),bed:(x,z)=>height(x,z+originZ),
      submerged(body,time,swell){const p=local(body.x,body.z),r=region(p.x,p.z);return r?r.submerged({...body,z:r===b?p.z-shift:p.z},time,swell):0},
      drift(body,time,dt,swell){const p=local(body.x,body.z),r=region(p.x,p.z);return r?r.drift({...body,z:r===b?p.z-shift:p.z},time,dt,swell):{dx:0,dz:0}},
    }
  }
  return {source:a,destination:b,route,shift,far,height,fieldAt}
}

// Exact regular grid triangulation, including the native engine diagonal.
export function bridgeTerrainMesh(field,offsetZ=0,resolution=288,firstRow=0,lastRow=resolution) {
  if(!Number.isInteger(firstRow)||!Number.isInteger(lastRow)||firstRow<0||lastRow>resolution||firstRow>=lastRow)throw new RangeError('Invalid terrain rows')
  const size=resolution+1,rows=lastRow-firstRow,vertices=new Float32Array(size*(rows+1)*3),indices=new Uint32Array(resolution*rows*6)
  let k=0,j=0
  for(let z=firstRow;z<=lastRow;z++)for(let x=0;x<size;x++){
    const px=x*2*extent/resolution-extent,pz=z*2*extent/resolution-extent
    vertices.set([px,field.height(px,pz),pz+offsetZ],k);k+=3
    if(x<resolution&&z<lastRow){const n=(z-firstRow)*size+x;indices.set([n,n+size,n+1,n+1,n+size,n+size+1],j);j+=6}
  }
  return {vertices,indices}
}
