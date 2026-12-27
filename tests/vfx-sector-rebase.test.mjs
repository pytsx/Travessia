import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene, Vector3, Object3D } from 'three'
import { compileVfx, createVfx } from '@travessia/engine/vfx'

const delta=new Vector3(64,2,-256)
const rows=root=>{
  const g=root.getObjectByName('VFX 3').geometry
  const a=g.attributes.startRadius.data.array
  return Array.from({length:g.instanceCount},(_,i)=>Array.from(a.slice(i*12,i*12+12)))
}
const near=(a,b,tol=4e-5)=>assert.ok(Math.abs(a-b)<tol,JSON.stringify({a,b,diff:a-b}))
function checkRebase(before,after,shift){
  assert.equal(after.length,before.length)
  let maxError=0,maxSpan=0
  for(let i=0;i<before.length;i++){
    for(const k of [0,1,2,4,5,6]){
      const value=before[i][k]+shift[['x','y','z'][k%4]]
      maxError=Math.max(maxError,Math.abs(after[i][k]-value))
    }
    for(const k of [3,7,8,9,10,11])near(after[i][k],before[i][k])
    maxSpan=Math.max(maxSpan,Math.hypot(after[i][4]-after[i][0],after[i][5]-after[i][1],after[i][6]-after[i][2]))
  }
  assert.ok(maxError<4e-5,JSON.stringify({maxError,maxSpan,count:after.length}))
}
test('frozen sector rebase shifts direct graph endpoints, quadratic controls and smoothed anchors without changing axes or time',()=>{
  const scene=new Scene(),fx=createVfx(scene,{effects:2,particles:16,segments:128})
  const source=new Object3D(),target=new Vector3(3,2,-4),control=new Vector3(1,4,-2)
  source.position.set(0,1,-1);scene.add(source)
  const u=new Vector3(1,0,0),v=new Vector3(0,0,1)
  const recipe=compileVfx({version:2,id:'resident-links',seed:17,
    anchors:[{id:'mid',from:'source',to:'target',mix:.7,smooth:.2}],
    components:[
      {id:'link',type:'filament',socket:'source',to:'target',control:'control',size:.08,steps:8,noise:.02,bend:.03,duration:5},
      {id:'derived-link',type:'filament',socket:'source',to:'mid',control:'control',size:.03,steps:4,duration:5},
      {id:'flow',type:'flow',socket:'source',to:'target',size:.06,frequency:1,strands:2,duration:5},
      {id:'arc',type:'arc',socket:'source',basisU:'u',basisV:'v',size:.5,segments:12,width:.03,duration:5},
    ]})
  try{
    const id=fx.play(recipe,{sockets:{source,target,control,u,v},event:'resident:visit1'})
    fx.update(.2);const before=rows(scene),time=fx.inspect(id).time,emitted=fx.stats.emitted
    assert.equal(before.length,26)
    fx.freeze()
    // Host rebase of actual mutable Object3D/position sockets, not axes.
    source.position.add(delta);target.add(delta);control.add(delta)
    const bound=[source.position.toArray(),target.toArray(),control.toArray()]
    fx.rebase(delta)
    // The immediate draw must remain valid without advancing a frozen clock.
    checkRebase(before,rows(scene),delta)
    assert.deepEqual([source.position.toArray(),target.toArray(),control.toArray()],bound,'host sockets remain borrowed')
    assert.deepEqual(u.toArray(),[1,0,0]);assert.deepEqual(v.toArray(),[0,0,1])
    assert.equal(fx.inspect(id).time,time)
    assert.equal(fx.stats.emitted,emitted)
    fx.update(.5);checkRebase(before,rows(scene),delta)
    // Restore original region while still frozen, then resume one zero-time
    // sample. Positional caches and derived smoothing retain their geometry.
    const reverse=delta.clone().negate()
    source.position.add(reverse);target.add(reverse);control.add(reverse)
    fx.rebase(reverse);checkRebase(before,rows(scene),new Vector3())
    fx.freeze(false);fx.update(0);checkRebase(before,rows(scene),new Vector3())
    assert.equal(fx.inspect(id).time,time);assert.equal(fx.stop(id),true)
    assert.equal(fx.stats.effects,0);assert.equal(rows(scene).length,0)
  }finally{fx.dispose();assert.deepEqual(scene.children,[source])}
})
