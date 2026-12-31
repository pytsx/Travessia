// Offline acceptance through the official Studio HTML. Uses a disposable
// browser profile; its human vote is a test fixture, not production feedback.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {mkdirSync,writeFileSync,readFileSync,readdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {pathToFileURL} from 'node:url'
const out=process.env.OUT??'dist/motor-integrated-ui'
mkdirSync(out,{recursive:true})
const b=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-audio-output']})
const p=await b.newPage({offline:true,viewport:{width:1500,height:930},acceptDownloads:true})
const errors=[]
p.on('pageerror',err=>{console.error(err);errors.push(err.message)})
p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
p.setDefaultTimeout(120000)
const ui=k=>p.locator('[data-m="'+k+'"]')
const snap=async k=>p.screenshot({path:out+'/'+k+'.png'})
const ready=()=>p.waitForFunction(()=>document.querySelector('#ws')?.dataset.document==='body'&&!!document.querySelector('[data-m=compare]')?.offsetParent&&!document.querySelector('[data-m=compare]').disabled&&document.querySelector('[data-m=info]')?.textContent.includes('passos a'))
async function openLab(){
 await p.waitForSelector('#ws:not([inert])')
 if(await p.locator('#ws-show-left').isVisible())await p.locator('#ws-show-left').click()
 await p.locator('#ws-project-files button',{hasText:'Treinamento neural'}).click()
 await ready()
}
async function download(key,file,json=true){
 const [d]=await Promise.all([p.waitForEvent('download'),ui(key).click()])
 await d.saveAs(out+'/'+file)
 const bytes=readFileSync(out+'/'+file)
 return json?JSON.parse(bytes):bytes
}
try{
 await p.goto(pathToFileURL(process.env.HTML??'dist/studio.html').href)
 await openLab()
 await snap('01-suggested')
 const before=await download('export','before.json')
 const first=await ui('info').innerText()
 await ui('peak').click();await ui('from').click();await ui('next').click();await ui('to').click()
 await p.locator('[data-vote=reject]').click()
 await ui('reason').selectOption({label:'Interpenetração'})
 await ui('consent').check();await ui('submit').click()
 await p.waitForFunction(()=>document.querySelector('[data-m=reviewLog]').children.length===1)
 await p.waitForFunction(()=>/Estudo salvo neste navegador|Armazenamento local indisponível/.test(document.querySelector('[data-m=storage]').textContent))
 const local=await ui('storage').innerText()
 const reviewed=await download('save','reviewed.json')
 assert.equal(reviewed.reviews.length,1)
 assert.deepEqual(await download('export','after-label.json'),before)
 await snap('02-review')
 await ui('suggest').click()
 await p.waitForFunction(previous=>document.querySelector('[data-m=info]').textContent!==previous&&!document.querySelector('[data-m=compare]').disabled&&document.querySelector('[data-m=info]').textContent.includes('passos a'),first)
 const second=await ui('info').innerText()
 assert.notEqual(first,second)
 await ui('curriculum').selectOption('feedback')
 await ui('train').click()
 await p.waitForFunction(()=>document.querySelector('[data-m=count]').textContent.startsWith('1 '))
 await ready()
 const study=await download('save','study.json')
 assert.deepEqual(study.rounds[0].preference.ids,[study.reviews[0].id])
 let policy=await download('export','policy.json')
 assert.deepEqual(study.policies[study.selected],policy)
 await snap('03-train')
 // Portable reopen and policy import without requiring machine-learning approval.
 await ui('load').click();await ui('file').setInputFiles(out+'/study.json')
 await ready()
 await ui('import').click();await ui('file').setInputFiles(out+'/policy.json')
 await ready()
 assert.deepEqual(await download('export','roundtrip-policy.json'),policy)
 // Fixture candidate demonstrates the real Python interchange, not learned superiority.
 const request=await download('trainerExport','trainer-request.json')
 assert.equal(request.feedback.length,1)
 assert.equal(request.feedback[0].authorized,true)
 const fixture={...request.policy,generation:request.policy.generation+1,
  weights:request.policy.weights.map((w,i)=>i===0?Math.max(-4,Math.min(4,w+.001)):w)}
 const wrapped=spawnSync('python3',['tools/motor/trainer_exchange.py','wrap'],{
  input:JSON.stringify({request,policy:fixture}),encoding:'utf8'})
 assert.equal(wrapped.status,0,wrapped.stderr)
 writeFileSync(out+'/trainer-result.json',wrapped.stdout)
 await ui('trainerImport').click();await ui('file').setInputFiles(out+'/trainer-result.json')
 await ready()
 policy=await download('export','external-policy.json')
 assert.deepEqual(policy,fixture)
 const html=(await download('gameDownload','Divina-teste-neural.html',false)).toString('utf8')
 const match=/<script type="application\/json" id="travessia-motor-session">([\s\S]*?)<\/script>/.exec(html)
 assert.ok(match,'embedded versioned envelope')
 const session=JSON.parse(match[1])
 assert.equal(session.backend,'motor-research-v1')
 assert.deepEqual(session.policy,policy)
 assert.equal(createHash('sha256').update(html.replace(match[0],'')).digest('hex'),createHash('sha256').update(readFileSync('dist/motor-training.html')).digest('hex'))
 // Enter the same original game host through Studio; no normal save.
 await ui('game').click()
 const game=p.frameLocator('#game-frame')
 await game.getByRole('button',{name:/Teste neural · Aqueronte/}).click()
 await game.locator('#dizimoPreviewHud').waitFor({state:'visible',timeout:120000})
 await game.locator('#dizimoPreviewState').filter({hasText:'Neural v'+policy.generation+' · '+session.fingerprint}).waitFor()
 await snap('04-divina-test')
 // Return to the exact study and make sure we did not silently change policy.
 await p.keyboard.press('Escape')
 // On a real game, pointer lock must be released before using Studio controls.
 await p.locator('#motor-return').click()
 await ready()
 assert.equal(await p.locator('#ws-documents button',{hasText:'Divina · teste neural'}).count(),0)
 assert.deepEqual(await download('export','after-test.json'),policy)
 await snap('05-return')
 const result={source:'automated-test-only',first,second,storage:local,reviews:study.reviews.length,
   episodes:study.rounds[0].results.flat().length,policyGeneration:policy.generation,fingerprint:session.fingerprint,errors}
 // If the browser permits local storage, reopen this same file and verify it.
 if(local.includes('Estudo salvo neste navegador')){
  await p.reload();await openLab()
  assert.match(await ui('storage').innerText(),/reaberto|salvo neste navegador/)
  const reopened=await download('save','local-reopened.json')
  assert.equal(reopened.reviews[0].id,study.reviews[0].id)
  assert.equal(reopened.rounds.length,1)
  result.localReopened=true
 }
 writeFileSync(out+'/receipt.json',JSON.stringify(result,null,2))
 console.log(JSON.stringify(result))
 assert.deepEqual(errors,[])
}finally{
 console.log('last',await ui('info').textContent({timeout:500}).catch(()=>''),await ui('status').textContent({timeout:500}).catch(()=>''),errors)
 await snap('last').catch(()=>{});await b.close()
}
