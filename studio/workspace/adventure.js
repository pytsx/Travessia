import {composition} from './adventure-composition.js'
import {$,lab} from './adapter.js'
import {icon} from './icons.js'
import {history} from '../history.js'
import {adventureCodec,assemble,serialize} from './adventure-document.js'
import {stage,writeFrame} from './adventure-stage.js'
import {button as b,cues,safe,setValue,pathValue} from './adventure-cues.js'

const unpack=async id=>{
 const bytes=Uint8Array.from(atob($(id).textContent),x=>x.charCodeAt(0))
 const value=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text()
 if(id!=='adv-resources')return value
 const pack=JSON.parse(value)
 if(pack.head===null)pack.head=await $('lab-panel').embeddedVoice()
 return JSON.stringify(pack)
}
const initial=()=>({x:-1,z:39,angle:.12,tilt:.47,distance:7})
const limit=(n,a,b)=>Math.max(a,Math.min(b,n))
const save=(name,data,type)=>{
 const a=document.createElement('a'),url=URL.createObjectURL(new Blob([data],{type}))
 a.download=name;a.href=url;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000)
}
export function mountAdventure(root,panel,api,refresh){
 if(!$('adv-template'))return
 const template=JSON.parse($('adv-template').textContent),codec=adventureCodec(template)
 const host=document.createElement('section')
 host.id='adv';host.hidden=true
 host.innerHTML='<div id="adv-world"></div><div id="adv-surface" tabindex="0" aria-label="Cena 3D · arraste para orbitar, botão direito para criar"></div>'+
 '<div id="adv-nav" class="adv-row"><select aria-label="Ir para cena" id="adv-chapter"></select>'+b('graph','Campanha','path')+b('list','Na cena','group')+'</div>'+
 '<div id="adv-tools" class="adv-row">'+b('climate','Território','hill')+b('movie','Chegada','clock')+b('player','Jogador','actor')+b('rehearse','Ensaiar','play')+'</div>'+
 '<div id="adv-pop" hidden></div><div id="adv-tree" hidden></div><div id="adv-note" role="status"></div>'
 root.querySelector('.ws-main').after(host)
 const surface=$('adv-surface'),pop=$('adv-pop'),tree=$('adv-tree'),world=$('adv-world')
 const note=s=>{$('adv-note').textContent=s}
 const hint='Arraste para ver ao redor  ·  Roda para aproximar  ·  Botão direito para criar'
 const frame=title=>Object.assign(document.createElement('iframe'),{title})
 let session,score,baseline,idx=0,scene,pose,code,resources,player,pointer,brush,token=0,loading=false,preparation=null
 let tab='',key='',gift=0,rank=0,point,anchor,radius=5,objects=new Map()
 function sync(){
   if(!session)return
   score=session.document
   $('adv-chapter').innerHTML=score.regions.map((r,k)=>'<option value="'+k+'">'+String(k+1).padStart(2,'0')+'　'+safe(r.name)+'</option>').join('')
   $('adv-chapter').value=idx
   for(const id of ['play','save','publish','undo','redo'])lab(id).disabled=!!player||id==='play'&&!!preparation||id==='undo'&&!session.canUndo||id==='redo'&&!session.canRedo
   $('ws-stop').disabled=!player&&!preparation
   $('ws-transport').classList.toggle('is-running',!!player||!!preparation)
   root.toggleAttribute('data-rehearsal',!!player)
 }
 function cancelPreparation(){if(preparation){preparation=null;sync()}}
 const clear=()=>{pop.hidden=tree.hidden=true;brush=tab='';surface.classList.remove('painting')}
 const stop=()=>{
   preparation=null
   player?.remove();player=null;sync()
   if(scene)scene.draw()
   note('De volta à cena · seleção e histórico preservados')
 }
 function close(){
   if(!session)return true
   if(serialize(score)!==baseline&&!confirm('Fechar sem salvar as alterações da campanha?'))return false
   preparation=null
   token++;session=scene=pointer=code=resources=null
   player?.remove();player=null;world.replaceChildren();surface.replaceChildren();clear();host.hidden=true
   root.removeAttribute('data-adventure');root.removeAttribute('data-rehearsal');panel.removeAttribute('data-adventure')
   lab('undo').disabled=!api.state.canUndo;lab('redo').disabled=!api.state.canRedo
   refresh();return true
 }
 // Specialized documents borrow the workspace, leaving this document and
 // its history alive. Return via the existing Scene tab, including after R4.
 function returnContext(){
   if(!session)return
   const away=root.hasAttribute('data-document')
   if(away===host.hidden)return
   if(away)cancelPreparation()
   host.hidden=away
   root.toggleAttribute('data-adventure',!away)
   if(!away){sync();note('De volta a '+score.regions[idx].name)}
 }
 new MutationObserver(returnContext).observe(root,{attributes:true,attributeFilter:['data-document']})
 panel.closeAdventure=close
 const launch=document.createElement('button')
 launch.id='adv-example';launch.innerHTML=icon('path')+'<span>'+safe(template.title)+' · projeto editável</span>'
 lab('open').after(launch)
 launch.onclick=()=>open(template)
 if($('adv-actions'))composition(root,api,template,JSON.parse($('adv-actions').textContent),codec,open)
 panel.openAdventure=async file=>{
   let d
   if(file.size<2000000){try{d=JSON.parse(await file.text())}catch{}}
   if(d?.type!=='travessia.adventure')return !close()
   await open(d);return true
 }
 async function open(data,created=false){
   try{
     const next=history(data,codec)
     if(api.playing||!close())return
     session=next;baseline=created?'':serialize(next.document);idx=0;key='';pose=initial()
     panel.setAttribute('data-adventure','');root.setAttribute('data-adventure','')
     host.hidden=false;sync()
     await render()
   }catch(e){alert('Não foi possível abrir o projeto. '+e.message)}
 }
 async function render(){
   const serial=++token
   scene=null;loading=true;objects.clear();surface.replaceChildren()
   world.replaceChildren();note('Montando '+score.regions[idx].name+'…')
   try{
     const lib=code??await unpack('adv-code')
     if(serial!==token)return
     code=lib
     const target=frame('Mundo · '+score.regions[idx].name)
     world.append(target)
     const result=await stage(target,lib,score,idx,pose,(v,g)=>{if(serial===token)pins(v,g)})
     if(serial!==token)return
     scene=result;note(hint)
   }catch(e){if(serial===token)note('Cena indisponível · '+e.message)}
   finally{if(serial===token)loading=false}
 }
 function pins(view,g){
   const r=score.regions[idx]
   surface.replaceChildren();objects.clear()
   function pin(k,title,pos,symbol,h=1.8){
     const loc=view.project(pos,h)
     objects.set(k,{title,pos,symbol})
     if(!loc.visible)return
     const el=document.createElement('button')
     el.dataset.key=k;el.setAttribute('aria-label',title);el.title=title+' · arraste para mover'
     el.innerHTML=icon(symbol)+'<span>'+safe(title)+'</span>'
     el.classList.toggle('selected',k===key)
     el.style.left=loc.x+'px';el.style.top=loc.y+'px'
     surface.append(el)
   }
   g.items.forEach((p,j)=>pin('item:'+j,r.action+' '+(j+1),p,'flag',1.4))
   pin('star','Estrela',g.star,'fx')
   g.spawns.forEach(([t,x,z],j)=>pin('mob:'+j,t,{x,z},'target'))
   r.props.forEach((p,j)=>pin('prop:'+j,p.kind==='rock'?'Rocha':'Tocha',p,p.kind==='rock'?'rock':'fx',.7))
   if(g.friends[1])pin('friend',score.names[r.stranger[0]],g.friends[1],'actor')
   pin('guide',score.names[r.guide],g.guide,'actor',2.25)
 }
 function edit(fn,rebuild=false){
   try{
     cancelPreparation()
     session.edit(d=>fn(d,d.regions[idx]));sync()
     if(rebuild)render()
     else if(scene)pins(scene.view,scene.g)
     if(!rebuild)note('Alteração aplicada · Ctrl + Z para desfazer')
     return true
   }catch(e){note(e.message);return false}
 }
 function undo(redo=false){
   if(!session||player)return
   if(redo?!session.canRedo:!session.canUndo)return
   cancelPreparation()
   redo?session.redo():session.undo();clear();sync();render()
 }
 function navigate(i){
   cancelPreparation()
   clear();idx=i;key='';pose=initial();sync();render()
 }
 $('adv-chapter').onchange=e=>navigate(+e.target.value)
 function show(t,xy){
   tab=t;tree.hidden=true;pop.hidden=false
   if(xy!==undefined)anchor=xy
   const [title,body]=t==='list'?['Na cena',[...objects].map(([k,v])=>b('find:'+k,v.title,v.symbol)).join('')+b('story','Objetivos','flag')+b('player','Jogador','actor')]:cues(score,idx,t,t==='gift'?String(gift):key,rank)
   pop.innerHTML='<header><strong>'+safe(title)+'</strong>'+b('done','Fechar','x')+'</header><div>'+body+'</div>'
   if(pop.querySelector('[data-radius]'))pop.querySelector('[data-radius]').value=radius
   const x=anchor?.x??host.clientWidth,y=anchor?.y??52
   pop.style.left=limit(x+pop.offsetWidth+20>host.clientWidth?x-16-pop.offsetWidth:x+12,6,host.clientWidth-pop.offsetWidth-6)+'px'
   pop.style.top=limit(y-20,50,Math.max(50,host.clientHeight-pop.offsetHeight-38))+'px'
   pop.scrollTop=0
 }
 function graph(){
   clear();tree.hidden=false
   tree.innerHTML='<header><strong>'+safe(score.title)+'</strong>'+b('menu','Título e som','audio')+b('done','Voltar à cena','x')+'</header><div>'+
   score.regions.map((r,j)=>{
     const choice=score.decisions[j],row=(action,n,s)=>b(action+':'+j,n,s)
     return '<article class="'+(idx===j?'selected':'')+'">'+row('goto',(j+1)+' · '+r.name,'world')+
       row('edit',r.objective,'flag')+(choice?'<div class="adv-fork">'+row('choice',choice[1],'path')+row('choice',choice[2],'path')+'</div>':'')+
       row('edit',r.boss,'target')+row('edit',j<7?r.exit:'Epílogo','marks')+'</article>'
   }).join('')+'</div>'
 }
 pop.onchange=e=>{
   const el=e.target,path=el.dataset.field
   if(!path){if(el.hasAttribute('data-radius'))radius=+el.value;return}
   const old=pathValue(score,path)
   const v=el.type==='color'&&typeof old==='number'?parseInt(el.value.slice(1),16):typeof old==='boolean'?el.value==='true':typeof old==='number'?(el.value===''?NaN:Number(el.value)):el.value
   if(v===old)return
   const structural=/^(colors|spec\/variants|spec\/world)|^regions\/\d+\/(seed|guide$|spawns|props|weather|lighting)/.test(path)
   const ok=edit(d=>{
     setValue(d,path,v)
     if(path.includes('/spawns/'))d.regions[idx].anchored[path.split('/')[3]]=true
     if(path.startsWith('recordings/')&&path.endsWith('/3')){
       const id=path.split('/')[1]
       d.spoken=d.spoken.filter(k=>k!==id)
       if(v!==pathValue(template,path))d.spoken.push(id)
     }
   },structural)
   if(!ok)el.value=String(old)
   if(path.endsWith('/mode')||path.includes('/spawns/'))show(tab)
 }
 async function play(chapter){
   if(player||preparation||!session||host.hidden||root.hasAttribute('data-document'))return
   // The pending request owns the exact author snapshot and chapter at the
   // time of Play. Editing, changing document, or canceling releases it.
   const owner={session,score:session.document,chapter}
   preparation=owner;sync()
   const current=()=>preparation===owner&&session===owner.session&&!host.hidden&&!root.hasAttribute('data-document')
   let launched
   try{
     note('Preparando o jogo…')
     const nextCode=code??await unpack('adv-code')
     if(!current())return
     code=nextCode
     const nextResources=resources??JSON.parse(await unpack('adv-resources'))
     if(!current())return
     resources=nextResources
     const html=assemble(owner.score,code,resources,owner.chapter)
     if(!current())return
     launched=frame('Jogo');player=launched;preparation=null
     player.id='adv-player';host.append(player);sync()
     writeFrame(player,html);player.contentWindow.focus()
     if(owner.chapter>=0){
       const win=player.contentWindow,doc=win.document
       // The game creates its entry menu asynchronously.
       const enter=()=>{
         if(player!==launched||session!==owner.session){observer.disconnect();return}
         const play=[...doc.querySelectorAll('#menu button')].find(btn=>btn.textContent.includes('Jogar capítulo'))
         if(play){observer.disconnect();play.click()}
       }
       const observer=new win.MutationObserver(enter)
       observer.observe(doc.body,{childList:true,subtree:true});enter()
     }
   }catch(e){
     if(preparation!==owner&&(!launched||player!==launched))return
     stop();note(e.message)
   }finally{
     if(preparation===owner){preparation=null;sync()}
   }
 }
 async function download(publish){
   const snapshot=score,name=snapshot.title.replace(/[^\p{L}0-9_-]+/gu,'-')
   try{
     codec.validate(snapshot)
     if(publish){
       note('Montando HTML offline…')
       code??=await unpack('adv-code');resources??=JSON.parse(await unpack('adv-resources'))
       save(name+'.html',assemble(snapshot,code,resources),'text/html')
     }else{
       save(name+'.json',JSON.stringify(snapshot,null,2),'application/json');baseline=serialize(snapshot)
     }
     note((publish?'Jogo offline':'Projeto')+' · download solicitado')
   }catch(e){note(e.message)}
 }
 const commands={'lab-play':()=>play(-1),'lab-save':()=>download(false),'lab-publish':()=>download(true),'lab-undo':()=>undo(),'lab-redo':()=>undo(true),'ws-stop':stop}
 root.addEventListener('click',e=>{
   if(!session||host.hidden)return
   const id=e.target.closest('button')?.id
   if(Object.hasOwn(commands,id)){e.stopImmediatePropagation();commands[id]()}
   else if(id==='ws-games'&&!close())e.stopImmediatePropagation()
 },true)
 window.addEventListener('keydown',e=>{
   if(!session||host.hidden||$('ws-modal').open||player)return
   e.stopImmediatePropagation()
   if(e.key==='Escape'){if(preparation){e.preventDefault();stop()}else clear();return}
   if(e.target.matches('textarea,input,select'))return
   if(e.ctrlKey||e.metaKey){
     if(['z','y','s'].includes(e.key.toLowerCase())){
       e.preventDefault()
       if(e.key.toLowerCase()==='s')download(false)
       else undo(e.shiftKey||e.key.toLowerCase()==='y')
     }
   }else if(e.key.toLowerCase()==='g')graph()
 },true)
 function focus(){
   const found=objects.get(key)
   if(!found||!scene)return
   Object.assign(pose,{x:found.pos.x,z:found.pos.z,tilt:.36,distance:6,angle:found.pos.z>35?2.8:.32})
   scene.draw();anchor=null;show('actor')
 }
 host.onclick=e=>{
   const btn=e.target.closest('[data-act]')
   if(!btn)return
   const [act,...rest]=btn.dataset.act.split(':'),v=rest.join(':')
   if(!pop.contains(btn))anchor=null
   if(act==='graph')return graph()
   if(act==='done')return clear()
   if(act==='focus')return focus()
   if(act==='find'){key=v;return focus()}
   if(['goto','edit','choice'].includes(act)){
     if(idx!==+v)navigate(+v);else clear()
     if(act!=='goto')show(act==='choice'?'talk':'story')
     return
   }
   if(act==='rehearse')return play(idx)
   if(act==='review')return panel.workspaceRoutes.body({trial:true,learn:true,title:score.regions[idx].name+' · Ensaio'})
   if(act==='rank'){rank=+v;return show('gift')}
   if(act==='gift'){gift=v;rank=0}
   if(act==='brush'){brush=v;surface.classList.add('painting');pop.hidden=true;note('Pinte no chão · Esc ou botão direito para terminar');return}
   if(act==='remove'){
     const [role,j]=key.split(':')
     if(edit((d,r)=>{
       r[role==='mob'?'spawns':'props'].splice(+j,1)
       if(role==='mob')r.anchored.splice(+j,1)
     },true))clear()
     return
   }
   if(act==='release'){
     edit((d,r)=>{(key==='star'?r.star:r.landmarks[+key.split(':')[1]]).fixed=false},true);clear();return
   }
   if(['cue','trigger','dropcue'].includes(act)){
     edit((d,r)=>{if(act==='dropcue')r.cues.splice(+v,1)
       else r.cues.push({when:act==='trigger'?key:'victory',after:'',line:'O caminho se abriu, {n}.',reward:1})})
     show('story');return
   }
   if(['rock','torch','add'].includes(act)){
     if(!point)return
     if(edit((d,r)=>{
       if(act==='add'){
         r.anchored.splice(r.spawns.length-1,0,true)
         r.spawns.splice(r.spawns.length-1,0,['guarda',point.x/1.8,point.z/2.2])
       }else r.props.push({...point,kind:act,size:1})
     },true))clear()
     return
   }
   show(act)
 }
 function coords(e){const rect=surface.getBoundingClientRect();return {x:e.clientX-rect.left,y:e.clientY-rect.top}}
 const pick=p=>scene?.pick(p.x,p.y)
 surface.oncontextmenu=e=>{
   e.preventDefault()
   if(brush)return clear()
   const here=coords(e),k=e.target.closest('[data-key]')?.dataset.key
   if(!scene)return
   key=k??'';point=pick(here)
   if(!point&&!k){note('Aponte para o chão dentro da região.');return}
   show(k?'actor':'ground',here)
 }
 surface.onpointerdown=e=>{
   if(!scene||e.button!==0)return
   const start=coords(e),el=e.target.closest('[data-key]')
   pointer={start,el,pose:{...pose},stroke:[],moved:false}
   surface.setPointerCapture(e.pointerId)
   pop.hidden=true;surface.classList.add('dragging')
   if(brush&&pick(start))pointer.stroke.push(pick(start))
 }
 let waiting=false
 function draw(){
   if(!waiting){waiting=true;requestAnimationFrame(()=>{waiting=false;scene?.draw()})}
 }
 surface.onpointermove=e=>{
   if(!pointer||!scene)return
   const pt=coords(e),dx=pt.x-pointer.start.x,dy=pt.y-pointer.start.y
   if(!pointer.moved&&Math.hypot(dx,dy)<4)return
   pointer.moved=true
   if(brush){
     const p=pick(pt),last=pointer.stroke.at(-1)
     if(p&&(!last||Math.hypot(last.x-p.x,last.z-p.z)>radius))pointer.stroke.push(p)
     note('Raio '+radius+' m · '+pointer.stroke.length+' marcas · solte para aplicar')
   }else if(pointer.el){
     pointer.el.style.left=pt.x+'px';pointer.el.style.top=pt.y+'px'
     note(pick(pt)?'Solte para posicionar':'Fora do terreno')
   }else{
     pose.angle=pointer.pose.angle-dx*.007;pose.tilt=limit(pointer.pose.tilt+dy*.006,.08,1.53);draw()
   }
 }
 surface.onpointercancel=()=>{pointer=null;surface.classList.remove('dragging');if(scene)pins(scene.view,scene.g)}
 surface.onpointerup=e=>{
   if(!pointer||!scene)return
   const {el,stroke,moved}=pointer,pt=coords(e),pos=pick(pt)
   surface.classList.remove('dragging');pointer=null
   if(brush){
     if(stroke.length)edit((d,r)=>stroke.forEach(p=>r.brushes.push({...p,kind:brush,radius,key:crypto.getRandomValues(new Uint32Array(1))[0]})),true)
     return
   }
   if(!el){if(!moved){key='';clear();pins(scene.view,scene.g)}return}
   key=el.dataset.key
   if(!moved){pins(scene.view,scene.g);show('actor',pt);return}
   const [role,j]=key.split(':')
   if(!pos||!edit((d,r)=>{
     if(role==='mob'){r.anchored[j]=true;r.spawns[j]=[r.spawns[j][0],pos.x/1.8,pos.z/2.2]}
     else if(role==='friend')r.stranger=[r.stranger[0],pos.x/2.42,pos.z/2.42]
     else if(role==='guide')r.guideAt=pos
     else if(role==='prop')Object.assign(r.props[j],pos)
     else Object.assign(role==='star'?r.star:r.landmarks[j],pos,{fixed:true})
   },true))pins(scene.view,scene.g)
 }
 surface.onwheel=e=>{e.preventDefault();pose.distance=limit(pose.distance*Math.exp(e.deltaY*.0014),3,78);draw()}
 new ResizeObserver(()=>{if(session&&scene&&!loading)draw()}).observe(host)
}
