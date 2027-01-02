import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {genesisRecipe,generateGenesis} from '@travessia/engine/world-genesis'
import {naturalSite,monthlyDemand} from '@travessia/engine/natural-site'

test('each published extension is independently versioned, hashed and small',()=>{
  for(const domain of ['lithology','hydraulic','climate']){
    const report=JSON.parse(readFileSync(new URL('../science/'+domain+'/manifest.json',import.meta.url)))
    const pack=readFileSync(new URL('../engine/src/'+domain+'-profiles.json',import.meta.url))
    assert.equal(report.sha256,createHash('sha256').update(pack).digest('hex'))
    assert.equal(report.domain,domain)
    assert(report.version===1&&report.bytes===pack.length&&pack.length<1024)
  }
})
test('specific tuff, hydraulic class and suitability descriptors require explicit inputs',()=>{
  const history=generateGenesis({seed:17,cells:8,step:1,x0:-4,z0:-4,recipe:genesisRecipe(),
    heightAt:()=>0,protectedAt:(x,z)=>x===0&&z===0})
  const original=structuredClone(history.grid)
  const sample=options=>naturalSite(history,2,2,options)
  const empty=sample()
  assert.equal(empty.soil,null)
  assert.equal(empty.substrate,null)
  assert.equal(empty.demand,null)
  assert.equal(empty.compatible.length,5)
  assert.deepEqual(naturalSite(history,0,0).compatible,[])
  const a=sample({texture:'Sand',annualRainMm:500,minC:-30,pH:6,lithology:'U12e.04-F'})
  assert.deepEqual(a.compatible,['Quercus macrocarpa'])
  assert.deepEqual(a.substrate.porosity,[.286,.394,.478])
  assert.equal(a.substrate.unconfinedMPa[1],27.234291)
  assert(a.substrate.correlation[1]<0&&Object.isFrozen(a.substrate.correlation))
  const b=sample({texture:'Clay'})
  assert(!b.compatible.includes('Quercus alba')&&b.compatible.includes('Quercus nigra'))
  assert(a.soil.conductivityMDay>b.soil.conductivityMDay)
  assert(a.soil.retention[1]<b.soil.retention[1])
  for(const invalid of [{lithology:'fractured-scree'},{texture:'toString'},{pH:15},{rain:1100}])
    assert.throws(()=>sample(invalid))
  assert.deepEqual(history.grid,original)
})
test('Hamon interpolation preserves units, variation and the domain fence',()=>{
  const month={meanC:21,days:30,daylightHours:12,rainMm:80}
  for(let meanC=0;meanC<=40;meanC+=.5){
    const result=monthlyDemand({...month,meanC})
    assert(Math.abs(result.potentialMm-13.97*30*4.95*Math.exp(.062*meanC)/100)<.13)
    assert.equal(result.balanceMm,80-result.potentialMm)
  }
  assert.equal(monthlyDemand({...month,daylightHours:6}).potentialMm,monthlyDemand(month).potentialMm/4)
  for(const invalid of [{meanC:-1},{days:32},{daylightHours:25},{rainMm:NaN}])
    assert.throws(()=>monthlyDemand({...month,...invalid}))
})
