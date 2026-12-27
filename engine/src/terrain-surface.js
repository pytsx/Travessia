import * as T from 'three'

// Same authoritative square height field and budgeted mesh construction used
// by the game. The application supplies the vertex mask (blend, shade,
// contact tint), authored textures and obstacles, never terrain geometry.
export function* terrainSurfaceSteps({field,extent,resolution=field?.resolution,uvScale=5,maskAt,obstacles=[]}){
  if(!(extent>0&&Number.isFinite(extent)&&Number.isInteger(resolution)&&resolution>0&&resolution<=2048&&
    field?.heights?.length===(resolution+1)**2&&Number.isFinite(uvScale)&&uvScale>0&&typeof maskAt==='function'))throw new TypeError('Invalid terrain surface')
  const geo = new T.PlaneGeometry(extent * 2, extent * 2, resolution, resolution)
  geo.rotateX(-Math.PI / 2)
  const { position: p, uv } = geo.attributes
  const mask = new Float32Array(p.count * 3)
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
    mask[3*k]=sample[0]
    mask[3*k+1]=sample[1]
    mask[3*k+2]=sample[2]
  }
  // Stamp contact shadows locally, independent of the number of grid vertices.
  let stamped=0
  for (const o of obstacles) {
    if(++stamped%24===0)yield
    const scale = resolution / (2 * extent),
      u = (o.x + extent) * scale,
      v = (o.z + extent) * scale
    for (let j = Math.floor(v) - 6; j <= v + 6; j++)
      for (let k = Math.floor(u) - 6; k <= u + 6; k++) {
        const d = ((j - v) ** 2 + (k - u) ** 2) / (scale * scale)
        mask[3 * (j * (resolution + 1) + k) + 2] *= 1 - 0.74 * Math.exp(-d / (o.r * o.r * 3 + 0.55))
      }
  }
  yield
  geo.setAttribute('color', new T.BufferAttribute(mask, 3))
  return geo
}

// Texture identities and biome mask policy belong to the caller; this is the
// reusable physical terrain material (existing fragment sampling, no extra pass).
export function terrainBlendMaterial({tile,rock,trail,bumpScale=.19,color=0xffffff,shininess=10,specular=0x191914}){
  if(!tile?.isTexture||!rock?.isTexture||!trail?.isTexture||!Number.isFinite(bumpScale)||bumpScale<0||
    !Number.isFinite(shininess)||shininess<0)throw new TypeError('Invalid terrain texture material')
  const material = new T.MeshPhongMaterial({
    map: tile,
    bumpMap: tile,
    bumpScale,
    vertexColors: true,
    color,
    shininess,
    specular,
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.rockTex = { value: rock }
    shader.uniforms.trailTex = { value: trail }
    // Reuse the sampled height across a 2×2 fragment quad. The tile and
    // bump map have identical coordinates, so no additional taps are needed.
    shader.fragmentShader = shader.fragmentShader.replace(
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
  }
  return material
}
