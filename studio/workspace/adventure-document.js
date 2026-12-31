// Declarative, versioned content only. The loader is shared by Open, undo,
// Play and publication. No import URLs, scripts, DOM or eval from projects.
import {conditions} from './adventure-composition.js'
export function adventureCodec(template){
 const require=(yes,why)=>{if(!yes)throw Error(why)}
 const number=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b
 const at=p=>number(p?.x,-52,52)&&number(p?.z,-52,52)
 const record=v=>v&&Object.getPrototypeOf(v)===Object.prototype
 const array=(v,n)=>Array.isArray(v)&&v.length<=n
 const text=(v,max=300)=>typeof v==='string'&&v.trim()&&v.length<=max&&!/[<>\x00-\x08]/.test(v)
 const int=(n,a,b)=>number(n,a,b)&&Number.isSafeInteger(n)
 const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
 function fields(value,ref,name){
   if(typeof ref==='number')return require(number(value,-1e10,1e10),'Valor inválido em '+name)
   if(typeof ref==='string')return require(text(value,1500)||(value===''&&ref===''),'Texto inválido em '+name)
   if(!ref||typeof ref!=='object')return require(typeof ref==='boolean'?typeof value==='boolean':value===ref,'Formato inválido em '+name)
   require(Array.isArray(ref)?array(value,ref.length):record(value),'Estrutura inválida em '+name)
   const extra=/^projeto\.regions\.\d+$/.test(name)&&Object.hasOwn(value,'requirements')?1:0
   require(Object.keys(value).length===Object.keys(ref).length+extra,'Campos inesperados em '+name)
   for(const [key,sample] of Object.entries(ref)){
     require(Object.hasOwn(value,key),'Campo ausente · '+key)
     if(name==='projeto'&&key==='spoken'||name.startsWith('projeto.regions.')&&['brushes','props','spawns','cues','anchored'].includes(key))continue
     fields(value[key],sample,name+'.'+key)
   }
 }
 function validate(d){
  require(d?.type==='travessia.adventure'&&d.version===1,'Use um projeto de aventura v1.')
  fields(d,template,'projeto')
  require(text(d.title,74)&&text(d.menu.play,40)&&text(d.menu.subtitle,120),'Confira o título e o menu.')
  for(const k of ['assets','chapterIds','starters'])require(equal(d[k],template[k]),'Referências incompatíveis · '+k)
  for(const k of ['apiVersion','id','systems','quests','actions','input','budgets','projectiles','combat','strike'])require(equal(d.spec[k],template.spec[k]),'Contrato incompatível · '+k)
  for(const k of ['life','mana','energy'])require(/^#[a-f\d]{6}$/i.test(d.hud[k]),'Cor de barra inválida')
  const scope=(v,ref,editable)=>Object.keys(ref).every(k=>editable.includes(k)||equal(v[k],ref[k]))
  const compatible=(v,ref,keys)=>require(scope(v,ref,keys),'O perfil alterou um parâmetro estrutural.')
  compatible(d.spec,template.spec,['abilities','world','rules','camera','variants'])
  compatible(d.spec.world,template.spec.world,['daySeconds'])
  compatible(d.spec.camera,template.spec.camera,['fov','response','eyeResponse','sway'])
  compatible(d.spec.rules,template.spec.rules,['walk','sprint','guard'])
  require(number(d.spec.rules.guard,.5,7)&&number(d.spec.camera.response,1,30)&&number(d.spec.camera.eyeResponse,2,50)&&number(d.spec.camera.sway,0,.04),'Confira a resposta da câmera e guarda.')
  require(['vol','music'].every(k=>number(d.presentation[k],0,1))&&number(d.presentation.sensitivity,.25,2.5)&&Object.values(d.mix).every(v=>number(v,0,2)),'Volume ou sensibilidade inválida')
  require(d.colors.every(row=>row.every(v=>int(v,0,0xffffff))),'Paleta inválida')
  for(const [type,base] of Object.entries({...template.profile,...template.guardians})){
    const [hp,speed,damage]=d.guardians[type]?.stats??d.profile[type],boss=(base.stats??base)[0]>200
    require(number(hp,boss?201:1,boss?5000:200)&&number(speed,.1,12)&&number(damage,0,150),'Perfil inválido · '+type)
    if(base.stats)compatible(d.guardians[type],base,['stats'])
  }
  require(array(d.spoken,100)&&d.spoken.every(id=>Object.hasOwn(d.recordings,id)),'Fala inexistente')
  for(const [key,take] of Object.entries(d.recordings)){
    const ref=template.recordings[key]
    require(take[0]===ref[0]&&take[1]===ref[1]&&number(take[2],.5,30)&&text(take[3],360),'Fala inválida · '+key)
    require(take[3]===ref[3]||d.spoken.includes(key),'Confirme a nova voz em '+key)
  }
  for(const [i,c] of d.regions.entries()){
   const b=d.spec.variants[i],ref=template.regions[i]
   const ok=(yes,why)=>require(yes,c.name+' · '+why)
   ok(int(c.seed,0,4294967295)&&['auto','clear','rain','storm','fog'].includes(c.weather),'Confira seed e tempo')
   ok(int(b.density,0,950)&&number(b.hour,0,23.99)&&number(b.valley.amplitude,1,25)&&number(b.valley.radius,2,6),'Relevo fora do perfil')
   ok(at(c.guideAt)&&int(c.guide,0,5)&&(c.talk==null||c.stranger||c.talk===c.guide),'Guia necessário para a decisão')
   ok(c.talk===ref.talk&&c.boss===ref.boss&&equal(c.items,ref.items),'Preserve as ligações da missão')
   compatible(b,template.spec.variants[i],['density','hour','valley'])
   compatible(b.valley,template.spec.variants[i].valley,['amplitude','radius'])
   ok(c.threats.every(v=>['guarda','arauto','onça','leão','loba'].includes(v)),'Tipo de reforço desconhecido')
   ok(array(c.anchored,32)&&c.anchored.length===c.spawns.length&&c.anchored.every(v=>typeof v==='boolean'),'Marcas de aparição inválidas')
   ok(!c.stranger||c.stranger[0]===ref.stranger[0]&&number(c.stranger[1],-22,22)&&number(c.stranger[2],-22,22),'Interlocutor fora da cena')
   ok(Object.values(c.perception).every(v=>number(v.range,1,60)&&number(v.memory,0,60)),'Sentidos fora da faixa')
   ok(number(c.lighting.fog,.001,.08)&&number(c.lighting.sun,0,8)&&number(c.lighting.ambient,0,4)&&number(c.lighting.rim,0,3),'Iluminação inválida')
   ok(array(c.spawns,32)&&c.spawns.filter(a=>a?.[0]===c.boss).length===1,'Mantenha um guardião')
   for(const v of c.spawns)ok(array(v,3)&&v.length===3&&(v[0]===c.boss||['guarda','arauto','onça','leão','loba'].includes(v[0]))&&number(v[1],-29,29)&&number(v[2],-24,24),'Adversário inválido')
   ok(c.scene.every(k=>Object.hasOwn(d.recordings,k))&&int(c.music,0,2),'Tomada ou trilha inválida')
   for(const k of c.shots)ok(['auto','track'].includes(k.mode)&&['guide','first','star','player'].includes(k.target)&&number(k.distance,2,26)&&number(k.height,1,16)&&number(k.fov,30,92)&&number(k.angle,-6.3,6.3)&&number(k.arc,-6.3,6.3),'Confira o enquadramento')
   ok(array(c.props,96)&&c.props.every(o=>record(o)&&Object.keys(o).length===4&&at(o)&&['rock','torch'].includes(o.kind)&&number(o.size,.5,2)),'Confira pedras e tochas')
   ok(array(c.brushes,64)&&c.brushes.every(o=>record(o)&&Object.keys(o).length===5&&at(o)&&['clear','grove','rock'].includes(o.kind)&&int(o.key,0,4294967295)&&number(o.radius,2,16)),'Pincel incompatível')
   const triggers=['star','victory',...c.landmarks.map((_,j)=>'item:'+j),...(d.decisions[i]?['choice:1','choice:2']:[])]
   const gates=['',...Object.keys(d.decisions).filter(k=>Number(k)<=i).flatMap(k=>[k+':1',k+':2'])]
   ok(array(c.cues,24)&&c.cues.every(e=>record(e)&&Object.keys(e).length===4&&triggers.includes(e.when)&&gates.includes(e.after)&&int(e.reward,0,8)&&text(e.line,360)),'Ligação inválida')
   if(Object.hasOwn(c,'requirements')){
     ok(array(c.requirements,16)&&c.requirements.length===c.landmarks.length,'Falta uma condição')
     for(const r of c.requirements){
       ok(record(r)&&Object.keys(r).length===6&&conditions.some(([kind])=>kind===r.kind)&&
         number(r.seconds,.1,60)&&number(r.radius,.5,24)&&number(r.cost,0,100)&&typeof r.escort==='boolean'&&
         (r.gift===''||r.gift==='origin'||Object.hasOwn(d.spec.abilities,r.gift))&&
         (r.kind!=='gift'||!!r.gift)&&(!r.escort||i===5)&&(r.kind!=='ride'||i===1),'Ação ou custo incompatível')
     }
   }
   const points=[...c.landmarks,c.star]
   for(const [j,p] of points.entries())ok(at(p)&&points.every((q,k)=>k===j||Math.hypot(q.x-p.x,q.z-p.z)>1.4),'Separe os alvos e mantenha-os na área da cena')
   for(const prop of c.props)ok([...points,c.guideAt,{x:0,z:43},{x:0,z:-43}].every(p=>Math.hypot(p.x-prop.x,p.z-prop.z)>prop.size+1.2),'Libere personagens, entrada, objetivos e saída')
   if(i<d.connectionSpecs.length){
     const l=d.connectionSpecs[i]
     ok(equal(l.slice(0,3),template.connectionSpecs[i].slice(0,3))&&l.slice(3).every(k=>['guarda','arauto','onça','leão','loba'].includes(k)),'Travessia inválida')
   }
  }
  for(const [key,a] of Object.entries(d.spec.abilities)){
    const src=template.spec.abilities[key]
    compatible(a,src,['name','desc','ranks','color','mastery'])
    require(a.mastery.stepsPerRank===src.mastery.stepsPerRank&&a.mastery.thresholds.every(n=>int(n,1,100000))&&number(a.mastery.window,.1,120),'Maestria inválida')
    for(const [j,r] of a.ranks.entries()){
      compatible(r,src.ranks[j],['tip','cost','cooldown','damage','range','hp','seconds','radius'])
      for(const [name,hi] of Object.entries({damage:500,hp:200,seconds:45,range:40,radius:30}))
        if(name in r)require(number(r[name],0,hi),'Valor inválido · '+a.name)
      require(number(r.cost,0,100)&&number(r.cooldown,.05,60),'Custo ou recarga de '+a.name)
    }
    require(a.key===template.spec.abilities[key].key&&/^#[a-f\d]{6}$/i.test(a.color),'Verifique a ação '+a.name)
  }
  require(d.unlockChapters.every((n,i)=>int(n,0,7)&&(!i?n===0:n>=d.unlockChapters[i-1])),'Os desbloqueios devem seguir a ordem das cenas')
  require(number(d.spec.rules.walk,.5,9)&&number(d.spec.rules.sprint,1,15)&&number(d.spec.camera.fov,58,92)&&number(d.spec.world.daySeconds,60,7200),'Câmera, duração ou marcha fora da faixa')
  require(JSON.stringify(d).length<300000,'Projeto excede o tamanho permitido')
 }
 return {validate,load(raw){
   const d=typeof raw==='string'?JSON.parse(raw):structuredClone(raw)
   validate(d);return d
 }}
}
export const serialize=d=>JSON.stringify(d).replaceAll('<','\\u003c')
export function assemble(project,library,{css,markup,head,notes},chapter=-1){
 const txt=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
 const title=txt(project.title),subtitle=txt(project.menu.subtitle)
 const shell=markup.replace('<h1></h1>',()=>'<h1>'+title.replace(' ','<br>')+'</h1>').replace('<span></span>',()=>'<span>'+subtitle+'</span>')
 return '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>'+title+'</title><style>'+css+'</style>'+head+
 '</head><body>'+shell+'<template id="licenses">'+txt(notes)+'</template><script id="adventure-data" type="application/json">'+serialize(project)+'</script>'+
 (chapter>=0?'<script type="application/json" id="travessia-studio-start">'+chapter+'</script>':'')+
 '<script>(()=>{'+library.replace(/<\/script/gi,'<\\/script')+';Adventure.play()})()</script></body></html>'
}
