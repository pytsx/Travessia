import {checkpointChecksum,checkpointJSON} from './checkpoint-storage.js'
import {prototypeResistance} from './physical-materials.js'
import {formTerrainSteps} from './world-genesis.js'
import {sampleOak} from './natural-oaks.js'
import {noise} from './physics.js'
import {validateTerritory,regionalOrigin,masks,fieldSample,smooth,unit,segmentDistance} from './territorial-intent.js'
import {runoff,drainTerritory} from './drainage-corridor.js'
import {mossFormationOpportunity} from './pbr-coating.js'
import {relaxMaterialMoisture} from './regional-material-state.js'
import {createEnvironmentalScheduler} from './environment-scheduler.js'
export {exposedSurface} from './exposed-surface.js'
export {territory,paintTerritory,regionalOrigin,validateTerritory,intentions,regimes,biomes} from './territorial-intent.js'

const random=(seed,key,salt)=>{
 let a=seed^Math.imul(key,0x9e3779b1)^Math.imul(salt,0x5bd1e995)
 a=Math.imul(a^a>>>16,0x7feb352d);a=Math.imul(a^a>>>15,0x846ca68b)
 return ((a^a>>>16)>>>0)/4294967296
}
const channels=['moisture','cover','moss','sediment']
const names=['height','slope','exposure','humidity','temperature','rainfall','porosity','fracture','rock','riparian','drainage','canopy',...channels]
const invalid=()=>{throw RangeError('Memória ecológica incompatível com este território.')}
// Ecological days are accelerated scenario units, not seconds of game physics.
// Exactly one shuffled parcel is serviced per slot. No individual plant timer.
const parcels=16,framesPerSlot=120
const forcing={rain:[.94,.04],dry:[0,.32],summer:[.19,.26],winter:[.4,-.26],spring:[.56,-.04],autumn:[.27,-.10]}
const hex=Array.from({length:256},(_,i)=>i.toString(16).padStart(2,'0'))

export function livingEnvironment({recipe:d,field,extent,climatology,protectedSites=[],paths=[],snapshot=null,readOnlyBed=false,genesisFrame=null,riparianMode='legacy',abrasionMode='legacy'}){
 validateTerritory(d,extent)
 if(!['legacy','stage-v1'].includes(riparianMode))throw RangeError('Invalid riparian ecology mode')
 const stageAware=riparianMode==='stage-v1'
 if(!['legacy','native-substrate-v1'].includes(abrasionMode))throw RangeError('Invalid ecology abrasion mode')
 const nativeAbrasion=abrasionMode==='native-substrate-v1'
 if(snapshot&&(nativeAbrasion?snapshot.abrasionMode!==abrasionMode||!Object.hasOwn(snapshot,'abrasionSource'):Object.hasOwn(snapshot,'abrasionMode')||Object.hasOwn(snapshot,'abrasionSource')))invalid()
 if(!field||typeof field.height!=='function')throw TypeError('Falta a superfície física.')
 // Versioned voxel substrate authority is optional. A snapshot with no
 // marker predates it: keep its original mineral fallback and identity for
 // the entire resumed lifetime, including subsequent checkpoints.
 const substrate=field.substrateIdentity
 if(substrate!==undefined&&(typeof substrate!=='string'||!/^voxel-habitat\/1\/[a-f0-9]{8}$/.test(substrate)))throw RangeError('Invalid substrate identity')
 const marked=!!snapshot&&Object.hasOwn(snapshot,'substrateIdentity')
 if(marked&&(substrate===undefined||snapshot.substrateIdentity!==substrate))invalid()
 const activeSubstrate=(!snapshot||marked)?substrate:undefined
 const legacySubstrate=substrate!==undefined&&!activeSubstrate
 // Opt-in normalized abrasion can borrow a physical material only from
 // an explicitly admitted, read-only native substrate. No geometry edits.
 if(nativeAbrasion&&(!activeSubstrate||!readOnlyBed||d.genesis||typeof field.hasSurface!=='function'||typeof field.surfaceMaterialAt!=='function'||!Number.isSafeInteger(field.revision)||field.revision<0))
  throw RangeError('Native abrasion requires a known read-only substrate')
 const climate=climatology??regionalOrigin(d)
 const n=extent<=40?32:64,map=masks(d,extent,n),f=map.fields,w=map.width,N=n*n
 const sample=(key,x,z)=>fieldSample(map,f[key],x,z)
 const materialKeys=Object.keys(prototypeResistance)
 let abrasionCells=null,abrasionSource,abrasionOwner
 if(nativeAbrasion){
  abrasionOwner={revision:field.revision,materialAt:field.surfaceMaterialAt,hasSurface:field.hasSurface}
  abrasionCells=new Uint8Array(N)
  for(let i=0;i<N;i++){
   const x=map.at(i%n),z=map.at(Math.floor(i/n)),present=field.hasSurface(x,z),id=field.surfaceMaterialAt(x,z)
   if(present===false&&id===null){abrasionCells[i]=255;continue} // certified void has no physical abrasion
   const k=materialKeys.indexOf(id)
   if(present!==true||k<0)throw RangeError('Unknown native abrasion material')
   abrasionCells[i]=k
  }
  if(field.substrateIdentity!==activeSubstrate||field.revision!==abrasionOwner.revision||field.surfaceMaterialAt!==abrasionOwner.materialAt||field.hasSurface!==abrasionOwner.hasSurface)
   throw RangeError('Native abrasion substrate changed')
  abrasionSource=checkpointChecksum(checkpointJSON({materials:materialKeys,cells:checkpointChecksum(abrasionCells)}))
  if(snapshot&&snapshot.abrasionSource!==abrasionSource)invalid()
 }
 const rockNoise=noise(d.seed^0x2f243),fractures=noise(d.seed^0x61a2f),variation=noise(d.seed^0x53121)
 // Authored physical corridors may reserve an aligned rectangular support
 // without clearing a circular halo around the entire structure. Circle
 // reservations retain their previous exact semantics.
 const protectedBoxes=protectedSites.filter(p=>p.shape==='box')
 for(const p of protectedBoxes)if(![p.x,p.z,p.halfX,p.halfZ].every(Number.isFinite)||p.halfX<=0||p.halfZ<=0)throw RangeError('Invalid ecological box reservation')
 function protectedBoxAt(x,z,pad=0){
  return protectedBoxes.some(p=>Math.hypot(Math.max(0,Math.abs(p.x-x)-p.halfX),Math.max(0,Math.abs(p.z-z)-p.halfZ))<=pad)
 }
 function protectedAt(x,z,pad=0){
  if(field.hasSurface&&!field.hasSurface(x,z)||sample('reserve',x,z)>.28)return true
  if(protectedBoxAt(x,z,pad))return true
  for(const p of protectedSites)if(p.shape!=='box'&&(p.x-x)**2+(p.z-z)**2<=(p.radius+pad)**2)return true
  for(const p of paths)if(segmentDistance(x,z,p.from,p.to)<=p.width/2+pad)return true
  return false
 }
 const rocks=(x,z,i)=>{
  const mineral=nativeAbrasion?materialKeys[abrasionCells[i]]:legacySubstrate?undefined:field.surfaceMaterialAt?.(x,z)
  const base=mineral==='fractured-scree'?.82:mineral==='river-sand'?.04:.28
  return unit(base+.36*rockNoise(x*.066,z*.066)+.31*fractures(x*.2,z*.15)+sample('stone',x,z)*.78)
 }
 // Erosion-resistant strata express themselves in the real bed, using the
 // same substrate weights later consumed by PBR and the vegetation solver.
 const shaping=d.strokes.some(s=>['raise','lower'].includes(s.kind)&&!s.erase)
 if((shaping||d.genesis)&&!field.heights)throw Error('A gênese e a alteração de altitude requerem terreno de superfície.')
 if(shaping&&readOnlyBed)throw Error('A altitude deste terreno é controlada pela travessia ou bacia.')
 if(!readOnlyBed&&field.heights&&(shaping||d.strokes.some(s=>s.kind==='stone'&&!s.erase))){
  const {heights,resolution:r,step}=field,offset=step*r*.5
  for(let j=0;j<=r;j++)for(let i=0;i<=r;i++){
   const x=i*step-offset,z=j*step-offset,m=sample('stone',x,z)
   const lift=shaping?3.6*(sample('raise',x,z)-sample('lower',x,z)):0
   if((m||lift)&&!protectedAt(x,z,step*1.45))heights[j*(r+1)+i]+=lift+m*(.18+1.32*rocks(x,z)**2)
  }
 }
 const hasRiver=d.strokes.some(s=>s.kind==='river')
 if(hasRiver&&(readOnlyBed||!field.heights||field.riverWater||field.shallowWater))throw Error('O leito já é controlado pela água ou malha existente. Mantenha o curso original ou use outro terreno para esculpir este rio.')
 const river=hasRiver?drainTerritory(d,map,field,protectedAt):null
 if(river)field.riverWater=river
 const groundWater=river??field.shallowWater??field.riverWater??(field.submerged?field:null)
 // Sculpture, river routing and foundations own the bed first. Transfer
 // the mature history directly into this territory's existing occupants,
 // projection, scheduler and checkpoint. No second vegetation registry.
 if(d.genesis){
  const wet=(x,z)=>groundWater?.submerged({x,z,y:0},0,1)>.001?1:0
  const basin=field.shallowWater
  const fixed=(x,z)=>protectedAt(x,z,field.step*1.45)||
   !!(basin&&x>=basin.minX&&x<=basin.maxX&&z>=basin.minZ&&z<=basin.maxZ)||
   !!(field.bank&&(field.bank(x,z)<1.85||Math.abs(x-field.path(z))<3.2))||!!river?.sample(x,z)
  const stages=formTerrainSteps(field,{seed:d.seed,recipe:d.genesis,climate,protectedAt:fixed,
   waterAt:wet,snapshots:!!genesisFrame,
   habitatAt(x,z,out){
    out.forest=sample('forest',x,z);out.meadow=sample('meadow',x,z)
    out.marsh=sample('marsh',x,z);out.rock=rocks(x,z)
    return out
   }})
  for(const stage of stages)if(stage?.grid)genesisFrame?.(stage)
  basin?.seal()
 }
 // The historical riparian field is an authored placement input. Live
 // proximity is a derived observation of the same physical immersion API.
 const riparianProbes=[[0,0,1],[w,0,.78],[-w,0,.78],[0,w,.78],[0,-w,.78],[2*w,0,.36],[-2*w,0,.36],[0,2*w,.36],[0,-2*w,.36]]
 function riparianAt(x,z,strict=false){
  let near=0
  if(groundWater)for(const [u,v,distance] of riparianProbes){
   const depth=groundWater.submerged({x:x+u,z:z+v,y:0},0,1)
   if(strict&&!Number.isFinite(depth))throw RangeError('Invalid riparian water sample')
   if(depth>.01)near=Math.max(near,distance)
  }
  return near
 }
 const formation=field.genesis,site={}
 for(const key of names)f[key]=new Float32Array(N)
 const each=fn=>{for(let i=0;i<N;i++)fn(i,map.at(i%n),map.at(Math.floor(i/n)))}
 each((i,x,z)=>{f.height[i]=field.height(x,z)})
 const basin=runoff(f.height,n),habitat={}
 each((i,x,z)=>{
  const y=f.height[i],profile=climate.sampleAt(x,z,habitat)
  const dx=(field.height(x+w/2,z)-field.height(x-w/2,z))/w,dz=(field.height(x,z+w/2)-field.height(x,z-w/2))/w
  const slope=unit(Math.hypot(dx,dz)),porous=variation(x*.13,z*.13)
  // Three horizon samples along a fixed annual solar transect.
  let horizon=0
  for(const r of [2,5,10])horizon=Math.max(horizon,(field.height(x+r*.6,z-r*.8)-y)/r)
  const crown=unit(f.forest[i]*(1-.78*f.meadow[i])*(1-.64*slope)*(1-f.reserve[i]))
  const sun=unit(.48+profile.exposure*.43-.35*dx+.25*dz-.57*crown-.58*horizon)
  const rock=unit(rocks(x,z,i)+.65*slope-.22*f.marsh[i])
  const cracks=unit(.14+.53*rock+.4*Math.abs(fractures(x*.32,z*.19)))
  const pores=unit(.67-.34*rock+.23*porous+.18*cracks)
  const flow=unit(Math.log2(basin[i])/5)
  const near=riparianAt(x,z,stageAware)
  const wet=unit(.06+.43*profile.humidity+.26*profile.precipitation+.37*near+.18*flow+
    .24*f.marsh[i]*(1-slope)+.12*pores+.08*crown-.17*sun-.2*slope)
  const potential=mossFormationOpportunity({...profile,shade:1-sun,exposure:sun})
  const canopy=unit(crown*(.12+wet*1.31)*(1-.48*rock))
  f.slope[i]=slope;f.exposure[i]=sun;f.rock[i]=rock;f.porosity[i]=pores;f.fracture[i]=cracks
  f.drainage[i]=flow;f.canopy[i]=canopy;f.riparian[i]=near
  f.humidity[i]=profile.humidity;f.temperature[i]=profile.temperature;f.rainfall[i]=profile.precipitation
  f.moisture[i]=wet;f.sediment[i]=unit(.03+.44*flow+.31*near-.18*slope+.56*(field.terrainDeposit?.weightAt(x,z)??0))
  f.cover[i]=unit((.12+.84*Math.max(canopy,f.meadow[i],f.marsh[i]))*(.23+wet)*(1-.43*rock))
  f.moss[i]=unit((.32*potential+.96*wet-.12*sun)*(.28+.46*cracks+.52*pores))
  if(formation){
   const g=formation.sampleAt(x,z,site)
   f.canopy[i]=g.canopy
   f.cover[i]=unit(g.pioneer+.52*g.canopy)
   f.moss[i]=g.moss
   f.moisture[i]=g.moisture
   f.sediment[i]=unit(.45*f.sediment[i]+5*g.sediment)
   f.rock[i]=unit(.7*g.rock+.3*rock+g.wear)
   f.exposure[i]=unit(.64*g.exposure+.36*sun-.26*g.canopy)
  }
 })
 const cells=Array.from({length:parcels},()=>[])
 for(let i=0;i<N;i++)cells[Math.floor(i%n*4/n)+Math.floor(i/n*4/n)*4].push(i)
 const extras=new Set(),taken=new Set(),dropped=new Map()
 const points=[],chunks=new Map(),sites=new Map(),locks=new Map()
 // Spatial keys are stable under brush changes and traversal order.
 const chunkSize=16,chunkKey=(x,z)=>Math.floor(x/chunkSize)+','+Math.floor(z/chunkSize)
 function register(o){
  const key=chunkKey(o.x,o.z)
  if(!chunks.has(key))chunks.set(key,[])
  chunks.get(key).push(o);sites.set(o.id,o);points.push(o)
 }
 const guild=(x,z)=>map.key(x,z)
 function seedLayer(layer,spacing){
  const m=Math.ceil(2*extent/spacing),size=2*extent/m
  for(let j=0;j<m;j++)for(let i=0;i<m;i++){
   const id=layer*1000000+j*m+i,r=s=>random(d.seed,id,s)
   const x=-extent+(i+.1+.8*r(1))*size,z=-extent+(j+.1+.8*r(2))*size,k=guild(x,z)
   const wood=sample('canopy',x,z),soil=f.rock[k],wet=f.moisture[k],marsh=f.marsh[k],grass=f.meadow[k]
   const influence=Math.max(wood,marsh,grass,f.stone[k],f.riparian[k],formation?f.cover[k]:0)
   if(formation&&(layer===0?wood:layer===1?f.cover[k]+f.stone[k]:f.cover[k])<=.008)continue
   if(influence<.04||f.reserve[k]>.38||r(9)>d.density*influence*(layer===0?1:.92))continue
   if(protectedAt(x,z,layer===0?.94:layer===1?.49:.13)||(groundWater?.submerged({x,z,y:0},0,1)??0)>.005)continue
   if(f.slope[k]>.85&&layer!==1)continue
   let kind,scale
   if(layer===0){
    if(r(3)>wood*1.36||marsh>.78)continue
    const choice=r(4)
    kind=wet>.77&&choice<.48?'riparian':soil>.56||choice<.19?'crooked':choice>.82?'spreading':choice>.44?'oak':'sapling'
    scale=(.7+.53*r(5))*(.82+.27*wet)
   }else if(layer===1){
    if(r(3)<.07+soil*soil*.58+f.stone[k]*.28){kind='boulder';scale=.26+.78*r(5)*(.61+soil)}
    else if((!formation||f.cover[k]>.09)&&r(3)<.31+.28*wet){kind='shrub';scale=.4+.67*r(5)}
    else continue
   }else{
    if(r(3)>.36+grass*.72+marsh*.53+f.riparian[k]*.22+(formation?f.cover[k]*.63:0))continue
    kind=marsh>.34||f.riparian[k]>.55?'rush':'grass';scale=.63+.78*r(5)
   }
   // Large procedural boulders can exceed the generic initial placement
   // pad. Rectangular physical reservations must also clear the actual KCC
   // collision radius, at its generated scale.
   if((layer===0||kind==='boulder')&&protectedBoxAt(x,z,(layer===0?.17:.42)*scale))continue
   const radius=layer===0?.7:layer===1?.42:.09
   if(layer<2){
    let occupied=false
    const a=Math.floor(x/2),b=Math.floor(z/2)
    for(let u=a-1;u<=a+1;u++)for(let v=b-1;v<=b+1;v++)
     for(const p of locks.get(u+','+v)??[])if(Math.hypot(x-p.x,z-p.z)<p.radius+radius)occupied=true
    if(occupied)continue
    const key=a+','+b
    if(!locks.has(key))locks.set(key,[])
    locks.get(key).push({x,z,radius})
   }
   const oak=d.genesis?.oakProfileVersion===1&&formation&&layer===0&&kind!=='riparian'?sampleOak(d.seed,x,z,formation.sampleAt(x,z,site)):null
   register({id,x,z,y:field.height(x,z),cell:k,layer,kind,scale,yaw:r(6)*Math.PI*2,tint:r(7),...(oak?{oak}:{})})
  }
 }
 seedLayer(0,3.7);seedLayer(1,2.12);seedLayer(2,.79)
 const identity='territory/1/'+checkpointChecksum(checkpointJSON({d,extent,protectedSites,paths,revision:field.revision,climate:climate.recipe,bed:checkpointChecksum(new Uint8Array(f.height.buffer)),...(stageAware?{riparianMode}:{}),...(activeSubstrate===undefined?{}:{substrate:activeSubstrate}),...(nativeAbrasion?{abrasionMode,abrasionSource}:{})}))
 let revision=0,geometryRevision=0,slots=0,frames=0,forcingNow=null,live=null
 const owners=cells.map((items,id)=>({id:String(id),value:{items,tick:0}}))
 let local={}
 const staged=new Float32Array(N/parcels*channels.length)
 function advance(parcel,{toTick}){
  let k=0
  for(const i of parcel.items){
   const x=map.at(i%n),z=map.at(Math.floor(i/n))
   const sun=f.exposure[i],fr=f.fracture[i],pores=f.porosity[i],near=stageAware?Math.fround(riparianAt(x,z,true)):f.riparian[i],sl=f.slope[i]
   const weather=live?.(x,z,local)
   const weatherRain=weather?.rain,weatherTemperature=weather?.temperature,weatherHumidity=weather?.humidity
   if(weatherRain!=null&&!Number.isFinite(weatherRain)||weatherTemperature!=null&&!Number.isFinite(weatherTemperature)||
      weatherHumidity!=null&&!Number.isFinite(weatherHumidity))throw RangeError('Invalid living weather sample')
   const rain=forcingNow?.[0]??weatherRain??f.rainfall[i]
   const temperature=unit((weatherTemperature??f.temperature[i])+(forcingNow?.[1]??0))
   const wet=f.moisture[i],green=f.cover[i]
   const humidity=unit((weatherHumidity??f.humidity[i])+.22*near+.16*f.marsh[i]-.15*sun+.11*green)
   const film=relaxMaterialMoisture(wet,{rain,temperature,humidity},1.8)
   const reserve=.22*near+.11*f.marsh[i]+.086*pores+.088*f.drainage[i]
   const next=unit(wet+(film-wet)*(.23+.25*sun+.14*sl)+.14*reserve-.034*temperature*sun)
   // Native material is known independently of optical sediment/rock
   // indexes. This remains the same normalized ecological susceptibility,
   // not a volume, hydraulic coefficient or terrain mutation.
   const material=nativeAbrasion?materialKeys[abrasionCells[i]]:f.rock[i]>.65?'fractured-scree':f.sediment[i]>.37?'river-sand':'dry-loam'
   const abrasion=material===undefined?0:rain*sl*(1-green)*.052*(1-prototypeResistance[material].cohesion)
   const sediment=unit(f.sediment[i]+rain*(1-sl)*(.014*f.drainage[i]+.009*near)-abrasion-.001)
   const carrying=unit((.09+Math.max(f.meadow[i],f.marsh[i],f.canopy[i],near)*.96)*(.04+1.26*next)*(1-.39*f.rock[i])*(.7+.43*temperature))
   const shelter=unit(.56*pores+.46*fr+.39*(1-sun)+.14*sediment)
   const mossTarget=unit(smooth((next-.15)/.67)*shelter*(1-.44*sun))
   // Preserve the prior Float32 storage rounding without exposing partial
   // updates when a later weather sample fails.
   staged[k++]=next
   staged[k++]=unit(green+(carrying-green)*(carrying>green?.064:.12)-abrasion)
   staged[k++]=unit(f.moss[i]+(mossTarget-f.moss[i])*(mossTarget>f.moss[i]?.083:.17)-abrasion)
   staged[k++]=sediment
  }
  k=0
  for(const i of parcel.items)for(const key of channels)f[key][i]=staged[k++]
  parcel.tick=toTick
 }
 if(snapshot){
  if(snapshot.clock?.failed?.length||snapshot.clock?.cycle!==Math.ceil(snapshot.slots/parcels)||
   snapshot.clock?.pending?.length!==(parcels-snapshot.slots%parcels)%parcels||
   !snapshot.clock.pending.every(id=>owners.some(o=>o.id===id)))invalid()
  if(snapshot.version!==1||snapshot.identity!==identity||!Number.isSafeInteger(snapshot.slots)||snapshot.slots<0||
   !Number.isInteger(snapshot.frames)||snapshot.frames<0||snapshot.frames>=framesPerSlot||snapshot.clock?.epoch!==(snapshot.slots||-1)||
   !Array.isArray(snapshot.ticks)||snapshot.ticks.length!==parcels||snapshot.ticks.some(x=>!Number.isSafeInteger(x)||x<0||x>snapshot.slots)||
   !Array.isArray(snapshot.removed)||snapshot.removed.length>points.length||!Array.isArray(snapshot.added)||snapshot.added.length>snapshot.removed.length||
   typeof snapshot.values!=='string'||snapshot.values.length!==N*channels.length*8||!/^[a-f0-9]+$/.test(snapshot.values))invalid()
  slots=snapshot.slots;frames=snapshot.frames
  for(const [i,p] of owners.entries())p.value.tick=snapshot.ticks[i]
  const bytes=Uint8Array.from(snapshot.values.match(/../g),v=>parseInt(v,16)),view=new DataView(bytes.buffer)
  let k=0
  for(const key of channels)for(let i=0;i<N;i++){
   const value=view.getFloat32(k,true);k+=4
   if(!(value>=0&&value<=1))invalid()
   f[key][i]=value
  }
  for(const id of snapshot.removed){
   if(!sites.has(id)||taken.has(id)||sites.get(id).kind!=='boulder')invalid()
   taken.add(id)
  }
  for(const p of snapshot.added){
   if(!Array.isArray(p)||p.length!==3||!taken.has(p[0])||dropped.has(p[0])||!place(...p))invalid()
  }
 }
 function makeScheduler(clock){
  const next=createEnvironmentalScheduler({seed:d.seed,budget:1,intervalTicks:1,residentLimit:parcels,
   readTick:p=>p.tick,advance,checkpoint:clock})
  for(const row of owners)next.replaceChunk('parcel-'+row.id,[row])
  return next
 }
 let scheduler=makeScheduler(snapshot?.clock??null),advancing=false
 let admittingResource=false
 function requireIdle(){
  if(advancing||admittingResource)throw Error('Living environment update reentry')
  if(nativeAbrasion&&(field.substrateIdentity!==activeSubstrate||field.revision!==abrasionOwner.revision||field.surfaceMaterialAt!==abrasionOwner.materialAt||field.hasSurface!==abrasionOwner.hasSurface))
   throw RangeError('Native abrasion substrate changed')
 }
 function waterLevel(){
  if(!river)return
  let volume=0
  for(const wet of f.moisture)volume+=wet
  river.setStage(volume/N)
 }
 function slot(){
  requireIdle()
  // The scheduler normally quarantines a callback because effects may have
  // escaped. This private owner stages all effects, so a rejected batch can
  // instead restore its exact prior cursor and retry at the same logical slot.
  const previous=scheduler.checkpoint(),previousLocal={...local}
  advancing=true
  try{
   const status=scheduler.step(slots+1)
   if(status.failures.length){
    scheduler=makeScheduler(previous)
    local=previousLocal
    throw Error(status.failures[0].reason)
   }
   slots++
   revision++
   if(stageAware||!forcingNow)waterLevel()
  }finally{advancing=false}
 }
 function advanceDays(days,regime){
  requireIdle()
  if(!Number.isInteger(days)||days<1||days>730||!Object.hasOwn(forcing,regime))invalid()
  forcingNow=forcing[regime]
  try{for(let i=0;i<days*parcels;i++)slot()}finally{forcingNow=null;waterLevel()}
 }
 // Versioned stage-aware history advances stage at every committed parcel,
 // so grouping authored days or restoring a checkpoint cannot change the
 // result. Legacy history retains its original batched waterLevel cadence.
 if(stageAware)waterLevel()
 if(!snapshot)for(const period of d.history)advanceDays(period.days,period.regime)
 waterLevel()
 function step(sampleWeather){
  requireIdle()
  if(++frames<framesPerSlot)return false
  frames=0;live=sampleWeather
  try{slot()}catch(error){frames=framesPerSlot-1;throw error}finally{live=null}
  return true
 }
 function checkpoint(){
  requireIdle()
  const bytes=new Uint8Array(N*channels.length*4),view=new DataView(bytes.buffer)
  let i=0
  for(const key of channels)for(const x of f[key]){view.setFloat32(i,x,true);i+=4}
  return {version:1,identity,...(activeSubstrate===undefined?{}:{substrateIdentity:activeSubstrate}),...(nativeAbrasion?{abrasionMode,abrasionSource}:{}),frames,slots,clock:scheduler.checkpoint(),ticks:owners.map(x=>x.value.tick),
   removed:[...taken],added:[...dropped.values()].map(o=>[o.id,o.x,o.z]),values:Array.from(bytes,b=>hex[b]).join('')}
 }
 // Admission observes the exact selected native shape before custody or
 // geometry revision changes. Existing offline/debug callers omit the port.
 function admitResource(action,item,authorize){
  if(authorize===undefined)return true
  const shape=colliderDescriptor(item)
  if(!shape||typeof authorize!=='function')return false
  admittingResource=true
  try{return authorize(Object.freeze({action,resourceId:item.id,obstacle:Object.freeze(shape),
   identity,geometryRevision}))===true}finally{admittingResource=false}
 }
 function place(id,x,z,authorize){
  if(![x,z].every(Number.isFinite)||Math.max(Math.abs(x),Math.abs(z))>=extent-.5||protectedAt(x,z,.6)||protectedBoxAt(x,z,.42*sites.get(id).scale)||
     (river?(river.sample(x,z)?.baseDepth??0)>.001:groundWater?.submerged({x,z,y:0},0,1)>.01)||points.some(o=>o.layer<2&&!taken.has(o.id)&&Math.hypot(x-o.x,z-o.z)<.96)||
     [...extras].some(o=>Math.hypot(x-o.x,z-o.z)<.96))return false
  const item={...sites.get(id),x,z,cell:guild(x,z),y:field.height(x,z)}
  if(!admitResource('place',item,authorize))return false
  dropped.set(id,item);extras.add(item);revision++;geometryRevision++
  return true
 }
 function interact(body,action,authorize){
  requireIdle()
  if(action==='take'){
   let candidate,dist=3.2
   visit(body.x,body.z,dist,o=>{
    if(o.kind!=='boulder')return
    const r=Math.hypot(body.x-o.x,body.z-o.z)
    if(r<dist){dist=r;candidate=o}
   })
   if(!candidate||!admitResource('take',candidate,authorize))return false
   taken.add(candidate.id);dropped.delete(candidate.id);extras.delete(candidate);revision++;geometryRevision++
   return true
  }
  if(action!=='place')return false
  const id=[...taken].find(k=>!dropped.has(k))
  return id!==undefined&&place(id,body.x+Math.sin(body.yaw)*1.9,body.z-Math.cos(body.yaw)*1.9,authorize)
 }
 function visit(x,z,r,fn){
  for(let a=Math.floor((x-r)/chunkSize);a<=Math.floor((x+r)/chunkSize);a++)
   for(let b=Math.floor((z-r)/chunkSize);b<=Math.floor((z+r)/chunkSize);b++)
    for(const o of chunks.get(a+','+b)??[])if(!taken.has(o.id)&&(o.x-x)**2+(o.z-z)**2<=r*r)fn(o)
  for(const o of extras)if((o.x-x)**2+(o.z-z)**2<=r*r)fn(o)
 }
 // KCC and any spatial consumer borrow this same physical descriptor.
 // Neither weather-only revision nor canopy presentation changes its shape.
 function colliderDescriptor(o){
  if(o.layer!==0&&o.kind!=='boulder')return null
  const tree=o.layer===0,r=(tree?.17:.42)*o.scale
  return {id:4000000000+o.id,x:o.x,z:o.z,r,bottom:o.y-.08,top:o.y+(tree?3.4:.85)*o.scale,walkable:false}
 }
 function colliders(x,z,r=12){
  const out=[]
  visit(x,z,r,o=>{const c=colliderDescriptor(o);if(c)out.push(c)})
  return out
 }
 // The maximum radius is formation-owned and deposited points retain scale.
 // Query the existing chunk index, including shapes whose centers are just
 // outside the requested box. No second obstacle roster or full scan per tick.
 const maxColliderRadius=points.reduce((r,o)=>Math.max(r,colliderDescriptor(o)?.r??0),0)
 // Restoring a snapshot creates a new source lifetime, not a live mutation.
 geometryRevision=0
 function queryObstacleBounds({minX,minZ,maxX,maxZ}={}){
  requireIdle()
  const pad=maxColliderRadius+2,limit=extent+pad
  if(![minX,minZ,maxX,maxZ].every(v=>Number.isFinite(v)&&Math.abs(v)<=limit)||minX>=maxX||minZ>=maxZ)
   throw RangeError('Invalid ecology obstacle bounds')
  const x=(minX+maxX)*.5,z=(minZ+maxZ)*.5,out=[]
  visit(x,z,Math.hypot((maxX-minX)*.5,(maxZ-minZ)*.5)+maxColliderRadius,o=>{
   const c=colliderDescriptor(o)
   if(c&&c.x+c.r>=minX&&c.x-c.r<=maxX&&c.z+c.r>=minZ&&c.z-c.r<=maxZ)out.push(c)
  })
  return out
 }
 const obstacleSource=Object.freeze({identity,queryBounds:queryObstacleBounds,get geometryRevision(){return geometryRevision}})
 const materialAt=(x,z)=>sample('rock',x,z)>.65?'fractured-scree':sample('sediment',x,z)>.37?'river-sand':'dry-loam'
 const maskAt=(x,z,ny,out)=>{
  const rock=sample('rock',x,z),flow=sample('riparian',x,z),grass=sample('meadow',x,z)
  out[0]=unit(.06+.96*rock**1.7+.34*flow+.65*(1-ny)-.13*grass)
  out[1]=.94+.16*sample('canopy',x,z);out[2]=.97+.06*variation(x*.56,z*.56)
 }
 return {map,climate,river,materialAt,protectedAt,points,chunks,visit,colliders,navigationObstacleSource:()=>obstacleSource,step,advanceDays,checkpoint,sample,interact,maskAt,
  get revision(){return revision},get day(){return Math.floor(slots/parcels)},get carried(){return taken.size-dropped.size},
  get removed(){return taken.size},get budget(){return {owners:scheduler.resident,perSlot:1,cellsPerSlot:N/parcels}}}
}
