import {divinaMaterialPresentation} from './material-presentation.js'
import {solveCrownGrowth,crownSpherePadding} from '@travessia/engine/crown-growth'
import {crownView,applyCrownGrowth} from '@travessia/engine/crown-view'
import {materialInputs} from '@travessia/engine/material-relations'
import {branchResponseMax,structuralBranchResponseMax} from '@travessia/engine/vegetation-branch-response'
import {rockVegetationPose} from '@travessia/engine/rock-contacts'
import { worldStream } from '@travessia/engine'
import {
  brushTransform,ownSceneLease,
  splitInstances,
  instanceStream,
  passFilter,
  sceneAtmosphereDensity,
  inspectVegetationBend,createVegetationWindClock,createVegetationBranchView,createVegetationRootView,applyVegetationRootGrounding,defineVegetationWind,vegetationWindPadding,vegetationDescriptor,vegetationCellBounds,vegetationCells,packedVegetationCapacity,vegetationFogRange,vegetationPolicy,
} from '@travessia/engine/graphics'
import * as T from '@travessia/engine/three'
import {generateProceduralTree,proceduralTreeVariants,canopyLod,canopyMask} from '@travessia/engine/procedural-trees'
import {vegetationPartGeometry,vegetationPartMaterial,vegetationParts,attachCanopyMaterial} from '@travessia/engine/vegetation-catalogue'
import { random,chapterEdit } from './mundo.js'
import {authorForestCover,campaignForestManifest} from './campaign-forest.js'
import {campaignVegetationResponse,grassReactionId,reactionMatrix,vegetationTreeObstacles,reactionLocalHeight,bindReactionDescriptor} from './vegetation-response.js'
import {vegetationProfiles} from '@travessia/engine/vegetation-reaction'
import {campaignBarkMaterial} from './tree-bark-material.js'
import {campaignTreeHabitat} from './tree-habitat.js'
import {campaignWoodSurfaceFor} from './campaign-wood-contact.js'
import {createSurfaceDetailSelector,createWoodUltraDetailView} from '@travessia/engine/surface-ultra-detail'
import {vegetationPoseSnapshot} from '@travessia/engine/graphics'
import {campaignTreeVariant,campaignTreeMode,campaignTreeModel,campaignTreeScale,campaignTreeBounds,campaignCanopy,campaignWoodStyle,campaignLimbAmplitude,campaignTreeWindProfile,campaignApprovedBarkMaterial} from './campaign-tree-visual.js'

export {plants} from './procedural-art.js'

const winds=Object.freeze(Object.fromEntries(Object.entries(vegetationParts).filter(([,part])=>part.amplitude!==undefined).map(([kind,part])=>[
  kind,defineVegetationWind({amplitude:part.amplitude,flutter:part.flutter,space:'batch'}),
])))
const structuralWinds=Object.freeze(Object.fromEntries(['wood','leaf'].map(kind=>[kind,defineVegetationWind({...winds[kind],limbAmplitude:campaignLimbAmplitude,limbResponseMax:structuralBranchResponseMax})])))
const impactWinds=Object.freeze(Object.fromEntries(['wood','leaf'].map(kind=>[kind,defineVegetationWind({...winds[kind],limbAmplitude:campaignLimbAmplitude,limbResponseMax:branchResponseMax})])))
const articulatedWinds=Object.freeze(Object.fromEntries(['wood','leaf'].map(kind=>[kind,defineVegetationWind({...winds[kind],limbAmplitude:campaignLimbAmplitude})])))
export function flora(scene, assets, game, high, volumes, {placement, sampleTerrain,resident,barkPool,forestAssets} = {}) {
  const geometryFor=forestAssets?.geometry??vegetationPartGeometry
  if(resident&&(!Number.isFinite(resident.padding)||resident.padding<0||resident.padding>2||typeof resident.resolve!=='function'))throw TypeError('Invalid flora residency')
  const { field: f, i } = game,
    rand = random(game.seed ^ 927489)
  // Campaign defaults to two seeded procedural tree shapes. Test-only
  // original/named A/B remains available; voxel host placement is unchanged.
  const key=typeof __TEST__!=='undefined'&&__TEST__?new URLSearchParams(globalThis.location?.search).get('proceduralTree'):null
  const mode=campaignTreeMode(key,!!(placement||resident))
  const canopy=key==='directional'||key==='classic'?key:campaignCanopy
  const woodKey=typeof __TEST__!=='undefined'&&__TEST__?new URLSearchParams(globalThis.location?.search).get('proceduralWood'):null
  const barkOriginal=typeof __TEST__!=='undefined'&&__TEST__&&new URLSearchParams(globalThis.location?.search).get('proceduralBarkMaterial')==='original'
  const woodStyle=['legacy','rounded','plated','weathered'].includes(woodKey)?woodKey:campaignWoodStyle
  const normalCandidate=!placement&&!resident&&i===0&&!game.data?.free&&!chapterEdit(i)&&mode==='campaign'&&canopy===campaignCanopy&&woodStyle===campaignWoodStyle&&Number.isInteger(game.seed)&&game.seed>=0&&game.seed<=0xffffffff
  const visit=normalCandidate&&game.forestVisit?.matches(game)?game.forestVisit:null
  const branchView=visit?.reaction.branchPose?createVegetationBranchView(visit.reaction.branchPose):null,groundView=visit?.grounding?createVegetationRootView(visit.grounding,branchView):null,windClock=createVegetationWindClock({spatial:!!game.climate.state.spatial,branches:branchView,grounding:groundView});if(groundView)ownSceneLease(scene,[groundView.texture],()=>groundView.dispose());if(windClock.field)ownSceneLease(scene,[windClock.field.texture.value],()=>windClock.field.texture.value.dispose());if(branchView)ownSceneLease(scene,branchView.textures,()=>branchView.dispose())
  if(normalCandidate&&game.forestOwnership===true&&!visit)throw Error('Game must prepare forest visit before rendering')
  const manifest=normalCandidate?(visit?.manifest??campaignForestManifest({field:f,seed:game.seed,chapter:i,scenery:game.scenery,obstacles:game.obstacles})):null
  const authoredTrees=manifest&&new Map(manifest.trees.map(r=>[r.index,r]))
  const near=high?20:13,mid=high?43:32
  const leafRanges=new T.Vector3(near,mid,near*.71)
  const variant=Object.hasOwn(proceduralTreeVariants,mode)?generateProceduralTree(proceduralTreeVariants[mode]):null
  if(variant)for(const kind of ['wood','leaf'])for(const [data] of variant[kind])for(let j=0;j<data.length;j+=5){data[j]*=4.5/variant.height;data[j+1]*=4.5/variant.height;data[j+2]*=4.5/variant.height}
  const streams = new Map()
  const sets = { wood: [], leaf: [], stone: [], grass: [], bush: [] },
    descriptor=vegetationDescriptor()
  const patches = new Map(), treeSets=new Map(), reactiveTrees=[]
  const reactive=!placement&&!resident&&[0,4,5].includes(i),nativeTree=reactive&&!manifest?vegetationTreeObstacles(game.obstacles):null
  const grassHeight=reactive?reactionLocalHeight(assets.grass.lods):0,bushHeight=reactive?reactionLocalHeight(assets.bush.lods):0,
    legacyHeight=reactive?reactionLocalHeight(variant?.wood??assets.wood.lods,variant?.leaf??assets.leaf.lods):0
  const modelHeights=new Map()
  function plant(kind, x, y, z, sx, sy, sz, angle, r) {
    if(placement){
      const at=placement(kind,x,y,z)
      if(!at)return null
      ;[x,y,z]=at
    }
    if (kind === 'grass') {
      const key = Math.floor(x / 8) + ',' + Math.floor(z / 8)
      if (!patches.has(key)) patches.set(key, [])
      patches.get(key).push(x, y, z, sx, sy, angle, r)
      return
    }
    const item=descriptor(x, y, z, sx, sy, sz, angle, r)
    if(reactive&&kind==='bush')bindReactionDescriptor(item,'b:'+sets.bush.length,'bush',bushHeight)
    sets[kind].push(item);return item
  }
  for (const [sceneryIndex,source] of game.scenery.entries()) {
    const { x, y, z, r, h, kind, spin }=source
    if (kind === 'rock'){
      const pose=rockVegetationPose({x,y,z,r,h,spin})
      const stone=plant('stone',pose.x,pose.y,pose.z,pose.sx,pose.sy,pose.sz,pose.yaw,Math.max(r,h)*1.6)
      if(stone&&source.material)stone.resource=source
    }
    if (kind === 'tree' || kind === 'cypress') {
      if(mode==='campaign'){
        const owned=visit?.tree(sceneryIndex),authored=authoredTrees?.get(sceneryIndex),id=authored?.variant??campaignTreeVariant(game.seed,{x,z}),model=owned?.model??campaignTreeModel(id,canopy,woodStyle)
        if(!treeSets.has(id))treeSets.set(id,{model,wood:[],leaf:[]})
        const batch=treeSets.get(id)
        let wood=owned?.descriptor
        if(!wood){
          const [sx,sy,sz]=campaignTreeScale(model,source.mature??source)
          wood=campaignTreeBounds(model,descriptor(x,y,z,sx,sy,sz,spin,h*.86))
          if(reactive){if(!modelHeights.has(id))modelHeights.set(id,reactionLocalHeight(model.wood,model.leaf,model.sectors));bindReactionDescriptor(wood,authored?.id??'t:'+sceneryIndex,'tree',modelHeights.get(id));const obstacle=authored?authored.obstacle:nativeTree(source);if(obstacle)reactiveTrees.push({source:obstacle,descriptor:wood})}
        }
        if(!wood.crown&&!placement&&!resident&&!chapterEdit(i)&&mode==='campaign')
          wood.crown=solveCrownGrowth(model,wood.m.elements,f,source.oak)
        if(wood.crown)wood.bounds.radius+=source.oak&&model.sectors
          ?crownSpherePadding(model,wood.m.elements,wood.crown):wood.crown.padding
        if(source.material)wood.resource=source
        batch.wood.push(wood)
        // Preserve the original RNG consumption, including bare trees and
        // every later shrub/grass placement in the native campaign.
        if(authored?authored.leaf:i===5||rand()<.76)batch.leaf.push(wood)
      }else{
        const w = ((0.54 + r * 0.56) * h) / 4.5
        const wood=plant('wood', x, y - 0.28, z, w, h / 4.5, w, spin, h * 0.86)
        if(reactive&&wood){bindReactionDescriptor(wood,'t:'+sceneryIndex,'tree',legacyHeight);const obstacle=nativeTree(source);if(obstacle)reactiveTrees.push({source:obstacle,descriptor:wood})}
        if (i === 5 || rand() < 0.76) {if(wood)sets.leaf.push(wood)}
      }
    }
  }
  const gravel = random(game.seed ^ 24831)
  for (let j = 0; j < 125; j++) {
    const cx = f.cover?f.cover.cx+(gravel()-.5)*f.cover.size:gravel()*112-56,
      side = gravel() < 0.5 ? -1 : 1
    if (Math.abs(cx) < 4) continue
    for (let k = 0; k < 6; k++) {
      const x = cx + (gravel() - 0.5) * 3,
        z = (f.cover?f.row(f.cover.cz)+f.river(x,f.cover.cz):f.river(x)) + side * (f.radius(x) + gravel() * 1.95 - 0.85)
      const r = 0.056 + 0.38 * gravel() ** 3
      if(f.cover&&Math.abs(z-f.cover.cz)>=f.cover.size/2)continue
      plant('stone', x, f.bed(x, z) - 0.13 * r, z, 10 * r, 4 * r, 7 * r, gravel() * 6.28, 1.42 * r)
    }
  }
  if(manifest){
    if(visit)sets.bush.push(...visit.bushesForView(bushHeight))
    else for(const b of manifest.bushes)plant('bush',...b.args)
    for(const [key,data] of manifest.patches)patches.set(key,data)
  }else if(f.cover){
    for(const b of f.cover.bushes)plant('bush',...b.args)
    for(const [key,data] of f.cover.patches)patches.set(key,data)
  }else authorForestCover(f,i,rand,plant)
  if(f.cover)for(const [k,b] of sets.bush.entries())b.resource=f.cover.bushes[k]
  const harvested=o=>o.resource&&!o.resource.fall&&!game.open.available(o.resource)
  const fallen=new T.Matrix4(),axis=new T.Vector3(),growing=new T.Matrix4(),growth=new T.Vector3()
  function treePose(o,m){
    const scale=o.resource?.scale
    return scale&&scale<1?growing.copy(m).scale(growth.setScalar(scale)):m
  }
  function fallingPose(o,m){
    const fall=o.resource?.fall
    if(!fall)return treePose(o,m)
    const u=Math.min(1,1-(fall.end-game.open.state.time)/1.25)
    // Pivot the whole woody plant, including every directional leaf sector,
    // about its own foot. The axis is perpendicular to the last blow.
    axis.set(-Math.cos(fall.yaw),0,-Math.sin(fall.yaw))
    fallen.makeRotationAxis(axis,Math.PI*.49*u*u).multiply(m)
    return fallen.setPosition(m.elements[12],m.elements[13],m.elements[14])
  }
  // Enclose the same spheres used by the fine test, including streamed
  // grass. A rejected cell can skip every distance, LOD and light test.
  const radius=high?4:3
  for(const [key,items] of patches)if(!(items instanceof Float32Array))patches.set(key,new Float32Array(items))
  let reaction=visit?.reaction??(reactive?campaignVegetationResponse(patches,sets.bush,reactiveTrees,'dante-veg-'+i+'-'+game.seed):null),borrowedVisit=visit,activeLease=null
  if(visit){activeLease=visit.borrow();const handle={dispose(){activeLease?.dispose();activeLease=null}};ownSceneLease(scene,[handle],()=>handle.dispose())}
  else if(reaction){game.vegetationResponse=reaction;ownSceneLease(scene,[reaction.state],()=>{if(game.vegetationResponse===reaction)game.vegetationResponse=null;reaction.state.dispose()})}
  // Only one normal campaign woody surface receives the close optical
  // refinement. The exact existing posed BVH supplies true camera-to-
  // surface distance; no ray/body, LOD mesh or collider is added.
  const ultraOff=typeof __TEST__!=='undefined'&&__TEST__&&new URLSearchParams(globalThis.location?.search).get('treeUltra')==='0'
  const ultraEnabled=!ultraOff&&!placement&&!resident&&!barkOriginal&&woodStyle==='weathered'&&[0,5].includes(i)&&!game.data?.free
  let ultraSnapshot=null
  const ultraMatrix=new T.Matrix4(),ultraSample=new Float64Array(3),ultraIdentity=Array.from(new T.Matrix4().elements,Math.fround)
  function ultraPose(){
   if(ultraSnapshot)return ultraSnapshot
   const field=windClock.field;return ultraSnapshot=vegetationPoseSnapshot({tick:reaction?.state.tick??0,time:windClock.time.value,strength:windClock.strength.value,origin:windClock.origin.value.toArray(),field:field?{size:32,bytes:field.texture.value.image.data,bounds:field.bounds.value.toArray(),blend:field.blend.value}:null})
  }
  const ultraOwners=[]
  if(ultraEnabled)for(const [id,{model,wood}] of treeSets)for(const o of wood){
   const surface=campaignWoodSurfaceFor(id,model),x=Math.fround(o.m.elements[12]),z=Math.fround(o.m.elements[14]),radius=Math.min(60,model.radial*Math.hypot(o.m.elements[0],o.m.elements[2])+model.padding+.8)
   ultraOwners.push({id:o.reactionId??x+':'+z,x,z,radius,descriptor:o,nearest(point,limit){
    const m=reaction&&!reaction.state.disposed?reactionMatrix(o,reaction.state,ultraSample,ultraMatrix):o.m,limb=reaction?.branchPose?.owner(o.reactionId)
    return surface.prepare({snapshot:ultraPose(),instanceMatrix:Array.from(m.elements,Math.fround),modelMatrix:ultraIdentity,limbResponses:limb?.values??null,rootOffsets:o.rootGrounding?.offsets??null,crown:o.crown}).nearest(point,limit)?.distance??null
   }})
  }
  const ultraSelector=ultraOwners.length?createSurfaceDetailSelector(ultraOwners):null
  // Selva and Jardim share the regional habitat/ultra array lease; the
  // Jardim ecology owner is independent of its existing physical vegetation.
  const mossOff=typeof __TEST__!=='undefined'&&__TEST__&&new URLSearchParams(globalThis.location?.search).get('treeMoss')==='0'
  const {structural,relations}=divinaMaterialPresentation(game)
  const barkResponse=relations?materialInputs():null
  let environment=game.environment
  const mossView=!mossOff&&[0,5].includes(i)&&ultraSelector?campaignTreeHabitat(game,treeSets):null
  const borrowDetail=forestAssets&&!mossView
  const ultraView=ultraSelector?(borrowDetail?forestAssets.detail(ultraSelector):createWoodUltraDetailView(ultraSelector,undefined,mossView?.texture??null)):null
  if(mossView)ownSceneLease(scene,[mossView.texture],()=>mossView.dispose())
  else if(ultraView&&!borrowDetail)ownSceneLease(scene,[ultraView.texture],()=>ultraView.dispose())
  const capacity=packedVegetationCapacity(patches,radius,7)
  const cover = patches.size
    ? worldStream({
        size: 8,
        radius,
        budget: 10,
        seed: game.seed,
        sampleTerrain: sampleTerrain??((x, z) => f.bed(x, z)),
        loadSector(key, { x, z, lod, seed }) {
          const data = patches.get(key),
            items = []
          if (data)
            for (let k = lod * (seed & 1) * 7; k < data.length; k += 7 * (1 + lod)) {
              const [u, y, v, s, h, a, r] = data.subarray(k, k + 7)
              const o=descriptor(u, y, v, s, h, s, a, r)
              if(reaction)bindReactionDescriptor(o,grassReactionId(key,k/7),'grass',grassHeight)
              items.push(o)
            }
          return { x: x * 8 + 4, z: z * 8 + 4, items, box: vegetationCellBounds(items) }
        },
      })
    : null
  // Compact only during an issued oblique pass. Keep an explicit diagnostic bypass.
  const mirrorCull = new URLSearchParams(globalThis.location?.search).get('mirrorCull') !== '0'
  const bendPlant = brushTransform(),reactionSample=new Float64Array(3),bendMatrix=new T.Matrix4()
  const crowns=crownView([...treeSets.values()].flatMap(set=>set.wood),visit?.reaction.branchPose)
  if(crowns)ownSceneLease(scene,[crowns.texture],()=>crowns.texture.dispose())
  const batches = [],materials=new Map()
  const parts=Object.entries(sets).map(([kind,objects])=>({kind,objects,lods:variant?.[kind]}))
  for(const [id,{model,wood,leaf}] of treeSets)for(const [kind,objects] of [['wood',wood],['leaf',leaf]])parts.push({kind,objects,lods:model[kind],id,model,articulated:!!model.articulation,barkProfile:kind==='wood'?model.wood[0][2]?.bark?.morphology:null,sectors:kind==='leaf'?model.sectors:null})
  for (const {kind,objects,lods,id,barkProfile,sectors,articulated,model} of parts) {
    if (!objects.length && !(kind === 'grass' && cover)) continue
    const rock = kind === 'stone',
      wood = kind === 'wood',
      grass = kind === 'grass',
      leaf = kind === 'leaf'
    const asset = assets[kind],
      autumn = i === 0
    const tint = rock
      ? i < 4
        ? 0x998780
        : 0xcfc3aa
      : wood
        ? 0xb8a490
        : autumn
          ? 0xb58d56
          : i === 4
            ? 0xffcf79
            : 0xe5ffb8
    // Procedural campaign wood borrows one authored PBR set across both
    // tree variants and all LODs. Original atlas geometry is untouched.
    const windProfile=campaignTreeWindProfile(articulated?(branchView?(reaction?.branchPose?.responseMax>branchResponseMax?structuralWinds[kind]:impactWinds[kind]):articulatedWinds[kind]):winds[kind],model),bark=wood&&!!id&&!barkOriginal,materialKey=(bark?'procedural-wood:'+JSON.stringify(barkProfile??{}):kind)+(articulated?(branchView?':articulated-impact':':articulated'):'')+(windProfile?.coherentTree?':coherent:'+id:'')
    if(!materials.has(materialKey)){
      const source=bark?campaignBarkMaterial(scene,windClock,windProfile,barkProfile??{},woodStyle==='weathered',!!model?.wood[0][2]?.graftBlendEntries,ultraView,mossView,structural||(i===0&&campaignApprovedBarkMaterial(model)),barkResponse,barkPool):vegetationPartMaterial(kind,asset.tex,windClock,{tint,space:'batch',windProfile})
      if(id&&crowns)applyCrownGrowth(source,crowns)
      materials.set(materialKey,sectors?attachCanopyMaterial(source,leafRanges):source)
    }
    const mat=materials.get(materialKey)
    let support
    const meshes = (lods??asset.lods).map((lod, k) => {
      const geometry=geometryFor(kind,lod,support)
      if(sectors&&k===0)support=geometry
      const mesh = new T.InstancedMesh(geometry, mat, grass ? capacity : objects.length)
      if(id){mesh.name=`Campaign tree ${id} ${kind} LOD${k}`;mesh.userData.campaignTree={id,kind,lod:k}}
      mesh.frustumCulled = false
      mesh.userData.excludeReflection = grass
      mesh.receiveShadow = true
      if (leaf || grass) mesh.renderOrder = 5
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
      scene.add(mesh)
      return mesh
    })
    // Only fine terminal sprays use these four unsplit streams. Preserve all
    // local lights, keep the stable support in reflections and static depth.
    const detail=sectors?.map((part,sector)=>{
      if(!part[1].length)return null
      const mesh=new T.InstancedMesh(geometryFor(kind,part),mat,objects.length)
      mesh.name=`Campaign tree ${id} foliage sector ${sector}`
      mesh.userData.campaignTree={id,kind,sector}
      mesh.userData.excludeReflection=true
      mesh.frustumCulled=false
      mesh.receiveShadow=true
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
      scene.add(mesh)
      return mesh
    })
    if (grass) meshes[0].addEventListener('dispose', () => cover.dispose())
    // Sun visibility is independent of the eye. A tree behind the player can
    // still cast onto the river. Use a separate alpha-tested silhouette.
    if (!grass) {
      const depth = new T.MeshDepthMaterial({
        colorWrite: false,
        side: T.DoubleSide,
        map: leaf ? asset.tex : null,
        alphaTest: mat.alphaTest,
      })
      if(sectors)attachCanopyMaterial(depth,leafRanges)
      if(wood&&id&&groundView)applyVegetationRootGrounding(depth,groundView,{wind:false})
      if(id&&crowns)applyCrownGrowth(depth,crowns,{depth:true})
      // The cached silhouette uses the neutral pose. The visible branches still sway.
      const lod = meshes[Math.min(meshes.length - 1, high && kind !== 'bush' ? 1 : 2)]
      const caster = new T.InstancedMesh(lod.geometry, depth, objects.length)
      if(id){caster.name=`Campaign tree ${id} ${kind} shadow`;caster.userData.campaignTree={id,kind,shadow:true}}
      caster.customDepthMaterial = depth
      caster.frustumCulled = false
      caster.castShadow = true
      caster.userData.staticShadow = true
      caster.layers.disableAll()
      caster.instanceMatrix.setUsage(T.DynamicDrawUsage)
      lod.geometry.computeBoundingBox()
      const shadowsByObject = objects
        .filter((o) => !rock || o.bounds.radius >= 0.65)
        .map((o) => ({
          o,
          box: lod.geometry.boundingBox.clone().applyMatrix4(o.m).expandByScalar(0.001+(o.rootGrounding?.maxAbs??0)),
        }))
      const shadows = instanceStream(caster)
      caster.userData.shadowCull = (frustum) => {
        caster.count = 0
        for (const { o, box } of shadowsByObject) {
          const live=resident?resident.resolve(o):o
          if(!live||harvested(live)||live.resource?.fall)continue
          const shadowBox=resident?lod.geometry.boundingBox.clone().applyMatrix4(live.m).expandByScalar(.001):box
          if (frustum.intersectsSphere(live.bounds) && frustum.intersectsBox(shadowBox)) shadows.push(live.m,treePose(live,live.m))
        }
        shadows.finish()
      }
      scene.add(caster)
    }
    // The directional leaf group uses full local lighting once per LOD.
    // Splitting it can add a ninth draw at a light boundary. Preserve the
    // usual point-light partition on wood and all other vegetation.
    const groups = !rock && !sectors
      ? meshes.map((mesh) => {
          const peak=inspectVegetationBend(mesh.geometry)
          const profile=grass?'grass':kind==='bush'?'bush':'tree'
          const padding=vegetationWindPadding(peak,windProfile)+(id?Math.max(0,...objects.map(o=>o.crown?.padding??0)):0)+(wood&&id?visit?.grounding?.maxAbs??0:0)+(reaction?(profile==='tree'?reaction.rootResponseMax??vegetationProfiles.tree.maxDeflectionM:vegetationProfiles[profile].maxDeflectionM):0)
          const pair=splitInstances(mesh,volumes,padding)
          if(id){pair.outside.name=mesh.name+' outside local lights';pair.outside.userData.campaignTree=mesh.userData.campaignTree}
          if (mirrorCull && !grass)
            for (const m of [mesh, pair.outside])
              m.userData.mirrorCull = passFilter(m,padding)
          scene.add(pair.outside)
          return pair
        })
      : null
    // A single distance check drops entire 8 m cells of ground cover.
    const cells=vegetationCells(objects)
    if(resident)for(const cell of cells.values()){cell.box.min.y-=resident.padding;cell.box.max.y+=resident.padding}
    const all = groups ? meshes.concat(groups.map((p) => p.outside)) : meshes
    if(detail)all.push(...detail.filter(Boolean))
    for (const m of all) {
      m.renderOrder = meshes[0].renderOrder
      if (mirrorCull && (rock || (sectors && !m.userData.excludeReflection))) {
        const padding = rock ? 0 : vegetationWindPadding(inspectVegetationBend(m.geometry), winds[kind]) +
          (reaction ? vegetationProfiles.tree.maxDeflectionM : 0)
        m.userData.mirrorCull = passFilter(m, padding)
      }
      streams.set(m, instanceStream(m))
    }
    batches.push({
      foliage:kind==='leaf',
      flexible: grass || kind === 'bush',
      cells: grass ? cover : cells,
      groups,
      detail,
      all,
      meshes,
      policy:vegetationPolicy({near:kind==='bush'?6:near,mid:kind==='bush'?15:mid,range:grass?(high?26:18):kind==='bush'?45:115}),
    })
  }
  const frustum = new T.Frustum(),
    vp = new T.Matrix4(),
    last = new T.Matrix4()
  let lastFog, lastRevision,lastResidentRevision,lastReactionRevision
  const animate=(camera, changed,dt=0) => {
    const climate=game.climate
    // The host integrates absorption/drying. A scene keeps its own receiver
    // even while the active player crosses into another region.
    if(barkResponse)barkResponse.water.value.x=environment.wet
    windClock.update(climate.state.windTravel,climate.state.windScale??climate.state.wind)
    windClock.updateField(climate.fieldFor?.(i)??(climate.fieldChapter===i?climate.field:null));branchView?.update(reaction?.branchPose)
    camera.updateMatrixWorld()
    vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    if(ultraSelector){ultraSnapshot=null;frustum.setFromProjectionMatrix(vp);ultraSelector.update(camera.position,Math.max(0,dt),owner=>frustum.intersectsSphere(owner.descriptor.bounds))}
    // Keep near silhouettes intact. Where fog absorbs over 70% of the
    // light, switch to the distant mesh. Bucket changes to avoid reuploads.
    const fogRange = vegetationFogRange(sceneAtmosphereDensity(scene))
    cover?.update(camera.position)
    if (!changed && lastReactionRevision===reaction?.state.revision && lastRevision === cover?.revision && lastResidentRevision===resident?.revision && vp.equals(last) && lastFog === fogRange)
      return
    lastReactionRevision=reaction?.state.revision
    lastRevision = cover?.revision
    lastResidentRevision=resident?.revision
    lastFog = fogRange
    last.copy(vp)
    frustum.setFromProjectionMatrix(vp)
    leafRanges.y=Math.max(near,Math.min(mid,fogRange))
    for(const {foliage,flexible,cells,meshes,groups,all,policy,detail} of batches){
      policy.fog(fogRange)
      for(const m of all)m.count=0
      for(const cell of cells.values()){
        if(!policy.cellVisible(cell,camera.position,frustum))continue
        for(const authored of cell.items){
          const o=resident?resident.resolve(authored):authored
          if(!o||harvested(o))continue
          // Cut away only overhanging crowns in the builder camera's
          // foreground. Trunks, shadows, collision and the save stay intact.
          if(foliage&&camera.userData.buildFocus){
            const focus=camera.userData.buildFocus
            if(Math.hypot(o.x-camera.position.x,o.z-camera.position.z)<9||
               Math.hypot(o.x-focus.x,o.z-focus.z)<6)continue
          }
          let lod=policy.lod(o,camera.position,frustum,meshes.length)
          if(lod<0)continue
          const posed=fallingPose(o,reaction&&!reaction.state.disposed?reactionMatrix(o,reaction.state,reactionSample,bendMatrix):o.m)
          if(detail){
            const d2=(o.x-camera.position.x)**2+(o.z-camera.position.z)**2
            lod=o.leafLod=canopyLod(lod,o.leafLod,d2,near,leafRanges.y)
            if(lod===0&&d2<(leafRanges.z*(o.leafMask?1:.96))**2){
              const mask=o.leafMask=canopyMask(o.m,camera.position,o.leafMask)
              for(let s=0;s<4;s++)if((mask&(1<<s))&&detail[s])streams.get(detail[s]).push(o.m,posed)
            }else o.leafMask=0
          }
          const m = groups ? groups[lod].select(o.m) : meshes[lod]
          streams.get(m).push(o.m, reaction?posed:flexible ? bendPlant(o.m, game.p) : o.m)
        }
      }
      for (const m of all) {
        m.visible = m.count > 0
        streams.get(m).finish()
      }
    }
  }
  const crownBatches=[...treeSets.values()].map(({model,leaf})=>[model.leaf[0][0],leaf])
  if(sets.leaf.length)crownBatches.push([(variant?.leaf??assets.leaf.lods)[0][0],sets.leaf])
  animate.rainCanopies=(camera,out)=>{
    const eye=camera.position
    for(const [vertices,objects] of crownBatches){
      const {center,half}=rainCrownBounds(vertices)
      for(const authored of objects){
        const o=resident?resident.resolve(authored):authored
        if(!o||harvested(o)||o.resource?.fall||
          Math.abs(o.x-eye.x)>24||Math.abs(o.z-eye.z)>24)continue
        const m=treePose(o,o.m).elements
        const halfX=Math.abs(m[0])*half[0]+Math.abs(m[8])*half[2]
        const halfZ=Math.abs(m[2])*half[0]+Math.abs(m[10])*half[2]
        const x=m[12]+m[0]*center[0]+m[8]*center[2]
        const y=m[13]+m[5]*center[1]
        const z=m[14]+m[2]*center[0]+m[10]*center[2]
        if(halfX>.1&&halfZ>.1&&y>eye.y-8&&Math.abs(x-eye.x)<12+halfX&&Math.abs(z-eye.z)<12+halfZ)
          out.push({x,y,z,halfX,halfZ,foliage:true})
      }
    }
  }
  if(typeof __TEST__!=='undefined'&&__TEST__&&ultraSelector)animate.ultraDetail=ultraSelector
  if(visit)animate.rebindForest=(next,nextEnvironment)=>{
    if(barkResponse&&!Number.isFinite(nextEnvironment?.wet))return false
    if(!activeLease||!borrowedVisit.samePresentation(next)||!!branchView!==!!next.reaction.branchPose||mossView&&!!mossView.uniforms.mossEvolutionField!==!!next.mossEvolution)return false
    const replacement=next.borrow();activeLease.dispose();activeLease=replacement
    if(mossView?.uniforms.mossEvolutionField&&next.mossEvolution)mossView.uniforms.mossEvolutionField.value=next.mossEvolution.field.factors
    borrowedVisit=next;reaction=next.reaction;lastReactionRevision=undefined
    // Reuse changes the visit owner, never the source scene during a bridge.
    if(barkResponse)environment=nextEnvironment
    return true
  }
  return animate
}

const foliageBounds=new WeakMap()
function rainCrownBounds(vertices){
  let bounds=foliageBounds.get(vertices)
  if(bounds)return bounds
  const low=[Infinity,Infinity,Infinity],high=[-Infinity,-Infinity,-Infinity]
  for(let i=0;i<vertices.length;i+=5)for(let axis=0;axis<3;axis++){
    low[axis]=Math.min(low[axis],vertices[i+axis])
    high[axis]=Math.max(high[axis],vertices[i+axis])
  }
  bounds={center:low.map((v,i)=>(v+high[i])/2),half:low.map((v,i)=>(high[i]-v)/2)}
  foliageBounds.set(vertices,bounds)
  return bounds
}
