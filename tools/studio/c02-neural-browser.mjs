// Real production Studio, fresh synthetic study, no product state injection.
// Automated ratings are a UX fixture, NEVER feedback from Henrique or a promotion.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {newNativeAudioPage,launchNativeAudioBrowser} from '../native-browser-audio.mjs'
import {trainingFingerprint} from '@travessia/engine/training-domain'
import {mkdirSync,readFileSync,writeFileSync,readdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {spawn,execFileSync} from 'node:child_process'
import {createInterface} from 'node:readline'
import {once} from 'node:events'
import {performance} from 'node:perf_hooks'
import {summarize,verifyStudy} from './c02-receipts.mjs'
import {reviewStatusProof} from './c02-review-status-proof.mjs'

const out='dist/c02',html='dist/studio.html'
mkdirSync(out,{recursive:true})
const qa=reviewStatusProof(out)
let baselineComplete=false
const file=n=>out+'/'+n, sha=p=>createHash('sha256').update(readFileSync(p)).digest('hex')
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim()
const start=performance.now()
const receipt={schema:'travessia.studio-ux-c02/1',synthetic:true,head:git('rev-parse','HEAD'),
  base:process.env.UX_C02_BASE_SHA??null,productSha256:sha(html),lockSha256:sha('package-lock.json'),
  modelSha256:sha('docs/articulated/neural/responsive.json'),viewport:{width:1440,height:940,deviceScaleFactor:.65},
  tasks:[],errors:[],requests:[],setup:[],timeline:[]}
const elapsed=()=>Math.round(performance.now()-start)
function save(){writeFileSync(file('receipt.json'),JSON.stringify(receipt,null,2))}
save()
let trainer,browser,page,current,initialSeed
const ui=k=>page.locator('[data-m="'+k+'"]')
const text=el=>el.innerText()
// Focused supervision deliberately hides the metadata strip and Python status.
// Read those only as diagnostic identity, never as visual success.
async function metadata(el,re){
  await el.filter({hasText:re}).waitFor({state:'attached',timeout:240000})
  const value=await el.textContent();assert.match(value,re)
  return {value,visible:await el.isVisible()}
}
async function visiblePair(){
  const canvas=page.locator('#body-screen.ml-screen canvas')
  await canvas.waitFor({state:'visible'})
  const size=await canvas.boundingBox();assert.ok(size?.width>200&&size?.height>100)
  await ui('nameA').waitFor({state:'visible'});await ui('nameB').waitFor({state:'visible'})
  const a=await text(ui('nameA')),b=await text(ui('nameB'))
  assert.match(a,/^A\s+·/);assert.match(b,/^B\s+·/)
  const range=await waitText(ui('range'),/Quadros 0 a 899/)
  await ui('tick').waitFor({state:'visible'});assert.equal(await ui('tick').getAttribute('max'),'899')
  await ui('time').waitFor({state:'visible'});await ui('play').waitFor({state:'visible'})
  return {canvas:{width:size.width,height:size.height},a,b,range,frame:await text(ui('time')),transport:await text(ui('play'))}
}
const waitText=async(el,re,timeout=240000)=>{
  await el.filter({hasText:re}).waitFor({state:'visible',timeout})
  const value=await text(el);assert.match(value,re);return value
}
const ready=async()=>{
  await page.waitForFunction(()=>{const e=document.querySelector('[data-m=compare]');return e&&!e.disabled&&/passos a 60 Hz/.test(document.querySelector('[data-m=info]')?.textContent)},null,{timeout:240000})
}
const seed=s=>Number(/Treino · (\d+) · 900 passos a 60 Hz/.exec(s)?.[1])
async function events(){return page.evaluate(()=>window.__uxC02Observer.events.slice())}
async function action(kind,label,operate,{setup=false,clicks=0}={}){
  const before=(await events()).length,at=elapsed()
  let failure
  try{await operate()}catch(error){failure=error}
  const observed=(await events()).slice(before)
  // The product legitimately fires internal synthetic clicks (auto suggestion)
  // and form events; never count them as deliberate user input.
  const actual=observed.filter(e=>e.trusted)
  const entry={kind,label,clicks,at,elapsedMs:elapsed()-at,events:actual,internalEvents:observed.filter(e=>!e.trusted),status:failure?'failed':'observed'}
  assert.ok(actual.some(e=>e.type==='pointerdown'||e.type==='keydown'),kind+': nenhum input nativo')
  ;(setup?(current?.setup??receipt.setup):current.actions).push(entry);save();if(failure)throw failure
}
const click=(el,label,setup=false)=>action('click',label,()=>el.click(),{setup,clicks:1})
async function choose(el,value,label){
  // Native select: trusted pointer opens it, keyboard chooses. One logical
  // selection, with physical click/key events separately recorded. Unlike C01
  // selectOption(), this uses no synthetic form events or direct value writes.
  const choice=await el.locator('option').evaluateAll((opts,v)=>opts.findIndex(o=>o.value===v||o.textContent===v),value)
  assert.ok(choice>=0)
  const keySteps=['Home',...Array(choice).fill('ArrowDown'),'Enter']
  await action('select',label,async()=>{
    await el.click()
    for(const k of keySteps)await page.keyboard.press(k)
  },{clicks:1})
  assert.ok(await el.locator('option:checked').evaluate((o,v)=>o.value===v||o.textContent===v,value),'seleção nativa não chegou ao resultado')
}
function begin(id,strict=true){current={id,strict,status:'running',startedMs:elapsed(),setup:[],actions:[],evidence:null};receipt.tasks.push(current);save()}
async function done(evidence){
  const screenshot=current.id+'.png'
  await page.screenshot({path:file(screenshot),timeout:120000})
  current.evidence=evidence;current.screenshot={file:screenshot,sha256:sha(file(screenshot))}
  current.elapsedMs=elapsed()-current.startedMs;current.status='completed';save()
}
async function download(key,name){
  const [d]=await Promise.all([page.waitForEvent('download',{timeout:120000}),click(ui(key),'Baixar '+name)])
  await d.saveAs(file(name));return JSON.parse(readFileSync(file(name),'utf8'))
}
try{
  trainer=spawn('python3',['-u','-B','tools/motor/trainer.py','--studio',html,'--store',file('rounds'),'--port','0','--no-browser'],{stdio:['ignore','pipe','pipe']})
  // Trainer stderr may contain arbitrary payloads. Capture only termination
  // classification here; don't echo token, headers, raw HTTP requests or URLs.
  trainer.stderr.resume()
  const lines=createInterface({input:trainer.stdout})
  let deadline
  const [url]=await Promise.race([once(lines,'line'),once(trainer,'exit').then(([code])=>{throw Error('Treinador encerrou '+code)}),new Promise((_,reject)=>{deadline=setTimeout(()=>reject(Error('Treinador não iniciou')),30000)})]).finally(()=>clearTimeout(deadline))
  assert.match(url,/^http:\/\/127\.0\.0\.1:\d+$/)
  browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,
    args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
  receipt.browser=browser.version();assert.equal(receipt.browser,'141.0.7390.37')
  page=await newNativeAudioPage(browser,{viewport:{width:1440,height:940},deviceScaleFactor:.65,acceptDownloads:true})
  page.setDefaultTimeout(240000)
  await page.route(/^https?:/,route=>{
    if(new URL(route.request().url()).origin===url)return route.continue()
    if(baselineComplete)qa.fail(Error('Solicitação externa bloqueada após C02'))
    else{receipt.errors.push('Solicitação externa bloqueada');save()}
    return route.abort()
  })
  const pending=new Map()
  page.on('request',r=>{if(!baselineComplete&&/^https?:/.test(r.url())&&new URL(r.url()).origin===url){
    const item={path:new URL(r.url()).pathname,method:r.method(),at:elapsed()};pending.set(r,item);receipt.requests.push(item)
  }})
  page.on('response',r=>{const item=pending.get(r.request());if(item)item.status=r.status()})
  page.on('pageerror',()=>{if(baselineComplete)qa.fail(Error('Erro JavaScript após C02'));else{receipt.errors.push('Erro JavaScript na página');save()}})
  page.on('crash',()=>{if(baselineComplete)qa.fail(Error('Chromium encerrou o renderer após C02'));else{receipt.errors.push('Chromium encerrou o renderer');save()}})
  // Passive DOM observation only. No writes to application elements, storage,
  // selected policy, timeline, play state, or inputs.
  await page.addInitScript(()=>{
    const events=[],timeline=[]
    window.__uxC02Observer={events,timeline}
    for(const type of ['pointerdown','pointerup','click','keydown','keyup','change','input']){
      document.addEventListener(type,e=>{
        if(events.length>20000)return
        const target=e.target instanceof Element?e.target.closest('[data-m],[data-action],[data-vote],[id]'):null
        events.push({type,trusted:e.isTrusted,t:performance.now(),target:target?.getAttribute('data-m')??target?.getAttribute('data-action')??target?.getAttribute('data-vote')??target?.id??null,
          ...(type==='keydown'||type==='keyup'?{key:['Home','End','ArrowUp','ArrowDown','ArrowRight','ArrowLeft','Enter','Tab','Escape',' '].includes(e.key)?e.key:'other'}:{})})
      },true)
    }
    let last
    new MutationObserver(()=>{
      const node=document.querySelector('[data-m=time]'),play=document.querySelector('[data-m=play]')
      if(!node||!play)return
      const value=node.textContent+'|'+play.textContent
      if(value===last||timeline.length>=20000)return
      last=value;timeline.push({frame:Number(/^\d+/.exec(node.textContent)?.[0]),playing:play.textContent==='Pausar',t:performance.now()})
    }).observe(document,{subtree:true,childList:true,characterData:true})
  })
  await page.goto(url,{waitUntil:'load',timeout:120000})
  await page.locator('#ws-director').waitFor()
  begin('N01')
  await click(page.locator('#ws-file'),'Projeto')
  await click(page.locator('#ws-projects [data-action=review]'),'Avaliar movimentos A/B')
  await ready()
  const connection=await metadata(ui('connection'),/Python local conectado/)
  const scenario=await metadata(ui('info'),/Treino · \d+ · 900 passos a 60 Hz/)
  const first=scenario.value
  initialSeed=seed(first);assert.ok(Number.isSafeInteger(initialSeed))
  assert.match(await text(ui('nameA')),/Físico de pesquisa · sem rede/)
  const model=JSON.parse(readFileSync('docs/articulated/neural/responsive.json','utf8'))
  // The original C01 reference is the exact R4 source, not the R5/R6 alternative.
  assert.equal(model.generation,8);assert.equal(model.weights.length,510)
  assert.ok((await text(ui('nameB'))).includes('v8 · '+trainingFingerprint(model)+' · R4'))
  const presentation=await visiblePair()
  assert.ok(receipt.requests.some(r=>r.path==='/motor/history'&&r.status===200))
  await done({scenario,connection,presentation,policy:trainingFingerprint(model),reference:'R4 v8 physical A',
    discoverability:{scenarioHidden:!scenario.visible,trainerStatusHidden:!connection.visible}})
  await qa.measuredTask(page,'N01',initialSeed)
  begin('N02',false)
  // The real initial replay can be paused at a nonzero impact-relative frame.
  // Observe it first; do not insert a redundant interaction when already ready.
  if(await text(ui('play'))==='Pausar')await click(ui('play'),'Setup: pausar replay',true)
  let initialFrame=Number(/^\d+/.exec(await text(ui('time')))?.[0])
  if(initialFrame===0){
    await click(ui('next'),'Setup: quadro seguinte',true)
    initialFrame=Number(/^\d+/.exec(await text(ui('time')))?.[0])
  }
  assert.ok(Number.isSafeInteger(initialFrame)&&initialFrame>0)
  assert.equal(await text(ui('play')),'Reproduzir')
  const from=await page.evaluate(()=>window.__uxC02Observer.timeline.length)
  await click(ui('restart'),'Reproduzir desde zero')
  await page.waitForFunction(n=>{const t=window.__uxC02Observer.timeline.slice(n);return t.some(x=>x.frame===0)&&t.some(x=>x.frame>0&&x.playing)},from)
  await done({initialFrame,initialTransport:'Reproduzir',rewind:true,playing:true,nonStrictReason:'C01 não registrou quadro inicial; setup C02 só quando necessário'})
  begin('N03',false)
  const box=await ui('span').boundingBox();assert.ok(box&&box.width>0)
  // Real pixel input. Corrective gestures (if required due CSS pixel rounding)
  // must be counted, never set input values or call mark() from the harness.
  await action('drag','Marcar 438–850',async()=>{
    const y=box.y+Math.min(12,box.height/2)
    await page.mouse.move(box.x+box.width*438/899,y)
    await page.mouse.down();await page.mouse.move(box.x+box.width*850/899,y,{steps:10});await page.mouse.up()
  })
  const readRange=async()=>{const m=/Quadros (\d+) a (\d+)/.exec(await text(ui('range')));assert.ok(m);return [+m[1],+m[2]]}
  // Pixel rounding can miss one frame on narrow layouts. Use the same
  // existing replay scrubber and explicit Início/Fim controls for correction.
  // All corrective actions are counted and remain non-strict against C01.
  let [lo,hi]=await readRange()
  // Avoid an hundreds-of-keystrokes fallback: native range pointer selection
  // plus at most 3 fine keys should be sufficient; otherwise fail honestly.
  async function adjustNear(which,target){
    const tick=ui('tick'),b=await tick.boundingBox();assert.ok(b)
    await action('click','Posicionar quadro '+target,()=>tick.click({position:{x:b.width*target/899,y:b.height/2}}),{clicks:1})
    let at=Number(await tick.inputValue()),delta=target-at
    assert.ok(Math.abs(delta)<=25,'ajuste de quadro exige novo recorte de UX')
    for(let i=0;i<Math.abs(delta);i++)await action('key','Ajuste de um quadro',()=>page.keyboard.press(delta>0?'ArrowRight':'ArrowLeft'))
    assert.equal(Number(await tick.inputValue()),target)
    await click(ui(which),which==='from'?'Fixar início':'Fixar fim')
  }
  if(lo!==438)await adjustNear('from',438)
  ;[lo,hi]=await readRange()
  if(hi!==850)await adjustNear('to',850)
  await waitText(ui('range'),/Quadros 438 a 850/)
  await click(page.locator('[data-vote=A]'),'Prefiro A')
  await choose(ui('reason'),'Retomada pouco natural','Motivo')
  assert.equal(await ui('consent').isChecked(),false)
  await page.screenshot({path:file('N03-trecho-antes.png'),timeout:120000})
  await click(ui('teach'),'Registrar e autorizar treino')
  const proof=await waitText(ui('receipt'),/armazenada.*438–850/)
  await done({review:proof,authorized:true,synthetic:true,nonStrictReason:'C01 seleção programática e consentimento não equivalente'})
  begin('N08',false)
  // record(true) may auto-suggest through the legitimate UI. If observed,
  // no extra deliberate action is invented just to match C01.
  let automatic=true
  const isNext=async()=>{await ready();const info=await ui('info').textContent();return Number.isSafeInteger(seed(info))&&seed(info)!==initialSeed}
  if(!await isNext()){
    automatic=false;current.strict=true
    await click(ui('suggest'),'Próxima tomada')
    await ready()
  }
  const next=await metadata(ui('info'),/Treino · \d+ · 900 passos a 60 Hz/)
  const afterSeed=seed(next.value);assert.ok(Number.isSafeInteger(afterSeed)&&afterSeed!==initialSeed)
  const presentationNext=await visiblePair()
  if(!next.visible)current.strict=false
  await done({automatic,beforeSeed:initialSeed,afterSeed,scenario:next,presentation:presentationNext,
    discoverability:{scenarioHidden:!next.visible},nonStrictReason:automatic?'C01 registrou clique explícito; C02 transição automática observada':!next.visible?'Identidade da tomada não visível no modo focado':null})
  await qa.measuredTask(page,'N08',afterSeed)
  begin('N04',false)
  await click(ui('focus'),'Acompanhar treino')
  await waitText(ui('connection'),/Python local conectado/)
  await choose(ui('curriculum'),'feedback','Qualificações autorizadas')
  const initialObjective=await ui('objective').inputValue()
  if(initialObjective!=='control')await choose(ui('objective'),'control','Controle')
  await click(ui('train'),'Treinar rodada Controle')
  const status=await waitText(ui('status'),/Novo checkpoint|Mantida a versão/,420000)
  await ready();await waitText(ui('count'),/^1 /)
  assert.equal(receipt.requests.filter(r=>r.path==='/motor/start'&&r.status===200).length,1)
  assert.equal(receipt.requests.filter(r=>r.path==='/motor/finish'&&r.status===200).length,1)
  await done({status,initialObjective,nonStrictReason:'Currículo/controle dependem do estado inicial e seleção nativa'})
  begin('N05')
  await click(ui('validate'),'Validar')
  await waitText(ui('status'),/Validação concluída · 8 episódios/,420000)
  await ready();assert.equal(await ui('consent').isDisabled(),true);assert.equal(await ui('pin').isDisabled(),true)
  await done({validation:await text(ui('validation')),episodes:8})
  begin('N06')
  const policy=await download('export','Politica.json')
  assert.equal(policy.contract.schema,'travessia.motor/4');assert.equal(policy.weights.length,510)
  await done({generation:policy.generation,sha256:sha(file('Politica.json'))})
  begin('N07')
  const study=await download('save','Estudo.json')
  const rounds=readdirSync(file('rounds')).filter(x=>/^round-.*\.json$/.test(x));assert.equal(rounds.length,1)
  const native=JSON.parse(readFileSync(file('rounds/'+rounds[0]),'utf8'))
  const verified=verifyStudy(study,policy,native,receipt.requests,initialSeed)
  assert.deepEqual(study.reviews[0].b,model)
  await done({...verified,sha256:sha(file('Estudo.json')),nativeReceiptSha256:sha(file('rounds/'+rounds[0]))})
  receipt.timeline=await page.evaluate(()=>window.__uxC02Observer.timeline)
  receipt.summary=summarize(receipt);assert.equal(receipt.summary.complete,true)
  baselineComplete=true;save()
  await qa.postMeasured({page,browser,trainer,html})
  qa.finish()
}catch(error){
  // Additional visual QA failure must fail the official job but cannot
  // retroactively alter the already completed eight-task C02 receipt.
  if(baselineComplete){qa.fail(error);throw Error('C02 concluída; prova visual AP32 reprovada. Consulte ap32-status-proof.json')}
  // Keep partial receipts without counting failed/unverified tasks. No retries.
  if(current?.status==='running'){current.status='failed';current.elapsedMs=elapsed()-current.startedMs}
  receipt.errors.push(error.name+': '+String(error.message).replace(/https?:\/\/[^\s]+/g,'[url]').slice(0,350))
  if(page){try{await page.screenshot({path:file('failure.png'),timeout:10000})}catch{}}
  throw Error('C02 não concluída; consulte receipt.json e evidências parciais')
}finally{
  if(page&&!baselineComplete){try{receipt.timeline=await page.evaluate(()=>window.__uxC02Observer.timeline)}catch{}}
  try{receipt.summary=summarize(receipt)}catch{receipt.errors.push('Recibo inválido: verificador recusou a contagem');receipt.summary={complete:false}}
  save();await browser?.close().catch(()=>{});trainer?.kill()
}
