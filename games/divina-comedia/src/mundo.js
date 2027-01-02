import {production} from './adventure-content.js'
import {formChapter,formationId} from './campaign-genesis.js'
import {sampleOak} from '@travessia/engine/natural-oaks'
import {initialLithologicExposureRecipe} from '@travessia/engine/geology-surface'
import { embedded } from '@travessia/engine/scene'
import { schema } from '../schema.js'
import { embeddedCampaign } from '../campaign.js'
export const custom = embedded(schema)
export const campaign = embeddedCampaign()
export const chapterEdit = (i) => campaign?.chapters[i] ?? (i === 0 ? custom : null)
import { dist, indexObstacles, moveBody, random,finishSteps } from '@travessia/engine'
export { clamp, dist, angle, turn, ground, random, blocked } from '@travessia/engine'
import { limit, reliefSteps, newSeed } from './relevo.js'
import {names,acts,regions,marks} from './adventure-content.js'
export {names,acts,regions,marks}
const bounds = { x: limit, z: limit }
export const treeMovementPadding = o => o.kind==='tree'||o.kind==='cypress' ? .22 : 0
export function move(field, obstacles, body, dx, dz) {
  moveBody(obstacles, body, dx, dz, bounds)
}
export const exit = { x: 0, z: -43 }
export const start = 43
// Only the latest generation of each chapter stays resident. Dynamic state
// (items, star and actors) belongs to the new visit, never to the cache.
const maps = []
export function layout(i, seed = newSeed(),genesis=0,age,windSeed=seed,geology,oakProfileVersion=0) {return finishSteps(layoutSteps(i,seed,genesis,age,windSeed,undefined,geology,oakProfileVersion))}
export function* layoutSteps(i,seed=newSeed(),genesis=0,age,windSeed=seed,checkpoint,geology,oakProfileVersion=0){
  if((oakProfileVersion!==0&&oakProfileVersion!==1)||(!genesis&&oakProfileVersion))throw RangeError('Unsupported oak profile version')
  if(genesis!==0&&genesis!==1)throw RangeError('Versão de gênese incompatível')
  if(geology!==undefined&&(genesis!==1||i!==0||chapterEdit(i)))throw RangeError('Formação geológica experimental incompatível')
  if(geology!==undefined)geology=initialLithologicExposureRecipe(geology)
  const identity=genesis?formationId(i,seed,age,windSeed,geology,oakProfileVersion):null
  if((geology!==undefined&&checkpoint!=null&&checkpoint.identity!==identity)||(geology===undefined&&typeof checkpoint?.identity==='string'&&checkpoint.identity.startsWith('divina/geology/')))throw RangeError('Histórico de outra formação geológica')
  const matches=m=>m?.seed===seed&&m.formation===identity
  let map=maps[i]
  if(!matches(map)||geology!==undefined&&checkpoint!=null){
    const generated=yield* generateSteps(i,seed,genesis,{age,windSeed,checkpoint,geology,oakProfileVersion,solar:regions[i].sky})
    generated.formation=identity
    map=geology!==undefined&&checkpoint!=null?generated:matches(maps[i])?maps[i]:maps[i]=generated
  }
  return {...map,items:map.items.map(o=>({...o})),star:{...map.star}}
}
export function wildProp(field,i,rng,x,z){
  const tree=field.spec.tree&&rng()<.75
  const kind=tree?field.spec.tree:i===3?'ice':'rock'
  const r=tree?.25+rng()*.54:.45+rng()*1.55
  const h=tree?6+rng()*13:(i===3?3.8:1.3)*r*(.5+rng())
  return {kind,x,z,r,h}
}
function* generateSteps(i, seed,genesis,options) {
  const rng = random(seed ^ 0x37fa4123),
    field = yield* reliefSteps(i, seed)
  const region = regions[i]
  const items = region.items.map(([x, z], id) => ({
    x: x * 2.05 + (rng() - 0.5) * 3,
    z: z * 2.44 + (rng() - 0.5) * 2,
    id,
    kind: 'item',
  }))
  const edits = chapterEdit(i)
  if (edits) {
    const ordered = edits.entities
      .filter((e) => e.kind === 'item')
      .sort((a, b) => Number(b.id === edits.mission.first) - Number(a.id === edits.mission.first))
    items.splice(0, items.length, ...ordered.map(({ x, z, kind }, id) => ({ x, z, kind, id })))
  }
  // Override only the positions selected by the author. The placement stream
  // above still consumes its usual draws, including for locked landmarks.
  if(production)for(const p of items){
    const at=region.landmarks[p.id]
    if(at.fixed){p.x=at.x;p.z=at.z}
  }
  // Keep quest locations on dry land, away from the two bridge ramps.
  for (const p of items) {
    if (field.bank(p.x, p.z) < 1.8)
      p.z = field.river(p.x) + (p.z >= field.river(p.x) ? 1 : -1) * (field.radius(p.x) + 2.6)
  }
  const spawns = region.spawns
    .filter(([kind]) => !(i === 0 && custom) || kind !== region.boss)
    .map(([kind, x, z]) => [kind, x * 1.8, z * 2.2])
  const stranger = region.stranger?.map((v, k) => (k ? v * 2.42 : v))
  const star = {
    x: Math.sign(stars[i][0]) * (31 + rng() * 14),
    z: stars[i][1] * 2.6 + (rng() - 0.5) * 6,
    kind: 'star',
  }
  if (edits) {
    const light = edits.entities.find((e) => e.kind === 'star')
    star.x = light.x
    star.z = light.z
  }
  if(production&&region.star.fixed){star.x=region.star.x;star.z=region.star.z}
  if (field.bank(star.x, star.z) < 2) star.z = field.river(star.x) + field.radius(star.x) + 4
  const obstacles = [],
    scenery = []
  if (edits||production)
    for (const { x, z, kind, size } of edits?.entities??region.props) {
      if (kind !== 'rock' && kind !== 'torch') continue
      const o = {
        kind,
        x,
        z,
        r: kind === 'rock' ? size : 0.42,
        h: kind === 'rock' ? 1.3 * size : 1.95,
        y: field.height(x, z),
        spin: 0,
      }
      scenery.push(o)
      obstacles.push(o)
    }
  if (i === 1) obstacles.push({ kind: 'boat', x: -14, z: field.river(-14), r: 1.9 })
  const anchors = [
    exit,
    { x: 0, z: start },
    region.guideAt??{ x: -1.45, z: start - 3.2 },
    ...items,
    ...spawns.map(([, x, z]) => ({ x, z })),
    star,
  ]
  if (stranger) anchors.push({ x: stranger[1], z: stranger[2] })
  // Generation-only footprints retain the prior placement exclusion of a
  // replaced rock without publishing a phantom physical obstacle or prop.
  const replacedRockFootprints=[]
  let replacedGenerated=0
  function place(kind, x, z, r, h, solid = true, generated=false) {
    const object = { kind, x, z, r, h, y: field.height(x, z), spin: rng() * 6.28 }
    if (
      kind !== 'gate' &&
      (anchors.some((p) => dist(object, p) < r + 2.4) ||
        field.bank(x, z) < r + 0.6 ||
        Math.abs(x) < r + 3.45 ||
        Math.abs(x - field.path(z)) < r + 2.15 ||
        obstacles.some((p) => dist(object, p) < p.r + r + 1.95)||
        field.geologyExposure&&replacedRockFootprints.some(p=>dist(object,p)<p.r+r+1.95))
    )
      return
    if(field.genesis){
      const site=field.genesis.sampleAt(x,z)
      const chance=kind==='tree'||kind==='cypress' ? .26+.93*site.canopy:.48+.66*(site.rock+site.wear)
      if(habitat()>chance)return
      if(options.oakProfileVersion===1&&generated&&kind==='tree'){
        const oak=sampleOak(seed,x,z,site)
        if(oak)object.oak=oak
      }
    }
    if(generated&&kind==='rock'&&field.geologyExposure?.intersectsFootprint(x,z,r)){
      if(solid)replacedRockFootprints.push(object)
      replacedGenerated++
      return
    }
    if (kind === 'rock' && h <= 0.42) object.stepHeight = h
    if (kind === 'pillar' || kind === 'gate') {
      if (kind === 'gate') object.y = field.height(0, exit.z)
      object.foundation = field.foundation(x, z, 2.8 * r, 2.8 * r, object.y, 1.5)
    }
    // A rock replaced by the terrain retains its former procedural ordinal
    // without being inserted as a marker/prop. Existing tree owner IDs remain
    // independent of the compact physical/render scenery array index.
    if(field.geologyExposure)object.formationOrdinal=scenery.length+replacedGenerated
    scenery.push(object)
    if (solid) obstacles.push(object)
  }
  for (const s of [-1, 1]) {
    place('gate', s * 2.96, exit.z, 0.87, 7)
    for (const z of [-38, -20, 7, 27, 38]) place('torch', s * 4.6, z, 0.42, 1.95)
  }
  if (i !== 0 && i !== 3) {
    for (let j = -4; j <= 4; j++)
      for (const s of [-1, 1]) {
        const z = j * 10,
          x = s * (26 + 5 * Math.sin(0.09 * z + (seed % 7)))
        place('pillar', x, z, 0.77, i < 5 && rng() < 0.42 ? 1.7 + rng() * 3 : 7.4)
      }
  }
  const habitat=random(seed^0x303e1a)
  if(genesis)yield* formChapter(field,i,anchors,scenery,options)
  for (let k = 0; k < field.spec.density; k++) {
    if(k>0&&k%64===0)yield
    const x = rng() * 120 - 60,
      z = rng() * 120 - 60
    if (Math.abs(x) < 21 && Math.abs(z) < 38 && rng() < 0.84) continue
    if (region.brushes?.length) {
      const brush=region.brushes.findLast(b=>Math.hypot(x-b.x,z-b.z)<=b.radius)
      if(brush?.kind==='clear')continue
    }
    const {kind,r,h}=wildProp(field,i,rng,x,z)
    place(
      kind,
      x,
      z,
      r,
      h,
      Math.abs(x) < limit + 2 && Math.abs(z) < limit + 2,
      true,
    )
  }
  // Independent strokes do not reshuffle the biome or bypass the physical
  // exclusions used above (including the narrative anchors and the path).
  for(const brush of region.brushes??[]){
    if(brush.kind==='clear')continue
    const gen=random(seed^brush.key)
    for(let n=0;n<brush.radius*brush.radius*.8;n++){
      const a=gen()*6.283185,r=Math.sqrt(gen())*brush.radius
      const x=brush.x+r*Math.cos(a),z=brush.z+r*Math.sin(a)
      if(Math.abs(x)>limit||Math.abs(z)>limit||region.brushes.findLast(b=>Math.hypot(x-b.x,z-b.z)<=b.radius)!==brush)continue
      if(brush.kind==='grove'&&field.spec.tree)place(field.spec.tree,x,z,.28+gen()*.43,6+gen()*10)
      else place('rock',x,z,.5+gen(),.45+gen()*1.2)
    }
  }
  indexObstacles(obstacles)
  return { field, seed, items, obstacles, scenery, star, spawns, stranger }
}

// A secondary route across all regions. Its progress survives repopulating free mode.
import {stars} from './adventure-content.js'
export {stars}
