import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'

const modules=['pbr-surfaces','graphics','material-catalogue']
for(const first of modules)test('cold material consumer initializes from '+first,()=>{
  const order=[first,...modules.filter(name=>name!==first)]
  const code=`
    import assert from 'node:assert/strict'
    const m={}
    for (const name of ${JSON.stringify(order)}) m[name]=await import('./engine/src/'+name+'.js')
    const {materialCatalogue}=m['material-catalogue']
    const {surfaceRecipe}=m['pbr-surfaces']
    assert.ok(Object.isFrozen(materialCatalogue))
    assert.ok(materialCatalogue['forest-bark'])
    for(const entry of Object.values(materialCatalogue)){
      assert.ok(Object.isFrozen(entry.recipe))
      assert.deepEqual(surfaceRecipe(entry.recipe),entry.recipe)
    }
    const {alloy}=await import('./engine/src/alloy-material.js')
    assert.equal(m.graphics.alloy,alloy)
    const mat=alloy(0xffffff)
    assert.equal(mat.metalness,.54)
    assert.equal(mat.roughness,.36)
    assert.equal(mat.onBeforeCompile.rigidInstances,true)
    const shader={fragmentShader:'#include <opaque_fragment>'}
    mat.onBeforeCompile(shader)
    assert.ok(shader.fragmentShader.includes('outgoingLight+=env*material.specularColor*.22;'))
    mat.dispose()
  `
  const result=spawnSync(process.execPath,['--input-type=module','-e',code],{
    cwd:fileURLToPath(new URL('..',import.meta.url)),encoding:'utf8',timeout:20000
  })
  assert.equal(result.error,undefined)
  assert.equal(result.status,0,result.stderr||result.stdout)
})
