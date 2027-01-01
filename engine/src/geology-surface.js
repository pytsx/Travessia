import {materialAffinity} from './material-relations.js'
import {materialCatalogue} from './material-catalogue.js'
// Private, immutable view of three declared optical coverage weights on a
// canonical native terrain lattice. Not a geology generator or material mass.
const records=new WeakMap(),exposureRecords=new WeakMap(),coverRecords=new WeakMap()
const finiteTuple=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(Number.isFinite)
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0)
const sameKeys=(object,keys)=>object&&typeof object==='object'&&!Array.isArray(object)&&Object.keys(object).length===keys.length&&keys.every(k=>Object.hasOwn(object,k))
function port(metadata,weights,resolution,heights){
  const value=Object.freeze({metadata})
  records.set(value,{weights,resolution,heights})
  return value
}
export function createGeologySurface(input={}){
  if(!sameKeys(input,['version','recipeKey','revision','resolution','layerKeys','chart','weights','heights']))throw new TypeError('Invalid geology surface')
  const {version,recipeKey,revision,resolution,layerKeys,chart,weights,heights}=input
  if(version!==1||typeof recipeKey!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,159}$/.test(recipeKey)||
    !Number.isSafeInteger(revision)||revision<0||!Number.isSafeInteger(resolution)||resolution<1||resolution>2048||
    !Array.isArray(layerKeys)||layerKeys.length!==3||new Set(layerKeys).size!==3||
    layerKeys.some(k=>typeof k!=='string'||!/^[a-z][a-z0-9-]{0,47}$/.test(k))||
    !sameKeys(chart,['kind','basis','origin'])||chart.kind!=='bedding-world-v1'||!finiteTuple(chart.origin,3)||
    !Array.isArray(chart.basis)||chart.basis.length!==3||chart.basis.some(v=>!finiteTuple(v,3))||
    !(heights instanceof Float32Array)||heights.length!==(resolution+1)**2||
    !(weights instanceof Float32Array)||weights.length!==3*(resolution+1)**2)
    throw new TypeError('Invalid geology surface')
  for(let a=0;a<3;a++)for(let b=0;b<3;b++)if(Math.abs(dot(chart.basis[a],chart.basis[b])-(a===b?1:0))>1e-6)throw new RangeError('Invalid geology chart basis')
  const [a,b,c]=chart.basis,cross=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
  if(Math.abs(dot(cross,c)-1)>1e-6)throw new RangeError('Geology chart handedness')
  const copy=weights.slice()
  for(let i=0;i<copy.length;i+=3){
    const a=copy[i],b=copy[i+1],c=copy[i+2]
    if(!Number.isFinite(a)||!Number.isFinite(b)||!Number.isFinite(c)||a<0||b<0||c<0||a>1||b>1||c>1||Math.abs(a+b+c-1)>2e-7)throw new RangeError('Invalid geology weights')
  }
  const metadata=Object.freeze({version,recipeKey,revision,layerKeys:Object.freeze([...layerKeys]),chart:Object.freeze({kind:chart.kind,basis:Object.freeze(chart.basis.map(v=>Object.freeze([...v]))),origin:Object.freeze([...chart.origin])})})
  return port(metadata,copy,resolution,heights)
}
function record(value,resolution,heights){
  const r=records.get(value)
  if(!r||r.resolution!==resolution||r.heights!==heights)throw new TypeError('Missing or foreign geology surface')
  return r
}
export function geologySurfaceMetadata(value,resolution,heights){record(value,resolution,heights);return value.metadata}
export function copyGeologySurfaceWeights(value,resolution,heights){return record(value,resolution,heights).weights.slice()}
export function sliceGeologySurface(value,resolution,heights,x,z,cells,localHeights){
  const {weights}=record(value,resolution,heights)
  if(![x,z,cells].every(Number.isSafeInteger)||x<0||z<0||cells<1||x+cells>resolution||z+cells>resolution||!(localHeights instanceof Float32Array)||localHeights.length!==(cells+1)**2)throw new RangeError('Invalid geology surface slice')
  const stride=(resolution+1)*3,local=(cells+1)*3,copy=new Float32Array(local*(cells+1))
  for(let j=0;j<=cells;j++){const i=(z+j)*stride+x*3;copy.set(weights.subarray(i,i+local),j*local)}
  return port(value.metadata,copy,cells,localHeights)
}
export function sameGeologySurfaceIdentity(a,b){
  return a?.version===b?.version&&a?.recipeKey===b?.recipeKey&&JSON.stringify(a?.layerKeys)===JSON.stringify(b?.layerKeys)&&JSON.stringify(a?.chart)===JSON.stringify(b?.chart)
}

// A declared INITIAL exposure on the existing native heightfield. A host
// owns the new formation recipe before Gênese, placement, physics and routing.
// This is not an erosion solver, a mass transfer, or a save migration.
// The local mineral column is explicit; outside it and above a subsequently
// deposited unknown surface there is no new material authority.
const expoNumber=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max
const expoEase=v=>{const t=Math.max(0,Math.min(1,v));return t*t*(3-2*t)}
export function initialShaleExposureRecipe(recipe){
  const keys=['version','key','center','strike','halfLength','halfWidth','incisionM','soilM','soilVariationM','weatheredM','jointSpacingM','foldWavelengthM','phase']
  const family=[2,3,4].includes(recipe?.version)
  if(family)keys.push('family','material')
  if(recipe?.version>=3)keys.push('historyDetail')
  if(recipe?.version===4)keys.push('formationKind','upliftM')
  if(!sameKeys(recipe,keys)||!([1,2,3,4].includes(recipe.version))||typeof recipe.key!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,159}$/.test(recipe.key)||
    !finiteTuple(recipe.center,2)||!expoNumber(recipe.strike,-Math.PI,Math.PI)||
    !expoNumber(recipe.halfLength,3,40)||!expoNumber(recipe.halfWidth,3,20)||
    !expoNumber(recipe.incisionM,.1,3)||!expoNumber(recipe.soilM,.08,1.5)||
    !expoNumber(recipe.soilVariationM,0,recipe.soilM*.6)||!expoNumber(recipe.weatheredM,.04,1)||
    !expoNumber(recipe.jointSpacingM,1,10)||!expoNumber(recipe.foldWavelengthM,4,40)||
    !expoNumber(recipe.phase,0,Math.PI*2))
    throw new TypeError('Invalid initial shale exposure recipe')
  if(recipe.version>=3&&recipe.historyDetail!=='transport-cover-v1')throw TypeError('Invalid geological history detail')
  if(recipe.version===4&&(recipe.formationKind!=='bedrock-shoulder-common-grid-v1'||!expoNumber(recipe.upliftM,.5,4)))throw TypeError('Invalid bedrock shoulder')
  if(family){
    const m=recipe.material
    if(!['shale','tuff'].includes(recipe.family)||!sameKeys(m,['key','seed','version','morphologyVersion','porosity','fissility','strata'])||
      m.key!==(recipe.family==='tuff'?'porous-tuff':'split-shale')||!Number.isInteger(m.seed)||m.seed<0||m.seed>0xffffffff||m.version!==1||m.morphologyVersion!==2||
      ![m.porosity,m.fissility,m.strata].every(v=>expoNumber(v,0,1)))throw TypeError('Invalid declared lithology family')
  }
  return Object.freeze(Object.fromEntries(keys.map(k=>[k,k==='center'?Object.freeze([...recipe.center]):k==='material'?Object.freeze(Object.fromEntries(['key','seed','version','morphologyVersion','porosity','fissility','strata'].map(key=>[key,recipe.material[key]]))):recipe[k]])))
}
export function stageInitialShaleExposure(field,recipe,protectedAt,catalogueRecipe){
  const input=initialShaleExposureRecipe(recipe)
  if(input.version>=2){
    const declared=input.material,m=catalogueRecipe?.morphology
    if(catalogueRecipe?.preset!=='stone'||catalogueRecipe.seed!==declared.seed||catalogueRecipe.version!==declared.version||
      m?.substrate!=='stone'||m.version!==declared.morphologyVersion||m.porosity!==declared.porosity||
      m.fissility!==declared.fissility||m.strata!==declared.strata)throw RangeError('Foreign lithology catalogue recipe')
  }
  if(typeof protectedAt!=='function')throw TypeError('Missing initial exposure protection authority')
  if(!field||field.genesis||field.geologySurface!==undefined||!Number.isSafeInteger(field.resolution)||field.resolution<1||
    !Number.isFinite(field.step)||field.step<=0||!(field.heights instanceof Float32Array)||field.heights.length!==(field.resolution+1)**2||
    typeof field.height!=='function')
    throw new TypeError('Initial native heightfield required')
  const {resolution:n,step,heights}=field,extent=n*step/2,stride=n+1
  const original=heights.slice(),formed=heights.slice(),mantleDepth=new Float32Array(heights.length),declaredTop=input.version===4?heights.slice():original
  const [cx,cz]=input.center,c=Math.cos(input.strike),s=Math.sin(input.strike)
  const radius=Math.hypot(input.halfLength,input.halfWidth)
  if(Math.abs(cx)+radius>extent||Math.abs(cz)+radius>extent)throw RangeError('Exposure outside native terrain')
  const frame=(x,z)=>{const dx=x-cx,dz=z-cz;return [dx*c+dz*s,-dx*s+dz*c]}
  const footprint=(x,z)=>{const [u,v]=frame(x,z);return Math.abs(u)<input.halfLength&&Math.abs(v)<input.halfWidth}
  const mantle=(u,v)=>input.soilM+input.soilVariationM*Math.sin(2*Math.PI*u/input.foldWavelengthM+.29*v+input.phase)
  // A taper on BOTH axes returns to the exact old terrain; the cut has
  // coherent, asymmetric bays following declared strike and joint spacing.
  // No detached hull, no raised prop, no new triangle tessellator.
  const cut=(u,v)=>{
    const long=expoEase(1-Math.abs(u)/input.halfLength)
    const side=expoEase(1-Math.abs(v)/input.halfWidth)
    const fold=Math.sin(2*Math.PI*u/input.foldWavelengthM+input.phase)
    const joint=Math.sin(2*Math.PI*u/input.jointSpacingM+.53*v+input.phase)
    const asym=.72+.15*fold+.08*joint+.05*v/input.halfWidth
    if(input.family==='tuff'){
      // A porous weakly stratified stone rounds through joints instead of
      // the stronger, coherent shale cuts. Existing morphology controls the
      // broad envelope; pores/vesicles remain a material-scale concern.
      const {porosity,fissility,strata}=input.material
      const rounded=expoEase(1-Math.hypot(u/input.halfLength,v/input.halfWidth))
      const mix=porosity*.65
      const lobes=Math.sin(2*Math.PI*u/input.foldWavelengthM+.61*v+input.phase)
      const softness=.72+.15*strata*fold+.08*fissility*joint+.12*porosity*lobes
      return input.incisionM*(long*side*(1-mix)+rounded*mix)*Math.max(0,Math.min(1,softness))
    }
    return input.incisionM*long*side*Math.max(0,Math.min(1,asym))
  }
  // Version 4 declares a raised bedrock column, followed by mantle and
  // differential weathering. The eroded surface is still the one native
  // heightfield; sediment history runs afterward. No volume is added to an
  // active world or old save. The two families use distinct broad morphology.
  const shoulder=(u,v)=>{
    const U=Math.abs(u)/input.halfLength,V=Math.abs(v)/input.halfWidth
    const long=expoEase(1-U),side=expoEase(1-V),round=expoEase(1-Math.hypot(U,V))
    const fold=Math.sin(2*Math.PI*u/input.foldWavelengthM+input.phase)
    const joint=Math.sin(2*Math.PI*u/input.jointSpacingM+.53*v+input.phase)
    const flank=expoEase((V-.12)/.42),{porosity,fissility,strata}=input.material
    if(input.family==='tuff'){
      const envelope=long*side*(1-porosity*.5)+round*(porosity*.5)
      const lobe=Math.sin(2*Math.PI*u/input.foldWavelengthM+.61*v+input.phase)
      return {rise:input.upliftM*envelope*(.86+.09*porosity*lobe+.03*strata*fold),
        erosion:input.incisionM*envelope*(.55+.3*flank+.075*porosity*lobe+.05*fissility*joint)}
    }
    return {rise:input.upliftM*long*side*(.86+.085*strata*fold+.04*fissility*joint+.035*v/input.halfWidth),
      erosion:input.incisionM*long*side*(.55+.32*flank+.09*strata*fold+.045*fissility*joint)}
  }
  const common=input.version===4
  // Two native render cells = 1.5m Selva, divisible by the existing
  // 0.5m Game collision sampling. Use the same native triangle diagonal
  // within each declared control cell, without changing the old terrain.
  if(common){
    const aligned=v=>Math.abs(v/(2*step)-Math.round(v/(2*step)))<1e-8
    if(n%2||Math.min(Math.abs(c),Math.abs(s))>1e-8||
      ![cx+extent,cz+extent,input.halfLength,input.halfWidth].every(aligned))
      throw RangeError('Unaligned shared geological control lattice')
  }
  const shapeAt=(i,j)=>{
    const [u,v]=frame(i*step-extent,j*step-extent)
    if(!common)return shoulder(u,v)
    const a=Math.min(n-2,Math.floor(i/2)*2),b=Math.min(n-2,Math.floor(j/2)*2),
      U=(i-a)/2,V=(j-b)/2
    const points=U+V<=1?[[a,b,1-U-V],[a+2,b,U],[a,b+2,V]]:
      [[a,b+2,1-U],[a+2,b,1-V],[a+2,b+2,U+V-1]]
    const result={rise:0,erosion:0}
    for(const [x,z,w] of points)if(w>0){
      const q=shoulder(...frame(x*step-extent,z*step-extent))
      result.rise+=q.rise*w;result.erosion+=q.erosion*w
    }
    return result
  }
  let count=0,maxCut=0,maxRise=0,maxIncision=0,maxUplift=0,minX=n,minZ=n,maxX=0,maxZ=0
  for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
    const k=j*stride+i,x=i*step-extent,z=j*step-extent
    if(!Number.isFinite(original[k]))throw RangeError('Invalid native initial elevation')
    if(!footprint(x,z))continue
    const [u,v]=frame(x,z),shape=input.version===4?shapeAt(i,j):null,d=shape?.erosion??cut(u,v)
    const lock=protectedAt(x,z)
    if(typeof lock!=='boolean')throw TypeError('Invalid exposure protection authority')
    if(lock)throw RangeError('Exposure intersects protected native terrain')
    mantleDepth[k]=mantle(u,v)
    if(shape){declaredTop[k]=original[k]+shape.rise;maxUplift=Math.max(maxUplift,declaredTop[k]-original[k]);maxIncision=Math.max(maxIncision,d)}
    formed[k]=declaredTop[k]-d
    if(formed[k]!==original[k]){
      count++;maxCut=Math.max(maxCut,original[k]-formed[k]);maxRise=Math.max(maxRise,formed[k]-original[k])
      minX=Math.min(minX,i);maxX=Math.max(maxX,i);minZ=Math.min(minZ,j);maxZ=Math.max(maxZ,j)
    }
  }
  if(!count)throw RangeError('Empty native exposure')
  // The field's native triangle interpolation remains authoritative.
  function read(a,x,z){
    const u=Math.max(0,Math.min(n,(x+extent)/step)),v=Math.max(0,Math.min(n,(z+extent)/step))
    const i=Math.min(n-1,Math.floor(u)),j=Math.min(n-1,Math.floor(v)),f=u-i,g=v-j,k=j*stride+i
    const [p,q,r,t]=[a[k],a[k+1],a[k+stride],a[k+stride+1]]
    return f+g<=1?p+(q-p)*f+(r-p)*g:t+(r-t)*(1-f)+(q-t)*(1-g)
  }
  let applied=false,coverOwner=null
  const receipt=Object.freeze({recipeKey:input.key,vertices:count,maxCut,...(input.version===4?{maxRise,maxIncision,maxUplift}:{}),gridBounds:Object.freeze([minX,minZ,maxX,maxZ])})
  function sampleDeclaredAt(x,z){
    if(!applied||field.heights!==heights)throw Error('Initial exposure authority not current')
    if(!finiteTuple([x,z],2))throw TypeError('Invalid exposure sample')
    // Reject triangles straddling the footprint: no accidental interpolation
    // with unowned outside columns. The optical seam is a later host contract.
    const u=(x+extent)/step,v=(z+extent)/step,i=Math.floor(u),j=Math.floor(v)
    if(i<0||j<0||i>=n||j>=n||![[i,j],[i+1,j],[i,j+1],[i+1,j+1]].every(([p,q])=>footprint(p*step-extent,q*step-extent)))return null
    const initial=read(formed,x,z),base=read(declaredTop,x,z),cover=read(mantleDepth,x,z)
    const surface=read(heights,x,z)
    if(surface>initial+1e-5)return {known:false,reason:'undeclared-deposition',height:surface}
    const depth=base-surface,rootableDepthM=Math.max(0,cover-depth)
    const soil=depth<=cover,weathered=depth<=cover+input.weatheredM
    const geologicalLayer=soil?'dry-loam':weathered?'weathered-rock':input.material?.key??'split-shale'
    const mineralWeight=expoEase((depth-cover+.07)/.14)
    const shaleWeight=expoEase((depth-cover-input.weatheredM+.07)/.14)
    return {known:true,height:surface,geologicalLayer,rootableDepthM,
      physicalMaterialId:soil?'dry-loam':'fractured-scree',
      weights:[1-mineralWeight,mineralWeight*(1-shaleWeight),mineralWeight*shaleWeight]}
  }
  function sampleAt(x,z){
    const declared=sampleDeclaredAt(x,z)
    if(!declared?.known||!field.genesis)return declared
    // Net negative elevation does not establish exposed material: the native
    // D8 settle/trap accumulator can be positive even after net erosion.
    const history=field.genesis.sampleAt(x,z)
    if(!Number.isFinite(history?.sediment)||history.sediment!==0)
      return {known:false,reason:'undeclared-transported-sediment',height:declared.height}
    return declared
  }
  function intersectsFootprint(x,z,radius=0){
    if(!finiteTuple([x,z,radius],3)||radius<0)throw RangeError('Invalid exposure footprint query')
    // Only native cells incident to a changed vertex reserve generated props.
    // Circle-vs-cell AABB is conservative for either of its native triangles.
    const left=Math.max(0,minX-1,Math.ceil((x-radius+extent)/step)-1),right=Math.min(n-1,maxX,Math.floor((x+radius+extent)/step))
    const top=Math.max(0,minZ-1,Math.ceil((z-radius+extent)/step)-1),bottom=Math.min(n-1,maxZ,Math.floor((z+radius+extent)/step))
    for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++){
      const k=j*stride+i
      if([k,k+1,k+stride,k+stride+1].every(q=>formed[q]===original[q]))continue
      const px=i*step-extent,pz=j*step-extent
      if(Math.hypot(Math.max(px-x,x-px-step,0),Math.max(pz-z,z-pz-step,0))<=radius)return true
    }
    return false
  }
  function bindCoverHistory(history,identity){
    const ledger=history?.coverLedger,depth=ledger?.maximumUnknownDepthM,sample=history?.sampleUnknownCoverAt
    if(input.version<3||!applied||coverOwner||field.genesis!==history||field.heights!==heights||history.stage!=='present'||
      ledger?.version!==1||!(depth instanceof Float64Array)||depth.length!==(history.cells+1)**2||
      depth.some(v=>!Number.isFinite(v)||v<0)||typeof sample!=='function'||typeof identity!=='string'||
      !identity.startsWith('divina/geology/'+input.version+'/')||!identity.endsWith('/'+encodeURIComponent(JSON.stringify(input))))
      throw RangeError('Missing or foreign native geological cover authority')
    coverOwner=Object.freeze({history,ledger,depth,sample,identity})
  }
  function sampleOpticalAt(x,z){
    const owner=coverOwner
    if(!owner||field.genesis!==owner.history||field.heights!==heights||owner.history.coverLedger!==owner.ledger||
      owner.ledger.maximumUnknownDepthM!==owner.depth||owner.history.sampleUnknownCoverAt!==owner.sample)
      throw Error('Stale native geological cover authority')
    const declared=sampleDeclaredAt(x,z)
    if(!declared)return null
    const residualCoverM=owner.sample(x,z)
    if(!Number.isFinite(residualCoverM)||residualCoverM<0)throw RangeError('Invalid native geological cover sample')
    // An apparent-layer proposal only. Positive D8 cover (even very thin)
    // supplies no physical species, rootability or depositional composition.
    return {known:false,kind:'declared-underlying-optical-candidate-v1',identity:owner.identity,
      familyKey:input.material.key,residualCoverM,coverUnits:'model-equivalent-m',
      underlyingCandidate:declared.known?{geologicalLayer:declared.geologicalLayer,weights:declared.weights}:null}
  }
  const exposure=Object.freeze({recipe:input,receipt,sampleAt,sampleDeclaredAt,intersectsFootprint,
    ...(input.version>=3?{bindCoverHistory,sampleOpticalAt}:{}),commit(){
    if(applied||field.genesis||field.geologySurface!==undefined||field.heights!==heights||
      heights.some((v,k)=>v!==original[k]))throw Error('Stale initial exposure')
    heights.set(formed);applied=true
  }})
  exposureRecords.set(exposure,{field,heights,catalogueRecipe,getCoverOwner:()=>coverOwner})
  return exposure
}

// Generic names for versioned family callers; v1 shale API/recipe remains intact.
export const initialLithologicExposureRecipe=initialShaleExposureRecipe
export const stageInitialLithologicExposure=stageInitialShaleExposure

// Opt-in apparent geological detail from the same native residual cover.
// One bounded CPU producer. The sampled constraints are conservative on the
// measured lattice, not a continuous visibility or material provenance claim.
function checkCoverOwner(root){
  const {record,exposure,owner}=root
  if(record.field.geologyExposure!==exposure||record.field.heights!==record.heights||
    record.getCoverOwner()!==owner||record.field.genesis!==owner.history||
    owner.history.coverLedger!==owner.ledger||owner.ledger.maximumUnknownDepthM!==owner.depth||
    owner.history.sampleUnknownCoverAt!==owner.sample)
    throw Error('Stale native geological cover owner')
}
function coverToken(metadata,weights,resolution,heights,root){
  const token=Object.freeze({metadata})
  coverRecords.set(token,{weights,resolution,heights,root})
  return token
}
function coverRecord(token,resolution,heights,field){
  const r=coverRecords.get(token)
  if(!r||r.resolution!==resolution||r.heights!==heights)throw TypeError('Missing or foreign geology cover')
  if(field!==undefined&&r.heights===r.root.record.heights&&field!==r.root.record.field)throw TypeError('Foreign geology cover field')
  checkCoverOwner(r.root);return r
}
export function createGeologyCover(field){
  if(field?.geologyCover!==undefined){coverRecord(field.geologyCover,field.resolution,field.heights,field);return field.geologyCover}
  const exposure=field?.geologyExposure,record=exposureRecords.get(exposure),owner=record?.getCoverOwner()
  if(!owner||record.field!==field||exposure.recipe.version<3||field.geologySurface!==undefined||
     !(field.heights instanceof Float32Array)||!Number.isSafeInteger(field.resolution)||field.resolution<1||
     field.heights.length!==(field.resolution+1)**2||!Number.isFinite(field.step)||field.step<=0)
    throw TypeError('Missing native optical cover authority')
  const root={record,exposure,owner};checkCoverOwner(root)
  const familyKey=exposure.recipe.material.key,catalogue=materialCatalogue[familyKey]?.recipe
  if(!catalogue||record.catalogueRecipe!==catalogue)throw TypeError('Foreign geology cover catalogue')
  const depth=materialAffinity(catalogue).w
  if(!Number.isFinite(depth)||depth<=0)throw RangeError('Invalid geology cover material depth')
  const n=field.resolution,step=field.step,extent=n*step/2,stride=n+1,identity=owner.identity
  const {center,strike,halfLength,halfWidth}=exposure.recipe,c=Math.cos(strike),s=Math.sin(strike)
  const ex=Math.abs(c)*halfLength+Math.abs(s)*halfWidth,ez=Math.abs(s)*halfLength+Math.abs(c)*halfWidth
  // Align the complete rotated footprint and one-cell native halo. Bounds
  // remain conservative even when strike is a floating-point quarter turn.
  const lo=v=>Math.max(0,Math.floor((v+extent)/step+1e-9)-1)
  const hi=v=>Math.min(n,Math.ceil((v+extent)/step-1e-9)+1)
  const x0=lo(center[0]-ex),x1=hi(center[0]+ex),z0=lo(center[1]-ez),z1=hi(center[1]+ez)
  const area=(x1-x0+1)*(z1-z0+1)
  // Native authored research budget; reject pathological prep before loops.
  if(area>8192)throw RangeError('Geology cover lattice exceeds preparation budget')
  const raw=(x,z)=>{
    const q=exposure.sampleOpticalAt(x,z)
    if(q===null)return 0
    if(q.known!==false||q.identity!==identity||q.familyKey!==familyKey||
      q.kind!=='declared-underlying-optical-candidate-v1'||q.coverUnits!=='model-equivalent-m'||
      !Number.isFinite(q.residualCoverM)||q.residualCoverM<0)
      throw RangeError('Invalid native optical cover sample')
    if(q.underlyingCandidate===null)return 0
    const w=q.underlyingCandidate.weights
    if(!Array.isArray(w)||w.length!==3||w.some(v=>!Number.isFinite(v)||v<0||v>1)||Math.abs(w[0]+w[1]+w[2]-1)>1e-7)
      throw RangeError('Invalid native underlying candidate')
    return q.residualCoverM>0?w[2]*Math.max(0,Math.min(1,1-q.residualCoverM/depth)):0
  }
  const weights=new Uint8Array(stride*stride)
  for(let j=z0;j<=z1;j++)for(let i=x0;i<=x1;i++)
    weights[j*stride+i]=Math.floor(255*raw(i*step-extent,j*step-extent))
  // Row-major monotone shrink at increasing native triangle subdivisions.
  // Every affected coefficient only decreases, so earlier sampled
  // inequalities remain satisfied after subsequent refinement.
  for(const sub of [2,4,8])for(let jj=z0*sub;jj<=z1*sub;jj++)for(let ii=x0*sub;ii<=x1*sub;ii++){
    const u=ii/sub,v=jj/sub,i=Math.min(n-1,Math.floor(u)),j=Math.min(n-1,Math.floor(v)),a=u-i,b=v-j,k=j*stride+i
    const support=(a+b<=1?[[k,1-a-b],[k+stride,b],[k+1,a]]:[[k+stride,1-a],[k+1,1-b],[k+stride+1,a+b-1]]).filter(([,w])=>w>1e-10)
    const value=support.reduce((sum,[q,w])=>sum+w*weights[q]/255,0)
    if(!value)continue
    const limit=raw(u*step-extent,v*step-extent)
    if(value>limit+1e-9){
      const factor=limit/value
      for(const [q] of support)weights[q]=Math.floor(weights[q]*factor)
    }
  }
  for(let j=z0;j<=z1;j++)for(let i=x0;i<=x1;i++){
    if(weights[j*stride+i]/255>raw(i*step-extent,j*step-extent)+1e-9)throw Error('Optical cover exceeds native vertex candidate')
  }
  checkCoverOwner(root)
  return coverToken(Object.freeze({version:1,identity,familyKey,coverLedgerVersion:1}),weights,n,field.heights,root)
}
export function geologyCoverMetadata(token,resolution,heights,field){coverRecord(token,resolution,heights,field);return token.metadata}
export function copyGeologyCoverWeights(token,resolution,heights,field){return coverRecord(token,resolution,heights,field).weights.slice()}
export function sliceGeologyCover(token,resolution,heights,x,z,cells,localHeights,field){
  const {weights,root}=coverRecord(token,resolution,heights,field)
  if(![x,z,cells].every(Number.isSafeInteger)||x<0||z<0||cells<1||x+cells>resolution||z+cells>resolution||
    !(localHeights instanceof Float32Array)||localHeights.length!==(cells+1)**2)throw RangeError('Invalid geology cover slice')
  const stride=resolution+1,local=cells+1,copy=new Uint8Array(local*local)
  for(let j=0;j<=cells;j++)copy.set(weights.subarray((z+j)*stride+x,(z+j)*stride+x+local),j*local)
  return coverToken(token.metadata,copy,cells,localHeights,root)
}
