// Audit two full-roster captures and package their synchronized, offline review.
// A is the previous active controller. B is the new candidate. Both use the
// same paid campaign shot. Keep the separate production comparator visible.
import {readFileSync,writeFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import assert from 'node:assert/strict'
import {join,dirname} from 'node:path'
import {Vector3,Quaternion} from 'three'

const root=process.env.OUT??'dist/take/campaign'
const trace=path=>JSON.parse(readFileSync(join(root,path,'trace.json')))
const [a,b]=['A','B'].map(trace)
const film=readFileSync(process.argv[2])
const referenceFilm=readFileSync(process.argv[5])
const current=trace('../production/campaign/A')
assert.deepEqual(current.shot,b.shot)
assert.deepEqual([current.errors,current.requests],[[],[]])
const readVisit=path=>JSON.parse(gunzipSync(readFileSync(path)))
const baseline=readVisit(process.argv[3]).summary
const standardRows=current.rows.filter(r=>r.joints)
const maxAssist=Math.max(...standardRows.map(r=>r.assist))
assert.ok(maxAssist>0&&standardRows.every(r=>r.moves===0&&r.owner==='rapier'))
assert.equal(current.rows.find(r=>r.returns).tick,baseline.back)
assert.ok(Math.abs(Math.max(...standardRows.map(r=>r.peak))*1000-baseline.fullMm)<1e-6)
const directory=dirname(dirname(dirname(process.argv[3])))
function visit(set,name,control){
  const {summary:s,rows}=readVisit(join(directory,set,control,name+'.json.gz'))
  assert.equal(s.name,name)
  assert.ok(rows.every(r=>r.kcc<=1&&(!r.joints||!r.kcc&&r.owner==='rapier')))
  if(control==='B')assert.ok(rows.every(r=>!r.joints||r.control.assistNm===0))
  let run=0,longest=0
  for(const r of rows) {
    run=r.j>s.back&&r.owner==='kcc'&&r.kcc===1&&r.moving>.1?run+1:0
    longest=Math.max(longest,run)
  }
  return {seed:s.seed,hit:s.hit,rise:s.rise,back:s.back??null,walking:s.walking,longest,
    strict:s.strict&&longest>=120,fullMm:s.fullMm,riseMm:s.mm,last:s.last}
}
function series(set,names){
  return Object.fromEntries(names.map(name=>{
    const standard=visit(set,name,'A'),candidate=visit(set,name,'B')
    assert.equal(standard.seed,candidate.seed)
    return [name,{standard,candidate}]
  }))
}
const original=series('game',['diagonal','margem','outra-rota','frente','lateral','degrau','segundo','duplo-lateral','borda'])
const fresh=series('fresh',[410267,518843,632149,785071].map(seed=>'field-'+seed))
const returns=set=>Object.values(set).filter(r=>r.candidate.back!=null).length
const approved=set=>Object.values(set).filter(r=>r.candidate.strict).length
assert.equal(baseline.name,'campaign')
assert.equal(baseline.seed,b.seed)
assert.equal(b.seed,234903)
assert.equal(b.prep,21)
assert.equal(a.every,b.every)
assert.deepEqual(a.shot,b.shot)
assert.equal(b.shot.mana,12)
const n=(x,d=2)=>x.toFixed(d).replace('.',',')
const load=(row,part)=>Math.round(60*(row.telemetry?.loads??[]).reduce((sum,[id,ns])=>sum+(part.test(id)?ns:0),0))
const loads=r=>[load(r,/^(lowerarm|hand)/),load(r,/^(thigh|calf)/),load(r,/^foot/)]
const measures=({rows,requests,errors})=>{
  assert.deepEqual([errors,requests],[[],[]])
  const hit=rows.findIndex(r=>r.joints)
  const rise=rows.findIndex(r=>r.phase==='rising')
  assert.ok(hit>0&&rise>hit&&rows[hit].hp===54&&Math.abs(rows[hit].accepted-110.56)<.0001)
  const back=rows.findIndex(r=>r.returns)
  const dynamic=rows.filter(r=>r.joints)
  assert.ok(dynamic.every(r=>r.assist===0&&r.moves===0&&r.owner==='rapier'))
  assert.ok(rows.every(r=>r.moves+r.probes<=1))
  const heights=dynamic.map(r=>r.peak*1000)
  const pd=Math.max(...dynamic.flatMap(r=>r.telemetry.pd.map(j=>j[1])))
  assert.ok(pd<=161.50001)
  const times=dynamic.map(r=>r.ms).sort((x,y)=>x-y)
  const quantile=k=>times[Math.floor((times.length-1)*k)]
  let run=0,longest=0,total=0,distance=0
  if(back>0)for(const r of rows.slice(back+1)){
    if(r.owner!=='kcc'||r.moves!==1||r.moving<=.1){run=0;continue}
    const previous=rows[r.tick-1]
    distance+=Math.hypot(r.x-previous.x,r.z-previous.z)
    longest=Math.max(longest,++run)
    total++
  }
  return {hit,rise,back,total,longest,distance,peakMm:Math.max(...heights),
    riseMm:Math.max(...dynamic.filter(r=>r.phase==='rising').map(r=>1000*r.peak)),
    pd,medianMs:quantile(.5),p95Ms:quantile(.95)}
}
const A=measures(a),B=measures(b)
assert.equal(A.back,-1)
assert.equal(A.rise,B.rise)
const physical=r=>[r.tick,r.x,r.z,r.yaw,r.hp,r.phase,r.owner,r.peak,r.position,r.velocity,r.tilt,r.spin,r.telemetry]
const before=t=>t.rows.slice(0,B.rise).map(physical)
assert.deepEqual(before(a),before(b))
assert.ok(B.back>B.rise&&B.longest>=120&&B.peakMm<=4)
const stable=b.rows.slice(B.back-12,B.back)
assert.equal(stable.at(-1).phase,'controlled')
for(const row of stable){
  assert.deepEqual([...new Set(row.telemetry.loads.map(l=>l[0]))].sort(),['foot_l','foot_r'])
  assert.ok(row.tilt<.18&&row.spin<2.5&&Math.hypot(...row.velocity)<.16&&row.margin>=-.02)
}
const pose=r=>new Vector3().fromArray(r.pelvis.at)
const yaw=r=>new Quaternion().fromArray(r.pelvis.q).normalize()
const adopted=b.rows[B.back]
const previous=stable.at(-1)
const jump=1000*pose(previous).distanceTo(pose(adopted))
const turn=yaw(previous).angleTo(yaw(adopted))
assert.ok(jump<.01&&turn<1e-5&&adopted.probes===1&&adopted.moves===0)
const presentation=[]
for(const fps of [30,60,144]){
  const replay=trace('../hz'+fps+'/campaign/B')
  assert.equal(replay.fps,fps)
  assert.equal(replay.frames,b.rows.length*fps/60)
  const result=measures(replay)
  assert.equal(result.back,B.back)
  assert.deepEqual(replay.rows.slice(B.hit,B.back).map(physical),b.rows.slice(B.hit,B.back).map(physical))
  const after=replay.rows.slice(B.back)
  const distance=(r,key)=>new Vector3().fromArray(r[key]).distanceTo(new Vector3().fromArray(b.rows[r.tick][key]))
  presentation.push({fps,frames:replay.frames,back:result.back,longest:result.longest,
    maxActorMm:Math.max(...after.map(r=>1000*Math.hypot(r.x-b.rows[r.tick].x,r.z-b.rows[r.tick].z))),
    maxCenterMm:Math.max(...after.filter(r=>r.position&&b.rows[r.tick].position).map(r=>1000*distance(r,'position')))})
}
const stats={seed:b.seed,prep:b.prep,production:{...baseline,maxAssist},A,B,jumpMm:jump,turnRad:turn,presentation}
console.log(stats)
const moments=[
  ['Brasa',B.hit],['Duas mãos',b.rows.findIndex(r=>r.stage==='gather'&&(r.tick+1)%b.every===0&&
    ['hand_l','hand_r'].every(id=>r.telemetry.loads.some(([limb,ns])=>limb===id&&ns>0)))],
  ['Apoio de uma perna',b.rows.findIndex(r=>r.stage==='kneel'&&loads(r)[1]>200)],
  ['Primeiro pé',b.rows.findIndex(r=>r.stage==='transfer'&&loads(r)[2]>200)],
  ['Dois pés',b.rows.findIndex(r=>r.stage==='extend')],['Em pé',B.back-1],['Marcha',B.back+55]]
assert.ok(moments.every(([,t],i)=>t>=0&&(!i||t>moments[i-1][1])))
const phases=moments.map(([name,tick])=>{
  const shown=Math.floor(tick/b.every)*b.every+b.every-1
  const r=b.rows[shown]
  const [armsN,legsN,feetN]=loads(r)
  return {name,tick,shown,...(r.joints?{armsN,legsN,feetN}:{})}
})
writeFileSync(join(root,'evidence.json'),JSON.stringify({...stats,phases,original,fresh},null,2)+'\n')
const data=b.rows.map(r=>[...loads(r),r.joints?Math.round(r.peak*10000)/10:null])
const metric=(label,value,unit)=>'<div><small>'+label+'</small><strong>'+value+' <em>'+unit+'</em></strong></div>'
const row=(label,back,peak,lift)=>'<tr><th>'+label+'</th><td>'+(back<0?'Sem retorno':back)+'</td><td>'+n(peak,3)+'</td><td>'+n(lift,3)+'</td></tr>'
const html=`<!doctype html><html lang="pt-BR"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Travessia · Aqueronte · Transferência de peso</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#0e181e;color:#edf4f3;font:16px/1.55 system-ui,sans-serif}main{max-width:1080px;padding:26px 4vw 44px;margin:auto}header,section{padding:15px 0}h1,h2{letter-spacing:-.04em;line-height:1.1;margin:7px 0 13px}h1{font-size:clamp(32px,4.5vw,50px)}h2{font-size:25px}p{margin:8px 0 15px;color:#bfd0d2;max-width:86ch}b{color:#a4e3d2}small{display:block;color:#afc6c9;font-size:12px;letter-spacing:.08em;text-transform:uppercase}video{width:100%;display:block;border:1px solid #39505a;background:#0a1215}video{cursor:pointer}.transport{display:flex;align-items:center;gap:12px;margin:9px 0 16px}.transport button{min-width:86px}input{min-width:0;flex:1;accent-color:#8ee2c8}output{font-size:13px;font-variant-numeric:tabular-nums;color:#b9d4d6}nav{display:flex;gap:6px;flex-wrap:wrap;margin:12px 0}button{background:#192d36;color:#fff;border:1px solid #344b54;border-radius:7px;font:inherit;font-size:14px;cursor:pointer;padding:7px 11px}button:is(:hover,:focus),button[aria-pressed=true]{background:#abe3d3;color:#123a35}article{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;padding:14px 0;border-block:1px solid #2c414a}strong{font-size:clamp(20px,3vw,30px);font-weight:600;letter-spacing:-.04em}em{font:normal 16px system-ui;color:#b0c3c6}table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}td,th{padding:12px 8px;text-align:right;border-bottom:1px solid #2c414a}th:first-child{text-align:left}tbody tr:last-child{color:#a4e3d2}details{padding:15px 0}summary{cursor:pointer;color:#b1e4d6}footer{font-size:14px;color:#a6bbbe}@media(max-width:620px){article{grid-template-columns:1fr 1fr}table{font-size:13px}td,th{padding:9px 4px}main{padding:14px}}
</style>
<main>
<header><small>Travessia &nbsp; / &nbsp; Aqueronte &nbsp; / &nbsp; PR #567 &nbsp; · &nbsp; Em avaliação</small>
<h1>Das mãos aos pés</h1>
<p>O guarda volta a perseguir o jogador <b>${n((B.back-B.hit)/60)} s após o impacto</b>. À direita está a nova transferência. À esquerda, escolha entre a versão anterior da #567 e o controlador padrão do jogo.</p></header>
<nav aria-label="Comparação à esquerda"><button data-view="0" aria-pressed="true">A · #567 anterior</button><button data-view="1" aria-pressed="false">A · Padrão</button></nav>
<video id="film" controls playsinline muted preload="auto"></video>
<div class="transport"><button id="play">Assistir</button><input type="range" min="0" step="${b.every/60}" value="0" id="scrub" aria-label="Tempo do vídeo"><output id="clock">0 s</output><button id="full">Ampliar</button></div>
<nav id="chapters" aria-label="Momentos da recuperação">${moments.map(([title,t])=>'<button data-t="'+t+'">'+title+'</button>').join('')}</nav>
<nav><button id="slow" aria-pressed="false">Câmera lenta · 0,5×</button><button id="replay">Repetir subida</button></nav>
<section><h2>Carga nos apoios de B</h2>
<article>${metric('Mãos e antebraços','<span id="hands">—</span>','N')}${metric('Coxas e canelas','<span id="legs">—</span>','N')}${metric('Solas','<span id="feet">—</span>','N')}${metric('Passo físico','<span id="tick">0</span>','')}</article>
<p id="owner"></p>
<p>As leituras usam o impulso vertical de cada contato resolvido, dividido pelo passo de 1/60 s. Os picos mudam durante o impacto. Um traço indica que o corpo articulado está inativo. A reação de uma coxa não identifica o ponto exato do joelho.</p></section>
<section><h2>Mesma Brasa, mesma passada</h2>
<p>Seed ${b.seed} com o elenco da campanha. A Brasa consome 12 de mana e reduz a vida de 90 para 54. O impulso aceito foi de 110,56 N·s. As duas versões da candidata coincidem fisicamente até o início da subida. O padrão tem uma trajetória própria.</p>
<table><thead><tr><th>Controle</th><th>Passo de retorno</th><th>Pico total (mm)</th><th>Subida (mm)</th></tr></thead>
<tbody>${row('Padrão',baseline.back,baseline.fullMm,baseline.mm)}${row('A · #567 anterior',A.back,A.peakMm,A.riseMm)}${row('B · Atual',B.back,B.peakMm,B.riseMm)}</tbody></table>
<p>O padrão chegou a ${n(maxAssist,1)} N·m de assistência externa. As duas versões da #567 registraram zero durante a recuperação. B sustentou os dois pés, sem outros apoios, nos 12 passos anteriores à troca. A maior sequência de movimento pelo KCC foi de ${B.longest} passos, equivalente a ${n(B.longest/60)} s.</p></section>
<section><h2>O que falta resolver</h2>
<p>Esta é uma tomada de desenvolvimento. Nas nove visitas históricas, a candidata retomou o KCC em ${returns(original)}/9 e passou no critério integral em ${approved(original)}/9. Na visita frontal, a penetração chegou a ${n(original.frente.candidate.fullMm)} mm antes da subida, acima do limite de 4 mm. Em quatro seeds adicionais, houve ${returns(fresh)}/4 retomadas. O padrão segue no jogo.</p>
<details><summary>Como a prova foi medida</summary>
<p>A gravação usa WebGL no Chromium, sem interpolação, a ${60/b.every} imagens por segundo. O observador segue o guarda após o retorno. Os números cobrem ${b.rows.length} passos. Os testes a 30, 60 e 144 Hz exercitam a apresentação com relógio virtual, sem medir FPS sustentados. A adoção ocorreu no passo ${B.back} nas três execuções. O desvio da pelve na troca ficou abaixo de 0,01 mm e 0,00001 rad. O teto observado de ${n(B.pd,1)} N·m se refere à demanda do controlador por junta. O torque instantâneo do solver não é exposto.</p></details>
<footer>Divina Comédia · Guarda Dízimo · Candidata optativa · Sem promoção</footer></section></main>
<script>
const rows=${JSON.stringify(data)},every=${b.every},v=document.getElementById('film')
const get=id=>document.getElementById(id)
const scrub=get('scrub')
v.controls=false
const sources=['${film.toString('base64')}','${referenceFilm.toString('base64')}']
function compare(index){
 const at=v.currentTime,rate=v.playbackRate,playing=!v.paused
 v.pause()
 v.onloadedmetadata=()=>{scrub.max=v.duration;v.playbackRate=rate;v.currentTime=at;if(playing)v.play()}
 v.src='data:video/mp4;base64,'+sources[index]
 for(const el of document.querySelectorAll('[data-view]'))el.setAttribute('aria-pressed',String(+el.dataset.view===index))
}
for(const el of document.querySelectorAll('[data-view]'))el.onclick=()=>compare(+el.dataset.view)
compare(0)
function paint(){
 const time=Number.isFinite(v.duration)?Math.min(v.currentTime,v.duration-.001):v.currentTime
 const t=Math.min(rows.length-1,(Math.floor(time*60/every+.0001)+1)*every-1)
 const r=rows[t]
 scrub.value=v.currentTime
 get('clock').textContent=v.currentTime.toFixed(2).replace('.',',')+' s'
 get('play').textContent=v.paused?'Assistir':'Pausar'
 get('tick').textContent=t
 ;['hands','legs','feet'].forEach((id,i)=>get(id).textContent=r[3]==null?'—':r[i])
 get('owner').textContent=r[3]==null?'Locomoção sob controle do jogo.':'Corpo articulado no Rapier. Penetração neste passo de '+r[3].toFixed(1).replace('.',',')+' mm.'
}
get('play').onclick=v.onclick=()=>v.paused?v.play():v.pause()
scrub.oninput=()=>{v.pause();v.currentTime=+scrub.value;paint()}
get('full').onclick=()=>{if(v.requestFullscreen)v.requestFullscreen();else v.webkitEnterFullscreen?.()}
document.onfullscreenchange=()=>{v.controls=!!document.fullscreenElement}
let raf
function loop(){cancelAnimationFrame(raf);paint();if(!v.paused)raf=requestAnimationFrame(loop)}
v.onplay=loop;v.onseeking=paint;v.onseeked=paint;v.onpause=paint;v.onended=paint
for(const el of document.querySelectorAll('[data-t]'))el.onclick=()=>{v.pause();v.currentTime=Math.floor(+el.dataset.t/every)*every/60+.002;paint()}
get('slow').onclick=()=>{v.playbackRate=v.playbackRate===1 ? .5 : 1;get('slow').setAttribute('aria-pressed',String(v.playbackRate===.5))}
get('replay').onclick=()=>{v.currentTime=${(B.rise-12)/60};v.play()}
paint()
</script></html>`
writeFileSync(process.argv[4],html)
