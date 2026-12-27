import * as T from '@travessia/engine/three'
import {generateWorld,noise,worldClimate,finishSteps,shallowBasin,random} from '@travessia/engine'
import {Display,atmosphereDome,volume,daylight,configureSceneAtmosphere,enableLayeredAtmosphere,terrainSurfaceSteps,terrainBlendMaterial,shallowWaterSurface,waveTexture,createVegetationWindClock} from '@travessia/engine/graphics'
import {loadTerrainTexturePack} from '@travessia/engine/terrain-textures'
import {decodeVegetationPack,createVegetationCatalogue} from '@travessia/engine/vegetation-catalogue'
import vegetationBytes from '@travessia/engine/vegetation-pack'
import {prepareCharacters,characterWorld} from '@travessia/engine/character-controller'
import {buildArchitecture} from '@travessia/engine/architecture'
import {surfacePool} from '@travessia/engine/pbr-surfaces'
import {buildSurfacedArchitecture} from './surfaces.js'
import {cottageScene,planComposition} from './scene-data.js'

const $=id=>document.getElementById(id),canvas=$('view')
const composition=planComposition(cottageScene(),{reserved:24}),pool=surfacePool({budgetBytes:16*1024*1024})
const quality=1,display=new Display(canvas,{quality,postprocessing:true,fov:48,near:.08,far:120})
display.adapt=undefined
const {cam,gl}=display,scene=new T.Scene()
scene.background=new T.Color(0xb2c7cd)
const spec={generator:'terrain',size:[88,88],seed:1884,biome:'rural',weather:'clear',hour:16.75,resolution:176,daySeconds:3600}
const n=noise(spec.seed)
const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t)}
// Host-authored height profile keeps construction foundations and lake rim
// level before native grid/terrain creation. Terrain geometry is not authored.
const field=generateWorld(spec,{sample:(x,z)=>{
 const edge=smooth(13,34,Math.hypot(x+2,z+3))
 return edge*(2.6+3.2*n(x*.085,z*.085)+.75*n(x*.18+12,z*.18))
}})
const basin=shallowBasin(field,{x:5.5,z:3.5,width:8,length:7,depth:.39,
 current:[.035,.012],components:[[.38,.21,1.8,.015],[.54,-.3,1.34,.009]],sharpness:.12})
const clouds=volume()
const sky=atmosphereDome(scene,{clouds,pole:0x5089b5,horizon:0xd0d9cc,glow:0xffdfad,
 cloudDark:0x91a2a9,cloudLight:0xfff0d7,starDir:[-.62,.65,.62],cover:.32})
configureSceneAtmosphere(scene,{color:0xc7d6cf,density:.005,layer:{height:22,variation:.1,frequency:.035,strength:.65}})
const rig=daylight(scene,{sky:sky.uniforms,quality,span:55,range:48,color:0xffe9c7,intensity:3.05,fill:0xc8e0ef,ground:0x68785a,ambient:1.42,strength:.06})
const ripples=waveTexture(),water=shallowWaterSurface(scene,basin,{sky:sky.uniforms,ripples,deep:0x385b4c,shallow:0x74917d,roughness:.32})
const wind=createVegetationWindClock()
let terrain,terrainMaterials,textures,catalogue,physics,groupA=[],groupB=[],vegetation=[],disposed=false
const metrics={colliders:composition.used,limit:composition.total,remaining:composition.remaining,reserve:composition.reserved,body:null}
async function prepare(){
 await prepareCharacters()
 // Build once, native geometry is frozen across A/B. Only one branch renders.
 const colliderList=composition.plans.flatMap(e=>e.plan.colliders)
 physics=characterWorld(field)
 physics.sync(colliderList)
 // Real native capsule walks toward closed cottage door, not a ray simulation.
 const body={x:-5+1.41,y:.12,z:-6+4,r:.22,grounded:true}
 for(let i=0;i<145;i++)physics.step(body,1/60,{dx:0,dz:-.04})
 if(!body.grounded||body.z<=-6+1.45)throw Error('Native cottage door proof failed')
 metrics.body={x:body.x,z:body.z,y:body.y,grounded:body.grounded}
 for(const e of composition.plans){
  const options={firstId:e.firstId,limits:{colliders:e.limit}}
  const a=buildArchitecture(e.doc,options),b=buildSurfacedArchitecture(e.doc,e.binding,{...options,pool,quality:1})
  groupA.push(a);groupB.push(b);scene.add(a.root,b.root);a.root.visible=false
 }
 textures=await loadTerrainTexturePack()
 terrainMaterials=terrainBlendMaterial({tile:textures.forest,rock:textures.moss,trail:textures.rocky,bumpScale:.11,color:0xb6c49b})
 const geometry=finishSteps(terrainSurfaceSteps({field,extent:44,uvScale:1.8,maskAt:(x,z,normalY,sample)=>{
  const bank= Math.max(0,1-Math.hypot(Math.max(0,Math.abs(x-5.5)-4),Math.max(0,Math.abs(z-3.5)-3.5))*.7)
  const path=Math.exp(-Math.pow((x+3.59)*.8,2))*(1-smooth(3.8,7,z))
  sample[0]=Math.max(0,Math.min(.97,(.977-normalY)*2.4+bank*.28+path*.42));sample[1]=1;sample[2]=.92+.08*Math.cos(x*.17+z*.3)
 }}))
 terrain=new T.Mesh(geometry,terrainMaterials);terrain.name='Native terrain';terrain.receiveShadow=true;scene.add(terrain)
 const assets=await decodeVegetationPack(vegetationBytes)
 catalogue=createVegetationCatalogue(assets,wind)
 const rng=random(418)
 function plant(id,x,z,scale,yaw,lod=0){
  const object=catalogue.instantiate(id);object.select(lod);const root=object.root
  root.position.set(x,field.height(x,z),z);root.scale.multiplyScalar(scale);root.rotation.y=yaw
  scene.add(root);vegetation.push(root)
 }
 // Deliberately authored clearance around real foundations, path and basin.
 for(const [x,z,s] of [[-12,-10,1.25],[-9,-15,1.2],[-2,-15,1.4],[6,-11,1.05],[14,-8,1.2],[-16,-2,1.15],[16,7,1],[-18,9,.9],[7,-18,.95],[20,-16,1.2],[-23,-8,1.1],[0,-26,1.2],[17,-24,1.3]]){
  plant('tree_small_02',x,z,s,rng()*Math.PI*2,Math.hypot(x,z)>21?1:0)
 }
 for(let i=0;i<100;i++){
  const x=(rng()-.5)*38,z=(rng()-.5)*35
  if((x>-10&&x<.8&&z>-11&&z<5)|| (x>.7&&x<10.5&&z>-.8&&z<8.5))continue
  if(Math.hypot(x,z)>27||cameraClearance(x,z)<3.4)continue
  plant('shrub_02',x,z,.43+rng()*.62,rng()*Math.PI*2,Math.hypot(x,z)>17?1:0)
 }
 for(let i=0;i<240;i++){
  const x=(rng()-.5)*30,z=(rng()-.5)*28
  if((x>-10&&x<1&&z>-11&&z<5)||(x>1.1&&x<10&&z>-.2&&z<7.3))continue
  if(cameraClearance(x,z)<1.4)continue
  plant('grass_bermuda_01',x,z,.95+rng()*.65,rng()*Math.PI*2)
 }
 enableLayeredAtmosphere(scene)
 rig.invalidate()
}
let variant='pbr',shot=0
function changeVariant(next){
 if(!['pbr','base'].includes(next))throw Error('Unknown material comparison')
 variant=next
 for(const root of groupA)root.root.visible=next==='base'
 for(const root of groupB)root.root.visible=next==='pbr'
 rig.invalidate();display.post?.reset()
 $('mode').textContent=next==='pbr'?'Material PBR · Travessia':'Material base · mesma geometria'
}
const mix=(a,b,t)=>a+(b-a)*t
// Camera shots are authored as an orbit in the demonstration host. All
// projection, HDR, light, shadows and reflection use existing Display.
function cameraPosition(t){
 const phase=Math.max(0,Math.min(1,t/22)),a=mix(.57,-.70,phase),radius=mix(23,15.7,phase),eye=mix(7.5,4.5,phase)
 return new T.Vector3(-2.7+Math.sin(a)*radius,eye,-3.2+Math.cos(a)*radius)
}
function cameraClearance(x,z){let dist=Infinity;for(let t=0;t<=22;t+=2){const p=cameraPosition(t);dist=Math.min(dist,Math.hypot(x-p.x,z-p.z))}return dist}
function cameraAt(t){
 const p=cameraPosition(t),phase=Math.max(0,Math.min(1,t/22))
 cam.position.copy(p);cam.lookAt(mix(-.8,-4.4,phase),mix(1.4,2,phase),-3.8)
}
function render(t=0){
 if(disposed)throw Error('Disposed scene')
 shot=t;cameraAt(t)
 sky.animate(t);rig.update(t)
 wind.update(t,.42,0,0);water.update(t);cam.updateMatrixWorld();water.cull(cam)
 display.present(scene)
 const mirror=water.mesh.material.uniforms.mirrorActive.value
 $('stat').textContent='Arquitetura procedural · '+composition.used+'/120 colisores · '+(display.postprocessing?'HDR':'render direto')
 return {variant,t,hdr:display.postprocessing,mirror,stats:pool.stats,colliders:composition.used,walk:metrics.body,camera:cam.position.toArray(),error:gl.getContext().getError(),calls:gl.info.render.calls}
}
function close(){
 if(disposed)return pool.stats;disposed=true
 for(const a of [...groupA,...groupB])a.dispose()
 groupA=groupB=[];pool.dispose()
 for(const v of vegetation)v.removeFromParent();vegetation=[];catalogue?.dispose()
 terrain?.removeFromParent();terrain?.geometry.dispose();terrainMaterials?.dispose()
 if(textures)for(const t of Object.values(textures))t.dispose()
 water.dispose();ripples.dispose();rig.dispose();sky.dispose();clouds.dispose();physics?.dispose();display.dispose?.()
 return pool.stats
}
try{
 await prepare()
 changeVariant('pbr');const ready=render(0)
 $('controls').hidden=false
 $('base').onclick=()=>{changeVariant('base');render(shot)}
 $('pbr').onclick=()=>{changeVariant('pbr');render(shot)}
 $('orbit').onclick=()=>{render((shot+2.5)%22)}
 // Explicit native sample port for this lab's proof/recording only. No game.
 window.composedLab=Object.freeze({render,variant:changeVariant,close,ready,metrics})
 window.addEventListener('pagehide',close,{once:true})
}catch(error){$('mode').textContent=error.message;console.error(error);close()}
