import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {generateProceduralTree,proceduralTreeVariants,canopyMask,canopyLod} from '@travessia/engine/procedural-trees'
import {vegetationDescriptor,createVegetationWindClock} from '@travessia/engine/graphics'
import {attachCanopyMaterial,vegetationPartGeometry,vegetationPartMaterial} from '@travessia/engine/vegetation-catalogue'

test('canopy shares growth, permanent index prefixes and the same vertex store across levels',()=>{
  for(const recipe of Object.values(proceduralTreeVariants)){
    const base=generateProceduralTree(recipe)
    const tree=generateProceduralTree(recipe,{directional:true})
    assert.deepEqual(tree,generateProceduralTree(recipe,{directional:true}))
    assert.deepEqual(tree.wood,base.wood)
    assert.equal(tree.height,base.height);assert.equal(tree.radius,base.radius)
    assert.equal(tree.sectors.length,4)
    assert.ok(tree.stats.limbs>30)
    const support=vegetationPartGeometry('leaf',tree.leaf[0])
    for(const [level,lod] of tree.leaf.entries()){
      assert.equal(lod[0],tree.leaf[0][0])
      assert.deepEqual(lod[1],tree.leaf[0][1].slice(0,lod[1].length))
      assert.ok(lod[1].every(i=>lod[2].lobes[4*i+3]<=2-level))
      const geo=vegetationPartGeometry('leaf',lod,support)
      for(const a of Object.keys(geo.attributes))assert.equal(geo.attributes[a],support.attributes[a])
      assert.equal(geo.index.count,lod[1].length);geo.dispose()
    }
    const sizes=tree.sectors.map(([data,indices,{lobes}],s)=>{
      assert.ok(indices.length>0&&indices.length%18===0)
      for(let i=0;i<data.length/5;i++){
        assert.equal((lobes[i*4+3]-3)%4,s)
        for(const u of [data[5*i+3],data[5*i+4]])assert.ok(u>0&&u<1)
      }
      return indices.length/3
    })
    const peak=Math.max(...[sizes[0]+sizes[1],sizes[1]+sizes[2],sizes[2]+sizes[3],sizes[3]+sizes[0]])
    assert.equal(tree.stats.peakDetail,peak)
    for(let i=0;i<3;i++){
      const submitted=(tree.wood[i][1].length+tree.leaf[i][1].length)/3+(i?0:peak)
      assert.equal(tree.stats.triangles[i],submitted)
      assert.ok(submitted<=base.stats.triangles[i]*1.10)
    }
    support.dispose()
  }
})

test('four world-space handoffs per orbit, independent of authored yaw, stable inside dead band',()=>{
  for(const spin of [0,1.06953699,Math.PI,5.71]){
    const m=vegetationDescriptor()(9,1,3,2.31,4.8,2.31,spin,8).m
    const eye=(a,r=5)=>({x:9+r*Math.cos(a-spin),z:3+r*Math.sin(a-spin)})
    let mask=canopyMask(m,eye(.4)),changes=0
    assert.equal(mask,3)
    for(let step=1;step<=1440;step++){
      const a=.4+step*Math.PI/720
      const next=canopyMask(m,eye(a),mask)
      assert.ok([3,6,9,12].includes(next))
      if(next!==mask){
        changes++
        for(let i=0;i<4;i++)if((mask^next)&(1<<i))assert.ok(Math.abs(Math.cos(a-i*Math.PI/2))<.19)
      }
      mask=next
    }
    assert.equal(changes,4)
    for(let i=0;i<200;i++)assert.equal(canopyMask(m,eye((i%2?1:-1)*.14),mask),mask)
    assert.equal(canopyMask(m,eye(0,0),mask),mask)
  }
})
test('distance hysteresis retains only the cheaper tier while the withdrawn cohort is invisible',()=>{
  for(const [near,mid] of [[13,32],[20,43],[20,22],[13,13]]){
    assert.equal(canopyLod(0,1,(near*.98)**2,near,mid),1)
    assert.equal(canopyLod(0,1,(near*.95)**2,near,mid),0)
    assert.equal(canopyLod(1,2,(mid*.98)**2,near,mid),2)
    assert.equal(canopyLod(1,2,(mid*.95)**2,near,mid),1)
    assert.equal(canopyLod(0,2,0,near,mid),0)
    assert.equal(canopyLod(2,0,9999,near,mid),2)
  }
})
test('same atlas, cutoff, native wind and AO in visible shader, unbiased neutral shadow geometry',()=>{
  const atlas=new T.Texture(),clock=createVegetationWindClock(),ranges=new T.Vector3(13,32,9.23)
  const lit=vegetationPartMaterial('leaf',atlas,clock,{space:'batch'})
  const depth=new T.MeshDepthMaterial({map:atlas,alphaTest:lit.alphaTest})
  for(const [mat,lib] of [[lit,T.ShaderLib.lambert],[depth,T.ShaderLib.depth]]){
    const s={...lib,uniforms:{}}
    attachCanopyMaterial(mat,ranges).onBeforeCompile(s)
    assert.equal(mat.map,atlas);assert.equal(mat.alphaTest,.31)
    assert.match(s.fragmentShader,/vLeafMaxMip-level/)
    if(mat===lit){
      assert.equal(s.uniforms.seasonTime,clock.time);assert.equal(s.uniforms.leafRanges.value,ranges)
      assert.match(s.fragmentShader,/cutoutAOEnabled/);assert.match(s.vertexShader,/smoothstep\(\.19,\.76,facing\)/)
    }else assert.doesNotMatch(s.vertexShader,/leafRanges|lobe|seasonTime/)
    mat.dispose()
  }
  atlas.dispose()
})
