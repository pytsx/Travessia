import test from 'node:test'
import assert from 'node:assert/strict'
import {createRegionalClimatology,regionalClimatologyRecipe,climatologyHabitat,matchesClimatologyHabitat} from '../engine/src/regional-climatology.js'
import {worldClimate,generateWorld} from '../engine/src/world.js'
import {meteorology} from '../engine/src/spatial-climate.js'
const recipe=(h,p,t,originZ=0,variation=0)=>({version:1,seed:1024,scaleM:650,originX:0,originZ,humidity:[h,variation],precipitation:[p,variation],temperature:[t,variation],exposure:[.4,variation]})
const spec=(climatology,extra={})=>({generator:'terrain',seed:41,size:[112,112],resolution:32,biome:'test',hour:9,daySeconds:1800,weather:'auto',...(climatology===undefined?{}:{climatology}),...extra})
const options={seed:41,frontProfile:'air-mass-v2',cell:26,sky:true}
const climate=(r)=>worldClimate(spec(r),{spatial:options})
const wet=recipe(.9,.9,.3),dry=recipe(.1,.1,.8),neutral=recipe(.5,.5,.5)
const near=(a,b,t=1e-6)=>assert(Math.abs(a-b)<=t,`${a} vs ${b}`)

test('versioned immutable climate normals are global, continuous, static and seed-deterministic',()=>{
 const raw=recipe(.5,.6,.5,0,.25),a=createRegionalClimatology(raw),b=createRegionalClimatology({...raw,originZ:-260})
 const point=a.sampleAt(37,-128);assert.deepEqual(point,b.sampleAt(37,-128));assert.deepEqual(a.local.sampleAt(37,-128),b.local.sampleAt(37,132))
 assert.deepEqual(a.local.sampleWorldAt(37,-128),point);assert.deepEqual(createRegionalClimatology(raw).sampleAt(37,-128),point)
 assert.notDeepEqual(createRegionalClimatology({...raw,seed:1025}).sampleAt(37,-128),point)
 for(let x=-800;x<=800;x+=17)for(let z=-800;z<=800;z+=57){const p=a.sampleAt(x,z),q=b.sampleAt(x+.01,z);for(const k of Object.keys(p)){assert(p[k]>=0&&p[k]<=1);near(p[k],q[k],.0001)}}
 raw.humidity[0]=0;assert.deepEqual(a.sampleAt(37,-128),point);assert(Object.isFrozen(a.recipe.humidity))
 const a2=createRegionalClimatology({...recipe(.5,.6,.5),originZ:-260});assert.deepEqual(a2.local.sampleAt(1,132),a2.sampleAt(1,-128))
 for(const bad of [null,{...wet,version:2},{...wet,precipitation:[.1,.3]},{...wet,scaleM:1},{...wet,seed:-1},{...wet,humidity:[NaN,0]},{...wet,originZ:Infinity},{...wet,unknown:true}])assert.throws(()=>regionalClimatologyRecipe(bad),/climatology/i)
 assert.throws(()=>a.sampleAt(NaN,0),/position/)
})

test('same meteorological seed/clock and trajectory: humid norms yield more and stronger automatic rain, no extra weather pass',()=>{
 const a=climate(dry),b=climate(wet),count={dry:0,wet:0},sum={dry:0,wet:0},heavy={dry:0,wet:0},samples=300
 const dryImage=a.field.skyImage,wetImage=b.field.skyImage
 for(let i=0;i<samples;i++){
  const t=i*5,x=25*Math.sin(i*.07),z=25*Math.cos(i*.05)
  for(const [name,c] of [['dry',a],['wet',b]]){
   c.update(t,x,z,t);const row=c.sampleAt(x,z);assert.deepEqual(row,c.sampleAt(x,z))
   sum[name]+=row.rain;count[name]+=row.rain>.1;heavy[name]+=row.rain>.5
  }
  assert(a.state.rain<=b.state.rain+1e-7);assert(a.state.temperature>b.state.temperature)
  near(a.state.pressure,b.state.pressure);near(a.state.windTravel,b.state.windTravel)
  assert.equal(a.state.hour,b.state.hour);assert.equal(a.state.swell,b.state.swell)
 }
 console.log('actual automatic rain trajectory',JSON.stringify({frequency:[count.dry/samples,count.wet/samples],strong:[heavy.dry/samples,heavy.wet/samples],mean:[sum.dry/samples,sum.wet/samples]}))
 assert(count.wet/samples>.4&&count.dry/samples<.15&&heavy.wet>heavy.dry&&sum.wet/samples>sum.dry/samples+.15)
 assert.equal(a.field.skyImage,dryImage);assert.equal(b.field.skyImage,wetImage);assert.equal(a.field.bytes,65536+8192);assert.equal(b.field.bytes,a.field.bytes)
 assert.equal(a.field.climatology.sampleAt(3,4).precipitation,.1);assert.equal(b.field.climatology.sampleAt(3,4).precipitation,.9)
 a.set('storm');b.set('storm');a.update(1505);b.update(1505)
 for(const k of ['rain','fog','storm','cloud','swell'])near(a.state[k],b.state[k]);assert.equal(a.state.rain,1)
 a.set('clear');b.set('clear');a.update(1510);b.update(1510);assert.equal(a.state.rain,0);assert.equal(b.state.rain,0)
})

test('one seeded global climatology yields geographically different rainfall against neutral controls at those same coordinates',()=>{
 const profile=recipe(.5,.6,.5,0,.30),s=createRegionalClimatology(profile),regions=[[1250,620],[2500,1920]],receipts=[]
 for(const [x,z] of regions){
  const normals=s.sampleAt(x,z),local={...profile,originX:x,originZ:z},control={...neutral,originX:x,originZ:z}
  const a=climate(local),b=climate(control);let actual=0,baseline=0
  for(let t=0;t<1500;t+=10){a.update(t,0,0,t);b.update(t,0,0,t);actual+=a.state.rain;baseline+=b.state.rain}
  receipts.push({x,z,normals,actual:actual/150,baseline:baseline/150})
 }
 console.log('one world geographic climate controls',JSON.stringify(receipts))
 assert(receipts[0].actual<receipts[0].baseline-.03)
 assert(receipts[1].actual>receipts[1].baseline+.03)
 assert(receipts[0].normals.precipitation<receipts[1].normals.precipitation)
})

test('absent profile and neutral norms preserve old weather/texture behavior; sky samples share the same humidity snapshots',()=>{
 const a=climate(undefined),b=climate(neutral)
 for(const t of [0,10.125,150,205,350.125]){
  a.update(t,7,-11,t);b.update(t,7,-11,t)
  assert.deepEqual(a.state,b.state);assert.deepEqual(a.field.skyImage,b.field.skyImage);assert.deepEqual(a.field.windImage,b.field.windImage)
 }
 assert.equal(a.field.bytes,65536);assert.equal(a.field.climatology,undefined)
 const c=climate(wet);c.update(205,0,0,205)
 // First snapshot lattice node: sky byte and physical humidity share exactly
 // the same weather cell, before the existing byte quantization.
 const row=c.field.sample(c.field.min,c.field.min);near(c.field.skyImage[0]/255,row.humidity,1/255)
})

test('independent aligned regional windows share static normals, live precipitation and wind through the same coordinates; reconstruction replay',()=>{
 const r=recipe(.55,.65,.45,0,.2),a=climate(r),b=climate({...r,originZ:-260})
 a.update(205,5,-135,205);b.update(205,5,125,205)
 const x=a.sampleAt(5,-135),y=b.sampleAt(5,125)
 for(const k of Object.keys(x))near(x[k],y[k]);assert.deepEqual(a.field.climatology.sampleAt(5,-135),b.field.climatology.sampleAt(5,125))
 const saved=a.checkpoint(),restored=worldClimate(spec(r),{spatial:{...options,checkpoint:saved,phaseTime:205,x:5,z:-135}})
 for(const k of ['rain','temperature','humidity','cloud','windX','windZ'])near(restored.state[k],a.state[k])
 assert.throws(()=>worldClimate(spec(r)),/spatial weather field/)
 assert.throws(()=>worldClimate(spec(r),{spatial:{...options,originZ:15}}),/origin/)
 assert.throws(()=>meteorology({...options,originZ:10,climatology:r}),/origin/)
})

test('world generation creates climatology before habitat choice; habitat only filters same candidate positions, no terrain or manual weather mutation',()=>{
 const vegetation={count:300,asset:'tree'},habitat={precipitation:[.6,1],humidity:[.6,1]},base=generateWorld(spec(undefined,{vegetation})),w=generateWorld(spec(wet,{vegetation:{...vegetation,habitat}})),d=generateWorld(spec(dry,{vegetation:{...vegetation,habitat}}))
 assert.equal(w.vegetation.length,base.vegetation.length);assert.deepEqual(w.vegetation,base.vegetation);assert.equal(d.vegetation.length,0)
 for(let x=-50;x<=50;x+=5)for(let z=-50;z<=50;z+=5){near(base.height(x,z),w.height(x,z));near(base.height(x,z),d.height(x,z))}
 const varied=recipe(.5,.6,.5,0,.30),v=generateWorld(spec(varied,{vegetation:{...vegetation,habitat:{precipitation:[.59,.8]}}})),bare=generateWorld(spec(varied,{vegetation}))
 assert(v.vegetation.length>0&&v.vegetation.length<bare.vegetation.length)
 const accepted=new Set(bare.vegetation.map(q=>JSON.stringify(q)));assert(v.vegetation.every(q=>accepted.has(JSON.stringify(q))))
 assert(v.vegetation.every(q=>matchesClimatologyHabitat(v.climatology.sampleAt(q.x,q.z),climatologyHabitat({precipitation:[.59,.8]}))))
 assert.throws(()=>generateWorld(spec(undefined,{vegetation:{...vegetation,habitat}})),/requires climatology/)
 assert.throws(()=>generateWorld(spec(wet,{vegetation:{...vegetation,habitat:{unknown:[0,1]}}})),/Invalid climatology habitat/)
})
