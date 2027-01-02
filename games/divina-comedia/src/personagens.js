import { createBodySupport, humanoidBody } from '@travessia/engine/articulated-body'
import { createPoseClock } from '@travessia/engine/pose-clock'
import { createFacialPresentation } from '@travessia/engine/facial'
import { effigy } from './efigies.js'
import { followHeading,posturePresentation,createQuadrupedPresentation,extendedCreatureProfile,proportionHumanoid,creatureArmProportion,createQuadrupedRisePresentation,createTerminalSidePose } from '@travessia/engine'
import { humanRig,bodyMesh,fixedClipPose } from '@travessia/engine/humans'
import { pilgrimSword } from './ourivesaria.js'
import { outfit } from './corpo.js'
import { gameSpec } from '../game.js'
import * as T from '@travessia/engine/three'
import { group, PI } from './arte.js'
import { ground, clamp } from './mundo.js'

const gilded = '@#e3aa53',
  iron = '@#566275',
  leather = '#38251f',
  ink = '#181b25'
function sword(a, p) {
  const root = group(p)
  const mesh = a.mesh.bind(a, root)
  mesh('rod', leather, 0, -0.134, 0, 0.03, 0.28, 0.03)
  mesh('diamond', gilded, 0, -0.288, 0, 0.057, 0.078, 0.053)
  for (let i = 0; i < 6; i++) mesh('rod', gilded, 0, -0.033 - i * 0.04, 0, 0.032, 0.007, 0.032)
  for (const s of [-1, 1]) {
    a.beam(root, [0, 0, 0], [0.173 * s, 0.042, 0], 0.027, gilded)
    a.beam(root, [0.155 * s, 0.034, 0], [0.234 * s, 0.116, 0], 0.024, gilded, 'spike')
    mesh('diamond', gilded, s * 0.145, 0.042, 0, 0.029, 0.049, 0.032)
    a.panel(
      root,
      [
        [0, 0.024, 0.019],
        [0.056 * s, 0.08, 0],
        [0.037 * s, 0.81, 0],
        [0, 1.07, 0],
      ],
      s === 1 ? '@#e0ecf1' : '@#849aab',
    )
    a.panel(
      root,
      [
        [0.056 * s, 0.08, 0],
        [0.048 * s, 0.14, 0.006],
        [0.03 * s, 0.8, 0.005],
        [0, 1.07, 0],
        [0.037 * s, 0.81, 0],
      ],
      '!#e7faff',
    )
    a.panel(
      root,
      [
        [0, 0.016, -0.02],
        [0.056 * s, 0.08, 0],
        [0.037 * s, 0.81, 0],
        [0, 1.07, 0],
      ],
      iron,
    )
  }
  mesh('diamond', gilded, 0, 0.023, 0.012, 0.081, 0.115, 0.036)
  mesh('diamond', '!#f96824', 0, 0.025, 0.05, 0.03, 0.044, 0.018)
  return root
}
function face(a, head, id, robe, trim,player) {
  const hair = ['#33221c', '#673918', '#a59482', '#311b18', '#dbccab'][id]
  const mesh = a.mesh.bind(a)
  head.position.y += 0.057
  head.scale.set(1.08, 0.92, 0.94)
  // Draped hood, with a recessed lining and a raised hem around the opening.
  const rim = [],
    pos = [],
    tri = []
  for (let i = 0; i <= 48; i++) {
    const t = (i * 2 * PI) / 48,
      x = Math.sin(t),
      y = Math.cos(t)
    const arch = 0.129 + 0.014 * y + 0.012 * Math.abs(x)
    for (let j = 0; j <= 12; j++) {
      const q = j / 12,
        fold = Math.sin(12 * t + q * 2) * 0.004
      const r = Math.sin(q * PI) * 0.045 + fold - q * q * 0.117
      const v = new T.Vector3(
        x * (arch + r),
        y * (0.19 + r) + 0.01 - q * 0.04,
        0.084 + 0.037 * y - q * 0.31 + fold,
      )
      if (!j) rim.push(v)
      pos.push(...v.toArray())
      const k = i * 13 + j
      if (i && j) tri.push(k - 14, k - 1, k, k - 14, k, k - 13)
    }
  }
  const hood = new T.BufferGeometry()
  hood.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  hood.setIndex(tri)
  hood.computeVertexNormals()
  const fabric = a.mat(robe).clone()
  fabric.side = T.DoubleSide
  hood.setAttribute(
    'uv',
    new T.Float32BufferAttribute(
      pos.flatMap((v, i) => (i % 3 === 0 ? [v * 2 + 0.5, pos[i + 1] * 2 + 0.5] : [])),
      2,
    ),
  )
  mesh(head, hood, fabric, 0, 0, 0)
  const path = new T.CatmullRomCurve3(rim.slice(0, -1), true)
  mesh(head, new T.TubeGeometry(path, 72, 0.012, 8, true), robe, 0, 0, 0)
  mesh(head, new T.TubeGeometry(path, 72, 0.0026, 5, true), trim, 0, 0, 0.011)
  if(player)return
  for (const side of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      const u = i / 6
      mesh(
        head,
        'ball',
        hair,
        side * (0.11 - 0.084 * u * u),
        0.022 + u * 0.119,
        0.051 + 0.041 * u,
        0.025,
        0.052,
        0.029,
      ).rotation.z = side * (u + 0.12)
      if (id === 0 || id === 4)
        mesh(
          head,
          'ball',
          trim,
          side * (0.125 - 0.087 * u * u),
          0.041 + u * 0.106,
          0.083 + 0.03 * u,
          0.009,
          0.027,
          0.006,
        ).rotation.z = side * (u + 0.55 + (i % 2) * 0.7)
    }
  }

}
function humanoid(a, root, m, region) {
  const player = m.kind === 'player',
    enemy = m.kind !== 'friend' && !player,
    id = enemy ? 5 : m.face
  const robe = m.witch?'#315057':player
    ? m.bodyRecipe?.outfit?.fabric??gameSpec.assets[gameSpec.character.outfit].robe
    : ['#243e56', '#f0debe', '#482c26', '#741929', '#f0e7d4', m.ranged ? '#4b2035' : '#302b40'][id]
  const frost = m.kind === 'Carcereiro'
  const glow = m.boss ? (frost ? '!#78eaff' : '!#edabff') : '!#ff742b'
  const trim = m.boss ? (frost ? '@#95dfff' : gilded) : enemy ? '@#8c603f' : player&&m.bodyRecipe?.outfit?'@'+m.bodyRecipe.outfit.trim:gilded
  const { head, back, bones, hands, run, animateFace, createViewmodel,rig,source,features,surface } = outfit(a, root, m, id, robe, trim, region)
  const mesh = a.mesh.bind(a)
  if (!enemy && !player && !m.still) {
    const staff = group(back, 0.025, -0.411, -0.139)
    staff.rotation.z = 0.459
    mesh(staff, 'rod', leather, 0, 0, 0, 0.021, 1.58, 0.021)
    for (const y of [0.626, 0.67, 0.758, -0.775])
      mesh(staff, 'rod', gilded, 0, y, 0, 0.027, 0.025, 0.027)
    mesh(staff, 'diamond', '!#ffe8ad', 0, 0.83, 0, 0.038, 0.094, 0.038)
    a.glow(staff, '#ffb640', 0, 0.847, 0.013, 0.41)
  }
  const faceRoot = group(head, 0, -0.057, 0)
  if (!enemy&&(!player||!m.bodyRecipe||m.bodyRecipe.outfit?.hood)) face(a, faceRoot, id, robe, trim, player)
  head.scale.setScalar(enemy ? 0.79 : 0.734)
  if(m.witch){
    mesh(head,'rod','#273346',0,.19,0,.44,.045,.44)
    mesh(head,'spike','#324159',-.035,.41,0,.265,.52,.265).rotation.z=.17
    mesh(head,'rod',gilded,0,.24,0,.224,.038,.224)
    mesh(head,'diamond','!#91ffe4',0,.245,.229,.044,.068,.034)
  }
  if (enemy) {
    mesh(head, 'ball', iron, 0, 0, -0.01, 0.145, 0.185, 0.156)
    mesh(head, 'diamond', trim, 0, 0, 0.153, 0.04, 0.157, 0.052)
    for (const s of [-1, 1]) {
      mesh(head, 'ball', glow, s * 0.058, 0.021, 0.146, 0.046, 0.012, 0.016).rotation.z = s * 0.34
      mesh(head, 'diamond', trim, s * 0.064, 0.065, 0.128, 0.099, 0.042, 0.043).rotation.z =
        s * 0.34
      mesh(head, 'diamond', iron, s * 0.066, -0.07, 0.11, 0.078, 0.127, 0.051).rotation.z =
        -s * 0.28
      a.beam(head, [0.092 * s, 0.078, 0], [s * 0.273, 0.391, -0.145], 0.075, trim, 'spike')
    }
    if (!m.ranged) {
      const blade = sword(a, bones.hand_r)
      hands.hold('r', blade, 0.026)
      blade.position.set(0, 0, 0.118)
      blade.rotation.x = PI / 2
      blade.scale.setScalar(0.88)
    }
  }
  if (player) {
    const blade = pilgrimSword(a, bones.hand_r)
    blade.name = 'Espada do peregrino'
    hands.hold('r', blade, 0.026)
    blade.position.set(0, 0, 0.118)
    blade.rotation.x = PI / 2
    blade.scale.setScalar(0.88)
    const ember = group(bones.hand_l, 0.06, 0.09, 0.068)
    ember.name = 'Chama'
    group(bones.hand_r, -0.06, 0.09, 0.068).name = 'Chama suporte'
    head.name = 'Capuz'
    back.name = 'Manto'
  }
  if ((!enemy && !player&&!m.witch) || m.boss)
    mesh(head, 'ring', enemy ? glow : '!#f7cd6e', 0, 0.085, -0.185, m.boss ? 0.375 : 0.263)
  const wings = []
  if (m.boss)
    for (const s of [-1, 1]) {
      const wing = group(back, s * 0.21, -0.02, -0.08)
      wings.push(wing)
      for (let j = 0; j < 8; j++) {
        if (frost) {
          a.beam(
            wing,
            [0, 0, 0],
            [s * (0.46 + j * 0.098), 0.96 - j * 0.19, -0.55],
            0.12,
            j % 2 ? iron : trim,
            'spike',
          )
        } else {
          const w = (j - 3.5) * 0.34
          const gem = mesh(
            wing,
            'diamond',
            j % 3 === 0 ? glow : trim,
            s * Math.cos(w) * 0.84,
            Math.sin(w) * 0.9,
            -0.32,
            0.082,
            0.26,
            0.06,
          )
          gem.rotation.z = s * (w - PI / 2)
        }
      }
    }
  const cloth = new T.PlaneGeometry(1, 1, 24, 14)
  const verts = cloth.attributes.position
  const mat = a.mat(robe).clone()
  mat.side = T.DoubleSide
  mesh(back, cloth, mat, 0, 0, 0).visible=m.bodyRecipe?.outfit?.cape!==false
  let last = 0,
    flow = 0
  let facial, expression, expressionHandle
  const viewmodel = player && !m.fitting ? createViewmodel() : null
  const animate = (t, swing, step, speech, talking, first) => {
    const dt = Math.min(0.12, t - last)
    last = t
    run(dt, talking, first)
    if (m.boss) {
      const open =
        m.hp <= 0
          ? 0.08
          : m.stun > 0
            ? 0.36
            : m.duel.pending || m.wind > 0
              ? 1.2
              : 0.73 + 0.11 * m.phase
      for (const wing of wings) {
        const sign = Math.sign(wing.position.x)
        wing.scale.x = T.MathUtils.lerp(wing.scale.x, open, 1 - Math.exp(-dt * 7))
        wing.rotation.y = sign * (0.18 + 0.14 * Math.sin(2 * t))
        wing.rotation.z = sign * ((m.phase - 1) * 0.14 + Math.sin(t * 2.3) * 0.09)
      }
    }
    if(talking&&features&&!facial)facial=createFacialPresentation(features,{brows:false})
    if(facial){
      const mood=talking?(m.hurt>0?'pain':m.witch?'focus':'smile'):null
      if(mood!==expression || (mood&&!facial.active)){
        if(expressionHandle)facial.cancel(expressionHandle)
        expression=mood
        expressionHandle=mood&&facial.active<8?facial.play({version:1,layers:[
          {emotion:mood,intensity:.55,duration:120}
        ]}):null
      }
      facial.step(Math.max(0,dt),{time:t,speech:typeof speech==='number'?{level:speech}:speech})
    }else animateFace?.(t,typeof speech==='number'?speech:0)
    flow = T.MathUtils.lerp(flow, Math.min(m.moving, 4), 1 - Math.exp(-dt * 6))
    const length = enemy ? 0.82 : 1.16
    for (let n = 0; n < verts.count; n++) {
      const x = (n % 25) / 12 - 1,
        u = Math.floor(n / 25) / 14
      const wave = Math.cos(x * 16 + u * 1.5 + Math.sin(t * 2 - u * 4) * u) * (0.019 + u * 0.013)
      verts.setXYZ(
        n,
        x * (0.21 + 0.19 * u) + u * u * Math.sin(t * 2.3) * 0.026,
        -u * length + 0.042 * x * x * u,
        0.09 * x * x -
          0.025 -
          wave -
          0.135 * u -
          u * u * (0.1 + flow * 0.085 + Math.sin(t * 2.4 - u * 4) * 0.037),
      )
    }
    verts.needsUpdate = true
    cloth.computeVertexNormals()
  }
  animate.viewmodel = viewmodel
  // The host uses this existing rig only for the explicitly selected pilot.
  animate.articulated={rig,source,features,surface,get poseClock(){return last},get mesh(){
    let skin
    rig.root.traverse(o=>{if(o.isSkinnedMesh&&o.skeleton===rig.skeleton&&
      (!skin||o.geometry.attributes.position.count>skin.geometry.attributes.position.count))skin=o})
    return skin
  }}
  animate.reset=()=>{
    last=0
    flow=0
    facial?.neutralize(true)
    expression=expressionHandle=null
    run.reset?.()
  }
  animate.dispose=()=>facial?.dispose()
  return animate
}
// Native original humanoid creature, shared by the four selected archetypes.
function creatureModel(a,parent,m,field) {
  parent.name=m.kind
  const source=proportionHumanoid(a.tex.actors.man,creatureArmProportion),rig=humanRig(parent,source)
  const palette={'onça':['#555866','#2e3038','#e6a24c'],'leão':['#635449','#332d2b','#e8bd68'],'loba':['#4f626d','#303b46','#a7d2d9'],'Fome da Loba':['#424a52','#241e20','#ff8b35']}[m.kind]
  const skinColor=new T.Color(palette[0]),cloth=new T.Color(palette[1])
  const mesh=bodyMesh(rig.root,rig.skeleton,source,{fullHead:true,color:(x,y,z)=>y>1.35||Math.abs(x)>.46||y<.11?skinColor:cloth})
  for(const eye of source.eyes){const socket=rig.mount('Head',...eye);a.mesh(socket,'small','!'+palette[2],0,0,.004,.029,.012,.018)}
  const seatedClip=a.tex.actors.clips['sit-idle'],sampleSeated=seatedClip?fixedClipPose(rig,seatedClip,seatedClip.duration*.25):undefined
  const floor=(x,z)=>ground(field,x,z)+(m.support||0)+(m.deck||0)
  const crouch=a.tex.actors.clips['crouch-idle'],fold=a.tex.actors.clips['sit-idle']
  // Only presentation: the same seated gameplay state and rest timer now
  // use a supported crouch instead of lowering the pelvis to the ground.
  const sampleCrouched=fixedClipPose(rig,crouch,crouch.duration*.25)
  const profile=m.boss?extendedCreatureProfile:{...extendedCreatureProfile,restCrouch:{hipHeight:.36,hipForward:-.06,handX:.28,handZ:.48,footX:.19,footZ:.16,enterSeconds:.38,leaveSeconds:.24}}
  const native=createQuadrupedPresentation({rig,mesh,floor,profile,sampleSeated,sampleCrouched})
  const pilot=typeof __TEST__!=='undefined' && __TEST__ &&
    new URLSearchParams(globalThis.location?.search).get('articulated')==='1'
  let support, surfaces
  let last=0,lastId=null,lastState=null,entered=0,wasRise=false,hasLivingPose=false
  const upright=createQuadrupedRisePresentation({rig,mesh,floor,quadruped:native,clips:a.tex.actors.clips})
  const terminal=createTerminalSidePose({rig,mesh,floor,sampleCrouched:fixedClipPose(rig,crouch,crouch.duration*.25),sampleFoldedArms:fixedClipPose(rig,fold,fold.duration*.25)})
  const presentation=posturePresentation({create:()=>({sample:frame=>{
    const rising=['rise','cast','return'].includes(frame.state)
    if(!rising&&wasRise)upright.reset()
    const eligible=pilot && frame.dt>0 && !rising && !m.hurt && !m.wind && !m.swing && !m.deck &&
      !m.stun && ['seated','alert','patrol','chase'].includes(frame.state)
    if(eligible && field.surfaces!==surfaces){
      surfaces=field.surfaces
      support=surfaces?createBodySupport({rig,recipe:humanoidBody(rig,{hands:true}),
        surfaces,contacts:native.contacts,skinClearance:native.skinClearance}):null
    }
    if(!eligible)support?.reset()
    let result=rising?upright.apply({...frame,progress:frame.progress??0,marker:frame.actionMarker??.5}):native.apply({...frame,progress:frame.progress??0},eligible?support:null)
    if(!result.available)result=native.apply({state:'patrol',distance:frame.distance,speed:0,progress:0})
    wasRise=rising;parent.userData.creatureContacts=result
  },dispose:()=>{terminal.dispose();upright.dispose();native.dispose()}})},rig)
  const animate=t=>{
    const dt=Math.max(0,Math.min(.12,t-last));last=t
    if(m.id!==lastId){support?.reset();terminal.reset();upright.reset();native.reset();lastState=null;lastId=m.id;wasRise=false;hasLivingPose=false}
    // The existing Guardian owns telegraphs, hits, dash and stages; only its
    // presentation maps that authoritative state onto the new body.
    let frame=m.postureFrame
    if(m.boss){
      const state=m.hp<=0||m.hurt>0||m.stun>0?'recover':m.duel.run?'chase':m.duel.cast?'alert':m.wind>0||m.swing>0?'attack':m.moving>1.25?'chase':'patrol'
      if(state!==lastState){entered=t;lastState=state}
      const progress=m.duel.cast?clamp(1-(m.duel.cast.at-field.time)/1.35,0,1):state==='attack'?clamp((t-entered)/.78,0,1):0
      frame={state,elapsed:Math.max(0,t-entered),progress}
    }
    if(m.hp<=0){
      // Never reset the live rig into bind pose before laying it down. A
      // pooled actor killed before its first render gets its real neutral
      // articulated posture, not an upright T-pose.
      if(!hasLivingPose){native.apply({state:'patrol',distance:m.postureDistance||0,speed:0,progress:0});hasLivingPose=true}
      parent.userData.creatureContacts=terminal.apply(1-m.fall/1.12)
      return
    }
    if(frame){presentation.sample(frame,{dt,speed:Math.max(0,m.moving||0),distance:m.postureDistance||0});hasLivingPose=true}
  }
  animate.reset=()=>{support?.reset();terminal.reset();upright.reset();native.reset();last=0;lastId=null;lastState=null;wasRise=false;entered=0;hasLivingPose=false}
  animate.dispose=()=>presentation.dispose()
  return animate
}
export function model(scene, a, m, i) {
  const root = group(scene),
    body = group(root)
  const size = m.boss ? 2.03 : m.kind === 'leão' ? 1.24 : 1
  body.scale.setScalar(size)
  const animate = m.creatureVisualKey
    ? creatureModel(a,body,m,i)
    : m.duel?.spec
      ? effigy(a, body, m)
      : humanoid(a, body, m, i)
  const shadow = a.mesh(
    root,
    new T.PlaneGeometry(2.25, 2.25),
    new T.MeshBasicMaterial({
      color: 0x040208,
      map: a.tex.light,
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
    }),
    0,
    0.045,
    0,
    size,
  )
  shadow.rotation.x = -PI / 2 + (i.i === 4 ? 0.22 : 0)
  // An enemy telegraph is a world-space cue. On the player, the same
  // head-sized additive billboard can fill the entire nearby FP camera.
  // Player hit feedback is camera impulse + existing health HUD, not a tint.
  const signal = m.kind === 'player' ? null :
    a.glow(root, '#ff4617', 0, (m.beast ? 1.13 : 1.56) * size, 0.1, 2.7 * size)
  if (signal) signal.name = 'Sinal de combate'
  const frost = a.glow(root, '#60cdff', 0, size, 0, 3.5 * size)
  if (m.kind === 'player') root.name = 'Peregrino'
  let sharedPoseClock=null
  const run = (t, speaking, talking, full = true, frozenRoot=false, physicalSampling=false) => {
    if (m.hp <= 0 && m.fall <= 0) {
      root.visible = false
      animate.viewmodel?.setActive(false)
      return
    }
    // The fixed owner starts from the actual last pose sample, which can
    // be newer than the renderer's slot timestamp. Reusing the same rig
    // during a new lease must not rewind its gait or animation clock.
    if(physicalSampling){
      sharedPoseClock??=createPoseClock(animate.articulated.poseClock)
      t=sharedPoseClock.fixed(t)
    }else if(sharedPoseClock)t=sharedPoseClock.presentation(t)
    if(!frozenRoot){
    root.position.set(m.x, ground(i, m.x, m.z), m.z)
    const heading =
      m.kind === 'player'
        ? m.yaw +
          (m.travel != null && m.moving > 0.1 && !m.aim && m.swing <= 0 && m.cast <= 0 && !m.shield
            ? 0.38 * Math.sin(m.travel - m.yaw)
            : 0)
        : m.moving > 0.1 && !m.beast && m.swing <= 0 && m.travel != null
          ? m.travel
          : m.yaw
    const target = PI - heading
    if (body.userData.ready) {
      const dt = Math.max(0, t - body.userData.time)
      if (m.kind === 'player') body.rotation.y = followHeading(body.rotation.y, target, dt)
      else {
        const delta = target - body.rotation.y
        body.rotation.y += Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - Math.exp(-dt * 13))
      }
    } else body.rotation.y = target
    if(m.kind==='player'&&m.swordFrame){
      const desired=PI-m.swordFrame.yaw,delta=desired-body.rotation.y
      body.rotation.y+=Math.atan2(Math.sin(delta),Math.cos(delta))*m.swordFrame.weight
    }
    body.userData.ready = true
    body.userData.time = t
    const tilt = !m.creatureVisualKey && m.beast && m.hp <= 0 ? clamp(1 - m.fall, 0, 1) : 0
    body.rotation.x = tilt * 1.48 - (m.creatureVisualKey ? 0 : Math.max(0, m.hurt) * 0.62)
    body.position.y = (m.y || 0) + (m.support || 0) + (m.deck || 0) - tilt * tilt * 1.4
    }
    if(m.creatureVisualKey||physicalSampling)root.updateMatrixWorld(true)
    const step = Math.sin(m.cycle) * Math.min(0.55, m.moving * 0.21)
    animate(t, Math.sin(PI * clamp(m.swing / 0.48, 0, 1)), step, speaking, talking, !full)
    // The new upright cast is telegraphed by its pose, not a body-sized
    // red aura. Preserve normal bite, damage and all other enemy cues.
    if (signal) signal.visible = (m.wind > 0 && !['rise','cast','return'].includes(m.postureFrame?.state)) || m.hurt > 0 || !!(m.creatureVisualKey && m.duel?.cast)
    frost.visible = m.stun > 0
  }
  if(animate.articulated)run.articulated={rig:animate.articulated.rig,source:animate.articulated.source,features:animate.articulated.features,surface:animate.articulated.surface,get poseClock(){return animate.articulated.poseClock},get mesh(){return animate.articulated.mesh},sampleFixed(dt,speaking,talking,full=true,frozenRoot=false){
    return run(dt,speaking,talking,full,frozenRoot,true)
  },place(actor,headingDelta){
    // The generic articulated handoff supplies the solved world heading.
    if(headingDelta!=null){
      body.rotation.y+=headingDelta
      actor.yaw=PI-body.rotation.y
    }
    root.position.set(actor.x,ground(i,actor.x,actor.z),actor.z)
    body.position.y=actor.y+(actor.support||0)+(actor.deck||0)
    root.updateMatrixWorld(true)
  }}
  run.viewmodel = animate.viewmodel
  run.dispose = animate.dispose
  run.reset=()=>{root.visible=true;body.userData.ready=false;sharedPoseClock=null;animate.reset?.()}
  return run
}
