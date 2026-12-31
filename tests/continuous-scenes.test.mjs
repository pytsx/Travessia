import test from 'node:test'
import assert from 'node:assert/strict'
import { continuousScenes } from '../engine/src/scene-transition.js'
import { ribbonSurface } from '../engine/src/ribbon-surface.js'
import { prepareCharacters,characterWorld } from '../engine/src/character-controller.js'

test('continuous scenes preload next zone, keep current until active and release old',async()=>{
  const zones=[{id:'a',start:0,end:20},{id:'b',start:20,end:40},{id:'c',start:40,end:60}]
  const events=[],resolve={}
  const stream=continuousScenes(zones,{
    ahead:8,behind:4,
    prepare:z=>new Promise(r=>resolve[z.id]=r),
    activate:(z,v)=>events.push(['activate',z.id,v]),
    release:(z,v)=>events.push(['release',z.id,v]),
  })
  stream.update(5);await Promise.resolve();resolve.a('A');await stream.settle()
  assert.deepEqual(stream.active,['a'])
  stream.update(14);await Promise.resolve()
  assert.ok(stream.loading.includes('b'));assert.equal(stream.ready(20),false)
  assert.equal(stream.ready(19),true)
  resolve.b('B');await stream.settle()
  assert.equal(stream.ready(20),true)
  stream.update(26)
  assert.deepEqual(stream.active,['b']);assert.ok(events.some(e=>e[0]==='release'&&e[1]==='a'))
  stream.update(34);await Promise.resolve();resolve.c('C');await stream.settle()
  stream.update(46);assert.deepEqual(stream.active,['c'])
  stream.dispose()
  assert.equal(stream.active.length,0)
})

test('native Rapier traverses streamed curved surface with identical seam vertices and no actor reset',async()=>{
  await prepareCharacters()
  const route=ribbonSurface([[0,1,0],[0,1,-10],[3,2,-20],[8,2,-30],[8,1.8,-42]],{step:.5,width:()=>6})
  const cuts=[0,Math.floor(route.count/3),Math.floor(route.count*2/3),route.count]
  const zones=cuts.slice(0,-1).map((a,j)=>({id:String(j),first:a,last:cuts[j+1],start:route.stations[a].s,end:route.stations[cuts[j+1]].s}))
  const a=route.section(zones[0].first,zones[0].last),b=route.section(zones[1].first,zones[1].last)
  assert.deepEqual([...a.vertices.slice(-6)],[...b.vertices.slice(0,6)])
  const field={height:(x,z)=>route.height(x,z)??-12}
  const world=characterWorld(field,{streamedTerrain:true,extent:64,bounds:{x:64,z:64},height:1.8,splitSupport:true})
  const released=[]
  const stream=continuousScenes(zones,{ahead:9,behind:4,
    prepare:z=>route.section(z.first,z.last),
    activate:(z,m)=>world.addTerrain(z.id,m.vertices,m.indices),
    release:z=>{world.removeTerrain(z.id);released.push(z.id)},
  })
  try{
    const start=route.stationAt(1).point
    const p={x:start.x,z:start.z,y:0,vy:0,vx:0,vz:0,r:.36,grounded:true}
    stream.update(1);await stream.settle()
    let previous=1, largest=0,movingFrames=0
    for(let i=0;i<1100;i++){
      const s=route.project(p.x,p.z).s
      if(s>route.length-2)break
      stream.update(s);await stream.settle()
      const target=route.stationAt(Math.min(route.length,s+1.5)).point
      const dx=target.x-p.x,dz=target.z-p.z,d=Math.hypot(dx,dz)
      world.step(p,1/60,{dx:dx/d*4.2/60,dz:dz/d*4.2/60})
      const next=route.project(p.x,p.z).s
      largest=Math.max(largest,Math.abs(next-previous))
      previous=next
      if(p.moving>2)movingFrames++
      assert.ok(Number.isFinite(p.y)&&p.y<.1&&p.y>-.1,'walkable seam support')
    }
    assert.ok(previous>route.length-2&&movingFrames>400)
    assert.ok(largest<.14,'no coordinate jump')
    assert.ok(released.includes('0')&&released.includes('1'))
    assert.equal(world.terrainCount,1)
  }finally{stream.dispose();world.dispose()}
})

import * as T from 'three'
import {daylight} from '../engine/src/daylight.js'
test('a native actor material can cross two daylight scene rigs without duplicate shader declarations or stale uniform ownership',()=>{
  const make=()=>daylight(new T.Scene(),{quality:0,sky:{starDir:{value:new T.Vector3(0,1,0)}},color:0xffffff,fill:0x909090,ground:0x404040})
  const a=make(),b=make(),material=new T.MeshPhongMaterial()
  const original=material.onBeforeCompile
  const shader=()=>({uniforms:{},vertexShader:'#include <worldpos_vertex>',fragmentShader:'#include <colorspace_fragment>'})
  try{
    let key,holder,firstShader
    for(const rig of [a,b,a,b]){
      rig.bindMaterial(material)
      const s=shader();material.onBeforeCompile(s,null)
      assert.equal((s.vertexShader.match(/uniform mat4 solarVP/g)||[]).length,1)
      assert.equal(s.uniforms.solarVP.value,rig.uniforms.solarVP.value)
      assert.equal(s.uniforms.solarDepth.value,rig.map.depthTexture)
      const next=material.customProgramCacheKey()
      if(key){assert.equal(key,next);assert.equal(holder,s.uniforms.solarVP);assert.equal(firstShader.vertexShader,s.vertexShader);assert.equal(firstShader.fragmentShader,s.fragmentShader)}
      else{key=next;holder=s.uniforms.solarVP;firstShader=s}
      assert.equal(holder.value,rig.uniforms.solarVP.value)
    }
    // Disposing a hidden source stage cannot restore an active destination's hook.
    a.dispose()
    const s=shader();material.onBeforeCompile(s,null);assert.equal(s.uniforms.solarVP.value,b.uniforms.solarVP.value);assert.equal(s.uniforms.solarDepth.value,b.map.depthTexture);assert.equal(s.uniforms.solarVP,holder)
    b.dispose();assert.equal(material.onBeforeCompile,original)
  }finally{a.dispose();b.dispose();material.dispose()}
})

test('daylight cache signatures distinguish generated variants while each material resolves the current rig uniforms',()=>{
  const make=(quality,beam)=>daylight(new T.Scene(),{quality,beam,sky:{starDir:{value:new T.Vector3(0,1,0)}},color:0xffffff,fill:0x909090,ground:0x404040})
  const beam={position:new T.Vector3(1,2,3),direction:new T.Vector3(0,1,0),length:5,spread:.5,power:1}
  const low=make(0),high=make(2),spot=make(0,beam),other=make(0)
  const m=new T.MeshPhongMaterial(),n=new T.MeshPhongMaterial()
  const bind=(rig,material=m)=>{
    rig.bindMaterial(material)
    const shader={uniforms:{},vertexShader:'#include <worldpos_vertex>',fragmentShader:'#include <colorspace_fragment>'}
    material.onBeforeCompile(shader,null)
    return {key:material.customProgramCacheKey(),shader}
  }
  try{
    const first=bind(low),separate=bind(other,n)
    assert.equal(first.key,separate.key)
    assert.notEqual(first.shader.uniforms.solarDepth,separate.shader.uniforms.solarDepth)
    assert.equal(first.shader.uniforms.solarDepth.value,low.map.depthTexture)
    assert.equal(separate.shader.uniforms.solarDepth.value,other.map.depthTexture)
    const h=bind(high),b=bind(spot)
    assert.notEqual(h.key,first.key);assert.match(h.shader.fragmentShader,/#define SOFT_SUN/)
    assert.notEqual(b.key,first.key)
    assert.equal(b.shader.uniforms.beamOrigin.value,beam.position)
    assert.equal(first.shader.uniforms.solarDepth.value,spot.map.depthTexture)
    const returned=bind(low)
    assert.equal(returned.key,first.key)
    assert.equal(returned.shader.fragmentShader,first.shader.fragmentShader)
    assert.equal(returned.shader.uniforms.solarDepth,first.shader.uniforms.solarDepth)
    assert.equal(first.shader.uniforms.solarDepth.value,low.map.depthTexture)
    spot.dispose();high.dispose()
    assert.equal(returned.shader.uniforms.solarDepth.value,low.map.depthTexture)
    other.dispose()
    assert.equal(separate.shader.uniforms.solarDepth.value,undefined)
    assert.equal(first.shader.uniforms.solarDepth.value,low.map.depthTexture)
  }finally{low.dispose();high.dispose();spot.dispose();other.dispose();m.dispose();n.dispose()}
})

import {atmosphereDome} from '../engine/src/sky.js'
import {atmosphereVisibilityProfile,withAtmosphereVisibility} from '../engine/src/atmosphere-visibility.js'
test('streamed atmospheric veil uses the identical fog color and suppresses extra sky scattering at full opacity',()=>{
  for(const spatial of [false,true]){
    const scene=new T.Scene()
    scene.fog=new T.FogExp2(0x445566,.024)
    const sky=atmosphereDome(scene,{clouds:null,pole:0x112233,horizon:0x445566,glow:0xffffff,cloudDark:0x223344,cloudLight:0x667788,starDir:[0,1,0],
      ...(spatial?{spatialWeather:{version:1,layers:[{height:34,speed:1},{height:64,speed:.55}],edgeCells:2}}:{})})
    const material=scene.children[0].material
    assert.equal(sky.uniforms.transitionMist.value,0)
    // The angular source may first attenuate visible sky radiance. The final
    // outer veil still replaces the entire result, including angular fog.
    assert.match(material.fragmentShader,/vec3 d=normalize\(ray\),visible=heavens\(d,cameraPosition\);[\s\S]*?if\(fogSkyEnabled>\.5\)visible=mix\(visible,fogSkySample\(\),infiniteFogFactor\(cameraPosition,d\)\);[\s\S]*?gl_FragColor=vec4\(mix\(visible,transitionTint,transitionMist\),1\.\);/)
    assert.equal(material.defines?.SPATIAL_SKY,spatial?1:undefined)
    const rig=daylight(scene,{quality:0,sky:sky.uniforms,color:0xffffff,fill:0x888888,ground:0x333333})
    try{
      rig.bindMaterial(material)
      const shader={uniforms:{...sky.uniforms},vertexShader:material.vertexShader,fragmentShader:material.fragmentShader}
      material.onBeforeCompile(shader,null)
      assert.match(shader.fragmentShader,/\(1\.-transitionMist\)\*airlight\(solarRange\)/)
      assert.equal(shader.uniforms.transitionTint,sky.uniforms.transitionTint)
      assert.equal(shader.uniforms.transitionMist,sky.uniforms.transitionMist)
      const profile=atmosphereVisibilityProfile({distance:12,color:0x123456,horizon:1})
      const originalTint=sky.uniforms.transitionTint.value.clone(),originalFog=scene.fog.color.clone(),originalDensity=scene.fog.density
      withAtmosphereVisibility(scene,profile,1,state=>{
        assert.equal(state.horizon,1)
        assert.equal(shader.uniforms.transitionMist.value,1)
        assert.equal(1-shader.uniforms.transitionMist.value,0,'no extra sky scattering through opaque veil')
        assert.deepEqual(shader.uniforms.transitionTint.value.toArray(),scene.fog.color.toArray())
        assert.equal(scene.fog.color.getHex(),profile.color)
      })
      assert.equal(shader.uniforms.transitionMist.value,0,'veil restored after render scope')
      assert.deepEqual(shader.uniforms.transitionTint.value.toArray(),originalTint.toArray())
      assert.deepEqual(scene.fog.color.toArray(),originalFog.toArray())
      assert.equal(scene.fog.density,originalDensity)
    }finally{rig.dispose();sky.dispose()}
  }
})

test('returning from a native-only cached material program restores daylight sampler wrappers before draw, without new shader key',()=>{
  const make=()=>daylight(new T.Scene(),{quality:1,sky:{starDir:{value:new T.Vector3(0,1,0)}},color:0xffffff,fill:0x909090,ground:0x404040})
  const source=make(),destination=make(),mat=new T.MeshPhongMaterial()
  let callbacks=0
  mat.onBeforeRender=()=>{callbacks++}
  const original=mat.onBeforeRender
  const props={uniforms:{map:{value:null}},uniformsList:[]},renderer={properties:{get:()=>props}}
  const shader={uniforms:{},vertexShader:'#include <worldpos_vertex>',fragmentShader:'#include <colorspace_fragment>'}
  try{
    source.bindMaterial(mat);mat.onBeforeCompile(shader,null)
    const key=mat.customProgramCacheKey(),version=mat.version
    // Three's native program cache is keyed by GLSL but material properties
    // retain the most recently compiled uniform table across program variants.
    mat.onBeforeRender(renderer)
    assert.equal(props.uniforms.solarDepth,shader.uniforms.solarDepth)
    assert.equal(props.uniforms.solarDepth.value,source.map.depthTexture)
    assert.equal(props.uniformsList,null)
    const cachedList=[];props.uniformsList=cachedList
    mat.onBeforeRender(renderer);assert.equal(props.uniformsList,cachedList)
    assert.equal(mat.version,version);assert.equal(mat.customProgramCacheKey(),key)
    destination.bindMaterial(mat)
    props.uniforms={map:{value:null}};props.uniformsList=[]
    mat.onBeforeRender(renderer)
    assert.equal(props.uniforms.solarDepth,shader.uniforms.solarDepth)
    assert.equal(props.uniforms.solarDepth.value,destination.map.depthTexture)
    assert.equal(props.uniformsList,null);assert.equal(mat.customProgramCacheKey(),key)
    source.dispose();assert.equal(props.uniforms.solarDepth.value,destination.map.depthTexture)
    destination.dispose();assert.equal(mat.onBeforeRender,original);assert.equal(callbacks,3)
  }finally{source.dispose();destination.dispose();mat.dispose()}
})
