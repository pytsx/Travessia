import * as T from '@travessia/engine/three'
import {materialCatalogue} from '@travessia/engine/material-catalogue'

// Retain the original physical IDs. Only the terrain's surface presentation
// changes. All page vertices carry the same metric xz chart and weights.
export function groundRecipe(land,id){
  const base=materialCatalogue[id].recipe,site=land.climatology?.sampleAt(0,0)
  const soil=id==='dry-loam',sand=id==='river-sand'
  const habitat=site?{humidity:site.humidity,precipitation:site.precipitation,exposure:site.exposure,shade:.58}:null
  const morphology={version:2,substrate:sand||soil?'soil':'stone',
    widthMm:sand?18:soil?45:211,depthMm:sand?10:soil?19:28,coarse:sand?.09:.57,
    compaction:sand?.52:soil?.36:.08,porosity:sand?.49:.71}
  if(habitat&&!sand)morphology.coat={kind:'moss',coverage:soil?.75:.62,thicknessMm:9,habitat}
  return {...base,seed:(base.seed^land.seed)>>>0,scale:1/.42,relief:sand?.65:.84,normal:1,
    detail:{...base.detail,direction:0,meters:1},morphology}
}
export async function structuredGround(pool,land){
  const leases=[]
  try{
    // Single worker ticket. Never let simultaneous cold requests fall
    // through to a blocking 512 bake. All leases share the scene pool.
    for(const id of land.materials)leases.push(await pool.acquireAsync(groundRecipe(land,id),2))
    const maps=leases.map(l=>l.material)
    return maps.map(source=>{
      const m=source.clone()
      m.vertexColors=true
      m.roughnessMap=null;m.aoMap=null
      m.customProgramCacheKey=()=> 'weighted-ground-v2'
      m.onBeforeCompile=shader=>{
        for(const [i,key] of ['sand','loam','rock'].entries()){
          shader.uniforms[key]={value:maps[i].map}
          shader.uniforms[key+'N']={value:maps[i].normalMap}
        }
        shader.vertexShader='attribute vec3 weights; varying vec3 vWeights;\n'+shader.vertexShader
          .replace('#include <begin_vertex>','#include <begin_vertex>\nvWeights=weights;')
        shader.fragmentShader='uniform sampler2D sand,loam,rock,sandN,loamN,rockN; varying vec3 vWeights;\n'+shader.fragmentShader
          .replace('#include <map_fragment>',`
            vec3 w=smoothstep(vec3(.04),vec3(.98),vWeights);
            w/=max(.01,w.x+w.y+w.z);
            vec2 tc=vMapUv+.085*vec2(sin(vMapUv.y*1.43+vMapUv.x*.52),sin(vMapUv.x*1.19-vMapUv.y*.72));
            vec4 a=texture2D(sand,tc),b=texture2D(loam,tc),c=texture2D(rock,tc);
            vec4 packedN=texture2D(sandN,tc)*w.x+texture2D(loamN,tc)*w.y+texture2D(rockN,tc)*w.z;
            float soilAO=dot(vec3(a.a,b.a,c.a),w);
            vec3 turf=mix(vec3(1.),vColor.rgb,smoothstep(.55,.93,packedN.a));
            diffuseColor.rgb=b.rgb*w.y*turf+c.rgb*w.z*.92+a.rgb*w.x*vec3(1.65,1.33,.98);
          `)
          .replace('#include <color_fragment>','')
          .replace('#include <roughnessmap_fragment>','float roughnessFactor=packedN.a;')
          .replace('#include <normal_fragment_maps>',T.ShaderChunk.normal_fragment_maps
            .replaceAll('texture2D( normalMap, vNormalMapUv ).xyz','packedN.xyz'))
          .replace('#include <aomap_fragment>','reflectedLight.indirectDiffuse*=soilAO;')
      }
      return m
    })
  }catch(error){for(const lease of leases)lease.release();throw error}
}
