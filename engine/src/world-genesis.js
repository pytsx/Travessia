import {terrainSurfaceDepositSteps} from './terrain-surface-deposit.js'
import {checkpointChecksum} from './checkpoint-storage.js'
// Deterministic, bounded regional preparation. Positions are metres. The
// normalized soil, flux and population indices are not SI measurements.
import {atmosphericAxes,terrainWind} from './spatial-climate.js'
import {noise} from './physics.js'
import {habitualSubstrateMoisture} from './moss-substrate.js'
import {createRegionalClimatology} from './regional-climatology.js'
import {finishSteps} from './preparation.js'

const unit=x=>Math.max(0,Math.min(1,x))
const range=(n,a,b)=>Number.isFinite(n)&&n>=a&&n<=b
const fields=(o,keys)=>o&&Object.getPrototypeOf(o)===Object.prototype&&Object.keys(o).every(k=>keys.includes(k))
const names=['height','delta','rock','rain','temperature','exposure','flow','water','wear','sediment','moisture','soil','pioneer','canopy','moss','litter','reserve',
 'slopeX','slopeZ','shelter','windX','windZ','windLoadX','windLoadZ','windLoad',
 'rainWear','riverWear','windWear','dust','weathering']
// Exact engineering reserves suppress applied changes, not climatic inputs.
const protectedChannels=new Set(['height','reserve','delta','wear','rainWear','riverWear','windWear','sediment','dust','pioneer','canopy','moss','litter'])
const defaults={version:1,age:240,rain:1,erosion:1,fertility:1}
export function genesisRecipe(raw=defaults){
  if(!fields(raw,[...Object.keys(defaults),'oakProfileVersion'])||(raw.oakProfileVersion!==undefined&&raw.oakProfileVersion!==0&&raw.oakProfileVersion!==1)||raw.version!==1||!Number.isInteger(raw.age)||!range(raw.age,0,200000)||
     !range(raw.rain,0,2)||!range(raw.erosion,0,2)||!range(raw.fertility,0,2))throw RangeError('Receita de gênese inválida')
  return Object.freeze({...raw})
}
export function genesisClimate(seed){
  return createRegionalClimatology({version:1,seed,scaleM:96,humidity:[.57,.37],
    precipitation:[.53,.41],temperature:[.57,.34],exposure:[.5,.37]}).local
}

// Exponential response permits century-scale steps without an unstable
// explicit Euler update. A dead cohort enriches the next generation's soil.
const response=(dt,rate)=>1-Math.exp(-dt*rate)
export function succession(out,pioneer,canopy,moss,litter,moisture,temperature,exposure,soil,seedBank,dt){
  const warmth=unit(1-1.7*Math.abs(temperature-.56))
  const vigor=unit((moisture-.08)*1.7)*warmth
  const stress=unit(.16+1.3*(1-vigor)-.64*soil)
  const mortality=.004+.045*stress
  const recruitment=seedBank*soil*vigor*(.04+.16*pioneer)
  // Solve recruitment into gaps and canopy death together. Independently
  // saturating both terms would flip a mature forest at century steps.
  const balance=mortality+recruitment
  const loss=canopy*response(dt,mortality)
  out.canopy=unit(canopy+(recruitment/balance-canopy)*response(dt,balance))
  const herbs=unit((.16+soil)*vigor*1.48)*(1-.80*out.canopy)
  out.pioneer=unit(pioneer+(herbs-pioneer)*response(dt,.62))
  const shade=unit(.84-.72*exposure+.68*out.canopy)
  out.moss=unit(moss+(unit((moisture-.22)*1.5)*shade-moss)*response(dt,.11))
  out.litter=unit(litter*Math.exp(-dt*.047)+loss+.24*Math.max(0,pioneer-out.pioneer))
  return out
}

// Only the cropped core escapes. Frames own their arrays, so pausing and
// revisiting a stage never consume or mutate a generator's scratch state.
function capture(src,stride,pad,cells,step,x0,z0,stage,year,age,protectedAt,unknownCover=null){
  const n=cells+1,grid={}
  for(const name of names){
    const row=grid[name]=new Float32Array(n*n)
    for(let j=0;j<n;j++){
      const first=(pad+j)*stride+pad
      row.set(src[name].subarray(first,first+n),j*n)
    }
  }
  function sampleAt(x,z,out={},channels=names){
    const u=Math.max(0,Math.min(cells,(x-x0)/step)),v=Math.max(0,Math.min(cells,(z-z0)/step))
    const i=Math.min(cells-1,Math.floor(u)),j=Math.min(cells-1,Math.floor(v)),a=u-i,b=v-j,k=j*n+i
    const interpolate=name=>{
      const f=grid[name]
      return (1-b)*((1-a)*f[k]+a*f[k+1])+b*((1-a)*f[k+n]+a*f[k+n+1])
    }
    // Apply the exact boundary for any channel projection. A moisture-only
    // receiver need not evaluate the reservation, and a height-only query
    // still removes the interpolated delta from a neighbouring cut.
    const locked=channels.some(name=>protectedChannels.has(name))&&protectedAt(x,z)
    for(const name of channels){
      if(!locked||!protectedChannels.has(name))out[name]=interpolate(name)
      else if(name==='reserve')out[name]=1
      else if(name==='height')out[name]=interpolate(name)-interpolate('delta')
      else out[name]=0
    }
    return out
  }
  const frame={grid,cells,step,x0,z0,stage,year,age,sampleAt}
  if(unknownCover){
    // A separate optional diagnostic, not another terrain or sediment grid.
    // Upper model-equivalent cover thickness has no species/mass authority.
    const maximumUnknownDepthM=new Float64Array(n*n)
    for(let j=0;j<n;j++){
      const first=(pad+j)*stride+pad
      maximumUnknownDepthM.set(unknownCover.subarray(first,first+n),j*n)
    }
    frame.coverLedger={version:1,maximumUnknownDepthM}
    frame.sampleUnknownCoverAt=(x,z)=>{
      if(!Number.isFinite(x)||!Number.isFinite(z)||x<x0||z<z0||x>x0+cells*step||z>z0+cells*step)
        throw RangeError('Outside known formation cover domain')
      if(protectedAt(x,z))return 0
      const u=Math.max(0,Math.min(cells,(x-x0)/step)),v=Math.max(0,Math.min(cells,(z-z0)/step))
      const i=Math.min(cells-1,Math.floor(u)),j=Math.min(cells-1,Math.floor(v)),a=u-i,b=v-j,k=j*n+i
      const f=maximumUnknownDepthM
      return (1-b)*((1-a)*f[k]+a*f[k+1])+b*((1-a)*f[k+n]+a*f[k+n+1])
    }
  }
  return frame
}

export function* genesisSteps({seed,recipe,step,cells,x0,z0,heightAt,climate=genesisClimate(seed),
  solar=[-.35,.55,-1],windSeed=seed,waterAt=()=>0,protectedAt=()=>false,woodland=1,habitatAt=null,snapshots=true,sliced=false,coverLedger=false}){
  if(typeof coverLedger!=='boolean')throw RangeError('Invalid formation cover ledger option')
  const {age,rain,erosion,fertility}=genesisRecipe(recipe)
  const {bearing}=atmosphericAxes(windSeed),wx=Math.cos(bearing),wz=Math.sin(bearing),wind={}
  const sunLength=Math.hypot(...solar)
  if(!Number.isInteger(windSeed)||!(sunLength>0&&Number.isFinite(sunLength))||solar.length!==3)throw RangeError('Atmosfera inválida')
  if(!Number.isInteger(seed)||!range(seed,0,0xffffffff)||!range(step,.125,64)||!Number.isInteger(cells)||!range(cells,4,160)||
     !range(x0,-1e6,1e6)||!range(z0,-1e6,1e6)||!range(woodland,0,1)||typeof heightAt!=='function'||typeof climate?.sampleAt!=='function'||typeof waterAt!=='function')
    throw RangeError('Domínio da gênese inválido')
  // One D8 transfer reads a neighbour's choice (radius 2). A biological
  // step reads one previous generation (radius 1). Halo covers the entire
  // dependency cone, including the final normal. No neighbour cache reads.
  const passes=age?Math.min(6,1+Math.floor(Math.log2(1+age))):0
  const epochs=age?Math.min(9,Math.ceil(Math.log2(1+age))):0
  const pad=2*passes+epochs+6,n=cells+1+2*pad,count=n*n
  const field=()=>new Float32Array(count)
  const g=Object.fromEntries(names.map(name=>[name,field()]))
  const unknownCover=coverLedger?new Float64Array(count):null
  // Directed conservative rounding only for the optional bound, never
  // for the native geometry/transport. Preserve a genuine zero exactly.
  const upper=v=>v===0?0:v+Math.max(Number.MIN_VALUE,v*Number.EPSILON)
  const humidity=field(),sun=field(),source=field(),marsh=field(),forest=field(),meadow=field(),bank=field()
  const bedrock=noise(seed^0x2eb17),cohort=noise(seed^0x182f1),profile={}
  const intent={}
  const frame=(stage,year)=>!snapshots&&year!==age?undefined:capture(g,n,pad,cells,step,x0,z0,stage,year,age,protectedAt,unknownCover)
  for(let j=0,k=0;j<n;j++)for(let i=0;i<n;i++,k++){
    if(sliced&&!i&&j&&j%8===0)yield
    const x=x0+(i-pad)*step,z=z0+(j-pad)*step,y=heightAt(x,z)
    const p=climate.sampleAt(x,z,profile)
    if(![y,p.humidity,p.precipitation,p.temperature,p.exposure].every(Number.isFinite))throw RangeError('Campo regional inválido')
    const lock=protectedAt(x,z)
    const site=habitatAt?.(x,z,intent)
    if(site){
      forest[k]=unit(site.forest)
      meadow[k]=unit(site.meadow)
      marsh[k]=unit(site.marsh)
    }
    // The historical source is an index, not a volume. A missing or
    // nonfinite authority cannot become either dry or a NaN transport
    // field exposed to the host. Preserve finite legacy saturation.
    const water=waterAt(x,z)
    if(!Number.isFinite(water))throw RangeError('Campo hídrico da gênese inválido')
    source[k]=unit(water)
    g.reserve[k]=lock?1:0
    g.delta[k]=lock?0:-.44*marsh[k]
    g.height[k]=y+g.delta[k]
    g.rock[k]=site?unit(site.rock):unit(.46+.36*bedrock(x/23,z/23)+.18*bedrock(x/6,z/6))
    g.rain[k]=unit(p.precipitation*rain)
    g.temperature[k]=unit(p.temperature-.006*g.height[k])
    sun[k]=g.exposure[k]=unit(p.exposure)
    humidity[k]=unit(p.humidity*rain)
    bank[k]=unit(.13+.29*cohort(x/8,z/8)+forest[k])
  }
  let result=frame('relief',0)
  yield result
  if(!age)return result
  const offsets=[-n,-1,1,n,-n-1,-n+1,n-1,n+1]
  const debris=field(),incoming=field(),flux=field(),change=field(),dust=field(),air=field()
  const baseYears=age*.18
  // Windward aspect and solar incidence are recomputed after each terrain
  // change. Neither transport sweep reads its own outgoing buffers.
  function aspect(k){
    const dx=g.slopeX[k]=(g.height[k+1]-g.height[k-1])/(2*step)
    const dz=g.slopeZ[k]=(g.height[k+n]-g.height[k-n])/(2*step)
    const light=(solar[1]-solar[0]*dx-solar[2]*dz)/(sunLength*Math.sqrt(1+dx*dx+dz*dz))
    g.exposure[k]=unit(sun[k]+.52*(light-solar[1]/sunLength))
    terrainWind(wx,wz,dx,dz,g.canopy[k],wind)
    g.windX[k]=wind.windX;g.windZ[k]=wind.windZ;g.shelter[k]=wind.shelter
  }
  function transport(duration){
    incoming.fill(0);flux.fill(0);change.fill(0);air.fill(0)
    for(let j=1;j<n-1;j++)for(let i=1,k=j*n+1;i<n-1;i++,k++){
      aspect(k)
      let slope=0,to=k
      for(let d=0;d<8;d++){
        const q=k+offsets[d],s=(g.height[k]-g.height[q])/(d<4?step:step*Math.SQRT2)
        if(s>slope){slope=s;to=q}
      }
      const roots=unit(.69*g.canopy[k]+.31*g.pioneer[k]+.16*g.litter[k])
      const rain=g.rain[k]*(.32+.45*g.rock[k])*(1-.44*roots)
      const channel=source[k]*1.8+g.flow[k],runoff=rain+channel
      const move=to===k?0:unit(.54+1.3*slope-.14*roots)
      const soft=g.reserve[k]?0:duration*erosion*(.98-.82*g.rock[k])*(1-.82*roots)
      const splash=soft*.043*unit(slope*3.5)*rain
      const incision=soft*.055*unit(slope*3.5)*unit(channel)
      const speed=Math.sqrt(wind.windX**2+wind.windZ**2)
      const loose=unit(1-.68*humidity[k]-.52*g.rain[k]-g.water[k]-source[k]-.6*g.moisture[k])
      const scour=soft*.017*speed*speed*loose
      const downwind=k+(Math.abs(wind.windX)>.38*speed?Math.sign(wind.windX):0)+
        (Math.abs(wind.windZ)>.38*speed?n*Math.sign(wind.windZ):0)
      const load=debris[k]+splash+incision,suspended=dust[k]+scour
      const settled=g.reserve[k]?0:load*(1-move*.83)
      const trapped=g.reserve[k]?0:suspended*(1-unit(speed)*.92)
      g.rainWear[k]+=splash;g.riverWear[k]+=incision;g.windWear[k]+=scour
      g.wear[k]+=splash+incision+scour;g.sediment[k]+=settled+trapped;g.dust[k]+=trapped
      // Erode the previous unknown cover before adding this sweep's
      // settled/trapped load. Even local redeposition has no species
      // provenance in the native transport; treat ALL returned load as
      // unknown. Retention is an upper estimate, not prepared soil mass.
      if(unknownCover)unknownCover[k]=upper(upper(Math.max(0,unknownCover[k]-(splash+incision+scour)))+(settled+trapped))
      change[k]=settled+trapped-splash-incision-scour
      air[downwind]+=suspended-trapped
      incoming[to]+=load-settled;flux[to]+=move*runoff*.83
      g.water[k]=unit(Math.max(source[k],.85*marsh[k],unit((runoff-1.4)*.22)*(.92-.45*move)))
    }
    debris.set(incoming);dust.set(air);g.flow.set(flux)
    for(let k=0;k<count;k++){
      g.height[k]+=change[k];g.delta[k]+=change[k]
      g.temperature[k]=unit(g.temperature[k]-.006*change[k])
    }
  }
  function substrate(){
    for(let j=1;j<n-1;j++)for(let k=j*n+1;k<j*n+n-1;k++){
      aspect(k)
      const retention=habitualSubstrateMoisture(humidity[k],g.rain[k],Math.max(g.water[k],.75*marsh[k]))
      const damp=unit(humidity[k]+g.rain[k]+g.water[k])
      g.moisture[k]=unit(.17*humidity[k]+.77*retention+.21*unit(g.flow[k])+.17*forest[k]-.12*g.exposure[k]+
        damp*(.08*g.shelter[k]+.052*g.litter[k]+.055*g.canopy[k]-.04))
      g.soil[k]=unit(fertility*(.21+.39*g.moisture[k]+.29*(1-g.rock[k])+.45*forest[k]+.31*meadow[k]+
        2*g.sediment[k]-.32*unit(Math.hypot(g.slopeX[k],g.slopeZ[k]))-.68*g.wear[k]+.15*g.litter[k]))
    }
  }
  for(let t=0;t<passes;t++){
    transport(Math.log1p(baseYears/passes)/3.2)
    result=frame('water',baseYears*(t+1)/passes)
    yield result
  }
  substrate()
  result=frame('soil',baseYears)
  yield result
  const previous=field(),out={}
  let year=baseYears
  for(let t=1;t<=epochs;t++){
    const next=t===epochs?age:baseYears+(age-baseYears)*((2**t-1)/(2**epochs-1))
    // Two return sweeps add two D8 radii to the dependency cone.
    // Root cover changes infiltration, drag and sediment retention.
    if(t===Math.ceil(epochs/2)||t===epochs){transport(Math.log1p(next-year)/7);substrate()}
    previous.set(g.canopy)
    for(let k=n+1;k<count-n-1;k++){
      const elapsed=next-year,carry=Math.exp(-elapsed/145)
      g.windLoadX[k]=g.windLoadX[k]*carry+g.windX[k]*(1-carry)
      g.windLoadZ[k]=g.windLoadZ[k]*carry+g.windZ[k]*(1-carry)
      g.windLoad[k]=Math.sqrt(g.windLoadX[k]**2+g.windLoadZ[k]**2)
      const damage=.33*g.rain[k]+.28*g.exposure[k]+.24*g.windLoad[k]+.15*g.moisture[k]
      g.weathering[k]=unit(g.weathering[k]+(damage-g.weathering[k])*response(elapsed,.012))
      if(g.reserve[k]||source[k]>.55)continue
      const dispersal=(previous[k-1]+previous[k+1]+previous[k-n]+previous[k+n])*.25
      const seeds=unit(bank[k]+.84*dispersal)*woodland*(1-meadow[k])*(1-.86*marsh[k])
      succession(out,g.pioneer[k],previous[k],g.moss[k],g.litter[k],g.moisture[k],g.temperature[k],
        g.exposure[k]*(1-.26*g.shelter[k]),g.soil[k],seeds,next-year)
      g.pioneer[k]=out.pioneer;g.canopy[k]=out.canopy;g.moss[k]=out.moss;g.litter[k]=out.litter
      g.soil[k]=unit(g.soil[k]+.069*fertility*out.litter*(1-g.soil[k]))
    }
    year=next
    result=frame(t===epochs?'present':t<=2?'pioneers':'forest',year)
    yield result
  }
  return result
}
export const generateGenesis=options=>finishSteps(genesisSteps({...options,snapshots:false}))

// Region centres are aligned to the world lattice, including negatives.
// Fine meshes are still owned by the host. Only final coarse fields are
// cached. Warming and a synchronous miss drain the very same iterator.
export function regionalGenesis(options,{capacity=6}={}){
  const {cells,step}=options,width=cells*step,cache=new Map()
  if(!range(width,1,10000)||!Number.isInteger(capacity)||!range(capacity,1,32))throw RangeError('Invalid regional budget')
  const address=v=>Math.floor(v/width+.5)
  const key=(i,j)=>i+','+j
  let last,lastId,recentId
  function touch(id,tile){
    // The hot sampled tile is already the most recent owner. Only a
    // changed cache order (e.g. background warm) needs a Map rotation.
    if(recentId!==id){cache.delete(id);cache.set(id,tile);recentId=id}
    return tile
  }
  function* prepare(i,j,snapshots=false){
    const id=key(i,j),cached=cache.get(id)
    if(cached)return touch(id,cached)
    const tile=yield* genesisSteps({...options,snapshots,sliced:true,x0:(i-.5)*width,z0:(j-.5)*width})
    const ready=cache.get(id)
    if(ready)return touch(id,ready)
    if(cache.size>=capacity){
      const oldest=cache.keys().next().value
      // No hidden extra physical frame may survive cache eviction just
      // because the last sampled coordinates referred to that tile.
      if(oldest===lastId){last=undefined;lastId=undefined}
      cache.delete(oldest)
    }
    cache.set(id,tile);recentId=id
    return tile
  }
  function tileAt(x,z){
    if(last&&x>=last.x0&&x<last.x0+width&&z>=last.z0&&z<last.z0+width){
      if(recentId!==lastId)touch(lastId,last)
      return last
    }
    const i=address(x),j=address(z),id=key(i,j),cached=cache.get(id)
    last=cached?touch(id,cached):finishSteps(prepare(i,j));lastId=id
    return last
  }
  let job
  function warm(x,z,radius){
    if(!job){
      for(let i=address(x-radius);i<=address(x+radius)&&!job;i++)
        for(let j=address(z-radius);j<=address(z+radius);j++)
          if(!cache.has(key(i,j))){job=prepare(i,j);break}
    }
    if(job?.next().done)job=null
  }
  return {sampleAt:(x,z,out,channels)=>tileAt(x,z).sampleAt(x,z,out,channels),
    ...(options.coverLedger===true?{sampleUnknownCoverAt:(x,z)=>tileAt(x,z).sampleUnknownCoverAt(x,z)}:{}),
    *prepareAt(x,z,{resume=false}={}){
      const steps=prepare(address(x),address(z),!resume)
      if(!resume)return yield* steps
      // Rebuild the bounded regional cache from the slot recipe. Yield
      // CPU slices, never years, when its persistent present already exists.
      for(;;){
        const next=steps.next()
        if(next.done)return next.value
        yield
      }
    },warm,get resident(){return cache.size}}
}

// Structured-clone payload for stores that support typed arrays. The
// host binds it to a version, chapter, recipe and seed, never to a pose.
export function genesisCheckpoint(frame,identity){
  if(frame?.stage!=='present'||!identity)throw RangeError('Gênese incompleta')
  const checks=names.map(name=>checkpointChecksum(new Uint8Array(frame.grid[name].buffer)))
  const record={identity,age:frame.age,cells:frame.cells,grid:frame.grid,checks}
  if(frame.coverLedger){
    const {version,maximumUnknownDepthM}=frame.coverLedger
    if(version!==1||!validCover(maximumUnknownDepthM,frame.cells))throw RangeError('Invalid formation cover ledger')
    record.coverLedger={version,maximumUnknownDepthM,check:checkpointChecksum(new Uint8Array(maximumUnknownDepthM.buffer))}
  }
  return record
}
function validCover(a,cells){
  return a instanceof Float64Array&&a.length===(cells+1)**2&&!a.byteOffset&&a.byteLength===a.buffer.byteLength&&a.every(v=>Number.isFinite(v)&&v>=0)
}
function restoreFrame(record,identity,cells,extent,age,protectedAt,coverLedger=false){
  if(!identity||record?.identity!==identity||record.cells!==cells||record.age!==age)return null
  for(const [i,name] of names.entries()){
    const a=record.grid?.[name]
    if(!(a instanceof Float32Array)||a.length!==(cells+1)**2||a.byteOffset||a.byteLength!==a.buffer.byteLength||
       !a.every(Number.isFinite)||checkpointChecksum(new Uint8Array(a.buffer))!==record.checks?.[i])return null
  }
  const ledger=record.coverLedger
  if(coverLedger){
    if(ledger?.version!==1||Object.keys(ledger).sort().join(',')!=='check,maximumUnknownDepthM,version'||!validCover(ledger.maximumUnknownDepthM,cells)||
      checkpointChecksum(new Uint8Array(ledger.maximumUnknownDepthM.buffer))!==ledger.check)return null
  }else if(ledger!==undefined)return null
  return capture(record.grid,cells+1,0,cells,2*extent/cells,-extent,-extent,'present',age,age,protectedAt,coverLedger?ledger.maximumUnknownDepthM:null)
}

// Run once before mesh/collision construction. Height, bed, foundations
// and the walking queries of terrainGrid all read this same Float32Array.
export function* formTerrainSteps(field,{protectedAt=()=>false,checkpoint,identity,...inputs}){
  if(inputs.coverLedger!==undefined&&typeof inputs.coverLedger!=='boolean')throw RangeError('Invalid formation cover ledger option')
  const extent=field.step*field.resolution*.5
  const cells=Math.min(96,Math.max(32,Math.round(extent*1.4)))
  let history=restoreFrame(checkpoint,identity,cells,extent,inputs.recipe?.age,protectedAt,inputs.coverLedger===true)
  if(history)history.restored=true
  else history=yield* genesisSteps({seed:field.seed,climate:field.climatology,
    heightAt:field.bed??field.height,waterAt:(x,z)=>{
      if(field.depth==null)return 0
      const depth=field.depth(x,z)
      if(!Number.isFinite(depth))throw RangeError('Profundidade da gênese inválida')
      return depth>0?1:0
    },
    cells,step:2*extent/cells,x0:-extent,z0:-extent,protectedAt,...inputs})
  const scratch={},channels=['delta'],n=field.resolution+1
  for(let j=0,k=0;j<n;j++){
    for(let i=0;i<n;i++,k++){
      const x=i*field.step-extent,z=j*field.step-extent
      if(!protectedAt(x,z))field.heights[k]+=history.sampleAt(x,z,scratch,channels).delta
    }
    if(j%16===15)yield
  }
  field.genesis=history
  const profile=field.spec?.valley?.surfaceDeposit
  if(profile&&field.terrainDeposit){
    const {seed,bounds,bank,path,surface}=field
    yield* terrainSurfaceDepositSteps(field,{profile,seed,bounds,bank,path,surface})
  }
  return field
}
