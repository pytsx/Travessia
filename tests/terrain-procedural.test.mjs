import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import * as T from '@travessia/engine/three'
import {proceduralTerrainRecipe,proceduralTerrainMaterial} from '@travessia/engine/procedural-terrain'
import {surfacePool,surfaceBytes,surfaceRecipe} from '@travessia/engine/pbr-surfaces'
import {ownSceneLease,dispose} from '@travessia/engine/graphics'
import {blank,validate,makeWorld,studioSpec} from '../studio/world.js'
import {environmentDefaults,createOutdoorEnvironment,studioClimate} from '../studio/environment.js'
const signature=maps=>{const h=createHash('sha256');for(const t of maps)h.update(t.image.data);return h.digest('hex')}

test('mineral terrain recipes are validated, seeded, periodic maps with shared immutable PBR leases',()=>{
  for(const spec of [null,[],{version:2},{seed:-1},{unknown:1},{frequencies:[1,2,9]},
    {layers:{other:{}}},{layers:{soil:{preset:'wood'}}},{layers:{rock:{detail:{gravel:2}}}},
    {layers:{trail:{scale:3}}},{layers:{trail:{opacity:.5}}}])assert.throws(()=>proceduralTerrainRecipe(spec),RangeError)
  assert.throws(()=>surfaceRecipe({version:1,preset:'metal',detail:{version:1,gravel:.2}}),RangeError)
  const r=proceduralTerrainRecipe({seed:234890}),pool=surfacePool({budgetBytes:3*surfaceBytes(0)})
  assert.deepEqual(proceduralTerrainRecipe(JSON.parse(JSON.stringify(r))),r)
  const a=proceduralTerrainMaterial({recipe:r,quality:0,pool}),b=proceduralTerrainMaterial({recipe:r,quality:0,pool})
  assert.equal(a.maps.length,9);assert.equal(new Set(a.maps).size,9)
  assert.equal(pool.stats.bytes,3*surfaceBytes(0));assert.equal(pool.stats.materials,3)
  assert.ok(a.material.isMeshStandardMaterial&&a.material.vertexColors)
  for(let i=0;i<a.maps.length;i++){
    const t=a.maps[i]
    assert.equal(t,b.maps[i]);assert.ok(t.isDataTexture&&t.generateMipmaps)
    assert.ok(t.image.data instanceof Uint8Array)
    assert.equal(t.colorSpace,i%3===0?T.SRGBColorSpace:T.NoColorSpace)
    assert.equal(t.wrapS,T.RepeatWrapping);assert.equal(t.wrapT,T.RepeatWrapping)
    // No discontinuous seam beyond ordinary adjacent texel differences.
    const {data,width:n}=t.image
    let seam=0,inside=0
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      let i=(y*n+x)*4
      for(const [xx,yy] of [[(x+1)%n,y],[x,(y+1)%n]])for(let c=0;c<3;c++){
        const d=Math.abs(data[i+c]-data[(yy*n+xx)*4+c]);if(xx<x||yy<y)seam+=d;else inside+=d
      }
    }
    assert.ok(seam*(n-1)<inside*6+1)
  }
  const hash=signature(a.maps);a.setWetness(.8);assert.equal(a.wetness,.8);assert.equal(b.wetness,0);assert.equal(signature(a.maps),hash)
  const shaders={uniforms:{},fragmentShader:'#include <map_fragment>\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <normal_fragment_maps>'}
  a.material.onBeforeCompile(shaders);assert.equal(shaders.uniforms.terrainWetness.value,.8)
  assert.match(shaders.fragmentShader,/dryRoughness/);assert.match(shaders.fragmentShader,/terrainBlend/);assert.match(shaders.fragmentShader,/terrainTrailNormal/)
  const released=[];for(const t of a.maps)t.addEventListener('dispose',()=>released.push(t))
  a.release();a.release();assert.equal(released.length,0);assert.equal(pool.stats.bytes,3*surfaceBytes(0))
  b.release();assert.equal(released.length,9);assert.equal(new Set(released).size,9);assert.equal(pool.stats.bytes,0)
  const fresh=proceduralTerrainMaterial({recipe:r,quality:0,pool});assert.equal(signature(fresh.maps),hash);fresh.release()
  const different=proceduralTerrainMaterial({recipe:{seed:234891},quality:0,pool});assert.notEqual(signature(different.maps),hash);different.release();pool.dispose()
})

test('same gravel footprint changes color, normals and roughness; no metal or image dependencies',()=>{
  const r=proceduralTerrainRecipe({seed:42}),pool=surfacePool()
  const layer=r.layers.trail
  const a=pool.acquire({...layer,detail:{...layer.detail,gravel:0}},1).material,b=pool.acquire(layer,1).material
  const arrays=m=>[m.map.image.data,m.normalMap.image.data,m.roughnessMap.image.data]
  const base=arrays(a),gravel=arrays(b)
  const count=base[0].length/4
  let color=0,normal=0,rough=0,all=0
  for(let k=0;k<base[0].length;k+=4){
    const c=Math.abs(base[0][k]-gravel[0][k])+Math.abs(base[0][k+1]-gravel[0][k+1])+Math.abs(base[0][k+2]-gravel[0][k+2])>4
    const n=Math.abs(base[1][k]-gravel[1][k])+Math.abs(base[1][k+1]-gravel[1][k+1])>4
    const q=Math.abs(base[2][k+1]-gravel[2][k+1])>4
    color+=Number(c);normal+=Number(n);rough+=Number(q);all+=Number(c&&n&&q);assert.equal(gravel[2][k+2],0)
  }
  console.log({pixels:count,color,normal,rough,all})
  assert.ok(color>count*.08&&normal>count*.08&&rough>count*.08&&all>count*.03)
  pool.dispose()
})

test('scene-private ownership and Studio authored selection preserve height/physics, reset wetness and dispose maps',()=>{
  const scene=new T.Scene(),surface=proceduralTerrainMaterial({recipe:{seed:7},quality:0})
  const disposed=[];for(const t of [surface.material,...surface.maps])t.addEventListener('dispose',()=>disposed.push(t))
  ownSceneLease(scene,[surface.material,...surface.maps],surface.release)
  scene.add(new T.Mesh(new T.PlaneGeometry(),surface.material))
  dispose(scene);assert.equal(disposed.length,10);assert.equal(new Set(disposed).size,10)
  const legacy=blank(),doc={...legacy,environment:{...environmentDefaults,mode:'outdoor',surface:'procedural',weather:'rain',ground:0xffffff}}
  assert.deepEqual(validate(JSON.parse(JSON.stringify(doc))),doc)
  assert.deepEqual(makeWorld(doc).field.heights,makeWorld(legacy).field.heights)
  const copy=new T.Scene(),start=performance.now(),out=createOutdoorEnvironment(copy,studioSpec,doc)
  console.log({studioBuildMs:performance.now()-start,bytes:out.procedural.bytes})
  assert.ok(out.material.isMeshStandardMaterial)
  assert.equal(out.procedural.maps,9)
  const wet=studioClimate(doc,studioSpec).state;out.update(0,wet);assert.equal(out.procedural.wetness,wet.rain)
  const dry={...wet,rain:0};out.update(1,dry);assert.equal(out.procedural.wetness,0)
  out.dispose();assert.equal(copy.children.length,0)
})

test('private mineral layers pair linear normal and roughness texels without touching a borrowed pool',()=>{
  const options={recipe:{seed:81},quality:0,depositMaterial:'river-sand'}
  const pool=surfacePool(),shared=proceduralTerrainMaterial({...options,pool}),packed=proceduralTerrainMaterial(options)
  const compile=surface=>{
    const shader={...T.ShaderLib.standard,uniforms:{}}
    surface.material.onBeforeCompile(shader)
    return shader.fragmentShader
  }
  try{
    assert.notEqual(packed.material.customProgramCacheKey(),shared.material.customProgramCacheKey())
    assert.equal(packed.maps.length,12)
    for(let i=0;i<packed.maps.length;i+=3){
      const [color,normal,orm]=packed.maps.slice(i,i+3)
      assert.deepEqual(color.image.data,shared.maps[i].image.data)
      assert.deepEqual(orm.image.data,shared.maps[i+2].image.data)
      for(const k of ['colorSpace','wrapS','wrapT','minFilter','magFilter','anisotropy','generateMipmaps','flipY'])
        assert.equal(normal[k],orm[k])
      const data=normal.image.data, original=shared.maps[i+1].image.data
      for(let j=0;j<data.length;j++){
        if(j%4===3){
          assert.equal(original[j],255)
          assert.equal(data[j],orm.image.data[j-2])
        }else assert.equal(data[j],original[j])
      }
    }
    const combined=compile(packed), separate=compile(shared)
    assert.match(combined,/soilN\.a\*terrainBlend\.x/)
    assert.match(combined,/depositSample\.a,terrainDepositBlend/)
    assert.doesNotMatch(combined,/texture(?:2D|Grad)\((?:roughnessMap|terrain\w+Roughness),/)
    assert.equal((separate.match(/texture(?:2D|Grad)\((?:roughnessMap|terrain\w+Roughness),/g)??[]).length,4)
    for(const code of [combined,separate]){
      assert.match(code,/normalize\(\(soilN\.xyz/)
      assert.equal((code.match(/textureGrad\(terrainDepositNormal,/g)??[]).length,1)
    }
  }finally{packed.release();shared.release();pool.dispose()}
})
