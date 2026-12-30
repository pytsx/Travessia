import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'

// Continue the offline journey with the stock camera and movement inputs.
export async function interior(page,out){
 const shots=[]
 async function walk(key,axis,n,sign){
  await page.keyboard.down(key)
  try {
   await page.waitForFunction(([axis,n,s])=>(veredas.state().player[axis]-n)*s>=0,[axis,n,sign],{timeout:6500})
  }finally{await page.keyboard.up(key)}
 }
 async function shot(name){
  await page.waitForTimeout(330)
  const r=await page.evaluate(()=>({player:veredas.state().player,...veredas.visibility()}))
  const [x,y,z]=r.position,p=r.player
  const distance=Math.hypot(x-p.x,y-p.y-1.56,z-p.z)
  const masked=r.parts.filter(t=>!t.visible)
  console.log(name,p.x,p.y,p.z,distance,masked.length)
  if(out)await page.screenshot({path:out+'/'+name+'.jpg',quality:91})
  shots.push({name,...r,distance})
  assert.ok(r.trees && y>=p.y+1.56-.001 && distance>=1.649)
  assert.equal(r.parts.length,16)
  assert.equal(r.parts.filter(t=>t.kind==='floor'&&t.visible).length,4,'ground footprint stays visible')
  return masked
 }
 await walk('s','z',4.02,1)
 await walk('a','x',-.63,-1)
 assert.equal((await shot('fachada')).length,0)
 await walk('w','z',1.92,-1)
 const hidden=await shot('dentro')
 assert.equal(hidden.filter(q=>q.kind==='roof').length,4)
 assert.equal(hidden.filter(q=>q.kind!=='roof'&&q.z===3).length,2)
 assert.equal(hidden.length,6)
 await page.keyboard.press('b')
 await page.waitForFunction(()=>document.body.classList.contains('design'))
 await page.waitForTimeout(200)
 assert.ok((await page.evaluate(()=>veredas.visibility().parts)).every(p=>p.visible))
 await page.keyboard.press('b')
 assert.equal((await shot('retomar')).length,6)
 await walk('s','z',4.05,1)
 await walk('d','x',2.19,1)
 await walk('w','z',-.9,-1)
 assert.equal((await shot('lado')).length,0)
 await walk('a','x',-.58,-1)
 const behind=await shot('atras')
 assert.equal(behind.length,12)
 assert.ok(behind.every(p=>p.kind!=='floor'),'only the floor footprint remains outside')
 await walk('d','x',2.13,1)
 assert.equal((await shot('desobstruida')).length,0)
 if(out)writeFileSync(out+'/interior.json',JSON.stringify(shots,null,2)+'\n')
}
