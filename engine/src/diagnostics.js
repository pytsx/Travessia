import {mergeDrawSubmissionSummary} from './render-submissions.js'
// Local-only diagnostics. The previous rAF interval belongs to the work
// submitted by the PREVIOUS callback. No synchronous GPU/heap readback.
const BUDGET=1000/30, BUDGET_60=1000/60
const MAX_LABELS = 96, MAX_EVENTS = 64, MAX_GROUPS = 64, GROUP_WINDOW = 256
const STALL_WINDOW = 1024, RESOURCE_WINDOW = 16, RESOURCE_INTERVAL = 2000, TASK_WINDOW = 256
const DRAW_SUBMISSION_INTERVAL=2000
const EPOCH=Symbol('recorder session'),GROUP=Symbol('recorder group'),GPU=Symbol('gpu receipt'),DRAW=Symbol('draw receipt'),SIZE=Symbol('bounded keys')
export const GPU_STAGES=Object.freeze(['lighting','reflection','world','hands','hdrAO','hdrMeterBloom','hdrTemporal','hdrFinish'])
const finite = Number.isFinite
const scalar = value => typeof value === 'boolean' || value === null ||
  typeof value === 'number' && finite(value) || typeof value === 'string' && value.length <= 96
const bound = n => Number.isInteger(n) && n > 0 && n <= 1048576
const has = (o,k)=>Object.hasOwn(o,k)
function counters(){const value=Object.create(null);value[SIZE]=0;return value}
function add(o,k,v,max=MAX_LABELS){if(has(o,k))o[k]+=v;else if(o[SIZE]<max){o[k]=v;o[SIZE]++}}
function sampleQuantiles(values,count){
  const a=values.slice(0,Math.min(values.length,count)).sort()
  const at=p=>a[Math.ceil(p*a.length)-1]??null
  return {samples:a.length,capacity:values.length,basis:'recent rolling samples',p50:at(.5),p95:at(.95),p99:at(.99),max:at(1)}
}
function ringValues(items,count,capacity){
  const filled=Math.min(count,capacity),start=count>capacity?count%capacity:0
  return items.slice(start,filled).concat(items.slice(0,start))
}
function newSeries(capacity){return {count:0,total:0,max:0,over16:0,over33:0,values:new Float64Array(capacity)}}
function recordSeries(series,ms){if(ms>BUDGET_60)series.over16++;if(ms>BUDGET)series.over33++;series.values[series.count++%series.values.length]=ms;series.total+=ms;series.max=Math.max(series.max,ms)}
function passSeries(map,name){let s=map.get(name);if(!s){s={planned:0,submitted:0,skipped:0,invalid:0,samples:newSeries(GROUP_WINDOW)};map.set(name,s)}return s}
function summarizePasses(map){return Object.fromEntries(GPU_STAGES.filter(n=>map.has(n)).map(n=>{const {samples,...counts}=map.get(n);return [n,{...counts,...summarizeSeries(samples),pending:Math.max(0,counts.planned-counts.skipped-counts.invalid-samples.count)}]}))}
function receiptPass(map,pass){const s=passSeries(map,pass.name);s.planned++;if(pass.issued)s.submitted++;if(pass.status==='skipped')s.skipped++;if(pass.status==='invalid')s.invalid++;if(pass.status==='completed')recordSeries(s.samples,pass.ms)}
function summarizeSeries(series){return {...sampleQuantiles(series.values,series.count),count:series.count,above16_67:series.count?series.over16:null,above33_33:series.count?series.over33:null,mean:series.count?series.total/series.count:null,allTimeMax:series.count?series.max:null}}
function eventValue(value,depth=0){
  if(scalar(value))return value
  if(!value||typeof value!=='object'||depth>=2)return null
  if(Array.isArray(value))return value.slice(0,16).map(v=>eventValue(v,depth+1))
  const result={}
  for(const k of Object.keys(value).slice(0,24))if(k.length<=96&&k!=='__proto__')result[k]=eventValue(value[k],depth+1)
  return result
}
const contextKeys=['mode','map','camera','quality','post','depthOfField','motionBlur','backend','width','height','internalWidth','internalHeight','scale','weather','rain']
function contextFrom(row){
  const c=row.context??{},e=row.events
  const value=(key,fallback=null)=>scalar(c[key])?c[key]:scalar(row[key])?row[key]:scalar(fallback)?fallback:null
  const rendered=key=>scalar(row[key])?row[key]:value(key)
  return {
    mode:value('mode','play'),map:value('map',e.mapa??null),camera:value('camera',null),quality:rendered('quality'),
    post:rendered('post'),depthOfField:rendered('depthOfField'),motionBlur:rendered('motionBlur'),backend:rendered('backend'),
    width:rendered('width'),height:rendered('height'),internalWidth:rendered('internalWidth'),internalHeight:rendered('internalHeight'),
    scale:rendered('scale'),weather:value('weather'),rain:value('rain',finite(e.chuva)?e.chuva>.005:null),
  }
}
function wallBudget(frames,quantiles,over16,missed,over50,over100){
  const fraction=count=>frames?count/frames:null
  const headroom=ms=>({p50:quantiles.p50===null?null:ms-quantiles.p50,p95:quantiles.p95===null?null:ms-quantiles.p95,p99:quantiles.p99===null?null:ms-quantiles.p99})
  return {basis:'wall rAF interval; not additive CPU/GPU reserve',denominator:frames,
    targets:[{fps:60,targetMs:BUDGET_60,above:over16,fraction:fraction(over16),headroomMs:headroom(BUDGET_60)},
      {fps:30,targetMs:BUDGET,above:missed,fraction:fraction(missed),headroomMs:headroom(BUDGET)}],
    above50Ms:{count:over50,fraction:fraction(over50)},above100Ms:{count:over100,fraction:fraction(over100)}}
}
function groupKey(context){return JSON.stringify(contextKeys.map(k=>context[k]))}
function newGroup(context){
  return {context,frames:0,elapsedMs:0,callbackMs:0,unattributedMs:0,missed:0,over16:0,over50:0,over100:0,resizeFrames:0,targetResizes:0,programChangeFrames:0,hdrPassDraws:0,
    durations:new Float64Array(GROUP_WINDOW),gpu:newSeries(GROUP_WINDOW),gpuPasses:new Map(),totalsMs:counters()}
}
function groupReceipt(group,row){
  group.durations[group.frames++%GROUP_WINDOW]=row.ms
  group.elapsedMs+=row.ms;group.callbackMs+=row.callbackMs;group.unattributedMs+=row.unattributedMs
  if(row.ms>BUDGET)group.missed++
  if(row.ms>BUDGET_60)group.over16++
  if(row.ms>50)group.over50++
  if(row.ms>100)group.over100++
  if(row.hdrResized===true||has(row.events,'escala'))group.resizeFrames++
  if(finite(row.hdrTargetsResized))group.targetResizes+=Math.max(0,row.hdrTargetsResized)
  if(finite(row.hdrPasses))group.hdrPassDraws+=Math.max(0,row.hdrPasses)
  if(finite(row.programsDelta)&&row.programsDelta!==0)group.programChangeFrames++
  for(const k in row.systemsMs)add(group.totalsMs,k,row.systemsMs[k])
}
function summarizeGroup(group){
  const {durations,gpu,gpuPasses,...summary}=group
  const quantiles=sampleQuantiles(durations,summary.frames)
  return {...summary,totalsMs:{...summary.totalsMs},meanFps:summary.elapsedMs?1000*summary.frames/summary.elapsedMs:null,
    quantiles,budget:wallBudget(summary.frames,quantiles,summary.over16,summary.missed,summary.over50,summary.over100),gpu:summarizeSeries(gpu),gpuPasses:summarizePasses(gpuPasses)}
}
function localMemory(perf){
  const m=perf?.memory
  return {status:finite(m?.usedJSHeapSize)?'browser-reported':'unavailable',
    usedBytes:finite(m?.usedJSHeapSize)?m.usedJSHeapSize:null,
    totalBytes:finite(m?.totalJSHeapSize)?m.totalJSHeapSize:null,
    limitBytes:finite(m?.jsHeapSizeLimit)?m.jsHeapSizeLimit:null}
}
// Options are deliberately bounded; the old recorder(clock,limit) API and
// v2 fields remain compatible. Detailed capabilities are opt-in on the host.
export function recorder(clock=()=>performance.now(),limit=8192,{enabled=true,detailed=false,drawCategories=false,environment=globalThis}={}){
  drawCategories=drawCategories===true&&detailed===true
  if(!bound(limit)||limit>65536)throw RangeError('Invalid diagnostic capacity')
  const durations=new Float64Array(limit),stallCapacity=Math.min(limit,STALL_WINDOW)
  let game,origin,current,pending,last,slow,frames,elapsed,peak,totals,discarded,over16,over50,over100,callbackTotal,unattributedTotal,epoch=0,stamp
  let groups,overflow,lastContext,lastGroup,resourceFrames,resourceCount,nextResourceAt,gpu,gpuCounters,gpuCapability,gpuPasses
  let observer,longTasks,longTaskCount,longTaskMax,longTaskStatus,uaMemory,uaPending,nextMemoryAt,drawTotals,nextDrawAt
  function stopObserver(){observer?.disconnect();observer=null}
  function startObserver(){
    stopObserver()
    const Observer=environment.PerformanceObserver
    longTaskStatus=!enabled||!detailed?'not-requested':'unsupported'
    if(!enabled||!detailed||!Observer?.supportedEntryTypes?.includes('longtask'))return
    try{
      observer=new Observer(list=>{
        for(const entry of list.getEntries()){
          if(!enabled||!detailed||entry.startTime<origin||!finite(entry.duration)||entry.duration<0)continue
          longTasks[longTaskCount++%TASK_WINDOW]={atMs:entry.startTime-origin,durationMs:entry.duration}
          longTaskMax=Math.max(longTaskMax,entry.duration)
        }
      })
      observer.observe({type:'longtask',buffered:false});longTaskStatus='observing'
    }catch{stopObserver();longTaskStatus='unavailable'}
  }
  function reset(id=game){
    game=id;origin=clock();epoch++
    current=pending=last=peak=null;slow=[];frames=elapsed=discarded=over16=over50=over100=callbackTotal=unattributedTotal=0;totals=counters()
    groups=new Map();overflow=lastContext=lastGroup=null
    resourceFrames=[];resourceCount=0;nextResourceAt=origin
    gpu=newSeries(Math.min(limit,1024));gpuCounters=counters();gpuCapability='not-requested';gpuPasses=new Map()
    drawTotals=null;nextDrawAt=origin
    longTasks=[];longTaskCount=longTaskMax=0
    uaMemory={status:'not-requested',bytes:null,sampledAtMs:null};nextMemoryAt=origin
    startObserver()
  }
  reset()
  function close(now){
    if(!pending)return
    const row=pending;pending=null
    const dt=now-row.raf
    if(!(dt>0))return
    row.ms=dt;elapsed+=dt;durations[frames%limit]=dt;row.frame=++frames
    row.unattributedMs=Math.max(0,dt-row.callbackMs);callbackTotal+=row.callbackMs;unattributedTotal+=row.unattributedMs
    if(dt>BUDGET_60)over16++
    if(dt>50)over50++
    if(dt>100)over100++
    for(const k in row.systemsMs)add(totals,k,row.systemsMs[k])
    const context=contextFrom(row)
    let group=lastContext&&contextKeys.every(k=>lastContext[k]===context[k])?lastGroup:null
    if(!group){
      const key=groupKey(context);group=groups.get(key)
      if(!group){
        if(groups.size<MAX_GROUPS){group=newGroup(context);groups.set(key,group)}
        else group=overflow??=newGroup({overflow:true})
      }
    }
    lastContext=context;lastGroup=group
    row.context=context;row[GROUP]=group;groupReceipt(group,row)
    if(row.gpuPass)receiptPass(group.gpuPasses,row.gpuPass)
    if(row[DRAW]){
      drawTotals=mergeDrawSubmissionSummary(drawTotals,row[DRAW])
      group.drawSubmissions=mergeDrawSubmissionSummary(group.drawSubmissions,row[DRAW])
      // Bounded summaries own the data; never retain per-frame object counts
      // in the long stall ring.
      delete row[DRAW]
    }
    if(!peak||dt>peak.ms)peak=row
    last=row
    if(dt>BUDGET){
      let largest=row.unattributedMs;row.largest='sem atribuição'
      for(const k in row.systemsMs)if(row.systemsMs[k]>largest){largest=row.systemsMs[k];row.largest=k}
      slow[discarded++%stallCapacity]=row
    }
    // Receipt may have arrived before the callback interval was closed.
    if(finite(row.gpuMs)&&!row[GPU])gpuSample(row,row.gpuMs)
    else if(row[GPU])recordSeries(group.gpu,row.gpuMs)
  }
  function mark(name){
    if(!current)return
    const t=clock(),parts=current.systemsMs
    if(typeof name==='string'&&name.length<=96)add(parts,name,Math.max(0,t-stamp))
    stamp=t
  }
  function gpuSample(row,ms){
    if(!enabled||!row||row[EPOCH]!==epoch||row[GPU]||!finite(ms)||ms<0)return false
    row.gpuMs=ms;row[GPU]=true
    recordSeries(gpu,ms);add(gpuCounters,'completed',1)
    if(row[GROUP])recordSeries(row[GROUP].gpu,ms)
    return true
  }
  // One stage receipt belongs to the original presentation, never to the
  // frame that later polls its asynchronous result. Missing stages are not 0ms.
  function gpuPassPlan(row,name){
    if(!enabled||!detailed||row?.[EPOCH]!==epoch||row.gpuPass||!GPU_STAGES.includes(name))return false
    row.gpuPass={name,status:'planned',issued:false,ms:null};passSeries(gpuPasses,name).planned++;return true
  }
  function gpuPassUpdate(row,name,status,ms=null){
    const p=row?.gpuPass
    if(!enabled||!detailed||row?.[EPOCH]!==epoch||p?.name!==name||!['planned','submitted'].includes(p.status))return false
    const maps=[gpuPasses,...(row[GROUP]?[row[GROUP].gpuPasses]:[])]
    if(status==='submitted'){if(p.issued)return false;p.issued=true;for(const m of maps)passSeries(m,name).submitted++}
    if(status==='completed'){if(!p.issued||!finite(ms)||ms<0)return false;p.ms=ms;for(const m of maps)recordSeries(passSeries(m,name).samples,ms)}
    if(status==='skipped'||status==='invalid')for(const m of maps)passSeries(m,name)[status]++
    p.status=status;return true
  }
  function report(){
    const quantiles=sampleQuantiles(durations,frames),heap=localMemory(environment.performance)
    const renderGroups=[...groups.values(),...(overflow?[overflow]:[])].map(summarizeGroup)
    return {
      version:2,revision:4,game,startedAtMs:origin,budgetMs:BUDGET,enabled,detailed,
      frames,elapsedMs:elapsed,heapBytes:heap.usedBytes,p50FrameMs:quantiles.p50,p95FrameMs:quantiles.p95,p99FrameMs:quantiles.p99,
      meanFrameMs:frames?elapsed/frames:null,meanFps:elapsed?1000*frames/elapsed:null,missed:discarded,
      over16Ms:over16,over50Ms:over50,over100Ms:over100,budget:wallBudget(frames,quantiles,over16,discarded,over50,over100),dropped:Math.max(0,discarded-stallCapacity),stallCapacity,quantiles,
      totalsMs:{...totals},callbackTotalMs:callbackTotal,unattributedTotalMs:unattributedTotal,
      worst:peak,last,unfinished:pending,
      renderGroups,groupLimit:MAX_GROUPS,groupOverflowFrames:overflow?.frames??0,
      gpu:{capability:gpuCapability,...summarizeSeries(gpu),counters:{...gpuCounters}},
      gpuPasses:summarizePasses(gpuPasses),
      ...(drawCategories?{drawSubmissions:{sampleIntervalMs:DRAW_SUBMISSION_INTERVAL,basis:'native CPU draw submission receipts, not GPU time, pixel cost or unique objects across frames',sampledFrames:0,...drawTotals}}:{}),
      memory:{jsHeap:heap,userAgentSpecific:{...uaMemory}},
      resources:{status:resourceCount?(resourceFrames.some(s=>s?.estimate?.status!=='unavailable')?'sampled':'unavailable'):detailed?'not-yet-sampled':'not-requested',sampleIntervalMs:RESOURCE_INTERVAL,
        count:resourceCount,dropped:Math.max(0,resourceCount-RESOURCE_WINDOW),samples:ringValues(resourceFrames,resourceCount,RESOURCE_WINDOW)},
      longTasks:{status:longTaskStatus,count:longTaskCount,maxMs:longTaskCount?longTaskMax:null,dropped:Math.max(0,longTaskCount-TASK_WINDOW),samples:ringValues(longTasks,longTaskCount,TASK_WINDOW)},
      notes:'Tempos CPU incluem espera durante chamadas do driver; GPU assíncrona em paralelo, nula quando indisponível. Maior parcela não prova causalidade. Intervalo sem atribuição pode incluir espera, navegador e GPU. Percentis usam janela recente; contagens e totais cobrem toda a sessão. GPU por fase opt-in alterna com consultas de quadro inteiro; amostras de quadros diferentes não se somam. Lighting inclui sombras/volumetria; fases ausentes ou capturas puladas não são 0 ms. Grupos são denominadores agregados por configuração observada; overflow não atribuído. Memória JS e estimativas gráficas não representam RAM total nem VRAM. Long tasks não provam causa e não contêm URL/attribution.',
      stalls:ringValues(slow,discarded,stallCapacity),
    }
  }
  function requestMemory(){
    if(!detailed||!enabled)return Promise.resolve()
    const perf=environment.performance
    if(typeof perf?.measureUserAgentSpecificMemory!=='function'){
      uaMemory={status:'unavailable',bytes:null,sampledAtMs:null};return Promise.resolve()
    }
    if(uaPending)return uaPending
    if(clock()<nextMemoryAt)return Promise.resolve()
    const owner=epoch;nextMemoryAt=clock()+30000
    uaMemory={status:'pending',bytes:null,sampledAtMs:null}
    // Only the aggregate bytes, never attribution, URL or process details.
    const flight=Promise.resolve().then(()=>perf.measureUserAgentSpecificMemory()).then(result=>{
      if(owner!==epoch)return
      uaMemory={status:finite(result?.bytes)&&result.bytes>=0?'measured':'unavailable',bytes:finite(result?.bytes)&&result.bytes>=0?result.bytes:null,sampledAtMs:clock()-origin}
    },()=>{if(owner===epoch)uaMemory={status:'unavailable',bytes:null,sampledAtMs:null}}).finally(()=>{if(uaPending===flight)uaPending=null})
    uaPending=flight;return flight
  }
  async function exportReport(){
    // Snapshot the completed interval at the user's F9 action. A browser
    // memory probe or the export's own serialization must not contaminate
    // that report's frame/CPU/GPU counters as simulation keeps running.
    const owner=epoch,data=JSON.parse(JSON.stringify(report()))
    if(detailed&&enabled){
      let timer
      try{await Promise.race([requestMemory(),new Promise(resolve=>{timer=setTimeout(resolve,750)})])}
      finally{clearTimeout(timer)}
      if(owner===epoch)data.memory.userAgentSpecific={...uaMemory}
    }
    return data
  }
  return {
    reset,report,exportReport,
    get enabled(){return enabled},get detailed(){return detailed},get drawCategories(){return drawCategories},
    setEnabled(value){if(typeof value!=='boolean')throw TypeError('diagnostic enabled');if(value===enabled)return;enabled=value;epoch++;current=pending=null;uaMemory={status:'not-requested',bytes:null,sampledAtMs:null};if(enabled)startObserver();else{stopObserver();longTaskStatus='not-requested'}},
    get worst(){return peak},get stats(){return {frames,elapsed,missed:discarded,last,heapBytes:localMemory(environment.performance).usedBytes}},
    mark,
    begin(now,playing,start,context=null){
      if(!enabled)return
      close(now)
      if(!playing&&!(detailed&&context?.recordPresentation===true))return
      current={raf:now,atMs:start-origin,started:start,systemsMs:counters(),events:counters(),gpuMs:null,[EPOCH]:epoch}
      if(context)this.context(context)
      stamp=start;mark('entrada')
    },
    context(data){
      if(!current||!data)return
      const c=current.context??={}
      for(const key of contextKeys)if(scalar(data[key]))c[key]=data[key]
    },
    event(key,value=true){
      if(current&&typeof key==='string'&&key.length<=96){
        const events=current.events
        if(has(events,key))events[key]=eventValue(value)
        else if(events[SIZE]<MAX_EVENTS){events[key]=eventValue(value);events[SIZE]++}
      }
    },
    get active(){return current},get wantsDrawSubmissions(){return !!(drawCategories&&enabled&&current&&!current[DRAW]&&clock()>=nextDrawAt)},
    recordDrawSubmissions(sample){
      if(!(drawCategories&&enabled&&current&&!current[DRAW]&&clock()>=nextDrawAt)||!sample||!['complete','partial','truncated','unsupported'].includes(sample.status))return false
      current[DRAW]=sample;nextDrawAt=clock()+DRAW_SUBMISSION_INTERVAL;return true
    },
    get wantsResources(){return !!(enabled&&detailed&&current&&clock()>=nextResourceAt)},
    resources(snapshot){
      if(!current||!enabled||!detailed||clock()<nextResourceAt||!snapshot)return false
      // The renderer helper is bounded and data-only. Keep only latest 16.
      const id=++resourceCount
      resourceFrames[(id-1)%RESOURCE_WINDOW]={id,atMs:clock()-origin,estimate:snapshot}
      current.resourceSampleId=id;nextResourceAt=clock()+RESOURCE_INTERVAL
      return true
    },
    gpuCapability(value){if(enabled&&['available','unsupported','context-lost','unavailable'].includes(value))gpuCapability=value},
    gpuEvent(key){if(enabled&&['submitted','disjoint','contextLost','pending','busy','failed','discarded'].includes(key))add(gpuCounters,key,1)},
    gpuSample,requestMemory,gpuPassPlan,
    gpuPassSubmitted:(row,name)=>gpuPassUpdate(row,name,'submitted'),
    gpuPassSkipped:(row,name)=>gpuPassUpdate(row,name,'skipped'),
    gpuPassInvalid:(row,name)=>gpuPassUpdate(row,name,'invalid'),
    gpuPassSample:(row,name,ms)=>gpuPassUpdate(row,name,'completed',ms),
    end(){
      if(!current)return
      mark('restante');current.callbackMs=Math.max(0,stamp-current.started)
      pending=current;current=null
    },
    suspend(){if(pending)pending[EPOCH]=null;if(current)current[EPOCH]=null;pending=current=null},
    dispose(){stopObserver();pending=current=null},
    async download(){
      const data=await exportReport()
      const url=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}))
      const a=document.createElement('a');a.href=url;a.download=data.game+'-diagnostico-'+Date.now()+'.json';a.click()
      setTimeout(()=>URL.revokeObjectURL(url),30000)
    },
  }
}
const flags=new URLSearchParams(globalThis.location?.search)
export const monitor=recorder(()=>performance.now(),8192,{enabled:flags.get('diagnostics')!=='0',detailed:flags.get('fps')==='1'||flags.get('profile')==='1',drawCategories:flags.get('drawCategories')==='1'})
