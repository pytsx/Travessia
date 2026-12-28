// Test-only native input transport. The dedicated worker owns the physical
// CDP event producer; no synthetic renderer event or backdated timestamp.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { setTimeout as sleep } from 'node:timers/promises'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

const timeoutMs=90000 // The existing native browser fixture's timeout.
const directions=new Set(['W','A','S','D'])
export function nativeInputSequence(letter,{late=false,heldRepeat=false}={}){
  if(!directions.has(letter)||typeof late!=='boolean'||typeof heldRepeat!=='boolean')throw TypeError('Invalid native double-tap input')
  const second=late?350:110
  return [{type:'rawKeyDown',at:0},...(heldRepeat?[{type:'rawKeyDown',autoRepeat:true,at:15}]:[]),
    {type:'keyUp',at:30},{type:'rawKeyDown',at:second},{type:'keyUp',at:second+30}]
}
export function nativeTargetEndpoint(port,targetId){
  if(!Number.isInteger(port)||port<1||port>65535||typeof targetId!=='string'||!/^[A-Za-z0-9-]{1,128}$/.test(targetId))throw TypeError('Invalid local CDP target')
  return `ws://127.0.0.1:${port}/devtools/page/${targetId}`
}

// The parent discovers only its own newly launched ephemeral Chromium
// command line/profile. Verify the exact page target using the already
// authorized Playwright session; the worker reconnects to that same target.
async function localTarget(page){
  const browser=page.context().browser()
  if(!browser)throw Error('Native input requires the owned Chromium browser')
  const browserSession=await browser.newBrowserCDPSession()
  let args
  try{({arguments:args}=await browserSession.send('Browser.getBrowserCommandLine'))}finally{await browserSession.detach()}
  if(!Array.isArray(args)||!args.includes('--remote-debugging-port=0')||!args.includes('--remote-debugging-address=127.0.0.1'))throw Error('Native input requires an ephemeral loopback CDP port')
  const dirs=args.filter(a=>a.startsWith('--user-data-dir='))
  if(dirs.length!==1)throw Error('Owned ephemeral Chromium profile unavailable')
  const [portLine,browserPath]=String(await readFile(join(dirs[0].slice('--user-data-dir='.length),'DevToolsActivePort'),'utf8')).trim().split(/\r?\n/)
  if(!/^\d+$/.test(portLine)||!/^\/devtools\/browser\/[A-Za-z0-9-]+$/.test(browserPath??''))throw Error('Invalid ephemeral Chromium port receipt')
  const port=Number(portLine),session=await page.context().newCDPSession(page)
  let targetInfo
  try{({targetInfo}=await session.send('Target.getTargetInfo'))}finally{await session.detach()}
  if(targetInfo?.type!=='page'||targetInfo.url!==page.url())throw Error('Native input target is not the actual game page')
  nativeTargetEndpoint(port,targetInfo.targetId)
  return {port,targetId:targetInfo.targetId}
}

export async function createNativeInputWorker(page,{onFirstSend}={}){
  if(onFirstSend!==undefined&&typeof onFirstSend!=='function')throw TypeError('Invalid native input observer')
  const target=await localTarget(page),worker=new Worker(new URL(import.meta.url),{workerData:{...target,notifyFirst:!!onFirstSend}})
  let active=null,terminal=null,closing=false,request=0
  function finish(error,result){if(!active)return;const p=active;active=null;clearTimeout(p.timer);error?p.reject(error):p.resolve(result)}
  function fail(error){terminal=error instanceof Error?error:new Error(String(error));finish(terminal)}
  worker.on('message',message=>{
    if(!active||message?.request!==active.id)return
    if(message.first===true){try{onFirstSend?.(message.letter)}catch(error){fail(error)}return}
    if(message.error!==undefined)fail(new Error(String(message.error)))
    else finish(null,message.result)
  })
  worker.on('error',fail)
  worker.on('exit',code=>{if(!closing)fail(new Error(`Native input worker exited (${code})`))})
  function exchange(id,message){
    if(closing||terminal)return Promise.reject(terminal??Error('Native input worker closed'))
    if(active)return Promise.reject(Error('Concurrent native input request'))
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>fail(Error('Native input worker receipt missing')),timeoutMs)
      active={id,resolve,reject,timer}
      if(message)try{worker.postMessage(message)}catch(error){fail(error)}
    })
  }
  async function close(){
    if(closing)return
    closing=true;finish(Error('Native input worker closed'))
    // Termination closes only the worker's socket. Playwright's own browser
    // close still owns the ephemeral port/profile and all other game tests.
    await worker.terminate()
  }
  try{
    const ready=await exchange(0)
    if(ready?.targetId!==target.targetId)throw Error('Native input worker attached to wrong target')
    return {
      pair(letter,options={}){nativeInputSequence(letter,options);const id=++request;return exchange(id,{request:id,letter,late:options.late??false,heldRepeat:options.heldRepeat??false})},
      close,
    }
  }catch(error){await close();throw error}
}

async function runWorker(){
  const socket=new WebSocket(nativeTargetEndpoint(workerData.port,workerData.targetId)),pending=new Map()
  let commandId=0,busy=false
  await new Promise((resolve,reject)=>{
    socket.addEventListener('open',resolve,{once:true})
    socket.addEventListener('error',()=>reject(Error('Local native CDP connection failed')),{once:true})
  })
  socket.onmessage=event=>{
    const message=JSON.parse(event.data),receipt=pending.get(message.id)
    if(!receipt)return
    pending.delete(message.id)
    if(message.error)receipt.reject(Error(JSON.stringify(message.error)))
    else receipt.resolve(message.result)
  }
  socket.onclose=()=>{for(const receipt of pending.values())receipt.reject(Error('Local native CDP socket closed'));pending.clear()}
  function command(id){return new Promise((resolve,reject)=>pending.set(id,{resolve,reject}))}
  const targetCommand=++commandId,verified=command(targetCommand)
  socket.send(JSON.stringify({id:targetCommand,method:'Target.getTargetInfo'}))
  const {targetInfo}=await verified
  if(targetInfo?.targetId!==workerData.targetId||targetInfo.type!=='page')throw Error('Native worker target identity mismatch')
  parentPort.postMessage({request:0,result:{targetId:targetInfo.targetId}})
  parentPort.on('message',async message=>{
    const {request,letter,late,heldRepeat}=message
    if(busy){parentPort.postMessage({request,error:'Concurrent native input request'});return}
    busy=true
    try{
      const sequence=nativeInputSequence(letter,{late,heldRepeat}),base={code:'Key'+letter,key:letter.toLowerCase(),windowsVirtualKeyCode:letter.charCodeAt(0)}
      const start=performance.now(),sent=[],acks=[]
      for(const {at,...event} of sequence){
        const remaining=start+at-performance.now()
        if(remaining>0)await sleep(remaining)
        const id=++commandId,ack=command(id),payload={id,method:'Input.dispatchKeyEvent',params:{...base,...event,timestamp:0}}
        // Measure AFTER the scheduler wakes, immediately before the actual
        // direct socket send: never the planned deadline or renderer time.
        const issued=performance.now(),timestamp=(performance.timeOrigin+issued)/1000
        payload.params.timestamp=timestamp
        socket.send(JSON.stringify(payload))
        const row={type:event.type,repeat:!!event.autoRepeat,issued:issued-start,timestamp}
        sent.push(row);acks.push(ack.then(()=>{row.ack=performance.now()-start}))
        if(sent.length===1&&workerData.notifyFirst)parentPort.postMessage({request,letter,first:true})
      }
      await Promise.all(acks)
      parentPort.postMessage({request,result:sent})
    }catch(error){parentPort.postMessage({request,error:error.message})}
    finally{busy=false}
  })
}
if(!isMainThread)runWorker().catch(error=>{parentPort.postMessage({request:0,error:error.message});parentPort.close()})
