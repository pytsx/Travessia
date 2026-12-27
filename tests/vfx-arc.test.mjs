import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Vector3} from 'three'
import {compileVfx,createVfx} from '@travessia/engine/vfx'
const tau=2*Math.PI
const recipe=(layer,channels={})=>compileVfx({version:2,id:'arc-test',channels,components:[{id:'line',type:'arc',socket:'center',size:2,width:.03,segments:24,duration:3,color:'#39ceff',...layer}]})
const rows=s=>{const g=s.getObjectByName('VFX 3').geometry,a=g.attributes.startRadius.data.array;return Array.from({length:g.instanceCount},(_,i)=>Array.from(a.slice(i*12,i*12+12)))}
const near=(a,b)=>assert(Math.hypot(...a.map((x,i)=>x-b[i]))<1e-5,JSON.stringify({a,b}))
test('partial arc samples exact authored phase/span and actual dynamic camera basis; no closing segment',()=>{
 const scene=new Scene(),fx=createVfx(scene,{segments:512})
 const center=new Vector3(4,1,-3),u=new Vector3(.6,.8,0),v=new Vector3(0,1,.5)
 const values={phase:1.4}
 const r=recipe({basisU:'u',basisV:'v',arcStart:tau,arcSpan:4,bind:[{input:'phase',field:'arcStart',curve:[0,1]}]},{phase:{min:0,max:tau,default:0}})
 const id=fx.play(r,{sockets:{center,u,v},values})
 try{
  fx.update(1/60);assert.equal(fx.stats.segments,24)
  const expected=t=>center.clone().addScaledVector(u,2*Math.cos(t)).addScaledVector(v,2*Math.sin(t)).toArray()
  let samples=rows(scene);assert.equal(samples.length,24)
  for(let i=0;i<24;i++){near(samples[i].slice(0,3),expected(values.phase+4*i/24));near(samples[i].slice(4,7),expected(values.phase+4*(i+1)/24))}
  values.phase=5;u.set(1,0,0);v.set(0,0,1);fx.update(1/60)
  assert.equal(fx.inspect(id).missing,null)
  samples=rows(scene);near(samples[0].slice(0,3),expected(5));near(samples.at(-1).slice(4,7),expected(9))
  v.copy(u);fx.update(1/60);assert.equal(rows(scene).length,0,'reject collinear basis rather than fabricate effect')
 }finally{fx.dispose()}
})
test('terrain-projected partial arc uses true height at each point; bounded spin and span; rejects malformed axes and non-arc fields',()=>{
 const scene=new Scene(),height=(x,z)=>.2*x-.1*z,fx=createVfx(scene,{segments:512,height})
 try{
  const r=recipe({arcStart:.4,arcSpan:1.2,direction:[0,1,0],surface:.18,spin:2})
  fx.play(r,{sockets:{center:new Vector3(0,0,0)}});fx.update(.1)
  const samples=rows(scene);assert.equal(samples.length,24)
  for(const row of samples)for(const off of [0,4])assert(Math.abs(row[off+1]-height(row[off],row[off+2])-.18)<1e-5)
  assert(Math.hypot(...samples[0].slice(0,3).map((x,i)=>x-samples.at(-1)[i+4]))>1)
  for(const layer of [{arcSpan:tau+.1},{arcSpan:0},{arcStart:Infinity},{basisU:'u'},{basisU:'u',basisV:'v',normal:'normal'},{type:'ring',arcSpan:1}])
    assert.throws(()=>recipe(layer))
 }finally{fx.dispose()}
})
test('ordinary v1/v2 rings retain exact full-ring legacy geometry unchanged',()=>{
 const a=new Scene(),b=new Scene(),x=createVfx(a),y=createVfx(b),center=new Vector3(2,1,3)
 try{
  const ring={type:'ring',socket:'center',size:2,width:.03,segments:24,duration:3,color:'#39ceff',direction:[0,1,0]}
  x.play(compileVfx({version:1,components:[ring]}),{sockets:{center}})
  y.play(compileVfx({version:2,id:'legacy-ring',components:[{id:'line',...ring}]}),{sockets:{center}})
  x.update(.1);y.update(.1);assert.deepEqual(rows(a),rows(b))
  assert.equal(rows(a).length,24)
 }finally{x.dispose();y.dispose()}
})
test('radial spikes use bounded dynamic count, alternating heights, surface and actual tip geometry',()=>{
 const s=new Scene(),height=(x,z)=>.1*x+.2*z,fx=createVfx(s,{segments:512,height})
 const center=new Vector3(3,8,-2),u=new Vector3(0,0,1),v=new Vector3(1,0,0)
 const values={count:6,phase:.7}
 const rec=compileVfx({version:2,id:'radial-proof',channels:{count:{min:0,max:10,default:6},phase:{min:0,max:tau,default:0}},components:[
  {id:'spikes',type:'radialSpikes',socket:'center',basisU:'u',basisV:'v',size:.58,width:.066,segments:8,duration:3,color:'#39ceff',
   spikeCount:10,spikeHeight:.54,spikeAlternate:.25,spikeAmplitude:.23,spikeFrequency:17,spikePhase:tau,
   arcStart:.4,arcSpan:tau,radialOffset:.24,tipSize:.17,tipColor:'#fff5d4',tipOpacity:.92,surface:.18,
   bind:[{field:'spikeCount',input:'count',curve:[0,1]},{field:'spikePhase',input:'phase',curve:[0,1]}]}
 ]})
 try{
  fx.play(rec,{sockets:{center,u,v},values});fx.update(.1)
  const check=()=>{
   const rr=rows(s);assert.equal(rr.length,values.count*2)
   for(let i=0;i<values.count;i++){
    const angle=.4+i*tau/values.count,x=center.x+Math.sin(angle)*.58,z=center.z+Math.cos(angle)*.58,y=height(x,z)+.18
    const a=[x,y,z],b=[x+Math.sin(angle)*.24,y+(i%2?.25:.54)+.23*Math.abs(Math.sin(17*angle+values.phase)),z+Math.cos(angle)*.24]
    near(rr[2*i].slice(0,3),a);near(rr[2*i].slice(4,7),b);near(rr[2*i+1].slice(0,3),b)
    assert(Math.abs(rr[2*i+1][3]-.17)<1e-6)
   }
  }
  check();values.count=10;values.phase=2;fx.update(.1);check()
  for(const patch of [{spikeCount:97},{spikeStride:0},{spikeCount:2.5},{tipSize:11},{tipColor:'url'},{spikeAmplitude:Infinity},{type:'ring',spikeCount:3}])
   assert.throws(()=>recipe({type:'radialSpikes',...patch}))
 }finally{fx.dispose()}
})
test('dynamic arc tessellation is exact integer and radial stride preserves authored seam count',()=>{
 const scene=new Scene(),fx=createVfx(scene,{segments:512}),center=new Vector3()
 const rec=compileVfx({version:2,id:'sample-count',channels:{count:{min:0,max:96,default:24}},components:[
  {id:'ring',type:'arc',socket:'center',size:2,width:.03,segments:96,duration:3,bind:[{field:'segments',input:'count',curve:[0,1]}]},
  {id:'points',type:'radialSpikes',socket:'center',size:2,width:.05,duration:3,spikeCount:96,spikeStride:2,spikeEnd:true,
   bind:[{field:'spikeCount',input:'count',curve:[0,1]}]}
 ]})
 const values={count:29};try{
  fx.play(rec,{sockets:{center},values});fx.update(.1);assert.equal(rows(scene).length,29+15)
  values.count=42;fx.update(.1);assert.equal(rows(scene).length,42+22)
 }finally{fx.dispose()}
})
