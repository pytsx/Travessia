import * as T from '@travessia/engine/three'
import {materialAffinity,terrainRelationsShader} from '@travessia/engine/material-relations'
import {materialCatalogue} from '@travessia/engine/material-catalogue'
import {spatialMossAtlas,spatialMossShader,spatialMossNormalHook,uncoatSpatialMossRecipe} from '@travessia/engine/spatial-material'

// Retain the original physical IDs and substrate morphology. A climate
// field now owns formation at the actual world coordinate. The recipe's
// coat describes a species of layer, not a sample at world origin.
export function groundRecipe(land,id){
  const base=materialCatalogue[id].recipe
  const soil=id==='dry-loam',sand=id==='river-sand'
  const morphology={version:2,substrate:sand||soil?'soil':'stone',
    widthMm:sand?18:soil?45:211,depthMm:sand?10:soil?19:28,coarse:sand?.09:.57,
    compaction:sand?.52:soil?.36:.08,porosity:sand?.49:.71}
  if(land.climatology&&!sand)morphology.coat={kind:'moss',coverage:soil?.75:.62,thicknessMm:9}
  return {...base,seed:(base.seed^land.seed)>>>0,scale:1/.42,relief:sand?.65:.84,normal:1,
    detail:{...base.detail,direction:0,meters:1},morphology}
}
export async function structuredGround(pool,land,{projection=null,signalSize=512,relations=false}={}){
  if(!!land.climatology!==!!projection)throw RangeError('Structured ground requires its existing climatology projection')
  const leases=[],materials=[];let atlas=null,closed=false
  function release(){
    if(closed)return;closed=true
    for(const m of materials)m.dispose()
    for(const l of leases)l.release()
    atlas?.dispose()
  }
  try{
    const recipes=land.materials.map(id=>groundRecipe(land,id))
    // Single worker ticket. Keep one dry PBR set per physical material,
    // regardless of the number of regions or weather changes.
    for(const recipe of recipes)leases.push(await pool.acquireAsync(projection&&recipe.morphology.coat?.kind==='moss'?uncoatSpatialMossRecipe(recipe):recipe,2))
    if(projection)atlas=await spatialMossAtlas(recipes.slice(1),signalSize)
    const maps=leases.map(l=>l.material)
    const responsive=atlas&&relations
    const profiles=atlas?.layers.map(({coverage,thicknessM})=>new T.Vector2(coverage,thicknessM))
    for(const source of maps){
      const m=source.clone();materials.push(m)
      m.vertexColors=true
      m.roughnessMap=null;m.aoMap=null
      m.customProgramCacheKey=()=> 'weighted-ground-v2'+(atlas?'-spatial-coat-v1':'')+(responsive?'-relations-v1':'')
      m.onBeforeCompile=shader=>{
        for(const [i,key] of ['sand','loam','rock'].entries()){
          shader.uniforms[key]={value:maps[i].map}
          shader.uniforms[key+'N']={value:maps[i].normalMap}
        }
        if(responsive)shader.uniforms.relationProfiles={value:leases.map(l=>materialAffinity(l.recipe))}
        if(atlas)Object.assign(shader.uniforms,{
          spatialMossSignals:{value:atlas.texture},
          groundClimate:{value:projection.texture},
          groundClimateTransform:projection.transform,
          loamCoatProfile:{value:profiles[0]},rockCoatProfile:{value:profiles[1]}
        })
        shader.vertexShader='attribute vec3 weights; varying vec3 vWeights;\n'+(atlas?'varying vec2 vGroundClimateXZ;\n':'')+shader.vertexShader
          .replace('#include <begin_vertex>','#include <begin_vertex>\nvWeights=weights;'+(atlas?'vGroundClimateXZ=position.xz;':''))
        shader.fragmentShader='uniform sampler2D sand,loam,rock,sandN,loamN,rockN; varying vec3 vWeights;\n'+
          (atlas?spatialMossShader+(responsive?terrainRelationsShader:'')+'uniform sampler2D groundClimate; uniform vec4 groundClimateTransform; uniform vec2 loamCoatProfile,rockCoatProfile; varying vec2 vGroundClimateXZ;\n':'')+shader.fragmentShader
          .replace('#include <map_fragment>',`
            vec3 w=smoothstep(vec3(.04),vec3(.98),vWeights);
            w/=max(.01,w.x+w.y+w.z);
            vec2 tc=vMapUv+.085*vec2(sin(vMapUv.y*1.43+vMapUv.x*.52),sin(vMapUv.x*1.19-vMapUv.y*.72));
            vec4 a=texture2D(sand,tc),b=texture2D(loam,tc),c=texture2D(rock,tc);
            ${atlas?`
            vec4 nA=texture2D(sandN,tc),nB=texture2D(loamN,tc),nC=texture2D(rockN,tc);
            vec4 packedN=nA*w.x+nB*w.y+nC*w.z;
            vec2 cuv=vGroundClimateXZ*groundClimateTransform.xy+groundClimateTransform.zw;
            vec2 site=all(greaterThanEqual(cuv,vec2(0.)))&&all(lessThanEqual(cuv,vec2(1.)))?texture2D(groundClimate,cuv).rg:vec2(0.,.12);
            float hB,hC;
            float rB=nB.a,rC=nC.a;
            ${responsive?`
            float groundDryRoughness=packedN.a;
            surfaceWater(relationProfiles[0],vec2(site.g,0.),surfaceCavity(a.a,.5),0.,a.rgb,nA.a);
            terrainLayer(1,tc,0.,w.y,site,loamCoatProfile,b.a,0.,b.rgb,rB,hB);
            terrainLayer(2,tc,1.,w.z,site,rockCoatProfile,c.a,0.,c.rgb,rC,hC);
            float spatialCoatHeight=(hB*w.y+hC*w.z)*resolvedRelief(vViewPosition,max(loamCoatProfile.y,rockCoatProfile.y));
            `:`
            spatialMoss(texture(spatialMossSignals,vec3(tc,0.)),site.r,loamCoatProfile,b.rgb,rB,hB);
            spatialMoss(texture(spatialMossSignals,vec3(tc,1.)),site.r,rockCoatProfile,c.rgb,rC,hC);
            float spatialCoatHeight=hB*w.y+hC*w.z;`}
            packedN.a=dot(vec3(nA.a,rB,rC),w);
            `:`vec4 packedN=texture2D(sandN,tc)*w.x+texture2D(loamN,tc)*w.y+texture2D(rockN,tc)*w.z;`}
            float soilAO=dot(vec3(a.a,b.a,c.a),w);
            vec3 turf=mix(vec3(1.),vColor.rgb,smoothstep(.55,.93,${responsive?'groundDryRoughness':'packedN.a'}));
            diffuseColor.rgb=b.rgb*w.y*turf+c.rgb*w.z*.92+a.rgb*w.x*vec3(1.65,1.33,.98);
            ${atlas&&!responsive?'diffuseColor.rgb*=1.-.28*site.g;packedN.a=mix(packedN.a,max(.58,packedN.a*.79),site.g);':''}
          `)
          .replace('#include <color_fragment>','')
          .replace('#include <roughnessmap_fragment>','float roughnessFactor=packedN.a;')
          .replace('#include <normal_fragment_maps>',T.ShaderChunk.normal_fragment_maps
            .replaceAll('texture2D( normalMap, vNormalMapUv ).xyz','packedN.xyz'))
          .replace('#include <aomap_fragment>','reflectedLight.indirectDiffuse*=soilAO;')
        if(atlas)shader.fragmentShader=shader.fragmentShader.replace('#include <clearcoat_normal_fragment_begin>',spatialMossNormalHook+'#include <clearcoat_normal_fragment_begin>')
      }
    }
    return Object.freeze({materials,release,atlas})
  }catch(error){release();throw error}
}
