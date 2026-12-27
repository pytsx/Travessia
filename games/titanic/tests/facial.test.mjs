import { build } from 'esbuild'
import test from 'node:test'
import assert from 'node:assert/strict'

test('Titanic · directed faces preserve rescue, geometry, head look and handholds on both passengers',async()=>{
  const {outputFiles:[out]} = await build({
    stdin:{resolveDir:process.cwd(),contents:`
      export {passengers} from './games/titanic/src/survivors.js'
      export {Group,Sprite,SpriteMaterial} from 'three'`},
    loader:{'.gz':'binary','.webp':'empty'},bundle:true,write:false,platform:'node',format:'esm',
  })
  const {passengers,Group,Sprite,SpriteMaterial} =
    await import('data:text/javascript;base64,'+Buffer.from(out.contents).toString('base64'))
  const game = {survivors:[{id:0,x:0,z:0,yaw:0,seat:-1},{id:1,x:2,z:1,yaw:0,seat:-1}],
    boat:{x:0,z:5,rudder:.2},climate:{state:{swell:1}},target:null,transfer:0}
  const yard = {glow(parent){const o = new Sprite(new SpriteMaterial());parent.add(o);return o}}
  const a = new Group(), b = new Group(), boat = new Group()
  const before = await passengers(a,yard,game), after = await passengers(b,yard,game)
  const snapshot = root => {
    const bones = [], bodies = [], eyes = []
    let indices = 0
    root.updateMatrixWorld(true)
    root.traverse(o=>{
      if (o.isBone) bones.push(...o.matrixWorld.elements)
      if (o.isSkinnedMesh) bodies.push(o.geometry.attributes.position.array)
      if (o.isMesh) indices += o.geometry.index?.count ?? 0
      if (o.isMesh && o.scale.x === .015) eyes.push(o.scale.y)
    })
    return {bones,bodies,eyes,indices}
  }
  const controls = game.survivors.map(p=>after.express(p.id,'pain',undefined,2))
  assert.ok(controls.every(c=>c.capabilities.brows && c.capabilities.eyes && !c.capabilities.jaw))
  for(let i=0;i<=150;i++){
    if (i===35) controls[0].cancel()
    if (i===60) Object.assign(game.survivors[0],{seat:0,boarded:1})
    if (i===90) game.boat.z = 60
    if (i===120) game.boat.z = 5
    const t = i/60
    assert.deepEqual(after(game,t,boat,false,i===70),before(game,t,boat,false))
    const raw = snapshot(a), directed = snapshot(b)
    assert.deepEqual(directed.bones,raw.bones)
    assert.equal(directed.indices,raw.indices)
    if (i===25) {
      assert.deepEqual(directed.bodies,raw.bodies)
      assert.equal(directed.eyes.length,4)
      assert.ok(directed.eyes.every(y=>y<.007))
    }
    if(i===70 || i===100) assert.ok(directed.eyes.every(y=>y===.015))
  }
  after.clearFaces()
  after.clearFaces()
  assert.deepEqual(snapshot(a),snapshot(b))
})
