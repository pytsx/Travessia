// Native validation fixture only: real procedural terrain with a borrowed
// pool, regional wetness and deposit simultaneously. Not a game mode.
import * as T from 'three'
import {surfacePool,surfaceBytes} from '../engine/src/pbr-surfaces.js'
import {proceduralTerrainMaterial} from '../engine/src/terrain-procedural.js'
import {atmosphereDome,volume} from '../engine/src/sky.js'
import {configureSceneAtmosphere,renderSceneAtmosphere} from '../engine/src/atmosphere-runtime.js'
import {bindLayeredAtmosphere} from '../engine/src/layered-fog.js'
import {renderWorld} from '../engine/src/reflection.js'
import {daylight} from '../engine/src/daylight.js'
const scene=new T.Scene(),renderer=new T.WebGLRenderer({preserveDrawingBuffer:true,antialias:false}),camera=new T.PerspectiveCamera(73,1,0.1,400)
renderer.setSize(360,360);document.body.append(renderer.domElement)
configureSceneAtmosphere(scene,{color:0x40536b,density:.065,layer:{height:36,dryHeight:12,optics:'column-v1',strength:.7,clear:.35}})
const clouds=volume(),sky=atmosphereDome(scene,{clouds,pole:0x10294d,horizon:0x40536b,glow:0x8c9faa,cloudDark:0x333733,cloudLight:0x9baaaa,starDir:[0,.8,-1]})
const rig=daylight(scene,{sky:sky.uniforms,quality:1})
const pool=surfacePool({budgetBytes:surfaceBytes(0)*4}),surface=proceduralTerrainMaterial({recipe:{seed:81},quality:0,pool,depositMaterial:'river-sand',regionalWetness:{bounds:{minX:-100,maxX:100,minZ:-100,maxZ:100}}})
const geom=new T.PlaneGeometry(180,180,18,18).rotateX(-Math.PI/2),n=geom.attributes.position.count
geom.setAttribute('color',new T.Float32BufferAttribute(new Float32Array(n*3).fill(.9),3));geom.setAttribute('terrainDepositWeight',new T.Float32BufferAttribute(new Float32Array(n).fill(.7),1))
const mesh=new T.Mesh(geom,surface.material);mesh.castShadow=mesh.receiveShadow=true;scene.add(mesh);rig.bindMaterial(surface.material)
camera.position.set(0,1.8,45);camera.lookAt(0,3,-40);camera.updateMatrixWorld(true)
const ctx=renderer.getContext()
renderSceneAtmosphere(scene,()=>renderWorld(scene,renderer,camera,1))
ctx.finish()
const types=new Set([ctx.SAMPLER_2D,ctx.SAMPLER_3D,ctx.SAMPLER_2D_ARRAY,ctx.SAMPLER_CUBE,ctx.SAMPLER_2D_SHADOW])
const programs=renderer.info.programs.map(p=>{
 const names=[]
 if(!ctx.getProgramParameter(p.program,ctx.LINK_STATUS))return {ok:false}
 for(let i=0;i<ctx.getProgramParameter(p.program,ctx.ACTIVE_UNIFORMS);i++){const u=ctx.getActiveUniform(p.program,i);if(types.has(u.type))names.push(u.name)}
 const src=ctx.getShaderSource(p.fragmentShader),vsrc=ctx.getShaderSource(p.vertexShader)
 const decl=s=>new Set([...s.matchAll(/uniform\s+(?:(?:lowp|mediump|highp)\s+)?[iu]?sampler\w+\s+([^;]+);/g)].flatMap(m=>m[1].split(',').map(t=>t.trim().split('[')[0])))
 const f=decl(src),v=decl(vsrc)
 return {ok:true,names,fragment:names.filter(n=>f.has(n)).length,vertex:names.filter(n=>v.has(n)).length}
})
const materials=pool.stats.materials,raw=surface.maps.slice(0,12).map(t=>t.image.data[3])
window.probe={gl:ctx.getError(),programs,materials,raw,packedIndependent:surface.material.normalMap.source!==surface.maps[1].source,bytes:surface.bytes,png:renderer.domElement.toDataURL()}
rig.dispose();surface.release();pool.dispose();sky.dispose();geom.dispose();clouds.dispose();renderer.dispose()
