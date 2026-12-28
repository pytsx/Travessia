import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import * as T from 'three'
import {createVegetationCatalogue,decodeVegetationPack,vegetationCatalogue,vegetationPartGeometry,vegetationPartMaterial,vegetationParts} from '@travessia/engine/vegetation-catalogue'
import {createVegetationWindClock} from '@travessia/engine/graphics'
import {blank,validate} from '../studio/world.js'
import {studioTransition,setStudioVisibility} from '../studio/scene-transition.js'
const bytes=readFileSync(new URL('../engine/assets/vegetation.gz',import.meta.url))

test('shared canonical offline pack and authored variants preserve exact source',async()=>{
  assert.equal(createHash('sha256').update(bytes).digest('hex'), '2b96eb67771de1352b88029057d661ed188cf322d91f913a4503f52daceaba5f')
  const assets=await decodeVegetationPack(bytes,{texture:async base64=>{
    assert.equal(Buffer.from(base64,'base64').toString('ascii',8,12),'WEBP')
    return new T.Texture()
  }})
  const clock=createVegetationWindClock()
  for(const [id,part] of Object.entries(vegetationParts)){
    assert.equal(assets[id].lods.length,part.lods)
    const g=vegetationPartGeometry(id,assets[id].lods[0]),m=vegetationPartMaterial(id,assets[id].tex,clock,{space:'batch'})
    assert.equal(m.alphaTest,part.alphaTest??0)
    assert.equal(m.side,T.DoubleSide)
    assert.equal(m.map,assets[id].tex)
    assert.equal(m.userData.vertexDaylight,true)
    g.dispose();m.dispose()
  }
  const catalogue=createVegetationCatalogue(assets,clock)
  for(const id of Object.keys(vegetationCatalogue)){
    const first=catalogue.instantiate(id),second=catalogue.instantiate(id)
    const mesh1=first.root.children[0].children[0],mesh2=second.root.children[0].children[0]
    assert.notEqual(mesh1,mesh2)
    assert.equal(mesh1.geometry,mesh2.geometry)
    assert.equal(mesh1.material,mesh2.material)
    assert.ok(first.base.radius>0)
    const original=mesh1.geometry
    first.select(first.levels-1)
    assert.equal(second.lod,0)
    assert.equal(mesh2.geometry,original)
    if(first.levels>1)assert.notEqual(mesh1.geometry,original)
    assert.equal(first.root.children[0].children.length,vegetationCatalogue[id].parts.length)
    assert.equal(first.weighted,vegetationCatalogue[id].parts.filter(kind=>vegetationParts[kind].amplitude!==undefined).length)
  }
  assert.throws(()=>catalogue.instantiate('__proto__'))
  let dispose=0; assets.wood.tex.addEventListener('dispose',()=>dispose++)
  catalogue.dispose(); catalogue.dispose()
  assert.equal(dispose,1)
})
test('built-in placement document stores only stable species, not embedded models or arbitrary URLs',()=>{
  for(const [i,id] of Object.keys(vegetationCatalogue).entries()){
    const doc=blank(),entity={id:i+1,kind:'vegetation',asset:id,x:0,z:0,y:0,scale:1,yaw:45,solid:false}
    doc.entities.push(entity)
    assert.deepEqual(validate(JSON.parse(JSON.stringify(doc))),doc)
    assert.throws(()=>validate({...doc,entities:[{...entity,asset:'https://example.com/a'}]}))
    assert.throws(()=>validate({...doc,entities:[{...entity,asset:'toString'}]}))
    assert.throws(()=>validate({...doc,entities:[{...entity,solid:true}]}))
  }
})

test('catalogue vegetation remains conservatively shared across a real segment session while LOD owns independent visibility',async()=>{
  const doc=blank()
  doc.entities=[{id:1,kind:'vegetation',asset:'tree_small_02',x:0,z:-16,y:0,scale:1,yaw:0,solid:false}]
  validate(doc)
  const visual={root:{visible:true}},view={
    segmentVisibility:(id,segment)=>{assert.equal(id,1);setStudioVisibility(visual,{segment})},
    segmentObject:id=>({identity:'tree-'+id,visible:visual.root.visible})
  }
  const session=studioTransition(doc,view)
  await session.start(12)
  assert.deepEqual(session.state(true).sharedIds,[1])
  assert.equal(session.state(true).objects[0].references,1)
  assert.equal(visual.root.visible,true)
  setStudioVisibility(visual,{lod:false})
  session.update(2);await new Promise(setImmediate);session.update(-2)
  assert.equal(session.state(true).objects[0].references,2)
  assert.equal(visual.root.visible,false)
  session.update(-12);await new Promise(setImmediate);session.update(-12)
  assert.equal(session.state(true).objects[0].references,1)
  assert.equal(visual.root.visible,false)
  session.dispose()
  assert.equal(visual.root.visible,false)
  setStudioVisibility(visual,{lod:true})
  assert.equal(visual.root.visible,true)
})
