import { gameSpec } from '../game.js'
import { bindHumanoidBody } from '@travessia/engine/articulated-body'
import { swordPoseFor } from './sword-lunge.js'
import { spellInteraction, spellActionHands,brasaGameplayInteraction,brasaReadyInteraction } from './spell-presentation.js'
import { spellState } from './spell-state.js'
import * as T from '@travessia/engine/three'
import { vambrace } from './ourivesaria.js'
import { group, PI } from './arte.js'
import { createRigWardrobe, createRigSkinCache } from '@travessia/engine/garments'
import { clamp, ground } from './mundo.js'
import {
  humanCharacter,
  bodyMesh,
} from '@travessia/engine/humans'
export { actors } from '@travessia/engine/humans'
import { pilgrimClips } from './procedural-pilgrim.js'

// Aim the mounted tip at the authored arc in model space. Coordinated
// lunges own their complete pose and contact track and bypass this layer.
function guideBlade({root,bones:{hand_r:hand}},phase){
  const curve=gameSpec.strike.curve
  const gain=T.MathUtils.smoothstep(phase,.19,curve[0][0])*(1-T.MathUtils.smoothstep(phase,curve.at(-1)[0],.81))
  if(!gain)return
  const blade=hand.getObjectByName('Espada do peregrino')
  if(!blade)return
  let i=1
  while(i<curve.length-1&&curve[i][0]<phase)i++
  const [a,low]=curve[i-1],[b,high]=curve[i],yaw=low+(high-low)*clamp((phase-a)/(b-a),0,1)
  const start=root.worldToLocal(hand.getWorldPosition(new T.Vector3()))
  const tip=root.worldToLocal(blade.localToWorld(new T.Vector3(0,1.07,0))).sub(start)
  const line=new T.Vector3(-Math.sin(yaw),0,Math.cos(yaw))
  start.y-=1.55
  const d=start.dot(line)
  const target=line.multiplyScalar(d+Math.sqrt(Math.max(0,d*d+tip.lengthSq()-start.lengthSq()))).sub(start)
  const parent=root.getWorldQuaternion(new T.Quaternion()).invert().multiply(hand.parent.getWorldQuaternion(new T.Quaternion()))
  const delta=new T.Quaternion().setFromUnitVectors(tip.normalize(),target.normalize())
  const aimed=parent.clone().invert().multiply(delta).multiply(parent).multiply(hand.quaternion)
  hand.quaternion.slerp(aimed,gain)
}
function motion(rig, m, region, shadows) {
  const {root}=rig
  const pilot=m.kind==='player' && typeof __TEST__!=='undefined' && __TEST__ &&
    new URLSearchParams(globalThis.location?.search).get('articulated')==='1'
  let controller, surfaces
  const scale = m.boss ? 2.03 : 1
  const pose = rig.motion({ player: m.kind === 'player', scale,prepareHandInteractions:m.kind==='player'?[brasaReadyInteraction]:[],
    floor: (x,z) => ground(region,x,z)+(m.support||0), clock: Math.abs(m.id ?? m.face ?? 0)*0.31 })
  const onContact=(i, point, foot, base, scale)=>{
    const {shade}=shadows[i]
    shade.position.set(point.x-m.x,point.y-base+0.025,point.z-m.z)
    shade.material.opacity=clamp(1.15-((foot.y-point.y)*4)/scale,0,0.85)
  }
  const apply = (dt, speaking, viewmodel) => {
    const friend = m.kind === 'friend',
      player = m.kind === 'player',
      spell = friend || m.ranged || m.firing || (player && m.cast > 0)
    const duration = m.boss ? 0.78 : m.ranged ? 0.72 : 0.52
    const active = m.swing > 0 || (player && m.cast > 0)
    const wind = m.wind > 0
    const speed = m.moving / (m.boss ? 2 : 1)
    const dead = m.hp <= 0
    const phase = 1 - clamp(m.wind / duration, 0, 1)
    const key = dead
      ? 'death'
      : wind
        ? spell
          ? 'prepare'
          : 'attack'
        : active
          ? spell
            ? 'cast'
            : 'attack'
          : m.hurt > 0
            ? 'hit'
            : m.shield
              ? 'guard'
              : speed > 0.1
                ? speed > 2.9
                  ? 'run'
                  : 'walk'
                : speaking
                  ? 'talk'
                  : !friend && m.awake && !m.ranged
                    ? 'guard'
                    : 'idle'
    const gesture = player && (key === 'attack' || key === 'cast' || key === 'guard')
    const walking = key === 'walk' || key === 'run' || (gesture && speed > 0.1)
    const grounded = !dead && (m.grounded ?? !(m.y > 0)) && !(m.dash > 0) && !m.deck
    const flying = !dead && !m.deck && (m.grounded === false || (m.grounded == null && m.y > 0.01))
    const heading=PI-root.parent.rotation.y
    const progress = key === 'death' ? 1-m.fall/1.12
      : key === 'prepare' ? phase : key === 'hit' ? 1-m.hurt/0.33
      : key === 'cast' ? 1-m.swing/(friend?0.48:0.38)
      : wind ? 0.273*phase : 0.273+0.727*(1-m.swing/0.38)
    const basePose=()=>pose(dt,m,{
      action:key, progress, walking, dead, grounded, flying, heading, upperOverlay:gesture,
      response:dead||wind||active||m.hurt>0?24:10,
      strength:wind||active||m.hurt>0?0.24:speaking?0.68:1,
      gaze:{yaw:heading-(m.lookYaw??m.yaw??PI),pitch:m.lookPitch??m.pitch??0},
      gesture:player?{
        armed:!m.equipped||m.equipped==='sword',
        magic:!!m.equipped&&m.equipped!=='sword',charge:m.charge||0,
        actionHands:spellActionHands(),handInteraction:player?brasaGameplayInteraction(...spellState(m)):spellInteraction(...spellState(m)),readyHandInteraction:brasaReadyInteraction,readyHandGain:m.brasaReadyGain??0,heavy:!!m.heavy,swap:(m.switchTime||0)/0.24,
        guard:!!m.shield,attacking:m.swing>0,casting:m.cast>0,attackPhase:m.swing>0?1-m.swing/(m.swingDuration||0.39):0,
        castPhase:m.cast>0?1-m.cast/(m.castDuration||0.46):0,pitch:m.pitch,yaw:heading-(m.yaw??PI),
      }:null,
      toolPose:player&&m.swordFrame?rig=>swordPoseFor(m.swordFrame.variant).apply(rig,m.swordFrame.phase):null,
      grip:!player||!m.equipped||m.equipped==='sword',
      fall:1-m.fall/1.12,stepRise:m.stepRise||0,onContact,presentPose:viewmodel?.capture,
    })
    const sample=()=>{
      basePose()
      if(player&&m.bodyRecipe&&!m.swordFrame&&m.swing>0&&m.equipped==='sword')guideBlade(rig,1-m.swing/(m.swingDuration||gameSpec.strike.duration))
    }
    if(pilot && surfaces!==region.surfaces){
      controller?.dispose()
      surfaces=region.surfaces
      controller=surfaces?bindHumanoidBody(rig,surfaces):null
    }
    if(controller){
      const locked=!grounded || viewmodel?.active || m.swordFrame || m.swordAction || m.aim || m.firing || active || wind || m.shield ||
        m.charge>0 || m.switchTime>0 || m.hurt>0 || !['idle','walk','run'].includes(key) || !(dt>0)
      root.userData.bodyFrame=controller.sample(()=>{
        sample()
        const gait=root.userData.gait
        return {foot_l:walking?gait.contact(0):1,foot_r:walking?gait.contact(1):1}
      },{dt,locked})
    }else sample()
    for (const {shade} of shadows) shade.visible=grounded
  }
  apply.reset=()=>{
    controller?.reset()
    if(pilot)delete root.userData.bodyFrame
    pose.reset(Math.abs(m.id??m.face??0)*.31)
  }
  return apply
}
export function outfit(a, parent, m, id, robe, trim, region) {
  const woman = m.kind === 'player' ? (m.bodyRecipe?.model??gameSpec.character.model) === 'woman' : id === 1 || id === 3,
    enemy = id === 5
  const model=woman?'woman':'man'
  const recipe=m.bodyRecipe
  const player=m.kind==='player'&&!!recipe
  const library=recipe?{...a.tex.actors,clips:pilgrimClips()}:a.tex.actors
  const rig=humanCharacter(parent,library,gameSpec,{model,recipe})
  const {source}=rig
  const look=source.recipe?.look, style=source.recipe?.outfit
  const cut=style?.cut??'pilgrim'
  const skin=new T.Color(look?.skin??(woman?0xd7a17d:0xc58b66))
  const hair=look?.hair??[0x33221c,0x673918,0xa59482,0x311b18,0xdbccab][id]
  let surface
  const { root, bones, skeleton, mount, hands } = rig
  const dark = enemy ? '#221c29' : '#302938'
  const waist = woman ? 1.016 : 1.04
  const offset = woman ? -0.035 : 0
  // Only enemies have immutable draw ranges. Keep skeletons and cloth per actor.
  // Preserve the authored scene's existing robe identity for enemy reuse.
  const cache = (a.skinsByRobe ??= createRigSkinCache())
  const materials=new Map([['trim',()=>a.mat(trim)],['dark',()=>a.mat(dark)]])
  const wardrobe=createRigWardrobe(rig,{materials,geometries:a.g})
  const saved = enemy && cache.bind(rig,robe)
  if (!saved) {
    const palette = [robe, '#412a22', dark, enemy ? '#4d525e' : robe].map((c) =>
      new T.Color(c).multiplyScalar(player?1:2.45),
    )
    const hem=enemy?.685:cut==='travel'?.711:cut==='ceremony'?.385:woman?.49:.59
    // The trouser mesh must extend inside the actual hem in bind space.
    const trouserTop=player?Math.max(.53,hem+offset+.11):enemy?.72:woman?.52:.63
    surface=bodyMesh(root, skeleton, source, {
      fullHead:player,map: player?null:a.tex.armor[0],hair:player?new T.Color(hair):undefined,
      omit: m.inspect?undefined:(x, y) => y > trouserTop && y < 1.01,
      color: m.inspect?()=>skin:(x, y) => player && ((y>1.46&&Math.abs(x)<.125)||Math.abs(x)>.718)?skin:
        palette[
          y < 0.43 || Math.abs(x) > (woman ? 0.54 : 0.59)
            ? 1
            : y < 0.95
              ? 2
              : Math.abs(x) > 0.23
                ? 3
                : 0
        ],
    })
    // Tailor the tunic in the same bind pose as the underlying body.
    const fabric = a.mat(robe).clone()
    const gold = a.mat(trim).clone(),
      belt = a.mat('#38251f').clone()
    const lining = a
      .mat(style?.lining??['#65252a', '#295876', '#452c25', '#c39a64', '#426586', '#511924'][id])
      .clone()
    if(player)for(const [material,color] of [[fabric,robe],[lining,style?.lining??'#452c25']]){
      material.map=a.tex.armor[0]
      material.color.set(color).multiplyScalar(2.38)
    }
    for (const mat of [fabric, gold, belt, lining]) mat.side = T.DoubleSide
    for(const [id,mat] of [['fabric',fabric],['gold',gold],['belt',belt],['lining',lining]])materials.set(id,mat)
    const bands=[[.48,'thigh_l'],[.96,'pelvis'],[1.09,'spine_01'],[1.23,'spine_02'],[1.4,'spine_03'],[1.65,m.kind==='player'?'spine_03':'neck_01']]
    // The mantle rests on the shoulders; player collar stays out of neck nod.
    function sew(material,rows,arc=PI,centre=0,pleat=.005,closeTop=false){
      return wardrobe.panel({material,rows,arc,centre,segments:arc<1?12:56,widthScale:woman?.88:1,yOffset:offset,
        fold:pleat,harmonics:[[13,2,1],[23,-3,.45]],dropWave:[.09,8],uv:[.3,.7],bands,
        baseBlend:{left:'thigh_l',right:'thigh_r',anchor:'pelvis',bias:.5,span:.82},cap:closeTop?{bone:'spine_03',offset:-.031}:null})
    }
    sew(
      'fabric',
      [
        [hem, 0.309, 0.252, -0.025],
        [0.82, 0.27, 0.213, -0.036],
        [0.97, 0.226, 0.178, -0.027],
        [1.055, 0.187, 0.15, -0.016],
        [1.19, 0.19, 0.146, -0.009],
        [1.33, 0.232, 0.178, -0.012],
        [1.437, 0.251, 0.169, -0.027],
        ...(cut==='travel'?[[1.501,.213,.153,-.033],[1.53,.16,.128,-.034]]:
          [[1.5,.201,.128,-.033],[1.55,.105,.106,-.037]]),
      ],
      PI,
      0,
      0.009,
    )
    sew(
      'gold',
      [
        [hem + 0.016, 0.313, 0.256, -0.025],
        [hem + 0.028, 0.313, 0.256, -0.025],
      ],
      PI,
      0,
      0.009,
    )
    sew(
      'lining',
      [
        [hem - 0.066, 0.332, 0.28, -0.022, 0.021],
        [0.85, 0.29, 0.239, -0.03],
        [1.027, 0.209, 0.17, -0.015],
      ],
      0.39,
      0,
      0.006,
    )
    sew(
      'belt',
      [
        [1.003, 0.221, 0.182, -0.018],
        [1.076, 0.208, 0.17, -0.014],
      ],
      PI,
      0,
      0,
    )
    for (const y of [1.006, 1.062])
      sew(
        'gold',
        [
          [y, 0.224, 0.185, -0.016],
          [y + 0.007, 0.224, 0.185, -0.016],
        ],
        PI,
        0,
        0,
      )
    // A layered shoulder mantle and a draped cowl with a raised brass selvedge.
    if(cut!=='travel'&&!player)for (const [y, s] of [
      [1.436, 1],
      [1.49, 0.83],
    ]) {
      const drop = 0.108 * s
      sew(
        'fabric',
        [
          [y, 0.302 * s, 0.218 * s, -0.024, drop],
          [y + 0.052, 0.27 * s, 0.193 * s, -0.024, drop * 0.82],
          [1.552, 0.159, 0.15, -0.03, 0.039],
          [1.555, 0.115, 0.112, -0.03],
        ],
        PI,
        0,
        0.008,
      )
      sew(
        'gold',
        [
          [y, 0.306 * s, 0.221 * s, -0.024, drop],
          [y + 0.009, 0.304 * s, 0.22 * s, -0.024, drop],
        ],
        PI,
        0,
        0.008,
      )
    }
    if(player&&cut!=='travel'){
      // Nested boundaries run outside the preceding layer at each row,
      // including through the shoulder slope and the sternum drape.
      const drop=cut==='ceremony'?.146:.095
      sew('fabric',[[1.46,.329,.232,-.026,drop],[1.497,.302,.217,-.026,drop*.85],
        [1.536,.236,.196,-.034,.065],[1.566,.135,.132,-.038,.016]],PI,0,.006)
      sew('gold',[[1.46,.332,.235,-.026,drop],[1.469,.326,.233,-.026,drop*.96]],PI,0,.006)
      sew('lining',[[1.522,.295,.226,-.026,.086],[1.551,.236,.213,-.031,.066],
        [1.572,.15,.159,-.035,.029],[1.596,.115,.118,-.037,.01]],PI,0,.005,true)
      sew('gold',[[1.522,.298,.23,-.026,.086],[1.528,.288,.227,-.028,.082]],PI,0,.005)
      sew('fabric',[[1.564,.185,.181,-.033,.043],[1.591,.153,.16,-.034,.039],
        [1.61,.107,.12,-.039,.014]],PI,0,.003,true)
      sew('gold',[[1.564,.188,.184,-.033,.043],[1.57,.181,.18,-.033,.042]],PI,0,.003)
    }else if(cut==='travel'){
      sew('lining',[[1.499,.244,.185,-.033,.046],[1.522,.209,.173,-.034,.023],[1.546,.145,.137,-.036,.009],
        [1.563,.097,.104,-.038],[1.572,.082,.093,-.039]],PI,0,.002,true)
      sew('gold',[[1.499,.247,.189,-.033,.046],[1.504,.24,.187,-.033,.042]],PI,0,.002)
      sew('gold',[[1.56,.112,.116,-.038],[1.566,.097,.105,-.038]],PI,0,.002)
    }else{
      sew(
        'fabric',
        [
          [1.482, 0.193, 0.165, -0.027, 0.045],
          [1.536, 0.177, 0.157, -0.031, 0.05],
          [1.572, 0.128, 0.132, -0.026, 0.026],
          [1.606, 0.11, 0.102, -0.028, 0.015],
        ],
        PI,
        0,
        0.004,
        m.kind === 'player',
      )
      sew(
        'lining',
        [
          [1.478, 0.196, 0.169, -0.027, 0.045],
          [1.499, 0.196, 0.173, -0.027, 0.045],
          [1.545, 0.166, 0.163, -0.029, 0.045],
          [1.568, 0.143, 0.144, -0.025, 0.046],
        ],
        PI,
        0,
        0.006,
      )
      sew(
        'gold',
        [
          [1.539, 0.176, 0.168, -0.029, 0.045],
          [1.545, 0.173, 0.167, -0.029, 0.045],
        ],
        PI,
        0,
        0.006,
      )
    }
    // Preserve the original merge/material order and scene-owned buffers.
    for(const id of ['gold','fabric','lining'])wardrobe.merge(id)
    if(enemy)cache.capture(rig,robe,root.children.filter(o=>o.isSkinnedMesh))
  }
  const mesh = a.mesh.bind(a)
  wardrobe.attachment({bone:'spine_01',at:[0,waist,.17],pieces:[
    {geometry:'box',material:'trim',at:[0,0,0],scale:[.096,.068,.017]},
    {geometry:'box',material:'dark',at:[0,0,.011],scale:[.071,.049,.008]},
    {geometry:'diamond',material:'trim',at:[0,0,.02],scale:[.023,.023,.009]},
  ]})
  const pin = mount('spine_03', 0, 1.39 + offset, 0.193)
  pin.name = 'Broche'
  mesh(pin, 'ball', trim, 0, 0, 0, 0.045, 0.053, 0.013)
  mesh(pin, 'diamond', enemy ? '!#ff571d' : '!#82cbd2', 0, 0, 0.013, 0.024, 0.033, 0.012)
  for (const sign of [-1, 1]) {
    const side = sign === 1 ? 'l' : 'r'
    const foot = mount('foot_' + side, sign * 0.113, 0.048, -0.001)
    mesh(foot, 'ball', '#38251f', 0, 0, 0, 0.065, 0.055, 0.148)
    mesh(foot, 'ball', '#201b20', 0, -0.032, 0, 0.069, 0.021, 0.151)
    if (m.kind === 'player') vambrace(a, bones['lowerarm_' + side], bones['hand_' + side], side)
    else {
      const cuff = mount(
        'lowerarm_' + side,
        sign * (woman ? 0.525 : 0.589),
        1.455 + offset,
        woman ? -0.055 : -0.069,
      )
      cuff.name = 'Braçadeira'
      cuff.rotateZ(PI / 2)
      mesh(cuff, 'rod', '#38251f', 0, 0, 0, 0.061, 0.155, 0.061)
      for (const h of [-0.075, 0.058, 0.074]) mesh(cuff, 'rod', trim, 0, h, 0, 0.064, 0.009, 0.064)
    }
    const boot = mount('calf_' + side, sign * 0.114, 0.397, -0.057)
    mesh(boot, 'rod', '#38251f', 0, 0, 0, 0.092, 0.064, 0.098)
    mesh(boot, 'rod', trim, 0, 0.026, 0, 0.093, 0.009, 0.099)
  }
  const features = enemy ? null : rig.face({hair,skin,mesh:player?surface:undefined,showHair:player&&(m.inspect||!style?.hood)})
  const head = features?.head ?? mount('Head', 0, 1.718, -0.01)
  const back = mount('spine_03', 0, 1.48 + offset, -0.156)
  const shadows = ['l', 'r'].map((side) => {
    const shade = new T.Mesh(
      new T.PlaneGeometry(0.65, 0.65),
      new T.MeshBasicMaterial({
        color: 0x09050c,
        transparent: true,
        depthWrite: false,
        map: a.tex.light,
      }),
    )
    shade.rotation.x = -PI / 2 + (region.i === 4 ? 0.28 : 0)
    shade.scale.setScalar(m.boss ? 2.03 : 1)
    parent.parent.add(shade)
    return { side, foot: bones['foot_' + side], shade }
  })
  const run = motion(rig, m, region, shadows)
  let viewmodel
  const animate=(dt,talk,first=false)=>{
    viewmodel?.setActive(first&&m.hp>0)
    run(dt,talk,viewmodel)
  }
  animate.reset=run.reset
  // The arms and sword use a separate camera framed at 1.64 m for the
  // 1.83 m reference. Keep its composition as the skeleton changes height.
  // The world camera still follows the physical eye line.
  const createViewmodel=()=>viewmodel??=rig.viewmodel({
    eye:source.physics ? 1.64+(source.physics.height-1.83) : undefined,
    prepareHandInteractions:m.kind==='player'?[brasaReadyInteraction]:[],
  })
  return {createViewmodel,run:animate,head,back,bones,hands,features,surface,animateFace:features?.animate,rig,source}
}
