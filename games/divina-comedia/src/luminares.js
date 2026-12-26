import * as T from '@travessia/engine/three'
import { random } from './mundo.js'
import {registerAtmosphereHorizon,registerAtmosphereUniforms} from '@travessia/engine/graphics'

// The distant city stands beyond the exit. Keep the silhouette separate
// from playable walls, collision queries and the near shadow atlas.
export function skyline(scene, game, fog, flame) {
  if (game.i === 3 || game.i >= 6) return
  const rng = random(game.seed ^ 0xa33c)
  const base = new T.Color(fog)
  const glow = new T.Color(flame)
  const connectionMist={value:0},connectionTint={value:base.clone()}
  registerAtmosphereUniforms(scene,{mist:connectionMist,tint:connectionTint})
  const blocks = [],
    roofs = []
  const dummy = new T.Object3D()
  function piece(list, x, y, z, w, h, d, color, tilt = 0) {
    dummy.position.set(x, y, z)
    dummy.scale.set(w, h, d)
    dummy.rotation.z = tilt
    dummy.updateMatrix()
    list.push([dummy.matrix.clone(), color])
  }
  const stone = base.clone().multiplyScalar(0.5),
    edge = base.clone().multiplyScalar(0.81)
  const lit = base.clone().lerp(glow, 0.43)
  const vault = game.i === 0 ? 24 : 17
  const spacing = 13
  for (let i = -5; i <= 5; i++) {
    const x = i * spacing,
      z = -72 - rng() * 5
    const h = vault + 6 + rng() * 12 + (i === 0 ? 12 : 0)
    const r = i === 0 ? 3.8 : 2.1 + rng()
    const tower = (offset, y, w, height, d, color) =>
      piece(blocks, x + offset, y, z + d, w, height, w, color)
    tower(0, h / 2 - 4, 2 * r, h + 8, 0, stone)
    for (const y of [vault - 2, vault, h - 4, h - 0.4]) {
      tower(0, y, 2.25 * r, 0.65, 0, edge)
      tower(0, y - 0.55, 2.12 * r, 0.22, 0, edge)
    }
    const peak = i === 0 ? 17 : 6 + rng() * 7
    piece(roofs, x, h + peak * 0.5, z, r * 1.38, peak, r * 1.38, stone)
    tower(0, h + peak, 0.23, 4, 0, edge)
    for (let j = 0; j < 4; j++) {
      const y = h - j * 3.4 - 8.1
      tower(0, y, 2 * r + 0.12, 0.38, 0, edge)
      for (const sign of [-1, 1]) {
        const col = x + sign * 0.44 * r
        piece(blocks, col, y - 1.57, z + r, 0.9, 2.7, 0.12, base.clone().multiplyScalar(0.28))
        piece(blocks, col, y - 1.69, z + r + 0.08, 0.24, 2, 0.15, rng() < 0.25 ? lit : edge)
      }
    }
    for (const sign of [-1, 1]) {
      tower(r * sign, h / 2, r * 0.34, h + 4, r, edge)
      tower(0.76 * r * sign, h * 0.5, 0.27, h, r, edge)
      tower(r * sign, h, r * 0.49, 1.1, r, stone)
      tower(r * sign, h + 1.5, r * 0.47, 0.24, r, edge)
      const annex = rng() * 9 + vault
      tower(r * 1.48 * sign, annex * 0.5, r * 0.69, annex, 0, stone)
      tower(r * 1.48 * sign, annex, r * 0.8, 0.64, 0, edge)
      piece(roofs, x + r * 1.48 * sign, annex + 3, z, r * 0.51, 6, r * 0.51, edge)
      piece(blocks, x + r * 1.49 * sign, annex - 2, z + 0.36 * r, 0.19, 2.35, 0.14, lit)
      const span = r * 0.48,
        rise = h - 4 - annex
      piece(
        blocks,
        x + r * 1.24 * sign,
        annex + rise * 0.5,
        z,
        0.58,
        Math.hypot(span, rise),
        1,
        edge,
        sign * Math.atan2(span, rise),
      )
      piece(roofs, x + sign * r, h + 4, z + r, r * 0.33, 6, r * 0.33, stone)
      for (let j = 0; j < 3; j++) {
        const dx = x + sign * (0.15 + j * 0.28) * r
        piece(blocks, dx, h - 2, z + r + 0.02, 0.18, 2, 0.1, lit)
        if (rng() > 0.25) piece(blocks, dx, h - 7, z + r + 0.02, 0.16, 3.2, 0.1, lit)
      }
      if (Math.abs(i + sign * 0.5) > 5) continue
      // Pointed flying arches and the narrow course above them.
      let px = x,
        py = vault - 8
      for (let j = 1; j <= 8; j++) {
        const u = j / 8
        const nx = x + sign * spacing * 0.5 * u * u,
          ny = vault - 8 + u * 9
        const dx = nx - px,
          dy = ny - py
        piece(
          blocks,
          (nx + px) / 2,
          (ny + py) / 2,
          -71,
          0.96,
          Math.hypot(dx, dy) + 0.16,
          1.6,
          stone,
          -Math.atan2(dx, dy),
        )
        px = nx
        py = ny
      }
    }
    piece(blocks, x, vault + 1.6, -71, spacing, 1.36, 2, stone)
    piece(blocks, x, vault + 2.4, -71, spacing, 0.32, 2.3, edge)
  }
  for (const [pieces, geometry] of [
    [blocks, new T.BoxGeometry()],
    [roofs, new T.ConeGeometry(1, 1, 8)],
  ]) {
    const material = new T.MeshBasicMaterial({ fog: false })
    material.onBeforeCompile = (shader) => {
      shader.uniforms.mist = { value: base }
      shader.uniforms.connectionMist=connectionMist
      shader.uniforms.connectionTint=connectionTint
      shader.vertexShader = shader.vertexShader.replace(
        '#include <color_vertex>',
        `
        #include <color_vertex>
        vec3 world=(instanceMatrix*vec4(position,1.)).xyz;
        vColor.xyz*=.8+.2*abs(normal.x)+.12*normal.y;
        float fogAmount=(1.-smoothstep(4.,52.,world.y))*.8;
        vColor.xyz=mix(vColor.xyz,mist,fogAmount);
        vColor.xyz=mix(vColor.xyz,connectionTint,connectionMist);
      `,
      )
      shader.vertexShader = 'uniform vec3 mist,connectionTint; uniform float connectionMist;\n' + shader.vertexShader
    }
    const mesh = new T.InstancedMesh(geometry, material, pieces.length)
    mesh.name = 'Cidadela'
    pieces.forEach(([matrix, color], index) => {
      mesh.setMatrixAt(index, matrix)
      mesh.setColorAt(index, color)
    })
    scene.add(mesh)
    registerAtmosphereHorizon(scene,mesh)
  }
  return {mist(weight,tint){connectionMist.value=weight;connectionTint.value.copy(tint)}}
}

// Flame sheets face the eye and share one material and clock across all fires.
export function braziers(scene, fires, color) {
  const time = { value: 0 },transitionDensity={value:0}
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: { time, transitionDensity, flame: { value: new T.Color(color) } },
    vertexShader: `
      varying vec2 st;
      varying float seed,distanceToEye;
      void main(){
        vec4 local=instanceMatrix[3];
        seed=local.x*.74+local.z;
        vec4 p=modelMatrix*local;
        st=uv;
        vec4 eye=viewMatrix*p;
        distanceToEye=length(eye.xyz);
        eye.xy+=vec2(position.x*1.15,(position.y+.5)*1.36);
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader: `
      uniform vec3 flame;
      uniform float time,transitionDensity;
      varying vec2 st;
      varying float seed,distanceToEye;
      float hash(vec2 p){return fract(sin(dot(p,vec2(17.13,85.7)))*43758.3);}
      float noise(vec2 p){
        vec2 i=floor(p),u=fract(p);u=u*u*(3.-2.*u);
        return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),
          mix(hash(i+vec2(0,1)),hash(i+1.),u.x),u.y);
      }
      void main(){
        float y=st.y;
        float t=time*2.4+seed;
        vec2 p=vec2(st.x*5.,y*3.-t);
        float flow=noise(p)*.66+noise(p*2.6)*.24+noise(p*5.)*.1;
        float x=abs(st.x-.5+.19*y*sin(6.*y-t*1.4)+.16*(flow-.5));
        float heat=(.31-x)*2.8-y*1.18+(flow-.5)*1.16;
        float alpha=smoothstep(-.16,.09,heat)*smoothstep(0.,.12,y)*(1.-smoothstep(.76,1.,y));
        vec3 rgb=mix(flame,vec3(1.,.89,.58),smoothstep(.12,.66,heat));
        float mist=transitionDensity*distanceToEye;
        gl_FragColor=vec4(rgb*(.74+max(0.,heat)*2.),alpha*exp(-mist*mist));
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new T.InstancedMesh(new T.PlaneGeometry(), mat, fires.length)
  const matrix = new T.Matrix4()
  fires.forEach(({ x, y, z }, i) => mesh.setMatrixAt(i, matrix.makeTranslation(x, y - 0.26, z)))
  mesh.frustumCulled = false
  mesh.name = 'Braseiros'
  scene.add(mesh)
  registerAtmosphereUniforms(scene,{density:transitionDensity})
  return (t,density=0) => {
    time.value = t
    transitionDensity.value=density
  }
}
