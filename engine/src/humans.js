import {facialTargets} from './body-regions.js'
import {articulatedSkin} from './body-muscles.js'
import {hairMesh} from './human-hair.js'
import { generatedCast, generatedVariant } from './body-cast.js'
import { validateBody } from './body-attributes.js'
import { compileHumanBody } from './body-factory.js'
import { resolveActionHands } from './spell-hands.js'
import * as T from 'three'
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js'
import land from '../assets/movimentos.gz'
import mocap from '../assets/mocap.gz'
import water from '../assets/water-motion.gz'
import { group, dynamic } from './meshes.js'
import { clamp } from './physics.js'
import { MotionMatcher, strides, stridePhase, matchActionEntry } from './motion-matching.js'
export { MotionMatcher, strides, matchActionEntry } from './motion-matching.js'
import { Gait, footPlacement } from './locomotion.js'
import { upperBody, palmOffset } from './upper-body.js'
import { playerGestures } from './gestures.js'
import { viewmodelLocomotion } from './viewmodel-locomotion.js'
import { createArmCarry, createArmEntryBlend } from './arm-carry.js'
import { poseLayer } from './pose-layer.js'
export { playerGestures }
export const aquaticActors = () => decodeHumanActors([water])
async function decodeActors(buffers) {
  return Promise.all(
    buffers.map((data) =>
      new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).json(),
    ),
  )
}
async function loadActors(buffers) {
  if (typeof Worker === 'undefined') return decodeActors(buffers)
  let url, worker, timeout
  try {
    const source =
      'onmessage=async e=>{try{postMessage(await (' +
      decodeActors.toString() +
      ')(e.data))}catch{postMessage(null)}}'
    url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
    worker = new Worker(url)
    const result = await new Promise((resolve, reject) => {
      timeout = setTimeout(reject, 8000)
      worker.onmessage = (e) => resolve(e.data)
      worker.onerror = (e) => {
        e.preventDefault()
        reject()
      }
      worker.onmessageerror = reject
      worker.postMessage(buffers)
    })
    if (result) return result
  } catch {
    // Embedded pages may disallow blob workers. Keep the originals for fallback.
  } finally {
    clearTimeout(timeout)
    worker?.terminate()
    if (url) URL.revokeObjectURL(url)
  }
  return decodeActors(buffers)
}
export function actors(library = land) {
  return decodeHumanActors(library === land ? [library, mocap] : [library])
}
// Keep the aquatic entry separate so offline Titanic never embeds the
// growing terrestrial action library just to decode its three own clips.
async function decodeHumanActors(buffers) {
  const [[tracks,captured],{man,woman}]=await Promise.all([loadActors(buffers),generatedCast()])
  const makeClip = (key, [length, curves]) => new T.AnimationClip(
    key, length,
    curves.map(([name, t, v]) => name.endsWith('position')
      ? new T.VectorKeyframeTrack(name, t, v)
      : new T.QuaternionKeyframeTrack(name, t, v)),
  )
  const clips = Object.fromEntries(Object.entries({ ...tracks, ...captured }).map(([key,value]) => [key,makeClip(key,value)]))
  return { man, woman, clips }
}
export function skin(root, skeleton, points, joints, weights, indices, uv, material, colors, normals, source) {
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  geo.setAttribute('skinIndex', new T.Uint16BufferAttribute(joints, 4))
  geo.setAttribute('skinWeight', new T.Float32BufferAttribute(weights, 4))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  if (colors) geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.setIndex(indices)
  if (normals) geo.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
  else geo.computeVertexNormals()
  const mesh = articulatedSkin(geo,material,source)
  mesh.castShadow = mesh.receiveShadow = true
  mesh.boundingSphere = new T.Sphere(new T.Vector3(0, 1, 0), 1.85)
  mesh.bind(skeleton, new T.Matrix4())
  mesh.normalizeSkinWeights()
  root.add(mesh)
  return mesh
}

// Hidden high-detail rigs do not drive the distant silhouette. On re-entry
// update the whole chain before any depth, reflection or color draw.
class RigRoot extends T.Group {
  updateMatrixWorld(force) {
    if (this.visible) super.updateMatrixWorld(force)
  }
}
export function humanRig(parent, source) {
  const root = new RigRoot()
  parent.add(root)
  root.name = 'Humano'
  const list = source.rig.map(([name, , p, q]) => {
    const b = new T.Bone()
    b.name = name
    b.position.fromArray(p)
    b.quaternion.fromArray(q).normalize()
    return b
  })
  const bones = Object.fromEntries(list.map((b) => [b.name, b]))
  source.rig.forEach(([, index], i) => (list[index] || root).add(list[i]))
  // Inverse bind matrices must be in model space, independent of parent transforms.
  list[0].updateMatrixWorld(true)
  const skeleton = new T.Skeleton(list)
  function mount(name, x, y, z) {
    const bone = bones[name],
      o = group(bone)
    if(source.fitPoint && name!=='Head')[x,y,z]=source.fitPoint(x,y,z)
    o.position.set(x, y, z).applyMatrix4(bone.matrixWorld.clone().invert())
    o.quaternion.copy(new T.Quaternion().setFromRotationMatrix(bone.matrixWorld)).invert()
    return o
  }

  const grips = new Map()
  function hold(side, object, radius = 0.016) {
    const hand = bones['hand_' + side]
    if (!hand) throw new RangeError('Expected a left or right hand')
    release(side)
    for (const [other, held] of grips) if (held.object === object) release(other)
    const socket = group(hand)
    socket.position.copy(palmOffset(side, radius))
    socket.add(object)
    grips.set(side, { socket, object, radius })
    return object
  }
  function release(side) {
    const held = grips.get(side)
    if (!held) return
    const { object, socket } = held
    object.removeFromParent()
    socket.removeFromParent()
    grips.delete(side)
    return object
  }
  const hands = {
    hold,
    release,
    pose(upper) {
      for (const [side, { radius }] of grips) upper.grip(side, 1, radius)
    },
  }
  return { root, bones, skeleton, mount, list, hands }
}

export function bindHumanMesh(root, skeleton, { geometry, material, boundingSphere }) {
  const mesh = articulatedSkin(geometry,material)
  mesh.boundingSphere = boundingSphere.clone()
  mesh.castShadow = mesh.receiveShadow = true
  mesh.bind(skeleton, new T.Matrix4())
  root.add(mesh)
  return mesh
}
export function bodyMesh(root, skeleton, source, { map = null, omit, color, hair, fullHead = false, shoes = false }) {
  // The procedural head is appended after the neck. Avoid copying those
  // vertices into every tunic, glove and first-person buffer.
  const count=!fullHead && source.bodyCount ? source.bodyCount : source.points.length/3
  const prefix=(values,stride)=>count*stride<values.length ? values.subarray?.(0,count*stride) ?? values.slice(0,count*stride) : values
  const points=prefix(source.points,3), joints=prefix(source.joints,4), weights=prefix(source.weights,4)
  const cut = fullHead ? Infinity : source.headCut ?? Infinity
  const exclude = omit || cut !== Infinity
  const hide = (x, y, z, i) => (source.pattern && !fullHead ? source.pattern[i+1]>source.reference.headCut : y>cut) || (source.pattern && omit ?
    omit(source.pattern[i],source.pattern[i+1],source.pattern[i+2]) : omit?.(x,y,z))
  // Three copies an index array into a typed attribute. Only allocate a
  // filtered list for clothing cutouts, never a temporary array per face.
  const indices = exclude ? [] : source.indices,
    uv = [],
    colors = []
  if (exclude) {
    const hidden = (i) => i>=count || hide(points[i * 3], points[i * 3 + 1], points[i * 3 + 2],i*3)
    const faces = source.indices
    for (let k = 0; k < faces.length; k += 3) {
      const a = faces[k],
        b = faces[k + 1],
        c = faces[k + 2]
      if (a<count && b<count && c<count && !(hidden(a) && hidden(b) && hidden(c))) indices.push(a, b, c)
    }
  }
  for (let k = 0; k < points.length; k += 3) {
    const x = points[k],
      y = points[k + 1],
      z = points[k + 2]
    // Close-cropped hair follows the native scalp, including head turns.
    const line = source.eyes[0][1] + 0.046 + 0.64 * (z - 0.055) - 0.24 * Math.abs(x)
    const ear = T.MathUtils.smoothstep(Math.abs(x),.074,.085) *
      (1-T.MathUtils.smoothstep(y-source.eyes[0][1],.008,.029))
    const scalp = !hair || y<=source.headCut ? 0 : source.scalp ? source.scalp[k/3] ?? 0 :
      (1-ear)*T.MathUtils.smoothstep(y-line,-.012,.012) *
        Math.max(1-T.MathUtils.smoothstep(z,.032,.048),T.MathUtils.smoothstep(y-source.eyes[0][1],.026,.036))
    const shade = scalp === 1 ? hair : source.pattern ? color(source.pattern[k],source.pattern[k+1],source.pattern[k+2]) : color(x, y, z)
    const tint = source.lipTint?.[k / 3] ?? 0
    const light = (1 - scalp) * (1 - (source.occlusion?.[k / 3] ?? 0))
    colors.push(shade.r * (source.pigment?.[k] ?? 1) * (1 - .12*tint)*light + (hair?.r ?? 0)*scalp,
      shade.g * (source.pigment?.[k+1] ?? 1) * (1 - .63*tint)*light + (hair?.g ?? 0)*scalp,
      shade.b * (source.pigment?.[k+2] ?? 1) * (1 - .45*tint)*light + (hair?.b ?? 0)*scalp)
    uv.push(0.5 + x * 0.46 + z * 0.42, y * 0.54)
  }
  const mesh = skin(
    root,
    skeleton,
    points,
    joints,
    weights,
    indices,
    uv,
    new T.MeshPhongMaterial({ vertexColors: true, map, shininess: 8, specular: 0x121016 }),
    colors,
    source.normals && prefix(source.normals,3),
    source,
  )
  if((source.beds || source.nativeNails) && !map) nailBeds(mesh,source,shoes)
  if(source.pivots)correctFlexion(mesh,prefix(source.pivots,4))
  if(fullHead&&source.headGrid)skinDetail(mesh,source)
  return mesh
}

// Pigment follows the neutral skin, including through changes of pose and
// facial sculpture. Fade fine features before they become subpixel noise.
const mouthOpenings=new WeakMap()
function skinDetail(mesh,source){
  const material=mesh.material,prior=material.onBeforeCompile,key=material.customProgramCacheKey()
  const mouthOpening={value:0}
  mouthOpenings.set(mesh,mouthOpening)
  material.customProgramCacheKey=()=>key+'-complexion'
  const eyes=source.pattern?source.reference.eyes:source.eyes
  if(source.pattern)mesh.geometry.setAttribute('complexion',new T.BufferAttribute(source.pattern,3))
  material.onBeforeCompile=shader=>{
    prior.call(material,shader)
    shader.uniforms.eyeLine={value:eyes[0][1]}
    shader.uniforms.mouthHeight={value:source.mouthDrop*1000}
    shader.uniforms.mouthOpening=mouthOpening
    shader.uniforms.skinSeed={value:((source.recipe?.seed??5)%157)*.17}
    const coords=source.pattern?'complexion':'position'
    shader.vertexShader=(source.pattern?'attribute vec3 complexion;':'')+'varying vec3 skinCoord;\n'+
      shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nskinCoord='+coords+';')
    shader.fragmentShader=`varying vec3 skinCoord;
      uniform float eyeLine,mouthHeight,skinSeed,mouthOpening;
      float speck(vec2 p){
        vec3 t=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
        t+=dot(t,t.yzx+33.33);
        return fract((t.x+t.y)*t.z);
      }
      float dab(vec2 q){return exp(-dot(q,q));}
      `+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
        vec3 mm=(skinCoord-vec3(0.,eyeLine,0.))*1000.;
        vec2 cheek=vec2(abs(mm.x),mm.y);
        float nearFace=smoothstep(14.,60.,mm.z)*smoothstep(-120.,-99.,mm.y)*(1.-smoothstep(32.,60.,mm.y));
        float detail=1.-smoothstep(.48,1.6,length(fwidth(mm.xy)));
        if(nearFace>0.){
          vec2 q=mm.xy*.195+skinSeed;
          vec2 cell=floor(q);
          float n=speck(cell);
          vec2 center=.18+.64*vec2(speck(cell+.7),speck(cell+.33));
          float spots=(1.-smoothstep(.025,.155,length(fract(q)-center)))*smoothstep(.62,.97,n);
          float pad=dab((cheek-vec2(40.,-22.))/vec2(22.,11.));
          float bridge=dab((cheek-vec2(0.,-26.))/vec2(10.,12.));
          float lip=dab((cheek-vec2(3.,-mouthHeight-4.))/vec2(14.,3.1));
          float temple=dab((cheek-vec2(57.,9.))/vec2(14.,19.));
          float pores=speck(floor(mm.xy*2.2))-.5;
          diffuseColor.rgb*=1.+nearFace*(detail*(.037*pores-.55*spots*(pad+.35*bridge))-.10*temple);
          diffuseColor.rgb+=nearFace*(vec3(.065,.047,.04)*lip+vec3(.015,.009,.006)*bridge);
          // The procedural skin is continuous. Shade an opening on the
          // same rest coordinates as the lips so it follows their morphs.
          vec2 oral=vec2(mm.x/17.,(mm.y+mouthHeight+1.5)/(0.5+3.8*mouthOpening));
          float opening=1.-smoothstep(.72,1.,dot(oral,oral));
          diffuseColor.rgb*=1.-.84*detail*nearFace*opening*smoothstep(.015,.18,mouthOpening);
        }`)
  }
}

// Restore part of the radial loss of linear blend skinning. The weighted
// pivot follows the same matrices as the vertex, including the hip chain.
function correctFlexion(mesh,pivots){
  mesh.geometry.setAttribute('flexPivot',new T.BufferAttribute(pivots,4))
  const material=mesh.material, prior=material.onBeforeCompile, key=material.customProgramCacheKey()
  material.customProgramCacheKey=()=>key+'-flex'
  material.onBeforeCompile=shader=>{
    prior.call(material,shader)
    shader.vertexShader='attribute vec4 flexPivot;\n'+shader.vertexShader.replace('#include <skinning_vertex>',`vec3 flexRest=transformed;
      #include <skinning_vertex>
      if(flexPivot.w>0.){
        vec4 hinge=bindMatrix*vec4(flexPivot.xyz,1.);
        vec3 center=(bindMatrixInverse*(boneMatX*skinWeight.x+boneMatY*skinWeight.y)*hinge).xyz;
        vec3 radial=transformed-center;
        float loss=length(flexRest-flexPivot.xyz)/max(length(radial),.0001)-1.;
        transformed+=radial*clamp(loss,0.,.36)*flexPivot.w;
      }`)
  }
}

// Interpolate a local nail bed coordinate across each fingertip and toe.
// Use the same skin draw and weights for the cuticle and the free edge.
function nailBeds(mesh,{beds,nativeNails,toeBeds},shoes) {
  if(beds){
    const coordinates=new Float32Array(mesh.geometry.attributes.position.count*3)
    coordinates.set(beds)
    mesh.geometry.setAttribute('nailBed',new T.BufferAttribute(coordinates,3))
  }
  mesh.material.customProgramCacheKey=()=>(beds?'beds':'native-beds')+shoes
  mesh.material.onBeforeCompile=shader=>{
    const vary='varying vec3 nailPoint;\n'+(beds?'varying vec3 digit;\n':'')
    shader.uniforms.toes={value:toeBeds??nativeNails.toes}
    if(nativeNails)shader.uniforms.fingertips={value:nativeNails.fingertips}
    shader.vertexShader=(beds?'attribute vec3 nailBed;':'')+vary+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\n nailPoint=position*1000.;'+(beds?'digit=nailBed;':''))
    const hands=beds?'vec3 bed=digit;':`vec3 bed=vec3(0.);
      if(p0.x>760.){
        for(int i=0;i<4;i++){
          vec3 offset=p0-fingertips[i];
          if(abs(offset.z)<11. && abs(offset.x)<16.)
            bed=vec3(offset.z/6.7,(offset.x+3.)/8.3,offset.y*.14);
        }
      }`
    const feet=shoes?'':`if(p0.y<50. && p0.z>65.){
        for(int i=0;i<5;i++){
          vec2 offset=(p0.xz-toes[i].xy)/toes[i].z;
          if(dot(offset,offset)<2.)bed=vec3(offset,(p0.y-toes[i].z)*.16);
        }
      }`
    shader.fragmentShader='uniform vec3 toes[5];'+(beds?'':'uniform vec3 fingertips[4];')+vary+shader.fragmentShader.replace(
      '#include <color_fragment>',`#include <color_fragment>
        vec3 p0=nailPoint;
        p0.x=abs(p0.x);
        ${hands}
        ${feet}
        if(bed.z>.38){
          vec2 p=abs(bed.xy);
          float d=dot(p*p,p)+.16*dot(p,p);
          float face=smoothstep(.38,.76,bed.z);
          float edge=smoothstep(.55,.81,bed.y);
          float rim=smoothstep(.71,1.12,d)*(1.-smoothstep(1.12,1.85,d));
          vec3 plate=diffuseColor.rgb*vec3(1.22,1.22,1.48)+.032+edge*.105;
          diffuseColor.rgb=mix(diffuseColor.rgb,plate,(1.-smoothstep(.8,1.09,d))*face);
          diffuseColor.rgb*=1.-.25*rim*face;
        }`)
  }
}
// Colour the native suit without changing the authored silhouette or skin weights.
export function fittedOutfit(rig, source, { coat, trousers, skin, shoes, hair = new T.Color(0x33251e), fullHead = true }) {
  const wrist = source.pattern?.length ? .705 : Math.abs(rig.bones.hand_l.matrixWorld.elements[12])
  return bodyMesh(rig.root, rig.skeleton, source, {
    fullHead, hair, shoes:true,
    color(x, y) {
      if (Math.abs(x) > wrist || y > (source.pattern?1.529:source.headCut)) return skin
      return y < 0.115 ? shoes : y < 0.975 ? trousers : coat
    },
  })
}

// Tailored rings in rest space. Interpolate spinal weights across each panel.
export function jacket(rig, { female = false, color, trim, trousers, stripe = false }) {
  const points = [],
    indices = [],
    uv = [],
    joints = [],
    weights = [],
    colors = []
  const rows = [
    [0.945, 0.233, 0.193, trim],
    [0.978, 0.232, 0.19, trim],
    [0.982, 0.23, 0.188, color],
    [1.1, 0.209, 0.159, color],
    [1.22, 0.218, 0.173, color],
    [1.295, 0.23, 0.184, color],
    [1.3, 0.231, 0.185, stripe ? trim : color],
    [1.34, 0.24, 0.186, stripe ? trim : color],
    [1.345, 0.24, 0.186, color],
    [1.43, 0.25, 0.176, color],
    [1.495, 0.195, 0.141, color],
    [1.54, 0.104, 0.108, trim],
    [1.57, 0.098, 0.101, trim],
    [1.57, 0.064, 0.066, trim],
  ]
  const bones = ['pelvis', 'spine_01', 'spine_02', 'spine_03'].map((name) =>
    rig.list.indexOf(rig.bones[name]),
  )
  const segments = 32
  for (const [row, [y, w, d, fabric]] of rows.entries()) {
    const t = clamp((y - 0.97) / 0.15, 0, 3),
      k = Math.min(2, Math.floor(t))
    for (let i = 0; i <= segments; i++) {
      const u = i / segments,
        a = u * Math.PI * 2
      const fold = 0.004 * Math.cos(12 * a + y * 3)
      points.push(
        Math.sin(a) * (w + fold) * (female ? 0.92 : 1),
        y - (female ? 0.036 : 0),
        Math.cos(a) * (d + fold) - 0.026,
      )
      uv.push(u, y)
      joints.push(bones[k], bones[k + 1], 0, 0)
      weights.push(1 - (t - k), t - k, 0, 0)
      colors.push(...(i === 0 || i === segments ? trim : fabric).toArray())
      if (row && i) {
        const b = points.length / 3 - 1,
          a0 = b - segments - 1
        indices.push(a0 - 1, a0, b, b, b - 1, a0 - 1)
      }
    }
  }
  // Loose sleeves taper toward the wrist and bend with both arm bones.
  for (const sign of [-1, 1]) {
    const side = sign > 0 ? 'l' : 'r'
    const arm = rig.list.indexOf(rig.bones['upperarm_' + side])
    const forearm = rig.list.indexOf(rig.bones['lowerarm_' + side])
    const sections = [
      [0.16, 0.087, 0],
      [0.24, 0.105, 0],
      [0.33, 0.089, 0],
      [0.415, 0.078, 0.38],
      [0.46, 0.077, 0.9],
      [0.51, 0.08, 1],
      [0.598, 0.063, 1],
      [0.6, 0.066, 1],
      [0.63, 0.061, 1],
    ]
    for (const [row, [distance, radius, blend]] of sections.entries()) {
      for (let i = 0; i <= 16; i++) {
        const a = (i * Math.PI) / 8,
          r = radius * (female ? 0.86 : 1)
        points.push(
          sign * distance * (female ? 0.9 : 1),
          (female ? 1.414 : 1.445) + Math.cos(a) * r,
          (female ? -0.05 : -0.071) + Math.sin(a) * r,
        )
        uv.push(i / 16, distance)
        joints.push(arm, forearm, 0, 0)
        weights.push(1 - blend, blend, 0, 0)
        colors.push(...(row >= 7 ? trim : color).toArray())
        if (row && i) {
          const b = points.length / 3 - 1
          indices.push(b - 18, b - 17, b, b, b - 1, b - 18)
        }
      }
    }
  }
  if (trousers)
    for (const sign of [-1, 1]) {
      const side = sign > 0 ? 'l' : 'r'
      const thigh = rig.list.indexOf(rig.bones['thigh_' + side])
      const calf = rig.list.indexOf(rig.bones['calf_' + side])
      const pelvis = rig.list.indexOf(rig.bones.pelvis)
      const sections = [
        [0.109, 0.071, -0.076, 1],
        [0.145, 0.075, -0.074, 1],
        [0.19, 0.071, -0.07, 1],
        [0.36, 0.088, -0.058, 1],
        [0.49, 0.089, -0.04, 0.9],
        [0.55, 0.092, -0.036, 0.44],
        [0.648, 0.1, -0.035, 0],
        [0.81, 0.115, -0.034, 0],
        [0.94, 0.108, -0.04, 0],
        [1.026, 0.096, -0.04, 0],
      ]
      for (const [row, [y, radius, z, lower]] of sections.entries()) {
        for (let i = 0; i <= 16; i++) {
          const angle = (i * Math.PI) / 8
          const hip = clamp((y - 0.8) * 4, 0, 1)
          points.push(
            sign * (0.114 - 0.027 * hip) + Math.sin(angle) * radius,
            y * (female ? 0.976 : 1),
            z + Math.cos(angle) * radius * 1.14,
          )
          joints.push(thigh, calf, pelvis, 0)
          weights.push(1 - lower - hip, lower, hip, 0)
          uv.push(i / 16, y)
          colors.push(...trousers.toArray())
          if (row && i) {
            const b = points.length / 3 - 1
            indices.push(b - 18, b - 17, b, b, b - 1, b - 18)
          }
        }
      }
    }
  return skin(
    rig.root,
    rig.skeleton,
    points,
    joints,
    weights,
    indices,
    uv,
    new T.MeshPhongMaterial({ vertexColors: true, side: T.DoubleSide, shininess: 4 }),
    colors,
  )
}
export function clipMixer(root, clips) {
  const mixer = new T.AnimationMixer(root)
  const actions = {}
  for (const [key, clip] of Object.entries(clips)) {
    const action = mixer.clipAction(clip).play()
    action.paused = true
    action.weight = 0
    actions[key] = action
  }

  const entries = Object.entries(actions)
  return {
    entries,
    mixer,
    actions,
    pose(weights, t, phase, sample = {}) {
      for (const [id, a] of entries) {
        a.weight = weights[id] ?? 0
        a.enabled = a.weight > 0
        if (a.enabled)
          a.time =
            sample[id] != null
              ? Math.min(clips[id].duration, Math.max(0, sample[id]))
              : phase != null && strides.includes(id)
                ? stridePhase(id,phase) * clips[id].duration
                : t % clips[id].duration
      }
      mixer.update(0)
    },
  }
}

// A fixed authored pose may be reapplied after another solver resets the
// skeleton. AnimationMixer caches identical values and skips their setters;
// sampling the same timestamp repeatedly can therefore leave bind pose.
// Capture once, restore the rig, and explicitly copy the sampled transforms.
export function fixedClipPose(rig, clip, time) {
  const bones = Object.values(rig.bones)
  const capture = () => bones.map(b => [b.position.clone(), b.quaternion.clone(), b.scale.clone()])
  const apply = transforms => bones.forEach((b, i) => {
    b.position.copy(transforms[i][0])
    b.quaternion.copy(transforms[i][1])
    b.scale.copy(transforms[i][2])
  })
  const rest = capture()
  const player = clipMixer(rig.root, { pose: clip })
  player.pose({ pose: 1 }, 0, null, { pose: time })
  const pose = capture()
  player.mixer.stopAllAction()
  player.mixer.uncacheRoot(rig.root)
  apply(rest)
  return () => apply(pose)
}

function armRange(node, armJoints) {
  const geometry = node.geometry
  const { index, attributes: { skinIndex, skinWeight } } = geometry
  const { start, count } = geometry.drawRange
  const end = Math.min(index.count, start + count)
  const armVertices = new Uint8Array(skinIndex.count)
  for (let vertex = 0; vertex < skinIndex.count; vertex++) {
    let influence = 0
    for (let slot = 0; slot < 4; slot++) {
      if (armJoints[skinIndex.getComponent(vertex, slot)]) influence += skinWeight.getComponent(vertex, slot)
    }
    armVertices[vertex] = influence > 0.5
  }
  const arms = [], body = []
  for (let i = start; i < end; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2)
    const part = armVertices[a] && armVertices[b] && armVertices[c] ? arms : body
    part.push(a, b, c)
  }
  if (arms.length && body.length) {
    index.array.set(arms, start)
    index.array.set(body, start + arms.length)
    index.needsUpdate = true
  }
  return { geometry, start, count, arms: arms.length }
}

// Compatibility for API 1 callers. Both first-person ranges exclude the torso.
export function eyeDrawRange(mesh) {
  const arm = bone => {
    for (let current = bone; current; current = current.parent)
      if (current.name === 'upperarm_l' || current.name === 'upperarm_r') return true
    return false
  }
  const { arms } = armRange(mesh, mesh.skeleton.bones.map(arm))
  return { arms, body: arms }
}

// Prepare once on a rig with its own geometry. The draw range leaves the pose intact.
export function firstPersonArms({ root, bones, skeleton }) {
  const armNodes = new Set()
  for (const side of ['l', 'r']) bones['upperarm_' + side].traverse((node) => armNodes.add(node))
  const armJoints = skeleton.bones.map((bone) => armNodes.has(bone))
  const meshes = [],
    attachments = []
  function collect(node) {
    if (armNodes.has(node)) return
    if (node.isBone) {
      for (const child of node.children) collect(child)
    } else if (node.isSkinnedMesh) {
      meshes.push(armRange(node, armJoints))
    } else attachments.push(node)
  }
  for (const node of root.children) collect(node)

  let first = false, hidden = []
  return (enabled) => {
    if (first === enabled) return
    first = enabled
    for (const { geometry, start, count, arms } of meshes) {
      geometry.setDrawRange(start, first ? arms : count)
    }
    if (first) {
      hidden = attachments.filter((node) => node.visible)
      for (const node of hidden) node.visible = false
    } else {
      for (const node of hidden) node.visible = true
      hidden = []
    }
  }
}

// Camera-local presentation owns no action clock: capture the pose already
// evaluated by the actor's native mixer, before its world-space gesture.
export function firstPersonViewmodel(rig, clips, { fov = 62, eye = 1.64, setback = 0.12,prepareHandInteractions=[] } = {}) {
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(fov, 1, 0.025, 5)
  camera.position.set(0, eye, -setback)
  camera.rotation.y = Math.PI
  camera.updateMatrixWorld(true)
  const root = cloneSkeleton(rig.root)
  scene.add(root)
  root.position.set(0, 0, 0)
  root.quaternion.identity()
  root.updateMatrixWorld(true)
  const sourceNodes = [], cloneNodes = []
  rig.root.traverse(node => sourceNodes.push(node))
  root.traverse(node => cloneNodes.push(node))
  const pairs = sourceNodes.map((node,i) => [node,cloneNodes[i]])
  const bones = Object.fromEntries(pairs.filter(([node]) => node.isBone).map(([node,copy]) => [node.name,copy]))
  const armNodes = new Set()
  for (const side of ['l','r']) bones['upperarm_'+side].traverse(node => armNodes.add(node))
  const geometries = new Set(), materials = new Map(), masks = []
  for (const [source, node] of pairs) {
    if (!node.isMesh) continue
    masks.push([source,source.layers.mask])
    if (node.isSkinnedMesh) {
      node.geometry = node.geometry.clone()
      geometries.add(node.geometry)
      const {start,arms} = armRange(node,node.skeleton.bones.map(bone => armNodes.has(bone)))
      node.geometry.setDrawRange(start,arms)
      node.visible = arms > 0
    } else node.visible = node.visible && armNodes.has(node)
    if (!node.visible) continue
    const cloneMaterial = material => {
      if (!materials.has(material)) {
        const copy = material.clone()
        copy.onBeforeCompile = material.onBeforeCompile
        copy.customProgramCacheKey = material.customProgramCacheKey
        copy.fog = false
        materials.set(material,copy)
      }
      return materials.get(material)
    }
    node.material = Array.isArray(node.material) ? node.material.map(cloneMaterial) : cloneMaterial(node.material)
    node.castShadow = node.receiveShadow = false
    // Evaluate rigid attachments against the overlay camera (including its
    // temporal jitter). Never test animated skin against a bind-pose sphere.
    const mat = node.material
    node.frustumCulled = !node.isSkinnedMesh && !node.isInstancedMesh &&
      !node.morphTargetInfluences && !Array.isArray(mat) && !mat.displacementMap &&
      !mat.isShaderMaterial && (mat.onBeforeCompile === T.Material.prototype.onBeforeCompile ||
        mat.onBeforeCompile.rigidInstances === true)
  }
  // The overlay has its own rig and identity scene transform. Only share
  // identical opaque rigid leaves, never the arm skin, FX or the world rig.
  const attachments = dynamic(scene, [root], o => o.frustumCulled && !o.children.length &&
    o.layers.mask === 1 && o.matrixWorld.determinant() > 0 && o.material.depthWrite &&
    o.onBeforeRender === T.Object3D.prototype.onBeforeRender)
  attachments()
  const upper = upperBody(bones), gesture = playerGestures(bones,clips)
  for(const profile of prepareHandInteractions)gesture.prepareHandInteraction(profile)
  const ambient = new T.HemisphereLight(0xd9dfff,0x8d6652,2)
  const key = new T.DirectionalLight(0xffedd8,2)
  key.position.set(-1,2,-1)
  scene.add(ambient,key)
  let active = false
  // The item hand rests low; the unoccupied arm follows the sampled body
  // pose. Gait phase, not a second timer, supplies the occasional running
  // arm sweep. A cast/strike/guard raises only its performing hand.
  const carry = createArmCarry()
  const entryBlend = createArmEntryBlend(bones)
  let presentation
  const locomotion = viewmodelLocomotion()
  const roles={l:{},r:{}}
  const contactPoint=new T.Vector3(),contactOrientation=new T.Quaternion()
  const contactPose=new Map()
  function choreograph(dt,gait,input,body) {
    const { armed, magic, guard, charge=0, attacking, casting, attackPhase=0, castPhase=0, swap=0 } = input ?? {}
    const slots=resolveActionHands(input?.actionHands), shared=slots.weapon===slots.magic
    const response=locomotion.update(dt,body,gait,input?.pitch ?? 0)
    for(const side of ['l','r']) {
      const weaponSlot=side===slots.weapon,magicSlot=side===slots.magic
      const occupancy=weaponSlot&&armed?'held':magicSlot&&magic&&!armed?'ready':'free'
      const attack=shared?(armed&&weaponSlot?attackPhase:magic&&!armed&&magicSlot?castPhase:0):(weaponSlot?attackPhase:castPhase)
      const interaction=input?.handInteraction?.activeHands?.includes(side) && magic && (charge>0||casting||castPhase>0)
      const acting=interaction || attack>0 || (shared?((armed&&weaponSlot&&(guard||attacking))||(magic&&!armed&&magicSlot&&(charge>0||casting))):(weaponSlot?guard||attacking:charge>0||casting))
      const role=roles[side]
      role.occupancy=occupancy
      role.acting=acting
      role.phase=interaction?castPhase:attack
      role.carryLead=occupancy==='ready'?response.move*(1-response.sprint):0
      role.equipping=occupancy!=='free' && swap>0
    }
    presentation=carry.update(dt,response,roles,input?.armInfluences)
  }
  const setActive = enabled => {
    active = !!enabled
    for (const [node, mask] of masks) node.layers.mask = active ? 0 : mask
  }
  return {
    scene,camera,root,bones,get active(){ return active },
    resize(aspect) { if (aspect > 0 && camera.aspect !== aspect) {camera.aspect=aspect;camera.updateProjectionMatrix()} },
    setActive,
    // Presentation-only adjustment of the sampled arm; preserve lengths and
    // fingers, with the same anatomical solver as the authored interaction.
    tuckArm(side,offset,gain=1,pole=1) {
      if(!active||!(gain>0)||!bones['hand_'+side]||!offset?.lengthSq())return false
      const hand=bones['hand_'+side],joints=[bones['upperarm_'+side],bones['lowerarm_'+side],hand]
      let origin=contactPose.get(side)
      if(!origin){origin=joints.map(b=>b.quaternion.clone());contactPose.set(side,origin)}
      else{for(let i=0;i<joints.length;i++)joints[i].quaternion.copy(origin[i]);root.updateMatrixWorld(true)}
      hand.getWorldPosition(contactPoint);hand.getWorldQuaternion(contactOrientation)
      upper.articulate(side,contactPoint.add(offset),contactOrientation,gain,{wrist:true,pole})
      root.updateMatrixWorld(true);attachments();return true
    },
    capture(dt,gait,input,grip,body) {
      contactPose.clear()
      for (const [source,node] of pairs) {
        if (source.isBone) {
          node.position.copy(source.position)
          node.quaternion.copy(source.quaternion)
          node.scale.copy(source.scale)
        } else if (source !== rig.root && !source.isMesh) node.visible = source.visible
      }
      root.updateMatrixWorld(true)
      choreograph(dt,gait,input,body)
      gesture(dt,gait,{...input, first:true,camera,pitch:0,yaw:0,presentation})
      entryBlend(dt,roles)
      if (grip) rig.hands.pose(upper)
      input?.toolPose?.({root,bones})
      attachments()
    },
    dispose() {
      setActive(false)
      attachments.dispose()
      for (const geometry of geometries) geometry.dispose()
      for (const material of materials.values()) material.dispose()
      const skeletons = new Set()
      root.traverse(node=>{if(node.isSkinnedMesh)skeletons.add(node.skeleton)})
      for (const skeleton of skeletons) skeleton.dispose()
      root.removeFromParent()
    },
  }
}

// Flight is driven by actual contact, not horizontal input or timers.
// The normalized captured pose follows vertical velocity; landing plays once.
export class FlightPose {
  reset() {
    this.air = this.land = 0
    this.elapsed = 1
    this.flying = false
    this.peak = 0
  }
  constructor() { this.reset() }
  update(dt, body, enabled = true) {
    if (!enabled) return { blend: 0, jump: 0, land: 0, phase: 0, elapsed: 0 }
    const flying = body.grounded === false || (body.grounded == null && body.y > 0.01)
    if (flying && !this.flying) {
      this.peak = Math.max(3.5, body.vy || 0)
      this.land = 0
    }
    if (!flying && this.flying) {
      this.land = 1
      this.elapsed = 0
    }
    this.flying = flying
    this.air += ((flying ? 1 : 0) - this.air) * (1 - Math.exp(-24 * dt))
    if (!flying) {
      this.elapsed += dt
      this.land = 1 - T.MathUtils.smoothstep(this.elapsed, 0.1, 0.42)
      if (this.elapsed >= 0.42) this.land = 0
    }
    const jump = this.air * (1 - this.land), land = this.land
    return { blend: Math.min(1,jump + land), jump, land,
      phase: clamp(0.5 - (body.vy || 0) / Math.max(7, 2 * this.peak), 0, 0.999),
      elapsed: Math.min(0.419, this.elapsed) }
  }
}

// The catalog describes only the licensed clips already shipped. A style can
// select a name, but must not advertise synthesized transitions as new capture.
import { baseContextual, humanMotionCatalog } from './action-catalog.js'
export { humanMotionCatalog }

// One pose owner per rig. Sample the animation before applying anatomical
// layers; save the unmodified source so IK cannot accumulate across frames.
// Ground styles share the same actual-distance clock and airborne state;
// aquatic styles instead submit action weights and a moving support frame.
export function humanMotion({ root, bones, hands }, clips, {
  ground = false, floor = null, scale = 1, player = false, secondary = false, keys,prepareHandInteractions=[],
} = {}) {
  const selected = keys ? Object.fromEntries(keys.map(id => [id, clips[id]])) : clips
  const clip = clipMixer(root, selected)
  const upper = upperBody(bones)
  const feet = floor ? footPlacement(bones) : null
  const layer = secondary ? poseLayer(bones) : null
  const gestures = player ? playerGestures(bones, clips) : null
  if(gestures)for(const profile of prepareHandInteractions)gestures.prepareHandInteraction(profile)
  const newGait = () => new Gait({ walkLength: 1.45, runLength: 2.53, runContact: 0.29 })
  let gait = ground ? newGait() : null
  const flight = ground ? new FlightPose() : null
  const match = ground ? new MotionMatcher(clips) : null
  const offsets = {}, times = {}
  let action
  function restore() { upper.restore(); feet?.restore() }
  function save() { feet?.save(); upper.save() }
  function sample(weights, time, phase, timed = {}) {
    restore()
    clip.pose(weights, time, phase, timed)
    save()
  }
  return {
    get gait() { return gait },
    upper, feet, layer, gestures, hands, actions: clip.actions,
    reset() {
      if (ground) { gait = newGait(); flight.reset() }
      feet?.reset()
      layer?.reset()
      action = undefined
      for (const key of Object.keys(offsets)) delete offsets[key]
    },
    advance(dt, body, { heading = body.facing ?? body.yaw, flying = body.grounded === false ||
      (body.grounded == null && body.y > 0.01), grounded = !flying, flightEnabled = true, axis = body.axisSign ?? 1 } = {}) {
      if (!ground) throw new Error('Ground advancement requires a ground motion style')
      const reset = gait.update(dt, body, scale, heading)
      if (reset) flight.reset()
      if (reset || !grounded) feet?.reset()
      const air = flight.update(dt, { grounded: !flying, vy: body.vy }, flightEnabled && !!clips.jump)
      match.update(gait, dt, reset, flying, axis)
      return { reset, flying, air, strides: match.weights }
    },
    sample,
    // Fade full-body action weights without rewinding actions that are
    // leaving the blend. The game supplies normalized action progress.
    blend(weights, amount, timed) {
      for (const [id, a] of clip.entries) {
        a.weight = T.MathUtils.lerp(a.weight, weights(id), amount)
        a.enabled = a.weight > 0.0001
        if (a.enabled) {
          const time = timed(id, clips[id].duration)
          if (time != null) a.time = time
        }
      }
      restore()
      clip.mixer.update(0)
      save()
    },
    transition(weights, time, next) {
      // Match entry to the current restored skeleton, before applying
      // this frame's contacts. Preserve the clock independently for each clip.
      restore()
      if (action && action !== next) offsets[next] = matchActionEntry(clips[next], bones) - time
      action = next
      for (const id of Object.keys(weights)) {
        const duration = clips[id].duration
        times[id] = ((time + (offsets[id] ?? 0)) % duration + duration) % duration
      }
      clip.pose(weights, time, null, times)
      save()
    },
    contact(targetFloor, balance, contact = null, options = {}) {
      if (!feet) return
      feet.balance(balance, options.gain ?? 1)
      feet.place(targetFloor, contact, options)
    },
  }
}

// Full-body actions and optional upper-body overlays use the same locomotion
// and contact owner. Callers choose an action, normalized progress, gaze,
// targets and support geometry; no gameplay state or physics is mutated here.
export function groundActionMotion(rig, clips, { floor, scale = 1, player = false, sole = [], clock = 0,
  // Only allocate clips for a character's declared intent set. Existing
  // combat actors keep their original eight contextual actions.
  contextual = baseContextual,prepareHandInteractions=[],
} = {}) {
  const { root, bones } = rig
  const selected = new Set(['idle', ...humanMotionCatalog.locomotion, ...contextual])
  for (const key of selected) if (!Object.hasOwn(clips, key)) throw new RangeError('Missing action clip: ' + key)
  const keys = Object.keys(clips).filter(key => selected.has(key))
  const motion = humanMotion(rig, clips, { ground: true, floor, scale, player, secondary: true, keys,prepareHandInteractions })
  const { feet, upper, layer, gestures, actions, hands } = motion
  actions.idle.weight = 1
  root.userData.gait = motion.gait
  let expression = 1, armMotion = 0, talk = 0
  const local = new T.Matrix4(), v = new T.Vector3(), sample = new T.Vector3()
  const apply = (dt, body, {
    action: key = 'idle', progress = 0, loop = false, walking = false, dead = false, grounded = true,
    flying = false, heading = body.facing ?? body.yaw, response = 10,
    upperOverlay = false, strength = 1, gaze, gesture, grip = true,
    fall = 0, stepRise = 0, onContact, presentPose, composeBody, contextWeight = 1,toolPose,
  } = {}) => {
    if (!Object.hasOwn(actions, key)) throw new RangeError('Unknown action for this human motion style: ' + key)
    const amount = 1 - Math.exp(-dt * response)
    clock += dt
    if (key === 'talk') talk += dt
    const { reset, air, strides: matched } = motion.advance(dt, body, { heading, flying, grounded, flightEnabled: !dead, axis: 1 })
    const gait = motion.gait
    if (reset || (!walking && !dead) || (dead && fall <= 0)) layer.reset()
    motion.blend(id => {
      // Optional stationary context blend. Strides and flight keep their native weights.
      if (!walking && !upperOverlay && !dead && contextWeight !== 1 && key !== 'idle' &&
          (id === key || id === 'idle')) {
        const weight = clamp(contextWeight, 0, 1)
        return (id === key ? weight : 1 - weight) * (1 - air.blend)
      }
      const base = walking ? id === 'idle' ? 1-gait.move : (matched[id] || 0)*gait.move
        : Number(id === (upperOverlay ? 'idle' : key))
      return id === 'jump' ? air.jump : id === 'land' ? air.land : base * (1 - air.blend)
    }, amount, (id, duration) => {
      if (id === 'jump') return air.phase * duration
      if (id === 'land') return Math.min(duration, air.elapsed)
      if (strides.includes(id)) return stridePhase(id,gait.phase) * duration
      if (id === 'idle' || id === 'guard' || id === 'talk') return (id === 'talk' ? talk : clock) % duration
      if (id === key) return loop ? clock % duration : clamp(progress, 0, 1) * duration
    })
    if (!player && !dead) {
      const free = strides.reduce((sum, id) => sum + actions[id].weight, actions.idle.weight)
      upper.relax((0.68 - 0.24 * gait.run) * Math.min(1, free), actions.idle.weight)
    }
    // Shoe geometry and rig scale are caller-supplied. Preserve the airborne
    // portion of the run and never reposition the simulation body.
    root.position.y = 0
    if (grounded && feet) feet.balance(gait, walking ? 1 : 0.25)
    root.updateWorldMatrix(true, false)
    bones.ball_l.updateWorldMatrix(true, false)
    bones.ball_r.updateWorldMatrix(true, false)
    if (!dead && !flying && floor) {
      local.copy(root.matrixWorld).invert()
      let bottom = Infinity
      for (const [bone, point] of sole) {
        v.copy(point).applyMatrix4(bone.matrixWorld).applyMatrix4(local)
        bottom = Math.min(bottom, v.y)
      }
      const base = floor(body.x, body.z)
      let drop = 0
      if (grounded && feet) for (const { foot } of feet.legs) {
        sample.setFromMatrixPosition(foot.matrixWorld)
        drop = Math.min(drop, (floor(sample.x, sample.z) - base) / scale)
      }
      if (sole.length) root.position.y = clamp(-Math.min(bottom, 0.16 - 0.14 * gait.run) + drop - 0.038, -0.19, 0.16)
      if (grounded && feet) {
        if(!body.plannedSupport)feet.place(floor, gait, { scale, clearance: 0.005, dt })
        if (walking) {
          const travel = body.travel ?? body.yaw ?? 0
          const ahead = floor(body.x + 0.55 * Math.sin(travel), body.z - 0.55 * Math.cos(travel))
          layer.climb(dt, Math.max((ahead - base) / scale, stepRise), gait)
        }
        if (onContact) for (const [i, { foot, point }] of feet.legs.entries()) {
          sample.setFromMatrixPosition(foot.matrixWorld)
          onContact(i, point, sample, base, scale)
        }
      }
    }
    if (!dead) {
      expression += amount * (strength - expression)
      armMotion += amount * (Number(walking || key === 'idle') - armMotion)
      upper.centerLocomotion(actions.back.weight+actions.right.weight+actions.left.weight)
      if (gaze) upper.look(dt, gaze.yaw, gaze.pitch, expression)
      if (armMotion > 0.001) upper.sway(clock, gait, armMotion)
      composeBody?.(upper)
      presentPose?.(dt, gait,toolPose?{...gesture,toolPose}:gesture, grip, body)
      if (gesture && gestures) gestures(dt, gait, gesture)
      if (grip) hands.pose(upper)
      toolPose?.(rig)
    } else if (floor) layer.fall(dt, floor, T.MathUtils.smoothstep(fall, 0.08, 0.7), scale)
    root.userData.action = key
  }
  apply.reset = (at = 0) => {
    motion.reset()
    upper.reset()
    clock = at
    expression = 1
    armMotion = talk = 0
    root.userData.gait = motion.gait
    // The next authoritative presentation sample writes the new pose.
    // Do not evaluate an extra idle frame during lease acquisition.
    for(const [id,action] of Object.entries(actions)){
      action.weight=Number(id==='idle')
      action.enabled=id==='idle'
      if(action.enabled)action.time=clock%clips.idle.duration
    }
  }
  return apply
}

// Aquatic composition keeps the water/boat simulation outside the skeleton.
// The caller supplies its state, support frame and handhold targets; the
// engine restores the sampled pose, balances, releases and solves contacts.
export function aquaticMotion(rig, clips, deck) {
  const motion = humanMotion(rig, clips, { floor: deck, secondary: true })
  const { feet, upper, layer } = motion
  const balance = { lean: 0, bank: 0, shift: 0 }
  return {
    sample: motion.transition,
    compose(dt, { near, lift, response, frame, roll, pitch, slope = 0, gaze, hold }) {
      const gain = T.MathUtils.smoothstep(lift, 0.9, 1)
      if (gain > 0) {
        balance.lean += response * (clamp(-pitch * 0.65, -0.14, 0.14) - balance.lean)
        balance.bank += response * (clamp(-roll * 0.65, -0.14, 0.14) - balance.bank)
        motion.contact(deck, balance, null, { frame, gain })
      } else {
        feet.reset()
        balance.lean = balance.bank = 0
      }
      if (!near) return
      if (lift < 1) layer.swim(dt, 1-lift, slope)
      else layer.reset()
      upper.look(dt, gaze.yaw, gaze.pitch, 0.74)
      const brace = T.MathUtils.smoothstep(lift, 0.79, 1)
      if (brace > 0 && hold) hold((side, position, orientation) => upper.hold(side, position, orientation, brace))
    },
  }
}

export function landMotion({ root, bones, hands }, clips, floor, player = false, scale = 1, drive = false) {
  const { jump, land } = clips
  const motion = humanMotion({ root, bones, hands }, clips, { ground: true, floor, player, scale,
    keys: ['idle', ...strides, 'jump', 'land', ...(drive ? ['drive'] : [])] })
  const { gestures, feet, upper } = motion

  let air = 0
  const point = new T.Vector3(),
    wrist = new T.Quaternion(),
    angles = new T.Euler()
  const damped = ['pelvis', 'thigh_l', 'calf_l', 'foot_l', 'thigh_r', 'calf_r', 'foot_r'].map(
    (name) => ({ bone: bones[name], p: new T.Vector3(), q: new T.Quaternion() }),
  )
  const weights = {}
  const rest =
    feet &&
    [
      bones.pelvis,
      bones.spine_01,
      bones.spine_02,
      bones.spine_03,
      ...feet.legs.flatMap((leg) => [leg.thigh, leg.calf, leg.foot]),
    ].map((bone) => [bone, bone.quaternion.clone(), bone.position.clone()])
  return {
    reset() {
      motion.reset()
      air = 0
    },
    pose(dt, time, body, detail = true, camera, driving = false) {
      const { reset, flying, air: sample, strides: matched } = motion.advance(dt, body)
      const gait = motion.gait
      air += ((flying ? 1 : 0) - air) * (1 - Math.exp(-18 * dt))
      weights.idle = (1-gait.move)*(1-sample.blend)
      for (const name of strides) weights[name] = matched[name]*gait.move*(1-sample.blend)
      weights.jump = sample.jump
      weights.land = sample.land
      if (drive) {
        weights.drive = Number(driving)
        if (driving) for (const key in weights) if (key !== 'drive') weights[key] = 0
      }
      // Compensate the low-pass filter delay so heel strikes stay on the distance clock.
      const response = 30
      const lag = dt > 0 ? dt / Math.expm1(response * dt) : 0
      const advance = flying ? 0 : (gait.speed * lag) / (gait.matchedLength || gait.length)
      motion.sample(weights, time, (gait.phase + advance + 1) % 1,
        { jump: sample.phase * jump.duration, land: sample.elapsed })
      if (rest && !driving)
        for (const [bone, q, p] of rest) {
          const gain =
            (bone.name.startsWith('spine') ? 0.72 : 0.94) * (1 - gait.move * (1 - air * 0.78)) * (1 - sample.blend)
          bone.quaternion.slerp(q, gain)
          bone.position.lerp(p, gain)
        }
      // Filter the source motion, never the final foot contacts.
      const alpha = reset ? 1 : 1 - Math.exp(-response * dt)
      for (const { bone, q, p } of damped) {
        bone.position.copy(p.lerp(bone.position, alpha))
        bone.quaternion.copy(q.slerp(bone.quaternion, alpha))
      }
      if (feet && detail && !flying) {
        motion.contact(floor, gait, gait, { scale, clearance: 0.005 * scale, dt })
      } else feet?.reset()
      upper.relax(0.68 - 0.24 * gait.run, weights.idle)
      if(!driving)upper.centerLocomotion(weights.back+weights.right+weights.left)
      if (camera && driving) {
        // The wheel is a fixed contact in the driver's frame, independent of free look.
        for (const sign of [-1, 1]) {
          point.set(sign * 0.18, -0.15, -0.48).applyMatrix4(camera.matrixWorld)
          wrist.setFromEuler(angles.set(-1.18, 0, sign * 0.2)).premultiply(camera.quaternion)
          upper.hold(sign > 0 ? 'r' : 'l', point, wrist)
        }
      } else {
        if (camera && gestures) gestures(dt, gait, { camera, pitch: camera.rotation.x })
        hands.pose(upper)
      }
    },
  }
}
export function humanFeatures(rig, source, owned, hairColor = 0x33251e) {
  const detail = rig.mount('Head', 0, 0, 0)
  const hairMaterial = new T.MeshStandardMaterial({ color: hairColor, roughness: 0.92 })
  if(source.headGrid)hairMaterial.color.multiplyScalar(.42)
  const eyeGeometry = source.headGrid?new T.SphereGeometry(1,24,18):new T.SphereGeometry(1,12,10)
  const white = new T.MeshStandardMaterial({ color: 0xe6ded7, roughness: 0.38 })
  if(source.headGrid){
    white.onBeforeCompile=s=>{
      s.vertexShader='varying vec2 lid;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nlid=position.xy;')
      s.fragmentShader='varying vec2 lid;\n'+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
        float edge=smoothstep(.43,.96,abs(lid.x));
        diffuseColor.rgb*=vec3(1.-.15*edge,1.-.31*edge,1.-.32*edge);
        diffuseColor.rgb*=1.-.52*smoothstep(-.12,.36,lid.y+.24*lid.x*lid.x);`)
    }
  }
  const iris = new T.MeshStandardMaterial({ roughness: .32 })
  iris.onBeforeCompile = shader => {
    shader.uniforms.irisTint={value:new T.Color(source.recipe?.look.iris??'#714b30')}
    shader.vertexShader = 'varying vec2 irisUV;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n irisUV = position.xy;')
    shader.fragmentShader = 'uniform vec3 irisTint; varying vec2 irisUV;\n' + shader.fragmentShader.replace(
      '#include <color_fragment>', `#include <color_fragment>
        float r = length(irisUV);
        float angle = atan(irisUV.y,irisUV.x);
        float streak = .12*sin(47.*angle+r*4.)+.07*sin(73.*angle);
        vec3 inner = irisTint*(.82-.48*irisUV.y+streak);
        vec3 dark = vec3(.013,.007,.006);
        diffuseColor.rgb = mix(dark,inner,smoothstep(.34,.45,r)*(1.-smoothstep(.72,.95,r)));
        diffuseColor.rgb*=1.-.48*smoothstep(.12,.81,irisUV.y);
        float glint = 1.-smoothstep(.09,.19,length(irisUV-vec2(-.26,.33)));
        glint+=.52*(1.-smoothstep(.02,.084,length(irisUV-vec2(.30,-.16))));
        diffuseColor.rgb += vec3(.94,.95,1.)*glint;
      `)
  }
  const brows = new T.BufferGeometry()
  brows.setAttribute('position', new T.Float32BufferAttribute(source.brows.points, 3))
  if(source.headGrid){
    const strand=[]
    for(let i=0;i<source.brows.points.length/3;i++)strand.push(Math.floor(i/3)%29/28,(i%3)*.5)
    brows.setAttribute('uv',new T.Float32BufferAttribute(strand,2))
    hairMaterial.transparent=true
    hairMaterial.depthWrite=false
    hairMaterial.onBeforeCompile=s=>{
      s.vertexShader='varying vec2 brow;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nbrow=uv;')
      s.fragmentShader='varying vec2 brow;\n'+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
        float a=brow.x-.058*brow.y*(.37+1.5*brow.x);
        float fiber=sin(a*367.+.95*sin(a*138.));
        diffuseColor.a*=smoothstep(-.06,.21,brow.x+.04*fiber)
          *smoothstep(.0,.24,min(brow.y,1.-brow.y)+.064*fiber);
        diffuseColor.rgb*=.91+.22*fiber;`)
    }
  }
  brows.userData.proceduralBrows=!!source.headGrid
  brows.setIndex(source.brows.indices)
  brows.computeVertexNormals()
  detail.add(new T.Mesh(brows, hairMaterial))
  owned.push(brows)
  for (const p of source.eyes) {
    const eye = new T.Mesh(eyeGeometry, white)
    eye.position.fromArray(p)
    eye.scale.setScalar(.015*(source.detail?1:source.headScale??1))
    detail.add(eye)
    const pupil = new T.Mesh(eyeGeometry, iris)
    pupil.position.set(0, 0, 0.91)
    pupil.scale.set(0.418, 0.418, 0.112)
    eye.add(pupil)
  }
  owned.push(hairMaterial, eyeGeometry, white, iris)
  return detail
}

// The face follows the same rig as the body. Keep headwear on a
// separate socket so hiding it in first person never hides the skeleton.
export function humanHead(rig, source, hair, owned=[], showHair=true) {
  const detail=humanFeatures(rig,source,owned,hair)
  const [x,y]=source.eyes[0]
  const head=rig.mount('Head',0,y-0.015,0)
  const eyes=detail.children.slice(1)
  if(source.headGrid&&showHair){
    const style=hairMesh(source.detail??source,hair,owned)
    if(style)rig.mount('Head',0,0,0).add(style)
  }
  const blinkAt = time => Math.max(0,1-Math.abs((time+Math.abs(x)*20)%4.1-2)/0.09)
  function animate(time, jaw, closure) {
    const blink = closure ?? blinkAt(time)
    for(const eye of eyes) eye.scale.y=eye.scale.x*(1-.94*blink)
  }
  return {head,detail,animate,blinkAt,eyes,brows:detail.children[0]}
}

export { Gait, footPlacement } from './locomotion.js'
export { upperBody, palmOffset } from './upper-body.js'
export { poseLayer } from './pose-layer.js'
export { createArmCarry }

// All visual components share a bind pose. Attach clothing and equipment before
// creating the perspective mask. One motion controller lives for the whole actor.
export function humanCharacter(parent, library, spec, { model = spec.character.model, scale = 1, body = spec.character.body, recipe = spec.character.bodyRecipe, closeup = false } = {}) {
  if(recipe===undefined&&body!==undefined)validateBody(body)
  const base = recipe!==undefined ? compileHumanBody(library,recipe) : body === undefined || !library[model] ? library[model] : generatedVariant(model,body)
  const source = closeup ? base?.detail??base : base
  if (!source || !Number.isFinite(scale) || scale <= 0) throw new RangeError('Invalid humanoid')
  const clips = source.pelvisDelta?retargetClips(library.clips,source):library.clips
  for (const name of spec.actions) if (!clips[name]) throw new RangeError('Missing action: ' + name)
  const rig = humanRig(parent, source)
  const { width = 1, height = 1, depth = 1 } = spec.character.proportions ?? {}
  rig.root.scale.set(scale * width, scale * height, scale * depth)
  function face({ hair=source.recipe?.look.hair??0x33251e, skin, mesh, showHair=true, headScale = 1, owned = [] }) {
    const features = humanHead(rig, source, hair, owned, showHair)
    features.head.scale.setScalar(headScale)
    if (skin != null) articulatedFace(rig, source, features, hair, new T.Color(skin), mesh)
    return features
  }
  function motion(options = {}) {
    const size = (options.scale ?? scale) * height
    switch (spec.character.motion) {
      case 'aquatic': return aquaticMotion(rig, clips, options.floor)
      case 'actions': return groundActionMotion(rig, clips, {
        contextual: spec.actions, sole: solePoints(rig,source.physics), ...options, scale: size,
      })
      case 'ground': return landMotion(rig, clips, options.floor, false, size, spec.actions.includes('drive'))
      default: throw new RangeError('Unknown humanoid motion')
    }
  }
  return { ...rig, source, clips, face, motion, perspective: () => firstPersonArms(rig), viewmodel: options => firstPersonViewmodel(rig, clips, {eye:source.physics?.eye,...options}) }
}

function retargetClips(clips,source){
  return Object.fromEntries(Object.entries(clips).map(([key,clip])=>{
    const tracks=clip.tracks.map(t=>{
      if(t.name!=='pelvis.position')return t
      const moved=t.clone()
      for(let i=0;i<moved.values.length;i++)moved.values[i]+=source.pelvisDelta[i%3]
      return moved
    })
    return [key,new T.AnimationClip(clip.name,clip.duration,tracks,clip.blendMode)]
  }))
}

function solePoints({bones, skeleton},physics) {
  const sole = []
  for (const side of ['l', 'r']) {
    for (const [name, z] of [
      ['foot_', -0.119],
      ['ball_', 0.097],
    ]) {
      const b = bones[name + side]
      const pad=physics?.soles?.[side]
      sole.push([
        b,
        new T.Vector3(pad?.x??(side === 'l' ? 0.11 : -0.11), pad?.floor??0, pad?(name==='foot_'?pad.heel:pad.toe):z).applyMatrix4(
          // The skeleton captures these in model space before scene placement.
          skeleton.boneInverses[skeleton.bones.indexOf(b)],
        ),
      ])
    }
  }
  return sole
}

// A speaking head only needs its own vertices and the neck above the
// cut. Share the rest data across actors, never the live jaw influence.
const heads=new WeakMap()
function faceSection(source) {
  if(heads.has(source))return heads.get(source)
  const result={...source,indices:[],beds:null,nativeNails:null,pivots:null,pattern:null,tissues:null}
  const compact=source.bodyCount>0
  const remap=new Map()
  const fields={points:3,normals:3,joints:4,weights:4,pigment:3,scalp:1,lipTint:1,occlusion:1}
  if(compact)for(const key in fields)result[key]=[]
  function copy(id){
    if(!compact)return id
    if(remap.has(id))return remap.get(id)
    const index=remap.size
    remap.set(id,index)
    for(const key in fields)for(let j=0;j<fields[key];j++){
      result[key].push(source[key][id*fields[key]+j]??0)
    }
    return index
  }
  const above=id=>source.pattern?source.pattern[id*3+1]>source.reference.headCut:source.points[id*3+1]>source.headCut
  for(let i=0;i<source.indices.length;i+=3){
    const a=source.indices[i],b=source.indices[i+1],c=source.indices[i+2]
    if(above(a)&&above(b)&&above(c))result.indices.push(copy(a),copy(b),copy(c))
  }
  heads.set(source,result)
  return result
}
function articulatedFace({ root, skeleton }, source, features, hair, tone, mesh) {
  const face=mesh??bodyMesh(root,skeleton,faceSection(source),{
    fullHead:true, hair:new T.Color(hair), color:()=>tone
  })
  const position=face.geometry.attributes.position
  const delta=new Float32Array(position.count*3)
  const eyeY=source.eyes[0][1]
  const headScale=source.headScale??1
  const reference=mesh?(source.pattern?source.reference:source):faceSection(source)
  const mouthPoints=mesh&&source.pattern?source.pattern:reference.points
  const mouth=reference.mouthDrop
  for(let i=0;i<position.count;i++){
    if(source.headGrid&&Number.isFinite(mouth)){
      const j=i*3, points=mouthPoints
      const x=Math.abs(points[j]), down=reference.eyes[0][1]-points[j+1]
      // Keep the upper lip anchored. Fade the pull through the chin and
      // toward the cheeks so neither the eyes nor the neck cut move.
      const weight=T.MathUtils.smoothstep(down,mouth-.001,mouth+.009)*
        (1-T.MathUtils.smoothstep(down,mouth+.026,mouth+.061))*
        T.MathUtils.smoothstep(points[j+2],.018,.066)*
        (1-T.MathUtils.smoothstep(x,.018,.054))
      delta[j+1]=-.009*weight*headScale
    }else{
      const down=(eyeY-position.getY(i))/headScale
      const weight=(1-T.MathUtils.smoothstep(down,.099,.15))*T.MathUtils.smoothstep(down,.033,.065)*
        T.MathUtils.smoothstep(position.getZ(i),.015,.065)
      delta[3*i+1]=-.009*weight*headScale
    }
  }
  face.geometry.morphTargetsRelative=true
  // The speaking channel stays at index zero. A full-body mesh also has
  // independent limb targets, with a matching normal for each position.
  const morphs=face.geometry.morphAttributes
  if(!mesh&&source.headGrid){
    morphs.position=facialTargets(faceSection(source)).map(u=>{
      const a=new T.BufferAttribute(u.delta,3)
      a.name=u.id
      return a
    })
  }
  const jaw=new T.BufferAttribute(delta,3)
  jaw.name='jaw'
  if(morphs.position?.[0]?.name==='jaw')morphs.position[0]=jaw
  else {
    morphs.position=[jaw,...(morphs.position??[])]
    if(morphs.normal)morphs.normal.unshift(new T.BufferAttribute(new Float32Array(delta.length),3))
  }
  face.updateMorphTargets()
  const blink=features.animate
  const mouthOpening=mouthOpenings.get(face)
  features.jaw=face
  features.animate=(time,jaw=0,closure,expression={})=>{
    blink(time,jaw,closure)
    face.morphTargetInfluences[0]=clamp(jaw,0,1)
    if(mouthOpening)mouthOpening.value=face.morphTargetInfluences[0]*(1-clamp(expression.press??0,0,1))
    for(const key of ['jaw','blink','smile','purse','brow','frown','press','stretch','cheek']){
      const i=face.morphTargetDictionary['expression_'+key]
      if(i===undefined)continue
      const value=key==='jaw'?jaw:key==='blink'?(closure??features.blinkAt(time)):expression[key]??0
      face.morphTargetInfluences[i]=clamp(value,0,1)
    }
    features.brows.position.y=.003*clamp(expression.brow??0,0,1)*(source.headScale??1)
  }
}
