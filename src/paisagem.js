import * as T from 'three'
import { extent, resolution } from './relevo.js'
import { clamp, random } from './mundo.js'

function soil(scene, a, game) {
  const { field: f, i } = game,
    n = resolution
  const geo = new T.PlaneGeometry(extent * 2, extent * 2, n, n)
  geo.rotateX(-Math.PI / 2)
  const { position: p, uv } = geo.attributes
  const mask = new Float32Array(p.count * 3)
  for (let k = 0; k < p.count; k++) p.setY(k, f.heights[k])
  geo.computeVertexNormals()
  const normal = geo.attributes.normal
  for (let k = 0; k < p.count; k++) {
    const x = p.getX(k),
      z = p.getZ(k)
    uv.setXY(k, x / 5, z / 5)
    const bank = f.bank(x, z),
      path = Math.abs(x - f.path(z))
    const trail = 1 - clamp((path - 1.14 + 0.23 * Math.sin(x * 4.2 + z * 1.6)) * 0.83, 0, 1)
    const cliff = clamp((0.977 - normal.getY(k)) * 3.5, 0, 1)
    mask[3 * k] = Math.max(cliff, 1 - clamp((bank - 0.5) / 2.8, 0, 1), trail * 0.76)
    mask[3 * k + 1] = clamp((bank + 0.3) * 0.85, 0, 1)
    mask[3 * k + 2] = 0.86 + 0.25 * trail + 0.1 * Math.cos(z * 0.41 + x * 0.38)
  }
  // Stamp contact shadows locally, independent of the number of grid vertices.
  for (const o of game.obstacles) {
    const scale = n / (2 * extent),
      u = (o.x + extent) * scale,
      v = (o.z + extent) * scale
    for (let j = Math.floor(v) - 6; j <= v + 6; j++)
      for (let k = Math.floor(u) - 6; k <= u + 6; k++) {
        const d = ((j - v) ** 2 + (k - u) ** 2) / (scale * scale)
        mask[3 * (j * (n + 1) + k) + 2] *= 1 - 0.74 * Math.exp(-d / (o.r * o.r * 3 + 0.55))
      }
  }
  geo.setAttribute('color', new T.BufferAttribute(mask, 3))
  const tile = a.tex.tiles[[6, 4, 4, 1, 4, 6, 3, 3][i]]
  const material = new T.MeshPhongMaterial({
    map: tile,
    bumpMap: tile,
    bumpScale: i === 3 ? 0.055 : 0.19,
    vertexColors: true,
    color: [0xe6c2a8, 0xfba887, 0xe5a49a, 0x9ccaea, 0xffe0bf, 0xfffacc, 0x8f9ad8, 0xfff4e7][i],
    shininess: i === 3 ? 75 : 10,
    specular: i === 3 ? 0x44729b : 0x191914,
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.rockTex = { value: a.tex.tiles[i === 3 ? 1 : 5] }
    shader.uniforms.trailTex = { value: a.tex.tiles[i >= 6 ? 3 : 4] }
    shader.fragmentShader =
      'uniform sampler2D rockTex,trailTex;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
 vec3 grain=texture2D(rockTex,vMapUv.yx*0.67).rgb;
 vec3 grit=texture2D(trailTex,vMapUv*1.26).rgb;vec3 large=texture2D(map,vMapUv.yx*.293).rgb;
 float edge=smoothstep(.18,.87,vColor.r+grain.g*.44-.09);
 diffuseColor.rgb=mix(diffuseColor.rgb*(.75+large*1.2),mix(grit*1.58,grain*vec3(1.08,.96,.86),smoothstep(.74,1.,vColor.r))*diffuse,edge);
 diffuseColor.rgb*=vColor.b*mix(vec3(.33,.46,.45),vec3(1.),vColor.g);
 `,
      )
  }
  a.mesh(scene, geo, material, 0, 0, 0).castShadow = false
}
function current(scene, a, game) {
  const { field: f, i } = game,
    geo = new T.PlaneGeometry(1, 1, 240, 30),
    p = geo.attributes.position
  const depth = []
  for (let j = 0; j < p.count; j++) {
    const x = p.getX(j) * 138,
      z = f.river(x) - p.getY(j) * (f.radius(x) + 1.9) * 2
    p.setXYZ(j, x, f.surface(x), z)
    depth.push(Math.max(0, f.surface(x) - f.bed(x, z)))
  }
  geo.setAttribute('depth', new T.Float32BufferAttribute(depth, 1))
  const clock = { value: 0 }
  const mat = new T.ShaderMaterial({
    uniforms: {
      clock,
      wake: { value: new T.Vector3() },
      sky: { value: a.tex.sky },
      idx: { value: game.region.sky },
      ripples: { value: a.tex.tiles[1] },
      fogTint: { value: scene.fog.color },
      density: { value: scene.fog.density },
      ice: { value: f.frozen ? 1 : 0 },
      deep: {
        value: new T.Color(
          [0x08373d, 0x530f09, 0x45132a, 0x6198bb, 0x185958, 0x087679, 0x283998, 0x65a6b7][i],
        ),
      },
      shallow: {
        value: new T.Color(
          [0x61948e, 0xf45b15, 0xc96a48, 0xd1f3ff, 0x8ac6ac, 0x65d9bc, 0x81bbeb, 0xf2edd0][i],
        ),
      },
    },
    vertexShader: `attribute float depth;varying vec3 world; varying float d;varying vec2 flow;
 void main(){world=position;d=depth;flow=vec2(position.x,uv.y*8.);gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);}`,
    fragmentShader: `uniform sampler2D ripples,sky;
 uniform float clock,idx,density,ice;uniform vec3 wake;uniform vec3 deep,shallow,fogTint;
 varying vec3 world; varying float d;varying vec2 flow;
 void main(){
 vec2 st=flow-vec2(clock*.96,0.);
 vec2 q=texture2D(ripples,st*vec2(.17,.49)).rg;
 vec2 w=texture2D(ripples,st.yx*vec2(.96,.36)+vec2(clock*.047,-clock*.12)).gr;
 vec2 slope=vec2(q.x-w.y,w.x-q.y)*.55;
 vec2 delta=world.xz-wake.xy;
 float len=length(delta);
 slope+=wake.z*.18*delta/(.1+len)*sin(len*17.-clock*9.)*(1.-smoothstep(.1,2.6,len));
 vec3 normal=normalize(vec3(slope.x,1.,slope.y+.022*sin(st.y*27.+st.x*4.)));
 vec3 dir=normalize(world-cameraPosition);
 vec3 r=reflect(dir,normal);
 float u=abs(fract(atan(r.x,-r.z)/6.2831853+.65)*2.-1.);
 vec3 refl=texture2D(sky,vec2(u,(3.-idx+clamp(r.y*1.12+.22,.02,.98))*.25)).rgb;
 float fresnel=pow(1.-clamp(-dot(normal,dir),0.,1.),3.);
 vec3 bed=mix(shallow,deep,smoothstep(.01,.68,d+q.x*.35));
 vec3 c=mix(bed,refl,.22+fresnel*.58);
 float froth=1.-smoothstep(.012,.16,d+.36*w.x-.24*q.y);
 c+=vec3(.61,.73,.74)*(froth*.29+.07*smoothstep(.13,.37,w.y+q.y));
 c+=vec3(1.,.91,.65)*pow(max(0.,dot(r,normalize(vec3(-.5,.62,-.58)))),135.)*2.;
 c=mix(c,shallow*(.62+q.x+w.y),ice*.46);
 float dist=length(world-cameraPosition);
 gl_FragColor=vec4(mix(c,fogTint,1.-exp(-density*density*dist*dist)),1.);
 #include <colorspace_fragment>
 }`,
  })
  a.mesh(scene, geo, mat, 0, 0, 0).castShadow = false
  return (t) => {
    clock.value = f.frozen ? 0 : t
    const p = game.p
    mat.uniforms.wake.value.set(
      p.x,
      p.z,
      !p.y && f.pace(p.x, p.z) < 1 ? Math.min(p.moving * 0.32, 1) : 0,
    )
  }
}
function crossing(env, a, game) {
  const f = game.field,
    stone = a.mat(game.i >= 4 ? '#aa9b7a' : '#534646'),
    gold = '@#ba8951'
  for (const x of [-1.78, 1.78]) {
    const at = (z) => [x, f.deck(z) - 0.27, z]
    for (let k = -6; k < 6; k += 3) {
      a.beam(env, [x, -0.34, f.crossing + k], at(f.crossing + k + 1.5), 0.112, stone, 'rod')
      a.beam(env, [x, -0.34, f.crossing + k + 3], at(f.crossing + k + 1.5), 0.112, stone, 'rod')
    }
  }
  for (let j = 0; j < 32; j++) {
    const z = f.crossing - 7.75 + j * 0.5
    for (let k = 0; k < 8; k++) {
      const cap = f.deck(z) - (1.99 * (k + 0.5)) / 8
      if (cap < -0.19) continue
      const sideBlock = a.mesh(
        env,
        'box',
        k % 2 ? stone : '#665847',
        0,
        cap - 0.21,
        z,
        4.1 + 0.7 * (k + 1),
        0.42,
        0.497,
      )
      sideBlock.rotation.x = Math.atan((f.deck(z - 0.25) - f.deck(z + 0.25)) * 2)
    }
    const block = a.mesh(
      env,
      'box',
      j % 3 ? stone : '#635345',
      0,
      f.deck(z) - 0.19,
      z,
      4.15,
      0.38,
      0.493,
    )
    block.rotation.x = Math.atan((f.deck(z - 0.25) - f.deck(z + 0.25)) * 2)
    for (const side of [-1, 1]) {
      const x = side * 2
      const cap = a.mesh(env, 'box', '#38251f', x, f.deck(z) + 0.065, z, 0.18, 0.16, 0.51)
      cap.rotation.x = block.rotation.x
      if (j % 6 === 0) {
        a.mesh(env, 'rod', stone, x, f.deck(z) - 1.02, z, 0.19, 3.33, 0.19)
        a.mesh(env, 'rod', gold, x, f.deck(z) + 0.59, z, 0.22, 0.079, 0.22)
      }
    }
  }
}
function meadow(scene, game, high) {
  const { field: f, i } = game
  if (![0, 4, 5].includes(i)) return
  const rng = random(game.seed ^ 857),
    points = [],
    colors = [],
    faces = []
  const tint = new T.Color(i === 5 ? '#93b14c' : i === 4 ? '#b89b54' : '#526340')
  for (let j = 0; j < (high ? 13200 : 7400); j++) {
    const x = rng() * 114 - 57,
      z = rng() * 114 - 57
    const r = f.bank(x, z)
    if (
      r < 0.1 ||
      Math.abs(x - f.path(z)) < 1.6 ||
      Math.sin(x * 1.41 + z * 0.65) + Math.cos(z * 1.3) < -0.43
    )
      continue
    const y = f.bed(x, z) - 0.055,
      h = (0.16 + 0.38 * rng()) * (r < 1.6 ? 1.6 : 1)
    for (let k = 0; k < 7; k++) {
      const angle = k * 2.4 + x,
        dx = Math.cos(angle) * 0.024,
        dz = Math.sin(angle) * 0.024
      const n = points.length / 3
      points.push(
        x - dx + dz * 3,
        y,
        z - dz - dx * 3,
        x + dx + dz * 3,
        y,
        z + dz - dx * 3,
        x + dz * (6 + rng() * 9),
        y + h * (0.52 + rng() * 0.56),
        z - dx * (6 + rng() * 9),
      )
      faces.push(n, n + 1, n + 2)
      for (const light of [0.15, 0.21, 0.62 + rng() * 0.6])
        colors.push(tint.r * light, tint.g * light, tint.b * light)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setIndex(faces)
  geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  const grass = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })
  scene.add(new T.Mesh(geo, grass))
}
function shore(env, a, game) {
  const rng = random(game.seed ^ 24831),
    f = game.field
  const stone = new T.MeshPhongMaterial({
    map: a.tex.tiles[5],
    color: game.i === 3 ? 0x94beda : 0x908576,
    shininess: 11,
  })
  for (let j = 0; j < 125; j++) {
    const cx = rng() * 112 - 56,
      side = rng() < 0.5 ? -1 : 1
    if (Math.abs(cx) < 4) continue
    for (let k = 0; k < 6; k++) {
      const x = cx + (rng() - 0.5) * 3,
        z = f.river(x) + side * (f.radius(x) + rng() * 1.95 - 0.85)
      const r = 0.056 + 0.38 * rng() ** 3
      const pebble = a.mesh(
        env,
        'rock',
        stone,
        x,
        f.bed(x, z) - 0.03,
        z,
        r,
        r * (0.47 + rng() * 0.46),
        r * 1.25,
      )
      pebble.rotation.set(rng() * 0.5, rng() * 6.28, 0.24 * rng())
    }
  }
}
export function landscape(scene, env, a, game, high) {
  soil(scene, a, game)
  shore(env, a, game)
  crossing(env, a, game)
  meadow(scene, game, high)
  return current(scene, a, game)
}
