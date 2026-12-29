import {Display} from '@travessia/engine/graphics'
import {createVfx} from '@travessia/engine/vfx'
import {torchSmokeRecipe} from '../games/divina-comedia/src/torch-smoke.js'
import * as T from 'three'
export async function probe(){
 const canvas=document.createElement('canvas');document.body.append(canvas)
 const d=new Display(canvas,{postprocessing:true,quality:1});d.adapt=()=>undefined
 const gl=d.gl,c=gl.getContext(),scene=new T.Scene(),root=new T.Group();scene.add(root)
 scene.background=new T.Color('#8f9ca7')
 for(let x=-8;x<=8;x++)for(let y=-5;y<=5;y++){
  const m=new T.Mesh(new T.PlaneGeometry(.34,.34),new T.MeshBasicMaterial({color:(x+y)%2===0?0x8c8981:0xc2c4c6}))
  m.position.set(x*.34,y*.34,-8);scene.add(m)
 }
 const slab=new T.Mesh(new T.PlaneGeometry(.55,1.95),new T.MeshBasicMaterial({color:'#b8bdc4'}))
 slab.position.set(-.01,-.10,-2.7);scene.add(slab)
 const flame=new T.Mesh(new T.SphereGeometry(.17,18,14),new T.MeshBasicMaterial({color:new T.Color(3.5,1.4,.25),transparent:true,opacity:.9,blending:T.AdditiveBlending,depthWrite:false}))
 flame.position.set(.0,-.55,-4.5);scene.add(flame)
 const fx=createVfx(root,{particles:120,segments:120,effects:4,spheres:1,instances:1,near:12,far:30,coverage:2})
 fx.prepare([torchSmokeRecipe])
 const source=new T.Vector3(.0,-.24,-4.5),lift=new T.Vector3(.13,1,.045)
 const id=fx.play(torchSmokeRecipe,{sockets:{fuel:source,lift}})
 for(let i=0;i<150;i++)fx.update(1/60,d.cam.position)
 const mesh=root.children.find(o=>o.name==='VFX · Organic smoke'),atlas=mesh.material.uniforms.atlas.value
 const geometry=mesh.geometry,material=mesh.material,buffer=geometry.attributes.centerRadius.data.array
 let tag=null,active=null,calls=0
 const ext=c.getExtension('EXT_disjoint_timer_query_webgl2'),queries=[],timings=[],metrics=[],frames={off:[],on:[]}
 mesh.onBeforeRender=()=>{calls++;if(tag){const query=ext&&c.createQuery();if(query)c.beginQuery(ext.TIME_ELAPSED_EXT,query);active={...tag,query,start:performance.now()}}}
 mesh.onAfterRender=()=>{if(!active)return;const {query,start,...rec}=active;active=null;if(query)c.endQuery(ext.TIME_ELAPSED_EXT);timings.push({...rec,cpuDraw:performance.now()-start});if(query)queries.push({query,index:timings.length-1})}
 gl.info.autoReset=false
 function capture(on,read=true){
   root.visible=on;calls=0;d.post.reset();gl.info.reset();const start=performance.now();d.present(scene);const cpu=performance.now()-start,draws=gl.info.render.calls,triangles=gl.info.render.triangles,memory={...gl.info.memory}
   if(!read)return {calls,draws,triangles,cpu,memory,puffs:geometry.instanceCount}
   const w=canvas.width,h=canvas.height,px=new Uint8Array(w*h*4);c.readPixels(0,0,w,h,c.RGBA,c.UNSIGNED_BYTE,px);const png=canvas.toDataURL('image/png')
   const raw=new Float32Array(w*h*4),depth=new Float32Array(w*h*4)
   gl.setRenderTarget(d.post.world);c.readPixels(0,0,w,h,c.RGBA,c.FLOAT,raw);gl.setRenderTarget(d.post.history[1-d.post.index]);c.readPixels(0,0,w,h,c.RGBA,c.FLOAT,depth);gl.setRenderTarget(null)
   return {calls,draws,triangles,cpu,memory,puffs:geometry.instanceCount,w,h,px,raw,depth,png}
 }
 for(let i=0;i<10;i++){
  fx.update(.1,d.cam.position)
  const a=capture(false),b=capture(true),a2=capture(false)
  frames.off.push(a.png);frames.on.push(b.png)
  let changed=0,rawChanged=0,foreground=0,foregroundChanged=0,depthDiff=0,repeatChanged=0
  for(let k=0;k<a.w*a.h;k++){
   const j=k*4,raw=a.raw[j]!==b.raw[j]||a.raw[j+1]!==b.raw[j+1]||a.raw[j+2]!==b.raw[j+2]
   if(raw)rawChanged++
   if(a.px[j]!==b.px[j]||a.px[j+1]!==b.px[j+1]||a.px[j+2]!==b.px[j+2])changed++
   if(a.px[j]!==a2.px[j]||a.px[j+1]!==a2.px[j+1]||a.px[j+2]!==a2.px[j+2])repeatChanged++
   const dep=a.depth[j+3];if(dep!==b.depth[j+3])depthDiff++
   if(dep<3){foreground++;if(raw)foregroundChanged++}
  }
  metrics.push({i,changed,rawChanged,foreground,foregroundChanged,depthDiff,repeatChanged,drawDelta:b.draws-a.draws,triangleDelta:b.triangles-a.triangles,puffs:b.puffs,calls:[a.calls,b.calls,a2.calls],memory:[a.memory,b.memory,a2.memory]})
 }
 const perf=[]
 const ids=[id]
 for(const n of [1,4]){
  while(ids.length<n){let j=ids.length;ids.push(fx.play(torchSmokeRecipe,{sockets:{fuel:new T.Vector3((j-2)*.88,-.4,-4.4-.15*j),lift},seed:35021+j}))}
  for(let i=0;i<150;i++)fx.update(1/60,d.cam.position)
  for(let rep=0;rep<4;rep++)for(const on of (rep%2?[true,false]:[false,true])){
   tag={n,rep,on};const result=capture(on,false);tag=null;perf.push({...result,n,rep,on})
  }
 }
 c.finish();for(let i=0;i<80&&queries.length;i++){
  for(let j=queries.length-1;j>=0;j--){const {query,index}=queries[j];if(c.getQueryParameter(query,c.QUERY_RESULT_AVAILABLE)){if(!c.getParameter(ext.GPU_DISJOINT_EXT))timings[index].gpuDrawMs=c.getQueryParameter(query,c.QUERY_RESULT)/1e6;c.deleteQuery(query);queries.splice(j,1)}}
  if(queries.length)await new Promise(r=>setTimeout(r,20))
 }
 for(const q of queries)c.deleteQuery(q.query)
 const stable=geometry===mesh.geometry&&material===mesh.material&&atlas===mesh.material.uniforms.atlas.value&&buffer===mesh.geometry.attributes.centerRadius.data.array
 const error=c.getError(),gpuTimer=!!ext,stats={...fx.stats}
 fx.dispose();d.dispose()
 return {frames,metrics,perf,timings,stable,error,gpuTimer,stats}
}
