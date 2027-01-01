// Additional AP32 visual QA. Separate from the eight measured UX tasks;
// only the native CI can produce these receipts. Never a product state write.
import assert from 'node:assert/strict'
import {writeFileSync,readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {pathToFileURL} from 'node:url'
import {once} from 'node:events'
import {newNativeAudioPage} from '../native-browser-audio.mjs'
const ui=(p,k)=>p.locator('[data-m="'+k+'"]')
const hash=p=>createHash('sha256').update(readFileSync(p)).digest('hex')
const rectOK=r=>r&&[r.x,r.y,r.width,r.height].every(Number.isFinite)&&r.width>0&&r.height>0
export function contained(r,clip,tolerance=1){
  return rectOK(r)&&rectOK(clip)&&r.x>=clip.x-tolerance&&r.y>=clip.y-tolerance&&
    r.x+r.width<=clip.x+clip.width+tolerance&&r.y+r.height<=clip.y+clip.height+tolerance
}
export function verifyLayout(layout,{scenario,connection,focused=true,error=false}){
  assert.equal(layout.focused,focused)
  assert.ok(rectOK(layout.canvas.rect)&&layout.canvas.rect.width>200&&layout.canvas.rect.height>100)
  assert.equal(layout.canvas.visible,true)
  assert.ok(contained(layout.canvas.rect,layout.canvas.clip),'canvas recortado')
  for(const key of ['info','connection','nameA','nameB']){
    const item=layout[key];assert.equal(item.visible,true,key+' oculto')
    assert.ok(item.fragments.length>0,key+' sem texto')
    assert.ok(item.fragments.every(r=>contained(r,item.clip)),key+' texto recortado')
  }
  assert.match(layout.info.text,scenario)
  assert.match(layout.connection.text,connection)
  assert.equal(layout.info.role,'status');assert.equal(layout.connection.live,'polite')
  assert.equal(layout.info.warn,error)
  assert.match(layout.nameA.text,/^A\s+·/);assert.match(layout.nameB.text,/^B\s+·/)
  assert.equal(layout.info.inStatus,focused)
  assert.equal(layout.connection.inStatus,focused)
  if(focused){
    assert.equal(layout.status.visible,true)
    assert.ok(contained(layout.status.rect,layout.status.clip),'faixa de status recortada')
  }
}
async function captureLayout(page){
  // Compute CSS pixel clipping from actual layout/ancestor overflow; neither
  // the presence of textContent nor a hidden element is sufficient.
  return page.evaluate(()=>{
    const asRect=r=>({x:r.x,y:r.y,width:r.width,height:r.height})
    function read(n){
      if(!n)return null
      const rect=asRect(n.getBoundingClientRect())
      let x0=0,y0=0,x1=innerWidth,y1=innerHeight,visible=true
      for(let e=n;e;e=e.parentElement){
        const css=getComputedStyle(e)
        if(css.display==='none'||css.visibility==='hidden'||css.visibility==='collapse'||Number(css.opacity)===0)visible=false
        if(e===n)continue
        const b=e.getBoundingClientRect()
        if(/hidden|clip|auto|scroll/.test(css.overflowX)){
          x0=Math.max(x0,b.left+e.clientLeft);x1=Math.min(x1,b.left+e.clientLeft+e.clientWidth)
        }
        if(/hidden|clip|auto|scroll/.test(css.overflowY)){
          y0=Math.max(y0,b.top+e.clientTop);y1=Math.min(y1,b.top+e.clientTop+e.clientHeight)
        }
      }
      const range=document.createRange();range.selectNodeContents(n)
      const fragments=[...range.getClientRects()].filter(r=>r.width>0&&r.height>0).map(asRect)
      return {text:n.textContent,role:n.getAttribute('role'),live:n.getAttribute('aria-live'),warn:n.classList.contains('warn'),
        visible:visible&&rect.width>0&&rect.height>0,rect,fragments,clip:{x:x0,y:y0,width:x1-x0,height:y1-y0},
        inStatus:!!n.closest('[data-m=reviewStatus]')}
    }
    const element=k=>document.querySelector('[data-m="'+k+'"]')
    return {viewport:{width:innerWidth,height:innerHeight},focused:document.querySelector('#ws')?.hasAttribute('data-review'),
      canvas:read(document.querySelector('#body-screen.ml-screen canvas')),status:read(element('reviewStatus')),
      info:read(element('info')),connection:read(element('connection')),nameA:read(element('nameA')),nameB:read(element('nameB'))}
  })
}
async function settle(page){
  // Two renderer ticks allow ResizeObserver and real replay drawing after a
  // test viewport resize; no app method, event, or state mutation.
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
}
export function reviewStatusProof(out){
  const file=n=>out+'/'+n
  const report={schema:'travessia.ap32-review-status-proof/1',synthetic:true,qaOnly:true,checks:[],interactions:[],errors:[]}
  function save(){writeFileSync(file('ap32-status-proof.json'),JSON.stringify(report,null,2))}
  save()
  async function probe(page,label,fn){
    const check={label,status:'running'};report.checks.push(check);save()
    try{check.evidence=await fn(check);check.status='passed'}
    catch(error){check.status='failed';check.error=String(error.message).replace(/https?:\/\/[^\s]+/g,'[url]').slice(0,500);report.errors.push(label+': '+check.error)
      try{await page.screenshot({path:file(label+'-failure.png'),timeout:10000})}catch{}}
    finally{save()}
    return check.status==='passed'
  }
  async function layoutProbe(page,label,expect){
    return probe(page,label,async check=>{
      await settle(page)
      const layout=await captureLayout(page);check.layout=layout;save()
      const screenshot=label+'.png';await page.screenshot({path:file(screenshot),timeout:120000})
      check.screenshot={file:screenshot,sha256:hash(file(screenshot))};save()
      verifyLayout(layout,expect);return layout
    })
  }
  async function measuredTask(page,id,seed){
    const previous=page.viewportSize()
    assert.deepEqual(previous,{width:1440,height:940})
    const expect={scenario:new RegExp('Treino · '+seed+' · 900 passos a 60 Hz'),connection:/Python local conectado/}
    await layoutProbe(page,id+'-1440',expect)
    // No user actions for status discovery; viewport is a QA setup only.
    try{await page.setViewportSize({width:960,height:620});await layoutProbe(page,id+'-960',expect)}
    finally{await page.setViewportSize(previous);await settle(page)}
  }
  async function nativeClick(page,key,label){
    const before=await page.evaluate(()=>window.__uxC02Observer.events.length)
    await ui(page,key).click()
    const events=await page.evaluate(n=>window.__uxC02Observer.events.slice(n).filter(e=>e.trusted),before)
    assert.ok(events.some(e=>e.type==='pointerdown'&&e.target===key)&&events.some(e=>e.type==='click'&&e.target===key))
    report.interactions.push({label,key,events});save()
  }
  async function postMeasured({page,browser,trainer,html}){
    const connected=/Python local conectado/
    // C02 has already exported and verified its complete synthetic study.
    // These additional clicks are NOT included in its receipt.
    await probe(page,'toggle-review-train-review',async()=>{
      const prior=await captureLayout(page)
      assert.equal(prior.focused,false)
      const scenario=prior.info.text
      await nativeClick(page,'focus','QA: abrir avaliação')
      const focused=await captureLayout(page);verifyLayout(focused,{scenario:new RegExp(escapeRegex(scenario)),connection:connected})
      assert.equal(focused.nameA.text,prior.nameA.text);assert.equal(focused.nameB.text,prior.nameB.text)
      assert.equal(focused.info.text,prior.info.text)
      await nativeClick(page,'focus','QA: voltar ao treino')
      const returned=await captureLayout(page)
      assert.equal(returned.focused,false);assert.equal(returned.info.inStatus,false);assert.equal(returned.connection.inStatus,false)
      assert.equal(returned.info.text,scenario);assert.equal(returned.connection.text,prior.connection.text)
      return {prior,focused,returned}
    })
    // Deliberately terminate ONLY our ephemeral synthetic child process after
    // its exports are finalized. The product handles the genuine transport
    // failure from its existing local-version button.
    await probe(page,'trainer-disconnected',async()=>{
      assert.equal(trainer.exitCode,null);assert.equal(trainer.signalCode,null)
      const exited=once(trainer,'exit');assert.ok(trainer.kill())
      let timer
      try{await Promise.race([exited,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('trainer não encerrou')),10000)})])}
      finally{clearTimeout(timer)}
      if(await page.locator('#ws[data-review]').count())await nativeClick(page,'focus','QA: abrir treino')
      await nativeClick(page,'archive','QA: consulta a versões do treinador desconectado')
      await ui(page,'info').filter({hasText:/Treinador indisponível/}).waitFor({state:'visible',timeout:90000})
      await ui(page,'connection').filter({hasText:/Treinador indisponível/}).waitFor({state:'visible'})
      await nativeClick(page,'focus','QA: mostrar erro na avaliação')
      const expect={scenario:/Treinador indisponível/,connection:/Treinador indisponível/,error:true}
      const desktop=await layoutProbe(page,'disconnected-1440',expect)
      const past=page.viewportSize()
      let compact
      try{await page.setViewportSize({width:960,height:620});compact=await layoutProbe(page,'disconnected-960',expect)}
      finally{await page.setViewportSize(past);await settle(page)}
      assert.ok(desktop&&compact,'status de erro não comprovado nos dois tamanhos')
      return {trainerTerminated:true,desktop,compact}
    })
    // Separate new disposable offline context; no sharing of storage or
    // changing selected policies in the original training study.
    await page.close()
    let offline
    try{
      offline=await newNativeAudioPage(browser,{offline:true,viewport:{width:960,height:620},deviceScaleFactor:.65})
      offline.setDefaultTimeout(240000)
      const outside=[],errors=[]
      offline.on('request',r=>{if(/^https?:/.test(r.url()))outside.push('requisição HTTP externa')})
      offline.on('pageerror',()=>errors.push('erro JavaScript'))
      await offline.addInitScript(()=>{
        window.__uxC02Observer={events:[]}
        for(const type of ['pointerdown','click'])document.addEventListener(type,e=>{
          const node=e.target instanceof Element?e.target.closest('[data-action],[data-m],[id]'):null
          window.__uxC02Observer.events.push({type,trusted:e.isTrusted,target:node?.getAttribute('data-m')??node?.getAttribute('data-action')??node?.id??null})
        },true)
      })
      await probe(offline,'offline-fresh-study',async()=>{
        await offline.goto(pathToFileURL(html).href,{waitUntil:'load',timeout:120000})
        await offline.locator('#ws-director').waitFor()
        for(const [selector,target] of [['#ws-file','ws-file'],['#ws-projects [data-action=review]','review']]){
          const before=await offline.evaluate(()=>window.__uxC02Observer.events.length)
          await offline.locator(selector).click()
          const events=await offline.evaluate(n=>window.__uxC02Observer.events.slice(n).filter(e=>e.trusted),before)
          assert.ok(events.some(e=>e.type==='pointerdown'&&e.target===target)&&events.some(e=>e.type==='click'&&e.target===target))
          report.interactions.push({label:'QA offline: '+target,events});save()
        }
        await offline.waitForFunction(()=>{const e=document.querySelector('[data-m=compare]');return e&&!e.disabled&&/passos a 60 Hz/.test(document.querySelector('[data-m=info]')?.textContent)},null,{timeout:240000})
        const expect={scenario:/Treino · \d+ · 900 passos a 60 Hz/,connection:/Modo offline/}
        const compact=await layoutProbe(offline,'offline-960',expect)
        await offline.setViewportSize({width:1440,height:940})
        const desktop=await layoutProbe(offline,'offline-1440',expect)
        assert.ok(compact&&desktop);assert.deepEqual(outside,[]);assert.deepEqual(errors,[])
        return {compact,desktop,networkRequests:outside.length,pageErrors:errors.length}
      })
    }finally{await offline?.close().catch(()=>{})}
  }
  function finish(){
    const required=['N01-1440','N01-960','N08-1440','N08-960','toggle-review-train-review','trainer-disconnected','disconnected-1440','disconnected-960','offline-fresh-study','offline-960','offline-1440']
    report.complete=required.every(label=>report.checks.some(c=>c.label===label&&c.status==='passed'))&&report.errors.length===0
    save();assert.equal(report.complete,true,'AP32 possui verificação visual pendente/reprovada')
  }
  function fail(error){report.errors.push(String(error.message).replace(/https?:\/\/[^\s]+/g,'[url]').slice(0,500));report.complete=false;save()}
  return {measuredTask,postMeasured,finish,fail}
}
const escapeRegex=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
