// Proposed isolated Studio authoring contract; no shared host wiring yet.
// Yaw is radians, like the engine humanoidBody. Elevation comes from native field.
import {blocked} from '@travessia/engine'
const legacy=Object.freeze({x:0,z:7,yaw:0})
export function validatePlayerSpawn(value){
 if(value===undefined)return undefined
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==4||Object.keys(value).some(k=>!['version','x','z','yaw'].includes(k))||value.version!==1||![value.x,value.z,value.yaw].every(Number.isFinite)||Math.abs(value.yaw)>Math.PI)throw new RangeError('Ponto inicial inválido: use versão 1, coordenadas x/z e yaw em radianos.')
 return value
}
export function resolvePlayerSpawn(value,options){
 return resolveSpawn(value,options,true)
}
// Mission/visit targets are not new player spawns. Preserve their former
// dry-admission contract until aquatic objectives have an explicit policy.
export function resolveCampaignTarget(value,options){
 return resolveSpawn(value,options,false)
}
// Studio may import just the native valley bed, explicitly omitting the
// authored river and bridge. makeWorld then installs the exact bed function
// as its walk height. Its retained analytic river callbacks describe the
// source profile, not an active water body in this authored scene. Keep
// standalone native fields and all actually active water admission intact.
function nativeSubmerged(field,body){
 const bedOnly=field.spec?.valley&&typeof field.bed==='function'&&field.height===field.bed&&!field.riverWater
 return bedOnly?0:field.submerged?.(body,0,1)??0
}
function resolveSpawn(value,{field,obstacles=[],radius=.36,maxStep=.28}={},checkAuthoredRiver=false){
 if(validatePlayerSpawn(value)===undefined)return {position:{...legacy},legacy:true}
 const {x,z,yaw}=value,position={x,z,yaw},body={...position,y:0,r:radius}
 if(!field?.bounds||typeof field.height!=='function'||![field.bounds.x,field.bounds.z,radius,maxStep].every(Number.isFinite)||radius<=0||maxStep<0||Math.abs(x)+radius>field.bounds.x||Math.abs(z)+radius>field.bounds.z)throw new RangeError('Ponto inicial fora do terreno jogável.')
 const base=field.height(x,z),samples=[base]
 for(let i=0;i<8;i++){const a=i*Math.PI/4;samples.push(field.height(x+radius*Math.cos(a),z+radius*Math.sin(a)))}
 if(!samples.every(Number.isFinite)||samples.some(h=>Math.abs(h-base)>maxStep))throw new RangeError('Ponto inicial sem apoio seguro no terreno.')
 if(blocked(obstacles,body,body,radius))throw new RangeError('Ponto inicial bloqueado por objeto físico.')
 if(nativeSubmerged(field,body)>.01||(field.shallowWater?.submerged?.(body,0,1)??0)>.01||
  checkAuthoredRiver&&(field.riverWater?.submerged?.(body,0,1)??0)>.01)throw new RangeError('Ponto inicial submerso.')
 return {position,ground:base,legacy:false}
}

// Published checkpoints describe the feet of a *live* KCC. Authoring spawns
// stay conservative on terrain; a low supported platform may be saved only
// when the same native footprint, capsule clearance and support prove it.
export function resolveCampaignCheckpoint(value,{field,obstacles=[],physics,resident=true,radius=.36,height=1.8,maxStep=.28}={}){
 const {x,y,z,yaw,pitch}=value??{}
 if(![x,y,z,yaw,pitch].every(Number.isFinite)||Math.abs(y)>.3||Math.abs(pitch)>1.6)throw RangeError('Posição da partida inválida.')
 const requested={version:1,x,z,yaw:Math.atan2(Math.sin(yaw),Math.cos(yaw))}
 let onGround=true
 // New authored river spawns must be dry. Keep previously admitted runtime
 // checkpoint poses readable until their aquatic resume policy is defined.
 try{resolveSpawn(requested,{field,obstacles,radius,maxStep},false)}catch(error){
  if(!(error instanceof RangeError)||error.message!=='Ponto inicial bloqueado por objeto físico.')throw error
  onGround=false
 }
 // Preserve the original terrain-only admission, including the streamed
 // sector whose native footprint is not mounted until entry. No new object
 // support is admitted in such a sector. For a resident pose significantly
 // above terrain, or one overlapping an object's footprint, prove support.
 if(onGround&&(Math.abs(y)<=.035||!resident))return {x,y,z,yaw,pitch}
 if(!resident||!physics?.surfaces)throw RangeError('Apoio da partida ainda indisponível.')
 const base=field.height(x,z),feet=base+y,point={x,y:feet,z}
 const hit=physics.surfaces.sampleFootprint(point,.065,.065)
 if(!hit||hit.normal.y<.7||Math.abs(hit.point.y-feet)>.035)throw RangeError('Apoio da partida indisponível.')
 const top=hit.point.y
 if(physics.toolOcclusion({x,y:top+radius+.055,z},{x,y:top+height-radius,z},Math.max(.1,radius-.03)))throw RangeError('Posição da partida bloqueada por objeto físico.')
 const candidate={x,y,z,yaw,pitch,r:radius,vx:0,vy:0,vz:0,grounded:true,support:y}
 if(nativeSubmerged(field,candidate)>.01||(field.shallowWater?.submerged?.(candidate,0,1)??0)>.01)throw RangeError('Posição da partida submersa.')
 // The actual native movement controller, on its scratch adoption query,
 // must agree about the support without translating the saved player.
 const supported=physics.probeAdoption(candidate,1/60,{dx:0,dz:0})
 if(!supported?.grounded||Math.abs(supported.y-y)>.035||Math.hypot(supported.x-x,supported.z-z)>.012)throw RangeError('Apoio da partida indisponível.')
 return {x,y,z,yaw,pitch}
}
