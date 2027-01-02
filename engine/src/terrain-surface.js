import * as T from 'three'
import {terrainDetailTexture} from './terrain-detail.js'
import {geologySurfaceMetadata,copyGeologySurfaceWeights,sameGeologySurfaceIdentity,geologyCoverMetadata,copyGeologyCoverWeights} from './geology-surface.js'

// Same authoritative square height field and budgeted mesh construction used
// by the game. The application supplies the vertex mask (blend, shade,
// contact tint), authored textures and obstacles, never terrain geometry.
export function* terrainSurfaceSteps({field,extent,resolution=field?.resolution,uvScale=5,maskAt,obstacles=[]}){
  if(!(extent>0&&Number.isFinite(extent)&&Number.isInteger(resolution)&&resolution>0&&resolution<=2048&&
    field?.heights?.length===(resolution+1)**2&&Number.isFinite(uvScale)&&uvScale>0&&typeof maskAt==='function'))throw new TypeError('Invalid terrain surface')
  const geology=field.geologySurface===undefined?null:{metadata:geologySurfaceMetadata(field.geologySurface,resolution,field.heights),weights:copyGeologySurfaceWeights(field.geologySurface,resolution,field.heights)}
  const cover=field.geologyCover===undefined?null:{metadata:geologyCoverMetadata(field.geologyCover,resolution,field.heights,field),weights:copyGeologyCoverWeights(field.geologyCover,resolution,field.heights,field)}
  if(geology&&cover)throw TypeError('Conflicting native geology receivers')
  const geo = new T.PlaneGeometry(extent * 2, extent * 2, resolution, resolution)
  geo.rotateX(-Math.PI / 2)
  const { position: p, uv } = geo.attributes
  const mask = new Float32Array(p.count * 3),deposit=field.terrainDeposit?new Uint8Array(p.count):null
  yield
  for (let k = 0; k < p.count; k++){if(k>0&&k%4096===0)yield;p.setY(k,field.heights[k])}
  yield
  geo.computeVertexNormals()
  yield
  const normal = geo.attributes.normal,sample=[0,1,1]
  for (let k = 0; k < p.count; k++) {
    if(k>0&&k%2048===0)yield
    const x = p.getX(k),
      z = p.getZ(k)
    uv.setXY(k, x / uvScale, z / uvScale)
    maskAt(x,z,normal.getY(k),sample,k)
    const substrate=field.materialBlendAtVertex?.(k)??-1
    mask[3*k]=substrate>=0?substrate:sample[0]
    mask[3*k+1]=sample[1]
    mask[3*k+2]=sample[2]
    if(deposit)deposit[k]=field.terrainDeposit.byteAtVertex(k)
  }
  // Stamp contact shadows locally, independent of the number of grid vertices.
  let stamped=0
  for (const o of obstacles) {
    if(++stamped%24===0)yield
    const scale = resolution / (2 * extent),
      u = (o.x + extent) * scale,
      v = (o.z + extent) * scale
    for (let j = Math.max(0,Math.floor(v)-6); j <= Math.min(resolution,v+6); j++)
      for (let k = Math.max(0,Math.floor(u)-6); k <= Math.min(resolution,u+6); k++) {
        const d = ((j - v) ** 2 + (k - u) ** 2) / (scale * scale)
        mask[3 * (j * (resolution + 1) + k) + 2] *= 1 - 0.74 * Math.exp(-d / (o.r * o.r * 3 + 0.55))
      }
  }
  yield
  geo.setAttribute('color', new T.BufferAttribute(mask, 3))
  if(deposit)geo.setAttribute('terrainDepositWeight',new T.BufferAttribute(deposit,1,true))
  if(geology){geo.setAttribute('geologyWeights',new T.BufferAttribute(geology.weights,3));geo.userData.geologySurface=geology.metadata}
  if(cover){
    try{if(geologyCoverMetadata(field.geologyCover,resolution,field.heights,field)!==cover.metadata)throw Error('Stale native geology cover')}
    catch(error){geo.dispose();throw error}
    geo.setAttribute('geologyCoverWeight',new T.BufferAttribute(cover.weights,1,true));geo.userData.geologyCover=cover.metadata
  }
  return geo
}

// Recompute only the canonical triangle stars affected by a height edit.
// The live mesh may have compacted draw indices. Preserve the constructor's
// row-major triangle order and Float32 accumulation/normalization exactly.
export function stageTerrainSurfaceEdit({mesh,field,extent,resolution=field?.resolution,uvScale=5,maskAt,obstacles=[],sector,horizon}){
  const geometry=mesh?.geometry,position=geometry?.attributes?.position,normal=geometry?.attributes?.normal,color=geometry?.attributes?.color,n=resolution,stride=n+1
  if(!position||position.count!==stride**2||field?.heights?.length!==position.count||!normal||!color||
      !(extent>0&&Number.isFinite(uvScale)&&uvScale>0)||typeof maskAt!=='function'||typeof sector?.refreshPositions!=='function'||typeof horizon?.refreshHeights!=='function')throw TypeError('Terrain edit requires live grid and bounds owners')
  if(geometry.userData.geologyCover!==undefined||geometry.attributes.geologyCoverWeight!==undefined||field.geologyCover!==undefined)throw Error('Read-only geological cover terrain')
  const priorGeology=geometry.userData.geologySurface,geologyAttribute=geometry.attributes.geologyWeights
  const inputGeology=field.geologySurface===undefined?undefined:geologySurfaceMetadata(field.geologySurface,n,field.heights)
  if(Boolean(priorGeology)!==Boolean(inputGeology)||Boolean(priorGeology)!==Boolean(geologyAttribute)||
      (priorGeology&&(!sameGeologySurfaceIdentity(priorGeology,inputGeology)||geologyAttribute.itemSize!==3||geologyAttribute.count!==position.count||
       inputGeology.revision<priorGeology.revision||inputGeology.revision>priorGeology.revision+1)))throw new Error('Incompatible geology edit')
  const vertices=[],dirty=new Set(),vertexChanges=[]
  for(let k=0;k<position.count;k++){
    const y=field.heights[k],old=position.getY(k)
    if(!Number.isFinite(y))throw Error('Invalid heightfield edit')
    if(y===old)continue
    vertices.push(k);vertexChanges.push([3*k+1,old,y])
    const x=k%stride,z=Math.floor(k/stride)
    for(let j=Math.max(0,z-1);j<=Math.min(n,z+1);j++)for(let i=Math.max(0,x-1);i<=Math.min(n,x+1);i++)dirty.add(j*stride+i)
  }
  const ordered=[...dirty].sort((a,b)=>a-b),normals=[],masks=new Map(),sample=[0,1,1]
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),cb=new T.Vector3(),ab=new T.Vector3(),sum=new T.Vector3()
  const read=(v,k)=>v.set(position.getX(k),field.heights[k],position.getZ(k))
  for(const k of ordered){
    const x=k%stride,z=Math.floor(k/stride)
    sum.set(0,0,0)
    function triangle(i1,i2,i3){
      if(i1!==k&&i2!==k&&i3!==k)return
      read(a,i1);read(b,i2);read(c,i3);cb.subVectors(c,b).cross(ab.subVectors(a,b))
      sum.set(Math.fround(sum.x+cb.x),Math.fround(sum.y+cb.y),Math.fround(sum.z+cb.z))
    }
    for(let j=Math.max(0,z-1);j<=Math.min(n-1,z);j++)for(let i=Math.max(0,x-1);i<=Math.min(n-1,x);i++){
      const p=j*stride+i,q=p+stride,r=q+1,t=p+1
      triangle(p,q,t);triangle(q,r,t)
    }
    sum.normalize()
    for(const [i,v] of [sum.x,sum.y,sum.z].entries())if(Math.fround(v)!==normal.array[3*k+i])normals.push([3*k+i,normal.array[3*k+i],Math.fround(v)])
    maskAt(position.getX(k),position.getZ(k),Math.fround(sum.y),sample,k)
    const substrate=field.materialBlendAtVertex?.(k)??-1
    masks.set(k,new Float32Array([substrate>=0?substrate:sample[0],sample[1],sample[2]]))
  }
  // Preserve obstacle stamping's original rounding/order for affected masks.
  // Scan sparse footprints, not every grid vertex per obstacle.
  const scale=n/(2*extent)
  for(const o of obstacles){
    const u=(o.x+extent)*scale,v=(o.z+extent)*scale
    for(let j=Math.floor(v)-6;j<=v+6;j++)for(let i=Math.floor(u)-6;i<=u+6;i++){
      const mask=masks.get(j*stride+i)
      if(mask){const d=((j-v)**2+(i-u)**2)/(scale*scale);mask[2]*=1-.74*Math.exp(-d/(o.r*o.r*3+.55))}
    }
  }
  const colors=[]
  for(const [k,mask] of masks)for(let i=0;i<3;i++)if(mask[i]!==color.array[3*k+i])colors.push([3*k+i,color.array[3*k+i],mask[i]])
  const changes=[{attribute:position,changed:vertexChanges},{attribute:normal,changed:normals},{attribute:color,changed:colors}].filter(c=>c.changed.length)
  if(priorGeology){
    const next=copyGeologySurfaceWeights(field.geologySurface,n,field.heights),rows=[]
    for(let i=0;i<next.length;i++)if(next[i]!==geologyAttribute.array[i])rows.push([i,geologyAttribute.array[i],next[i]])
    if((vertices.length||rows.length)&&inputGeology.revision!==priorGeology.revision+1)throw new Error('Geology revision required')
    if(rows.length)changes.push({attribute:geologyAttribute,changed:rows})
  }
  // Geometry-level frustum bounds must remain conservative. The previous
  // box/sphere already contain every unchanged vertex; extend only for new
  // points rather than scanning 37k vertices again in the commit.
  if(!geometry.boundingBox)geometry.computeBoundingBox()
  if(!geometry.boundingSphere)geometry.computeBoundingSphere()
  const oldBox=geometry.boundingBox.clone(),oldSphere=geometry.boundingSphere.clone(),nextBox=oldBox.clone(),nextSphere=oldSphere.clone(),point=new T.Vector3()
  for(const k of vertices){point.set(position.getX(k),field.heights[k],position.getZ(k));nextBox.expandByPoint(point);nextSphere.expandByPoint(point)}
  let applied=false
  function write(index){
    for(const {attribute,changed} of changes){
      // A single range per contiguous run; keep any previously queued
      // updates rather than erasing another accepted edit before rendering.
      let first=-1,last=-2
      for(const row of changed){const i=row[0];attribute.array[i]=row[index];if(i!==last+1){if(first>=0)attribute.addUpdateRange(first,last-first+1);first=i}last=i}
      if(first>=0)attribute.addUpdateRange(first,last-first+1)
      attribute.needsUpdate=true
    }
    if(priorGeology)geometry.userData.geologySurface=index===2?inputGeology:priorGeology
    geometry.boundingBox.copy(index===2?nextBox:oldBox);geometry.boundingSphere.copy(index===2?nextSphere:oldSphere);sector.refreshPositions(vertices);horizon.refreshHeights(vertices)
  }
  return {get changedVertices(){return vertices.length},commit(){if(applied||mesh.geometry!==geometry||(priorGeology&&geometry.userData.geologySurface!==priorGeology))throw Error('Stale terrain surface stage');applied=true;write(2)},rollback(){if(applied){if(priorGeology&&geometry.userData.geologySurface!==inputGeology)throw Error('Stale geology rollback');write(1);applied=false}}}
}

// Texture identities and biome mask policy belong to the caller; this is the
// reusable physical terrain material (existing fragment sampling, no extra pass).
export function terrainBlendMaterial({tile,rock,trail,bumpScale=.19,color=0xffffff,shininess=10,specular=0x191914,detail=null}){
  if(!tile?.isTexture||!rock?.isTexture||!trail?.isTexture||!Number.isFinite(bumpScale)||bumpScale<0||
    !Number.isFinite(shininess)||shininess<0)throw new TypeError('Invalid terrain texture material')
  if(detail!==null&&(!detail||Object.keys(detail).some(k=>!['normal','roughness'].includes(k))||typeof detail.normal!=='boolean'||typeof detail.roughness!=='boolean'))throw TypeError('Invalid terrain detail profile')
  const enhanced=detail&&(detail.normal||detail.roughness),maps=enhanced?[tile,rock,trail].map(terrainDetailTexture):null
  const wet={value:0}
  const material = new T.MeshPhongMaterial({
    map: tile,
    bumpScale,
    ...(detail?.normal?{normalMap:maps[0],normalScale:new T.Vector2(bumpScale*4,bumpScale*4)}:{bumpMap:tile}),
    vertexColors: true,
    color,
    shininess,
    specular,
  })
  if(detail?.roughness)material.userData.terrainWet=wet
  material.onBeforeCompile = (shader) => {
    shader.uniforms.rockTex = { value: rock }
    shader.uniforms.trailTex = { value: trail }
    // Reuse the sampled height across a 2×2 fragment quad. The tile and
    // bump map have identical coordinates, so no additional taps are needed.
    if(!detail?.normal)shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      T.ShaderChunk.normal_fragment_maps.replace(
        'dHdxy_fwd()',
        'bumpScale*vec2(dFdx(sampledDiffuseColor.r), dFdy(sampledDiffuseColor.r))',
      ),
    )
    shader.fragmentShader =
      'uniform sampler2D rockTex,trailTex;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
 // Use the footprint of the pixel for the low-frequency colour layers.
 // Keep the anisotropic tile at full detail for the actual surface normals.
 vec2 dx=dFdx(vMapUv),dy=dFdy(vMapUv);
 float footprint=.5*log2(max(1e-12,max(dot(dx,dx),dot(dy,dy))));
 float grainLevel=footprint+log2(float(textureSize(rockTex,0).x)*.67);
 vec3 grain=textureLod(rockTex,vMapUv.yx*.67,grainLevel).rgb;
 float edge=smoothstep(.18,.87,vColor.r+grain.g*.44-.09);
 vec3 grit=vec3(0.),large=vec3(0.);
 if(edge>0.&&vColor.r<1.)grit=textureLod(trailTex,vMapUv*1.26,footprint+log2(float(textureSize(trailTex,0).x)*1.26)).rgb;
 if(edge<1.)large=textureLod(map,vMapUv.yx*.293,footprint+log2(float(textureSize(map,0).x)*.293)).rgb;
 diffuseColor.rgb=mix(diffuseColor.rgb*(.75+large*1.2),mix(grit*1.58,grain*vec3(1.08,.96,.86),smoothstep(.74,1.,vColor.r))*diffuse,edge);
 diffuseColor.rgb*=vColor.b*mix(vec3(.33,.46,.45),vec3(1.),vColor.g);
 `,
      )
    if(enhanced){
      shader.uniforms.terrainTileDetail={value:maps[0]};shader.uniforms.terrainRockDetail={value:maps[1]};shader.uniforms.terrainTrailDetail={value:maps[2]};shader.uniforms.terrainWet=wet
      shader.fragmentShader=`uniform sampler2D terrainTileDetail,terrainRockDetail,terrainTrailDetail;
      uniform float terrainWet;
      vec2 mirrorDirection(vec2 uv){return 1.-2.*mod(floor(uv),2.);}
      `+shader.fragmentShader
      // Same UVs and masks as the existing diffuse layers; the transformed
      // rock UV axes and mirrored repeat need corresponding tangent signs.
      shader.fragmentShader=shader.fragmentShader.replace('diffuseColor.rgb*=vColor.b*mix(vec3(.33,.46,.45),vec3(1.),vColor.g);',`diffuseColor.rgb*=vColor.b*mix(vec3(.33,.46,.45),vec3(1.),vColor.g);
        vec2 baseUV=vMapUv,rockUV=vMapUv.yx*.67,trailUV=vMapUv*1.26;
        float rockBlend=smoothstep(.74,1.,vColor.r);
        vec3 baseDetail=vec3(.5,.5,.8),rockDetail=baseDetail,trailDetail=baseDetail;
        // Only sample participating layers. Explicit gradients preserve mip
        // selection when neighbouring pixels choose different material masks.
        if(edge<1.)baseDetail=textureGrad(terrainTileDetail,baseUV,dx,dy).rgb;
        if(edge>0.&&rockBlend>0.)rockDetail=textureGrad(terrainRockDetail,rockUV,dx.yx*.67,dy.yx*.67).rgb;
        if(edge>0.&&rockBlend<1.)trailDetail=textureGrad(terrainTrailDetail,trailUV,dx*1.26,dy*1.26).rgb;
        vec2 terrainNormal=mix((baseDetail.rg*2.-1.)*mirrorDirection(baseUV),mix((trailDetail.rg*2.-1.)*mirrorDirection(trailUV),((rockDetail.rg*2.-1.)*mirrorDirection(rockUV)).yx,rockBlend),edge);
        float terrainRoughness=mix(baseDetail.b,mix(trailDetail.b,rockDetail.b,rockBlend),edge);
      `)
      if(detail.normal)shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',T.ShaderChunk.normal_fragment_maps.replace('vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;', 'vec3 mapN=vec3(terrainNormal,sqrt(max(.002,1.-dot(terrainNormal,terrainNormal))));'))
      if(detail.roughness)shader.fragmentShader=shader.fragmentShader.replace('#include <lights_phong_fragment>',T.ShaderChunk.lights_phong_fragment.replace('material.specularShininess = shininess;',`float r=mix(terrainRoughness,max(.38,terrainRoughness*.68),terrainWet);
        material.specularShininess=clamp(2./pow(r,4.)-2.,3.,64.);`))
    }
  }
  // Different material feature sets must never reuse a legacy cached program.
  if(enhanced)material.customProgramCacheKey=()=>`terrain-detail-v1-${+detail.normal}-${+detail.roughness}`
  return material
}
