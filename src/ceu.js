import { sectors } from './setores.js'
import { noise } from './relevo.js'
import * as T from 'three'
import { random } from './mundo.js'

// The river and sky sample the same continuous direction field. No longitude,
// UV seam or pole. The periodic noise volume is shared across all chapters.
export function volume() {
  const rng = random(117319),
    bytes = new Uint8Array(64 ** 3)
  for (let j = 0; j < bytes.length; j++) bytes[j] = rng() * 256
  const tex = new T.Data3DTexture(bytes, 64, 64, 64)
  tex.format = T.RedFormat
  tex.wrapS = tex.wrapT = tex.wrapR = T.RepeatWrapping
  tex.minFilter = tex.magFilter = T.LinearFilter
  tex.needsUpdate = true
  return tex
}
export const atmosphere = `
uniform highp sampler3D clouds;
uniform vec3 pole,horizon,glow,cloudLight,cloudDark,starDir;
uniform float drift,night;
float mistNoise(vec3 x){return texture(clouds,x).r;}
vec3 heavens(vec3 d){
 float h=max(0.,d.y);
 float mu=max(0.,dot(d,starDir));
 vec3 sky=mix(horizon,pole,1.-exp(-h*3.1));
 sky+=glow*(.28*pow(mu,7.)+.76*pow(mu,70.));
 float disk=smoothstep(.99855,.99883,mu);
 sky+=disk*glow*(1.55+.7*mistNoise(d*2.9));
 vec3 p=d*vec3(.091,.052,.091)/(h+.27)+vec3(drift,.24,drift*.4);
 float layer=mistNoise(p)*.52+mistNoise(p*2.13)*.255+mistNoise(p*4.5)*.13+mistNoise(p*9.8)*.065+mistNoise(p*21.)*.03;
 float cover=smoothstep(.37,.67,layer);
 float rim=smoothstep(.34,.56,layer)*(1.-smoothstep(.5,.77,layer));
 vec3 color=mix(cloudLight,cloudDark,smoothstep(.36,.74,layer));
 color+=glow*rim*(.12+pow(mu,4.)*.83);
 float dots=mistNoise(d*3.7);
 sky+=vec3(.72,.88,1.)*smoothstep(.891,.994,dots)*night;
 sky=mix(sky,color,cover*(.95-.38*disk));
 return mix(horizon,sky,smoothstep(-.04,.23,d.y));
}`
export function skyDome(scene, tex, game, zenith, fog) {
  const id = game.region.sky
  const pick = (colors) => ({ value: new T.Color(colors[id]) })
  const uniforms = {
    clouds: { value: tex },
    pole: { value: new T.Color(zenith) },
    horizon: pick([0x426679, 0xf57737, 0xffc69a, 0xffdfb3]),
    glow: pick([0xa5dfff, 0xff6a26, 0xffcf85, 0xffe4aa]),
    cloudDark: pick([0x061120, 0x290f21, 0x776486, 0x495791]),
    cloudLight: pick([0x50879b, 0xf65422, 0xffdee3, 0xfff4ec]),
    starDir: { value: new T.Vector3(-0.35, [0.55, 0.39, 0.43, 0.67][id], -1).normalize() },
    drift: { value: 0 },
    night: { value: id === 0 || id === 3 ? 1 : 0 },
  }
  const sky = new T.Mesh(
    new T.SphereGeometry(1, 32, 16),
    new T.ShaderMaterial({
      uniforms,
      side: T.BackSide,
      depthWrite: false,
      vertexShader: `varying vec3 ray;
 void main(){ray=position;vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position=p.xyww;}`,
      fragmentShader:
        atmosphere +
        `
 varying vec3 ray;
 void main(){gl_FragColor=vec4(heavens(normalize(ray)),1.);
 #include <colorspace_fragment>
 }`,
    }),
  )
  sky.name = 'Firmamento'
  sky.frustumCulled = false
  sky.renderOrder = 100
  scene.add(sky)
  const ridges = mountains(scene, game, fog, uniforms.horizon.value)
  return {
    uniforms,
    ridges,
    animate: (t) =>
      (uniforms.drift.value = (game.seed % 4096) / 4096 + t * (game.i === 2 ? 0.006 : 0.00092)),
  }
}

// Two world-space ridges beyond the terrain boundary. The wraparound column
// uses the first sample again, including its neighbours for the normal.
function mountains(scene, game, fog, horizon) {
  const rng = random(game.seed ^ 0x71c8),
    n = 512
  const ranges = []
  for (let layer = 0; layer < 2; layer++) {
    const field = noise(game.seed + layer * 231)
    const geo = new T.BufferGeometry(),
      pos = [],
      faces = [],
      colors = []
    const rows = 18
    for (let k = 0; k < n; k++) {
      const angle = (2 * Math.PI * k) / n
      for (let j = 0; j <= rows; j++) {
        const u = j / rows
        const radius = (layer ? 146 : 87) + u * (layer ? 98 : 68)
        const x = radius * Math.cos(angle),
          z = radius * Math.sin(angle)
        const ridge = (l, b) => 1 - Math.abs(field(x / l + b, z / l))
        const rough =
          0.52 * ridge(39, 8) + 0.28 * ridge(18, 1) + 0.14 * ridge(8, 6) + 0.06 * ridge(4, 2)
        const peak = 0.74 + field(x / 51, z / 51) * 0.46
        const height = (layer ? 97 : 66) * rough * peak + (game.i === 4 ? 16 : 0)
        const y = -10 + Math.sin(Math.PI * u) * (0.82 * height + 12) + (rng() - 0.5) * 2.2
        pos.push(x, y, z)
        if (j < rows) {
          const a = k * (rows + 1) + j,
            b = ((k + 1) % n) * (rows + 1) + j
          faces.push(a, b, a + 1, b, b + 1, a + 1)
        }
      }
    }
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    geo.setIndex(faces)
    geo.computeVertexNormals()
    const normal = new T.Vector3(),
      sun = new T.Vector3(-0.6, 0.42, -0.68).normalize(),
      base = new T.Color(fog)
    for (let k = 0; k < pos.length / 3; k++) {
      const y = pos[k * 3 + 1],
        s = normal.fromBufferAttribute(geo.attributes.normal, k).dot(sun)
      const c = base
        .clone()
        .multiplyScalar(0.45 + 0.27 * s)
        .lerp(horizon, Math.max(0, s) * 0.25)
      if (game.i >= 3 && y > 30 + rng() * 10 && normal.y > 0.34) c.lerp(new T.Color(0xffeee3), 0.44)
      c.lerp(base, 1 - T.MathUtils.smoothstep(y, 0, 26)).lerp(horizon, layer ? 0.52 : 0.08)
      colors.push(...c.toArray())
    }
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    const ridge = new T.Mesh(
      geo,
      new T.MeshBasicMaterial({ vertexColors: true, fog: false, side: T.DoubleSide }),
    )
    ridge.name = 'Cordilheira'
    scene.add(ridge)
    ranges.push(sectors(ridge, n, rows, 16, rows, true))
  }
  return ranges
}
