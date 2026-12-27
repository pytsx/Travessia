import test from 'node:test'
import assert from 'node:assert/strict'
import {Color,Scene} from '@travessia/engine/three'
import {compileVfx} from '@travessia/engine/vfx'
import {rankPulsePresenter,rankPulseRecipe} from '../src/vfx-adoption/rank-pulse.js'

const tau=2*Math.PI
const rows=root=>{const g=root.getObjectByName('VFX 3').geometry,a=g.attributes.startRadius.data.array;return Array.from({length:g.instanceCount},(_,i)=>Array.from(a.slice(i*12,i*12+12)))}
function legacy(field,origin,radius,color,remaining){
 const f=remaining/.52,r=radius*(1-f*f),ring=[],spikes=[],white=new Color(0xfff5d4)
 let previous
 for(let j=0;j<=96;j++){
   const angle=tau*j/96,x=origin.x+r*Math.cos(angle),z=origin.z+r*Math.sin(angle)
   const point=[x,field.height(x,z)+.13,z]
   if(j)ring.push([...previous,.17,...point,.17,color.r,color.g,color.b,f])
   previous=point
   if(j%3===0){const top=[x,point[1]+f*(.4+Math.sin(j*57)**2),z];spikes.push([...point,.103,...top,.008,white.r,white.g,white.b,f])}
 }
 return [...ring,...spikes].map(a=>Array.from(new Float32Array(a)))
}
test('rank entry and landing reproduce all real geometry samples, taper and linear atmosphere tint including radius zero',()=>{
 const root=new Scene(),fx=rankPulsePresenter(root),field={height:(x,z)=>.15*x*x-.25*z+Math.sin(z)},origin={x:4,z:-2},before=JSON.stringify(origin)
 try{
  for(const tint of [new Color(0x8da6b5),new Color(0x1020e0)]){
   const color=tint.clone().lerp(new Color(0xe8f3f4),.75)
   for(const phase of [0,.04,.14,.24,.319999]){
    const remaining=.52*(1-phase/.32)
    assert.equal(fx.sample(field,origin,3,color,remaining),true)
    const actual=rows(root),expected=legacy(field,origin,3,color,remaining)
    assert.equal(actual.length,129);assert.equal(fx.stats.droppedSegments,0)
    for(let i=0;i<129;i++)for(let k=0;k<12;k++)assert.ok(Math.abs(actual[i][k]-expected[i][k])<1e-6,JSON.stringify({phase,i,k,actual:actual[i][k],expected:expected[i][k]}))
   }
   fx.reset();assert.equal(rows(root).length,0)
  }
  assert.equal(JSON.stringify(origin),before)
  assert.equal(fx.sample(field,origin,3,new Color(),0),true);assert.equal(rows(root).length,0)
 }finally{fx.dispose();assert.equal(root.children.length,0)}
})
test('malformed sampled profiles and dynamic non-linear tint are rejected',()=>{
 const layer={id:'p',type:'radialSpikes',size:2,spikeCount:2,spikeEnd:true,spikePattern:[0,.5,1]}
 const c=(patch,channels={})=>compileVfx({version:2,id:'test',channels,components:[{...layer,...patch}]})
 assert.ok(rankPulseRecipe.components[1].spikePattern.length===33)
 for(const p of [{spikePattern:[0,1]},{spikePattern:[0,1,2]},{spikeTipWidth:11},{spikeAmplitude:.1},
     {spikeFrequency:4},{spikePattern:new Array(98).fill(.5)},{allowZeroRadius:1},{linearTint:['r','g','b']}])
   assert.throws(()=>c(p))
 assert.throws(()=>c({linearTint:['r','g','b']},{r:{min:-1,max:1,default:0},g:{min:0,max:1,default:0},b:{min:0,max:1,default:0}}))
})
