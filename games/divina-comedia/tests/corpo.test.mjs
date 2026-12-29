import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import * as T from '@travessia/engine/three'
import { Game } from '../src/jogo.js'
import { fresh } from '../src/memoria.js'

const tmp = mkdtempSync('.rig-')
let runtime
try {
  const output = join(tmp, 'test.mjs')
  await build({
    stdin: {
      contents:
        "export {poseLayer,upperBody,palmOffset,Gait,footPlacement,humanRig,clipMixer,aquaticActors} from './engine/src/humans.js';export {actors,outfit} from './games/divina-comedia/src/corpo.js'; export {Art} from './games/divina-comedia/src/arte.js';export {pilgrimSword} from './games/divina-comedia/src/ourivesaria.js'",
      resolveDir: process.cwd(),
    },
    loader: { '.webp': 'empty', '.gz': 'binary' },
    external: ['three', 'three/*'],
    bundle: true,
    format: 'esm',
    outfile: output,
  })
  runtime = await import(pathToFileURL(output))
} finally {
  rmSync(tmp, { recursive: true, force: true })
}
const data = await runtime.actors()
function actor(id, region, player = false) {
  const scene = new T.Group(),
    body = new T.Group()
  scene.add(body)
  const tex = new T.Texture()
  const a = new runtime.Art({
    sky: tex,
    actors: data,
    armor: Array(4).fill(tex),
    tiles: [tex, tex],
    light: tex,
  })
  const m = {
    kind: player ? 'player' : id === 5 ? 'guarda' : 'friend',
    x: 0,
    z: 0,
    hp: 90,
    face: id,
    moving: 0,
    wind: 0,
    swing: 0,
  }
  const { run, bones, hands, createViewmodel } = runtime.outfit(a, body, m, id, '#243e56', '@#e3aa53', region)
  const model = body.getObjectByName('Humano')
  function play(state, talking = false) {
    Object.assign(m, state)
    for (let j = 0; j < 15; j++) {
      m.z -= m.moving / 30
      run(1 / 30, talking)
    }
    scene.updateMatrixWorld(true)
    assert.ok(Object.values(bones).every((b) => b.matrixWorld.elements.every(Number.isFinite)))
    return model.userData.action
  }
  function equipSword() {
    const sword=runtime.pilgrimSword(a,bones.hand_r)
    hands.hold('r',sword,.026)
    sword.name='Espada do peregrino'
    sword.position.set(0,0,.118);sword.rotation.x=Math.PI/2;sword.scale.setScalar(.88)
    return sword
  }
  return { play, bones, model, body, m, run, createViewmodel, equipSword }
}

test('Primeira pessoa usa rig separado, sem cortar o corpo nem perder sombra', () => {
  const { run, bones, model, createViewmodel } = actor(0, { i: 0, height: () => 0 }, true)
  const meshes = model.children.filter(part => part.isSkinnedMesh)
  const ranges = meshes.map(({geometry})=>({...geometry.drawRange}))
  const view = createViewmodel()
  view.resize(16/9)
  run(1/60,false,true)
  assert.ok(view.active)
  assert.ok(meshes.every(mesh=>mesh.layers.mask===0 && mesh.castShadow))
  assert.deepEqual(meshes.map(({geometry})=>geometry.drawRange),ranges)
  const drawnBones=new Set()
  view.root.traverse(node=>{
    if (!node.isMesh || !node.visible) return
    if(!node.isSkinnedMesh) {
      let parent=node
      while(parent && !/^upperarm_[lr]$/.test(parent.name)) parent=parent.parent
      assert.ok(parent)
      return
    }
    const {geometry,skeleton}=node
    for(let j=geometry.drawRange.start;j<geometry.drawRange.start+geometry.drawRange.count;j++){
      const v=geometry.index.getX(j)
      let weight=0
      for(let k=0;k<4;k++){
        const bone=skeleton.bones[geometry.attributes.skinIndex.getComponent(v,k)]
        let parent=bone
        while(parent && !/^upperarm_[lr]$/.test(parent.name)) parent=parent.parent
        if(parent){weight+=geometry.attributes.skinWeight.getComponent(v,k);drawnBones.add(bone.name)}
      }
      assert.ok(weight>.5)
    }
  })
  assert.ok(drawnBones.has('hand_l')&&drawnBones.has('hand_r'))
  for(const side of ['l','r']){
    const projected=view.bones['hand_'+side].getWorldPosition(new T.Vector3()).project(view.camera)
    if(side==='l') assert.ok(projected.y < -1)
    else assert.ok(projected.x>.25 && projected.x<.9 && projected.y<-.55 && projected.y>-1 && projected.z<1)
  }
  run(1/60,false,false)
  assert.equal(view.active,false)
  assert.ok(meshes.every(mesh=>mesh.layers.mask===1))
  view.dispose()
})
test('Trocar de câmera preserva a pose na passada, na defesa, no golpe e no feitiço', () => {
  const region = { i: 0, height: () => 0 }
  for (const id of [0, 1]) {
    const first = actor(id, region, true)
    const third = actor(id, region, true)
    const view = first.createViewmodel()
    const dt = 1 / 60
    const wrist = new T.Vector3()
    const lengths = ['l', 'r'].map((side) =>
      ['lowerarm_', 'hand_'].map((name) => third.bones[name + side].position.length()),
    )
    let travel = 0
    for (let frame = 0; frame < 200; frame++) {
      const moving = frame < 90 ? 4 : 0
      const state = {
        moving,
        z: first.m.z - moving * dt,
        pitch: -1.49 * Math.min(1, frame / 90),
        shield: frame >= 90 && frame < 115,
        swing: frame >= 115 && frame < 139 ? 0.39 * (139 - frame) / 24 : 0,
        cast: frame >= 139 && frame < 167 ? 0.46 * (167 - frame) / 28 : 0,
      }
      Object.assign(first.m, state)
      Object.assign(third.m, state)
      first.run(dt, false, frame % 20 < 15)
      third.run(dt, false)
      const next = first.bones.hand_r.getWorldPosition(new T.Vector3())
      if (frame) travel += wrist.distanceTo(next)
      wrist.copy(next)
      for (const [i, side] of ['l', 'r'].entries()) {
        const [arm, elbow, hand] = ['upperarm_', 'lowerarm_', 'hand_'].map((name) =>
          first.bones[name + side].getWorldPosition(new T.Vector3()),
        )
        assert.ok(Math.abs(arm.distanceTo(elbow) - lengths[i][0]) < 1e-5)
        assert.ok(Math.abs(elbow.distanceTo(hand) - lengths[i][1]) < 1e-5)
        for (const name of ['clavicle_', 'upperarm_', 'lowerarm_', 'hand_', 'middle_02_']) {
          const a = first.bones[name + side]
          const b = third.bones[name + side]
          assert.ok(a.getWorldPosition(new T.Vector3()).distanceTo(b.getWorldPosition(new T.Vector3())) < 1e-6)
          assert.ok(a.quaternion.equals(b.quaternion))
        }
      }
    }
    assert.ok(travel > 0.2)
    view.dispose()
  }
})

test('Coreografia de apresentação: repouso, item, conjuração, defesa, passada e alternância',()=>{
  const a=actor(0,{i:0,height:()=>0},true)
  a.equipSword()
  const view=a.createViewmodel()
  view.resize(16/9)
  const project=side=>view.bones['hand_'+side].getWorldPosition(new T.Vector3()).project(view.camera)
  const sample=(n,state,move=0)=>{
    Object.assign(a.m,state)
    for(let i=0;i<n;i++){a.m.z-=move/60;a.run(1/60,false)}
    return ['l','r'].map(project).map(v=>v.toArray())
  }
  const sword=sample(90,{equipped:'sword'})
  assert.ok(sword[0][1]<-1&&sword[1][1]<-.55&&sword[1][1]>-1)
  const magic=sample(90,{equipped:'fire'})
  const inFrame=([x,y,z])=>Math.abs(x)<1&&Math.abs(y)<1&&Math.abs(z)<1
  assert.ok(magic[0][1]<-1&&magic[1][1]<-.35&&inFrame(magic[1]),JSON.stringify(magic))
  const charge=sample(20,{charge:1})
  assert.ok(charge.every(inFrame),JSON.stringify(charge))
  assert.ok(charge[0][0]<0&&charge[1][0]>0,JSON.stringify(charge))
  const cast=sample(12,{charge:0,cast:.18,castDuration:.33,castKind:'fire'})
  assert.ok(inFrame(cast[1])&&cast[0][1]<charge[0][1],JSON.stringify(cast))
  assert.ok(cast[1][0]>0,JSON.stringify(cast))
  const recovery=sample(30,{cast:0})
  assert.ok(recovery[0][1]<-1&&recovery[1][1]<-.35&&inFrame(recovery[1]),JSON.stringify(recovery))
  const generic=sample(90,{equipped:'heal',cast:0})
  assert.ok(generic[0][1]<-1&&inFrame(generic[1]),JSON.stringify(generic))
  const genericCast=sample(12,{cast:.23,castDuration:.46,castKind:'holy'})
  assert.ok(genericCast[0][1]<-1&&inFrame(genericCast[1]),JSON.stringify(genericCast))
  const guard=sample(20,{equipped:'sword',cast:0,shield:true})
  assert.ok(guard[1][1]>-.5)
  sample(60,{shield:false,moving:7.35},7.35)
  let visible=0,total=120,both=0,bladeCenter=0
  const swordMesh=view.root.getObjectByName('Espada do peregrino')
  for(let i=0;i<total;i++){
    const hands=sample(1,{shield:false,moving:7.35},7.35)
    const count=hands.filter(([x,y,z])=>Math.abs(x)<1&&Math.abs(y)<1&&Math.abs(z)<1).length
    if(count)visible++
    if(count===2)both++
    const throughCenter=Array.from({length:17},(_,k)=>{
      const q=swordMesh.localToWorld(new T.Vector3(0,-.134+k*1.174/16,0)).project(view.camera)
      return Math.abs(q.x)<.25&&Math.abs(q.y)<.25&&Math.abs(q.z)<1
    }).some(Boolean)
    if(throughCenter) bladeCenter++
  }
  console.log('Run visible frames:',visible,total,'both',both,'center sword',bladeCenter)
  assert.equal(bladeCenter,0,'low carry clears sight line')
  assert.ok(visible>0 && visible<total*.55 && both===0)
  // Active attack outranks gait, even while changing presentation.
  const walkStrike=sample(12,{moving:4.75,swing:.18,swingDuration:.39},4.75)
  assert.ok(Math.abs(walkStrike[1][0])<1 && Math.abs(walkStrike[1][1])<1 && Math.abs(walkStrike[1][2])<1)
  const runCast=sample(12,{equipped:'fire',swing:0,cast:.18,castDuration:.33,castKind:'fire',moving:7.35},7.35)
  assert.ok(inFrame(runCast[1]),JSON.stringify(runCast))
  const before=project('l').toArray()
  view.setActive(true);view.setActive(false)
  assert.deepEqual(project('l').toArray(),before)
  view.dispose()
})
test('Porte na caminhada acompanha deslocamento, aceleração, curva e parada reais',()=>{
  const a=actor(0,{i:0,height:()=>0},true)
  a.equipSword()
  const v=a.createViewmodel()
  v.resize(16/9)
  const dt=1/60
  const q=()=>v.bones.hand_r.getWorldPosition(new T.Vector3())
  const blade=v.root.getObjectByName('Espada do peregrino')
  const visible=(point)=>Math.abs(point.x)<1&&Math.abs(point.y)<1&&Math.abs(point.z)<1
  const viewBladeCenter=()=>Array.from({length:17},(_,k)=>blade.localToWorld(new T.Vector3(0,-.134+k*1.174/16,0)).project(v.camera)).some(p=>visible(p)&&Math.abs(p.x)<.25&&Math.abs(p.y)<.25)
  Object.assign(a.m,{equipped:'sword',yaw:0,pitch:0,moving:0})
  for(let j=0;j<90;j++)a.run(dt,false,true)
  const idle=q()
  let path=0,center=0,seen=0,minY=Infinity,maxY=-Infinity
  for(let j=0;j<180;j++){
    Object.assign(a.m,{moving:4.75,z:a.m.z-4.75*dt})
    const old=q()
    a.run(dt,false,true)
    const next=q()
    if(j>60){
      path+=old.distanceTo(next)
      const p=next.clone().project(v.camera)
      if(visible(p))seen++
      minY=Math.min(minY,next.y);maxY=Math.max(maxY,next.y)
      if(viewBladeCenter())center++
    }
  }
  console.log('walk path',path,'visible frames',seen,'center',center,'world y range',maxY-minY)
  assert.ok(path>.35 && maxY-minY>.025,'hand must follow locomotion')
  assert.ok(seen>45&&seen<115,'walking hand enters and leaves naturally')
  assert.equal(center,0,'blade cannot dominate reticle')
  const before=q()
  for(let i=0;i<10;i++){a.m.yaw+=(Math.PI/2)/10;a.m.x+=4.75*dt;a.run(dt,false,true)}
  assert.ok(before.distanceTo(q())>.025)
  a.m.moving=0
  for(let i=0;i<120;i++)a.run(dt,false,true)
  assert.ok(q().distanceTo(idle)<.12,'returns to relaxed rest')
  v.dispose()
})
test('Mão em repouso mantém falanges estáveis sem reiniciar o clipe', () => {
  const a=actor(0,{i:0,height:()=>0},true)
  const view=a.createViewmodel()
  const digits=Object.entries(view.bones).filter(([n])=>/^(index|middle|ring|pinky|thumb)_0[123]_[lr]$/.test(n))
  for(let i=0;i<120;i++) a.run(1/60,false,true)
  let max=0
  for(let i=0;i<180;i++){
    const previous=digits.map(([,bone])=>bone.quaternion.clone())
    a.run(1/60,false,i%15<7)
    for(let j=0;j<digits.length;j++){
      max=Math.max(max,previous[j].angleTo(digits[j][1].quaternion))
    }
  }
  assert.ok(max<.035,'frame-to-frame finger angular max '+max)
  view.dispose()
})
test('Troca de câmera antes e depois do impacto não altera custo, alvo ou dano', () => {
  function replay(switching, equipped, wall) {
    const g = new Game({...fresh('Prova', true),seeds:{0:234890}})
    g.friends=[];g.mobs=[];g.obstacles=[]
    g.mode='play'
    Object.assign(g.p,{x:0,z:0,yaw:0,pitch:-.08})
    const target=g.enemy('guarda',0,equipped==='sword'?-1.7:-4,100)
    target.hp=target.max=500
    target.stun=10
    g.mobs.push(target)
    // The old heightless fixture was a 1.2m cover and only appeared to
    // block because scenery used an infinite XZ column. Keep both cases.
    const cover=wall?{x:0,z:-2,r:.6,...(wall==='tall'?{h:2}:{})}:null
    if(cover)g.obstacles.push(cover)
    const terminals=[]
    g.onProjectileEvent=e=>terminals.push({reason:e.reason,cover:e.target===cover,point:e.point})
    const presentation=actor(0,{i:0,height:()=>0},true)
    const view=presentation.createViewmodel()
    g.equip(equipped)
    g.action('primary')
    const timeline=[]
    for(let frame=0;frame<80;frame++){
      g.tick(1/60)
      Object.assign(presentation.m,g.p)
      presentation.run(1/60,false,switching && frame%30<15)
      timeline.push([target.hp,g.p.hp,g.p.mana,g.p.swing,g.p.cast,g.data.spells,
        g.shots.map(({x,y,z,life,damage})=>[x,y,z,life,damage])])
    }
    view.dispose()
    return {timeline,terminals}
  }
  for(const [kind,wall] of [['sword',false],['fire',false],['fire','tall'],['fire','low']]){
    const world=replay(false,kind,wall)
    assert.deepEqual(replay(true,kind,wall),world)
    if(wall==='tall'){
      assert.equal(world.timeline.at(-1)[0],500,'finite tall wall must block projectile')
      assert.equal(world.terminals.length,1);assert.equal(world.terminals[0].reason,'wall');assert.equal(world.terminals[0].cover,true)
    }else{
      assert.ok(world.timeline.at(-1)[0]<500,kind+' must really hit')
      if(wall==='low'){assert.equal(world.terminals.length,1);assert.equal(world.terminals[0].reason,'actor');assert.equal(world.terminals[0].cover,false)}
    }
  }
})
test('Brasa no declive mantém ambos cotovelos no plano anatômico até retornar ao repouso', () => {
  const dt=1/60, stats=[]
  for (const held of [false,true]) for (const pitch of [-.65,0,.65]) {
    const g=new Game({...fresh('Prova anatômica',true),seeds:{0:234890}})
    g.friends=[];g.mobs=[];g.mode='play';g.p.pitch=pitch;g.p.yaw=0
    g.equip('fire')
    const a=actor(0,{i:0,height:(x,z)=>.34*x+.25*z},true),view=a.createViewmodel()
    view.resize(16/9)
    const previous=new Map(),lengths=new Map()
    let maxJump=0,maxLateral=0,minFlex=1,activeFrames=0,frame=0
    function advance(input={},measure=false) {
      g.tick(dt,input);Object.assign(a.m,g.p);a.run(dt,false,frame++%24>=12)
      if(g.p.charge>0||g.p.cast>0)activeFrames++
      for(const [label,bones] of [['world',a.bones],['eye',view.bones]])for(const side of ['r','l']){
        const key=label+side,chain=['upperarm_','lowerarm_','hand_'].map(name=>bones[name+side])
        const p=chain.map(b=>b.getWorldPosition(new T.Vector3())),q=chain.map(b=>b.quaternion.clone())
        const limb=[p[0].distanceTo(p[1]),p[1].distanceTo(p[2])]
        if(!lengths.has(key))lengths.set(key,limb)
        assert.ok(limb.every((value,i)=>Math.abs(value-lengths.get(key)[i])<1e-5),'bone length')
        if(measure&&previous.has(key)){
          maxJump=Math.max(maxJump,...q.map((value,i)=>value.angleTo(previous.get(key)[i])))
          if(g.p.cast>0||g.p.charge>0){
            const flex=p[2].clone().sub(p[1]).normalize().applyQuaternion(chain[0].getWorldQuaternion(new T.Quaternion()).invert())
            minFlex=Math.min(minFlex,flex.z);maxLateral=Math.max(maxLateral,Math.abs(flex.x))
          }
        }
        previous.set(key,q)
      }
    }
    for(let i=0;i<60;i++)advance()
    const mana=g.p.mana,spells=g.data.spells
    if(held){for(let i=0;i<60;i++)advance({secondary:true},true)}
    else g.action('primary')
    for(let i=0;i<65;i++)advance({},true)
    assert.equal(g.data.spells,spells+1,'one accepted real cast')
    assert.ok(g.p.mana<mana&&activeFrames>12,'real cost and animation')
    assert.ok(minFlex>.2&&maxLateral<.45,JSON.stringify({held,pitch,minFlex,maxLateral}))
    assert.ok(maxJump<.65,JSON.stringify({held,pitch,maxJump}))
    assert.ok(g.p.cast<=0&&g.p.charge===0)
    stats.push({held,pitch,minFlex,maxLateral,maxJump})
    view.dispose();g.disposeMotion()
  }
  console.log('Brasa cast/recover joint bounds',JSON.stringify(stats))
})
test('A guarda sobe e desce gradualmente', () => {
  const { m, run, bones } = actor(0, { i: 0, height: () => 0 }, true)
  const hand = () => bones.hand_r.getWorldPosition(new T.Vector3())
  for (let i = 0; i < 60; i++) run(1 / 60, false, true)
  const ready = hand()
  m.shield = true
  run(1 / 60, false, true)
  const first = hand()
  for (let i = 0; i < 18; i++) run(1 / 60, false, true)
  assert.ok(first.y > ready.y && hand().y > first.y)
  assert.ok(hand().x > ready.x + 0.1)
  m.shield = false
  for (let i = 0; i < 18; i++) run(1 / 60, false, true)
  assert.ok(hand().distanceTo(ready) < 0.05)
})

test('Trinta e um movimentos terrestres, dois corpos e pesos normalizados', () => {
  assert.equal(Object.keys(data.clips).length, 31)
  for (const rig of [data.man, data.woman]) {
    assert.equal(rig.rig.length, 65)
    assert.ok(rig.joints.every((n) => n >= 0 && n < 65))
    assert.ok(rig.indices.every((n) => n < rig.points.length / 3))
    for (let i = 0; i < rig.weights.length; i += 4)
      assert.ok(Math.abs(1 - rig.weights.slice(i, i + 4).reduce((a, b) => a + b, 0)) < 0.001)
  }
})
test('Os guias articulam mãos e pés, inclusive na subida', () => {
  for (const [id, i] of [
    [0, 4],
    [1, 5],
  ]) {
    const { bones, play, model } = actor(id, i)
    const position = (name) => bones[name].getWorldPosition(new T.Vector3())
    assert.equal(play({}), 'idle')
    const hand = position('hand_r'),
      foot = position('foot_l')
    assert.equal(play({}, true), 'talk')
    assert.ok(hand.distanceTo(position('hand_r')) > 0.1)
    assert.equal(play({ moving: 1.6 }), 'walk')
    assert.ok(foot.distanceTo(position('foot_l')) > 0.06)
    assert.equal(play({ moving: 4 }), 'run')
    assert.equal(play({ moving: 0, swing: 0.37 }), 'cast')
    const mesh = model.children.find((o) => o.isSkinnedMesh)
    assert.ok(mesh.skeleton.bones.includes(bones.hand_r))
  }
})
test('A guarda prepara, golpeia, reage e cai conforme a simulação', () => {
  const { play, bones } = actor(5, 3)
  assert.equal(play({ awake: true }), 'guard')
  assert.equal(play({ wind: 0.31 }), 'attack')
  const hand = bones.hand_r.getWorldPosition(new T.Vector3())
  assert.equal(play({ wind: 0, swing: 0.37 }), 'attack')
  assert.ok(hand.distanceTo(bones.hand_r.getWorldPosition(new T.Vector3())) > 0.36)
  assert.equal(play({ swing: 0, hurt: 0.2 }), 'hit')
  assert.equal(play({ hurt: 0, wind: 0.3, firing: true }), 'prepare')
  assert.equal(play({ wind: 0, swing: 0.22 }), 'cast')
  assert.equal(play({ hp: 0, fall: 0.05 }), 'death')
})

test('Peregrino alterna entre corrida, guarda, lâmina, feitiço e impacto no mesmo esqueleto', () => {
  const { play } = actor(2, { i: 0, height: (x, z) => 0.1 * x + 0.08 * z }, true)
  assert.equal(play({ moving: 4 }), 'run')
  assert.equal(play({ shield: true }), 'guard')
  assert.equal(play({ shield: false, swing: 0.28 }), 'attack')
  assert.equal(play({ swing: 0, cast: 0.22 }), 'cast')
  assert.equal(play({ cast: 0, hurt: 0.2 }), 'hit')
})

test('A passada acompanha a distância, suaviza a frenagem e atravessa a volta de 360 graus', () => {
  const g = new runtime.Gait(),
    m = { x: 0, z: 0, moving: 3, travel: 3.13, yaw: 3.13 }
  const step = () => {
    m.z += m.moving / 60
    g.update(1 / 60, m)
  }
  for (let i = 0; i < 60; i++) step()
  assert.ok(g.weight('run') > 0.4 && g.weight('walk') > 0.4)
  assert.ok(Math.abs(g.weight('idle') + g.weight('run') + g.weight('walk') - 1) < 1e-6)
  m.yaw = m.travel = -3.13
  step()
  assert.ok(Math.abs(g.bank) < 0.03)
  for (let i = 0; i < 10; i++) {
    m.travel = m.yaw += 0.05
    step()
  }
  assert.ok(g.bank > 0.04)
  m.moving = 0
  const phase = g.phase
  step()
  assert.ok(g.weight('walk') > 0)
  assert.ok(Math.abs(g.phase - phase) < 1e-6)
  for (let i = 0; i < 10; i++) step()
  assert.ok(g.lean < 0)
  for (let i = 0; i < 60; i++) step()
  assert.equal(g.weight('idle'), 1)
  assert.ok(Math.abs(g.shift) + Math.abs(g.lean) + Math.abs(g.bank) < 0.001)
  for (let i = 0; i < 12; i++) {
    m.yaw += 0.08
    step()
  }
  assert.ok(g.contact(0) < 0.1)
  m.x = 50
  assert.ok(g.update(1 / 60, m))
})

test('Apoio de calcanhar e ponta na rampa e no piso móvel do Titanic', async () => {
  const ocean = await runtime.aquaticActors()
  for (const seated of [false, true])
    for (const sex of ['man', 'woman']) {
      const pack = seated ? ocean : data
      const parent = new T.Group()
      const { root, bones } = runtime.humanRig(parent, pack[sex])
      const feet = runtime.footPlacement(bones)
      const mixer = runtime.clipMixer(root, pack.clips)
      const frame = new T.Group()
      frame.add(parent)
      parent.position.y = seated ? 0.34 : 0
      const floor = seated ? () => 0.48 : (x, z) => 0.08 + 0.15 * x + 0.12 * z
      let start
      for (let i = 0; i < 30; i++) {
        if (seated) {
          frame.position.set(i, Math.sin(i), -i)
          frame.rotation.set(0.12 * Math.sin(i), i * 0.05, 0.17 * Math.cos(i))
        } else parent.position.x = i * 0.001
        frame.updateMatrixWorld(true)
        feet.restore()
        mixer.pose({ [seated ? 'sit' : 'idle']: 1 }, i / 60)
        feet.save()
        feet.balance({ lean: 0.04, bank: 0.02, shift: 0.008 }, 1)
        feet.place(floor, null, { frame: frame.matrixWorld })
        const inv = frame.matrixWorld.clone().invert()
        const points = feet.legs.flatMap((l) =>
          [l.heel, l.toe].map((v) => v.clone().applyMatrix4(l.foot.matrixWorld).applyMatrix4(inv)),
        )
        start ??= points
        for (const [k, v] of points.entries()) {
          assert.ok(
            Math.abs(v.y - floor(v.x, v.z)) < 0.01,
            JSON.stringify({ seated, sex, i, k, v }),
          )
          assert.ok(
            v.distanceTo(start[k]) < 0.025,
            JSON.stringify({ seated, sex, i, k, v, start: start[k] }),
          )
        }
      }
    }
})

test('O pé de apoio do jogador acompanha uma subida caminhando e correndo', () => {
  const height = (x, z) => 0.08 * x + 0.1 * z
  for (const speed of [1.6, 4.5]) {
    const { body, m, run, bones, model } = actor(2, { i: 0, height }, true)
    const gait = model.userData.gait
    const foot = bones.foot_l
    const sole = new T.Vector3(0.11, 0, 0).applyMatrix4(foot.matrixWorld.clone().invert())
    m.moving = speed
    m.travel = m.yaw = Math.PI
    let prev,
      count = 0,
      maxHeight = 0,
      maxDrift = 0
    for (let i = 0; i < 180; i++) {
      m.z += speed / 60
      body.position.set(0, height(0, m.z), m.z)
      run(1 / 60, false)
      if (i < 45 || gait.contact(0) < 0.99) {
        prev = null
        continue
      }
      const v = sole.clone().applyMatrix4(foot.matrixWorld)
      maxHeight = Math.max(maxHeight, Math.abs(v.y - height(v.x, v.z)))
      if (prev) {
        maxDrift = Math.max(maxDrift, prev.distanceTo(v))
        count++
      }
      prev = v
    }
    assert.ok(count >= 5)
    assert.ok(maxHeight < 0.01)
    assert.ok(maxDrift < 0.002)
  }
})

test('Olhar distribui a rotação entre tórax e cabeça e preserva a pose original', () => {
  for (const source of [data.man, data.woman]) {
    const { root, bones } = runtime.humanRig(new T.Group(), source)
    const upper = runtime.upperBody(bones)
    const axis = new T.Vector3(0, 0, 1)
    const local = axis
      .clone()
      .applyQuaternion(bones.Head.getWorldQuaternion(new T.Quaternion()).invert())
    const gaze = () =>
      local.clone().applyQuaternion(bones.Head.getWorldQuaternion(new T.Quaternion()))
    const start = bones.spine_03.quaternion.clone()
    upper.save()
    upper.look(1 / 60, 0.9, 0.4)
    const first = gaze()
    assert.ok(first.x > 0 && first.y > 0)
    const firstTurn = start.angleTo(bones.spine_03.quaternion)
    for (let i = 0; i < 90; i++) {
      upper.restore()
      upper.look(1 / 60, 0.9, 0.4)
    }
    const direction = gaze()
    assert.ok(direction.x > first.x && direction.y > 0.29)
    assert.ok(start.angleTo(bones.spine_03.quaternion) > firstTurn)
    for (let i = 0; i <= 360; i++) {
      const before = gaze()
      upper.restore()
      upper.look(1 / 60, (i * Math.PI) / 180, 0)
      assert.ok(before.angleTo(gaze()) < 0.31)
    }
    upper.restore()
    assert.ok(gaze().angleTo(axis) < 1e-5)
    assert.ok(root.position.length() === 0)
  }
})

test('A mão fecha conforme o raio do cabo e a soltura restaura as falanges', () => {
  const { bones } = runtime.humanRig(new T.Group(), data.man)
  const upper = runtime.upperBody(bones)
  upper.save()
  for (const side of ['l', 'r']) {
    const finger = bones['index_02_' + side]
    const initial = finger.quaternion.clone()
    upper.grip(side, 1, 0.016)
    const narrow = finger.quaternion.clone()
    upper.restore()
    upper.grip(side, 1, 0.026)
    assert.ok(initial.angleTo(finger.quaternion) < initial.angleTo(narrow))
    assert.ok(initial.angleTo(finger.quaternion) > 1)
    upper.restore()
    assert.ok(initial.equals(finger.quaternion))
  }
})

test('O alcance preserva o comprimento dos braços mesmo com o alvo fora de alcance', () => {
  const { bones } = runtime.humanRig(new T.Group(), data.woman)
  const upper = runtime.upperBody(bones)
  const at = (bone) => bone.getWorldPosition(new T.Vector3())
  for (const side of ['l', 'r']) {
    const shoulder = bones['upperarm_' + side],
      elbow = bones['lowerarm_' + side],
      hand = bones['hand_' + side]
    const length = () => at(shoulder).distanceTo(at(elbow)) + at(elbow).distanceTo(at(hand))
    const before = length()
    const target = at(shoulder).add(new T.Vector3(0, -0.23, 0.25))
    upper.reach(side, target, new T.Quaternion())
    assert.ok(hand.localToWorld(runtime.palmOffset(side)).distanceTo(target) < 0.001)
    upper.reach(side, new T.Vector3(4, 5, 6), new T.Quaternion())
    assert.ok(Math.abs(before - length()) < 0.0001)
  }
})

test('Escalada de degrau eleva apenas o pé em balanço sem alterar a raiz física', () => {
  const parent = new T.Group()
  const { root, bones } = runtime.humanRig(parent, data.man)
  const layer = runtime.poseLayer(bones)
  runtime.clipMixer(root, data.clips).pose({ walk: 1 }, data.clips.walk.duration * 0.75)
  const at = (name) => bones[name].getWorldPosition(new T.Vector3())
  const left = at('foot_l'),
    right = at('foot_r')
  layer.climb(0.1, 0.32, { phase: 0.75, move: 1, contact: (i) => i })
  assert.ok(at('foot_l').y > left.y + 0.08)
  assert.ok(at('foot_r').distanceTo(right) < 0.0001)
  assert.equal(parent.position.length(), 0)
})
test('A queda responde ao piso, preserva comprimentos e pode ser reiniciada', () => {
  for (const source of [data.man, data.woman]) {
    const parent = new T.Group()
    parent.position.set(3, 0, 7)
    const { root, bones } = runtime.humanRig(parent, source)
    const layer = runtime.poseLayer(bones)
    const arm = bones.upperarm_r,
      elbow = bones.lowerarm_r,
      hand = bones.hand_r
    const at = (b) => b.getWorldPosition(new T.Vector3())
    const length = () => at(arm).distanceTo(at(elbow)) + at(elbow).distanceTo(at(hand))
    const mixer = runtime.clipMixer(root, data.clips),
      feet = runtime.footPlacement(bones),
      upper = runtime.upperBody(bones)
    const before = length()
    const trial = (height) => {
      layer.reset()
      for (let i = 0; i < 60; i++) {
        feet.restore()
        upper.restore()
        mixer.pose({ death: 1 }, data.clips.death.duration * 0.93)
        feet.save()
        upper.save()
        layer.fall(1 / 60, () => height, 1)
      }
      assert.ok(Math.abs(length() - before) < 0.0001)
      assert.deepEqual(parent.position.toArray(), [3, 0, 7])
      return at(hand)
    }
    const ground = trial(0),
      raised = trial(0.2)
    assert.ok(raised.y > ground.y + 0.04)
    assert.ok(trial(0).distanceTo(ground) < 1e-5)
  }
})
test('A compensação das ondas é gradual e desaparece no embarque', async () => {
  const water = await runtime.aquaticActors()
  const { root, bones } = runtime.humanRig(new T.Group(), water.woman)
  const layer = runtime.poseLayer(bones)
  runtime.clipMixer(root, water.clips).pose({ swim: 1 }, 0.3)
  const base = bones.neck_01.quaternion.clone()
  layer.swim(1 / 60, 1, 0.3)
  const initial = base.clone().normalize().angleTo(bones.neck_01.quaternion.clone().normalize())
  assert.ok(initial > 0 && initial < 0.05)
  bones.neck_01.quaternion.copy(base)
  layer.swim(1 / 60, 0, 0.3)
  assert.ok(base.equals(bones.neck_01.quaternion))
})

test('A aproximação do degrau é gradual e volta à passada normal sem alterar a simulação', () => {
  const level = { i: 0, height: () => 0 }
  const rigs = [actor(2, level, true), actor(2, level, true)]
  const pitch = ({ bones }) => bones.spine_02.quaternion.clone().normalize()
  const delta = () => pitch(rigs[0]).angleTo(pitch(rigs[1]))
  let peak = 0
  for (let i = 0; i < 90; i++) {
    for (const [j, rig] of rigs.entries()) {
      const { m, body, run } = rig
      Object.assign(m, {
        z: i / 30,
        moving: 2,
        yaw: Math.PI,
        travel: Math.PI,
        stepRise: j && i < 24 ? 0.37 : 0,
        fall: 1.12,
      })
      body.position.z = m.z
      run(1 / 60, false)
      assert.equal(m.z, i / 30)
    }
    peak = Math.max(peak, delta())
  }
  assert.ok(peak > 0.14 && peak < 0.17)
  assert.ok(delta() < 0.002)
})
