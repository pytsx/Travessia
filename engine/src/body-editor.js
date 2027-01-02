import {shoulderProfile} from './body-shoulder.js'
import {drawGuides} from './body-guides.js'
import {bodyRecipe,controlRange,hairStyles,features,swatches} from './body-recipe.js'
import {strokeLimit} from './body-sculpt.js'
import {preview} from './body-preview.js'
import {canvasTools,ink,teal,muted,glass} from './body-canvas.js'

const groups={
  Traços:features,
  Estrutura:{height:'Estatura',age:'Idade',torso:'Comprimento do tronco',shoulderSpan:'Envergadura dos ombros',hipSpan:'Largura da pelve',mass:'Massa corporal',fat:'Gordura',muscle:'Musculatura'},
  Tronco:{shoulders:'Ombros',chest:'Peito',waist:'Cintura',belly:'Abdômen',hips:'Quadril',glutes:'Glúteos'},
  Membros:{upperArmLength:'Comprimento do braço',upperArms:'Bíceps',forearmLength:'Comprimento do antebraço',forearms:'Antebraços',thighLength:'Comprimento da coxa',thighs:'Coxas',shinLength:'Comprimento da perna',calves:'Panturrilhas'},
  Rosto:{jaw:'Mandíbula',cheeks:'Maçãs do rosto',noseWidth:'Largura nasal',noseProjection:'Projeção nasal',lipWidth:'Largura da boca',upperLip:'Lábio superior',lowerLip:'Lábio inferior'},
}
const layers={final:'Personagem',skeleton:'Esqueleto',muscle:'Músculos',flexors:'Feixes',expression:'Expressões',soft:'Gordura',skin:'Pele',hair:'Cabelo',physics:'Física'}
const controls={
  skeleton:['height','torso','shoulderSpan','hipSpan','upperArmLength','forearmLength','thighLength','shinLength'],
  muscle:['muscle','chest','upperArms','forearms','thighs','calves','glutes'],
  expression:[],
  flexors:['muscle','chest','upperArms','forearms','thighs','calves','fat'],
  soft:['fat','mass','belly','waist','hips','cheeks'],
  physics:['height','mass','muscle','fat','shoulderSpan','hipSpan']
}
const titles=Object.assign({},...Object.values(groups))
for(const [layer,keys] of Object.entries(controls)){
  groups[layers[layer]]=Object.fromEntries(keys.map(k=>[k,titles[k]]))
}
const style=`
dialog.tr-body{position:fixed;inset:0;margin:0;padding:0;width:100vw;height:100dvh;max-width:none;max-height:none;border:0;border-radius:0;overflow:hidden;isolation:isolate;color-scheme:light;background:radial-gradient(ellipse at 49% 38%,#eafbf7e6 0%,#d3f5f35c 40%,transparent 69%),linear-gradient(25deg,#488cbe77,transparent 62%),linear-gradient(112deg,#8ab6df,#9ce0cf);font:14px "Segoe UI",system-ui;user-select:none}
.tr-body::backdrop{background:#5893a8}
.tr-body .stage,.tr-body canvas{display:block;position:absolute;inset:0;width:100%;height:100%;border:none;touch-action:none}
.tr-body .stage canvas,.tr-body.in-world .stage{cursor:crosshair}
.tr-body.in-world #world{pointer-events:none}
.tr-body.in-world .stage{background:linear-gradient(90deg,#daeff7c9,transparent 25%,transparent 76%,#d4f2f375)}
.tr-body .floor{position:absolute;transform:translate(-50%,-50%);pointer-events:none;height:5%;background:radial-gradient(ellipse,#16495d5c,transparent 69%)}
.tr-body .hud-surface{pointer-events:none}
.tr-body :is(button,input,select){position:absolute;display:block;box-sizing:border-box;border:0;margin:0!important;padding:0;opacity:0;cursor:pointer;min-width:0;min-height:0;touch-action:none}
.tr-body [hidden]{display:none!important}
.tr-body input.seed{opacity:1;border-radius:8px;background:white;color:#163c50;box-shadow:inset 0 0 0 1px #47799366;padding:0 8px;cursor:text;font:15px "Segoe UI",sans-serif}
.tr-body .paint{pointer-events:none;position:absolute;transform:translate(-50%,-50%);border-radius:100%;border:1.5px solid white;box-shadow:0 0 0 1px #07534b6b,inset 0 0 9px #d7fffc64;background:#80ffda0d}
.tr-body .paint:before{content:"";position:absolute;inset:50% auto auto 50%;width:4px;height:4px;transform:translate(-50%,-50%);border-radius:50%;background:white;box-shadow:0 0 2px #07534b}
`
const tools={Volume:'volume',Mover:'move',Atenuar:'erase',Girar:'turn'}
const hints={Volume:'Suba para dar volume. Desça para reduzir.',Mover:'Arraste a pele na direção desejada.',
  Atenuar:'Arraste para reduzir a escultura local.',Girar:'Arraste o personagem para girar.'}
const baseRegions=[['Rosto','face'],['Estrutura','body'],['Tronco','torso'],['Membros','arm'],['Mãos','hand'],['Pés','foot']]
const motions={idle:'Repouso',flex:'Flexão',walk:'Caminhar',run:'Correr','crouch-idle':'Agachar','':'Pose T'}
const fmt=n=>n.toFixed(2).replace('.',',')
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n))

export function openBodyEditor({library,initial={},onApply,world}){
  const regions=[...baseRegions]
  regions.splice(1,0,['Traços','features'],['Aparência','hair'])
  if(world)regions.splice(3,0,['Roupa','shirt'])
  let draft=bodyRecipe(world?{outfit:world.defaults,...initial}:initial)
  const dialog=document.createElement('dialog')
  dialog.className=world?'tr-body in-world':'tr-body'
  dialog.setAttribute('aria-label','Editor corporal')
  dialog.innerHTML=`<style>${style}</style><div class="stage"><div class="floor"></div></div><input type="file" hidden accept=".json,application/json">`
  document.body.append(dialog)
  dialog.showModal()
  const ui=canvasTools(dialog)
  const {ctx,redraw,begin,end,label,icon,box,button,slider,select}=ui
  const file=dialog.querySelector('input[type=file]')
  const ring=document.createElement('div')
  ring.className='paint';ring.hidden=true;dialog.append(ring)
  const past=[],future=[]
  const cues={smile:'Sorriso',brow:'Sobrancelhas',purse:'Bico',blink:'Pálpebras',open:'Mandíbula',frown:'Franzir',cheek:'Bochechas',press:'Comprimir lábios',stretch:'Esticar lábios'}
  const expression=Object.fromEntries(Object.keys(cues).map(k=>[k,0]))
  let angle=90
  let source,render,pending,notice='',timer,broken=false,tab='',view='Corpo',pose='idle',bones=false
  let tool='Volume',mirror=true,radius=78,force=.55,unit=.003,seed=draft.seed??'',held=false
  let layer='final',smallBrush=false,spacing=3,guides=false
  const activityListeners=new AbortController()
  const heldPointers=new Set()
  let lastActivity=performance.now()
  function activity(){
    lastActivity=performance.now()
    world?.interruptIdle?.()
  }
  const activityOptions={capture:true,signal:activityListeners.signal}
  for(const type of ['pointermove','wheel','keydown','input','focusin'])
    dialog.addEventListener(type,activity,activityOptions)
  dialog.addEventListener('pointerdown',event=>{
    heldPointers.add(event.pointerId)
    activity()
    world?.unlockIdleAudio?.()
  },activityOptions)
  for(const type of ['pointerup','pointercancel'])window.addEventListener(type,event=>{
    if(heldPointers.delete(event.pointerId))activity()
  },activityOptions)
  window.addEventListener('blur',()=>{
    heldPointers.clear()
    activity()
  },activityOptions)
  document.addEventListener('visibilitychange',activity,activityOptions)
  function layout(){
    const width=dialog.clientWidth,height=dialog.clientHeight
    const portrait=width<680&&height>width
    const compact=width<980||height<620
    const card=!!groups[tab]||tab==='Aparência'||tab==='Roupa',pw=clamp(width*.242,254,326)
    const rail=card&&!portrait?Math.min(pw+22,width*.36):0
    const cx=(width-rail)*.5,cy=height*(portrait?(card?.328:.477):.484)
    const span=Math.max(100,Math.min(width-rail-(compact?98:316),portrait&&card?height*.51:height*.92))
    return {width,height,cx,cy,span,compact,portrait,pw,rail,card}
  }
  function message(text){
    notice=text
    clearTimeout(timer)
    timer=setTimeout(()=>{notice='';redraw()},3400)
    redraw()
  }
  function update(){
    pending=0
    try{
      source=render.show(draft,layer)
      if(source.sculptGain<1||source.strokeGain<1)message('Escultura limitada para preservar as proporções.')
      broken=false
    }catch(error){broken=true;message('Não foi possível gerar este corpo.');console.error(error)}
    redraw()
  }
  function queue(){
    if(!pending)pending=requestAnimationFrame(update)
    redraw()
  }
  function replace(next,record=true){
    const recipe=bodyRecipe(world?{outfit:world.defaults,...next}:next)
    if(record){
      if(past.length===64)past.shift()
      past.push(draft)
      future.length=0
    }
    draft=recipe
    seed=draft.seed??''
    queue()
  }
  function history(undo){
    const from=undo?past:future
    if(!from.length)return
    render.cancelDrag()
    ;(undo?future:past).push(draft)
    replace(from.pop(),false)
  }
  function change(key,value){
    const field=Object.hasOwn(features,key)?'look':'body'
    replace({...draft,[field]:{...draft[field],[key]:value}},!held)
    held=true
  }
  dialog.addEventListener('pointerdown',()=>{held=false},true)
  dialog.addEventListener('keydown',e=>{
    held=false
    if(e.target.className==='seed')return
    if(e.ctrlKey||e.metaKey){
      if(e.key.toLowerCase()==='z'||e.key.toLowerCase()==='y'){
        e.preventDefault()
        history(e.key.toLowerCase()==='z'&&!e.shiftKey)
      }
    }else if(e.key==='['||e.key===']')brushSize(e.key==='['?-1:1)
  })
  function stroke(s){
    const previous=draft.sculpt??[]
    if(previous.length>=strokeLimit){message('Limite de escultura atingido. Desfaça um ajuste para continuar.');return}
    replace({...draft,sculpt:[...previous,s]})
  }
  function cursor(x,y){
    ring.hidden=x==null||tool==='Girar'
    if(!ring.hidden){
      const diameter=clamp(2*radius*.001/unit,13,Math.min(dialog.clientHeight*.38,230))
      Object.assign(ring.style,{width:diameter+'px',height:diameter+'px',left:x+'px',top:y+'px'})
    }
  }
  function brushSize(step){radius=clamp(radius+step*(view==='Corpo'?5:1),6,160);redraw()}
  function inspect(id){
    render.cancelDrag()
    layer=id
    dialog.dataset.layer=id
    smallBrush=false
    focus(id==='skin'||id==='hair'?'Aparência':id==='clothes'?'Roupa':controls[id]?layers[id]:'Corpo')
    if(id==='skin'){view='Corpo';radius=78;render.focus(view)}
    queue()
  }
  function focus(id){
    if(id==='Roupa'&&layer!=='final'&&layer!=='clothes'){layer='clothes';dialog.dataset.layer=layer;queue()}

    tab=groups[id]||id==='Aparência'||id==='Roupa'?id:''
    view=controls[layer]&&id===layers[layer]?(layer==='expression'?'Rosto':'Corpo'):({Estrutura:'Corpo',Membros:'Corpo',Roupa:'Corpo',Traços:'Rosto',Aparência:'Rosto'})[id]??id
    if(view!=='Corpo'&&view!=='Rosto')guides=false
    render.focus(view)
    radius=view==='Rosto'?21:view==='Mãos'||view==='Pés'?19:view==='Tronco'?53:78
    redraw()
  }
  function frame(units){
    unit=units
    const size=layout()
    if(guides)redraw()
    if(begin(size.width,size.height)){draw(size);end()}
  }
  try{
    render=preview(dialog.querySelector('.stage'),library,{
      layout,frame,stroke,cursor,focus,expression,radius:brushSize,ready:()=>!pending&&!broken,
      idle:ms=>!heldPointers.size&&!pending&&!broken&&!guides&&!document.hidden&&
        document.hasFocus()&&ms-lastActivity>=3000,
      brush:()=>({tool:controls[layer]?'Girar':tool,mirror,radius:radius*.001,force,spacing})
    },world)
  }catch(error){activityListeners.abort();world?.leave();dialog.close();dialog.remove();throw error}

  function save(){
    const link=document.createElement('a')
    link.download='travessia-corpo.json'
    link.href='data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify(draft,null,2))
    link.click()
  }
  file.onchange=async()=>{
    const selected=file.files[0]
    if(!selected)return
    try{
      if(selected.size>65536)throw RangeError()
      const data=JSON.parse(await selected.text())
      if(dialog.open){replace(data);tab='';redraw()}
    }catch{message('Receita inválida. A edição foi mantida.')}
    file.value=''
  }
  function apply(){
    if(pending||broken)return
    try{onApply(draft,source.physics);dialog.close()}
    catch(error){message('Não foi possível aplicar o corpo.');console.error(error)}
  }
  function generate(random){
    const n=random?crypto.getRandomValues(new Uint32Array(1))[0]:Number(seed)
    if(!Number.isInteger(n)||n<0||n>4294967295){message('Use uma semente inteira de 0 a 4294967295.');return}
    replace({model:draft.model,referenceProfile:draft.referenceProfile,seed:n,outfit:draft.outfit})
  }
  function hide(){tab='';redraw()}
  function symmetry(){mirror=!mirror;redraw()}
  function setTool(t){tool=t;redraw()}
  function iconButton(key,title,x,y,s,fn,symbol,active=false,reverse=false){
    button(key,title,x-s/2,y-s/2,s,s,fn,{symbol,active,reverse,sz:s*.5})
  }
  function groupSliders({width:w,height:h,portrait,pw,rail}){
    const entries=Object.entries(groups[tab])
    if(tab===layers.expression)entries.unshift(...Object.entries(cues))
    if(tab===layers.flexors)entries.unshift(['flexion','Flexão'])
    const cols=portrait?2:1
    const bw=portrait?w-24:rail-20
    const dy=clamp((h-(portrait?h*.544+104:215))/Math.ceil(entries.length/cols),32,56)
    const bh=dy*Math.ceil(entries.length/cols)+64
    const x=w-bw-(portrait?12:18),y=portrait?h-70-bh:(h-bh)/2
    box(x,y,bw,bh,21,'rgba(246,255,255,.87)','#fff',22)
    label(tab,x+20,y+25,19,ink,690)
    iconButton('close-panel','Fechar ajustes',x+bw-24,y+24,29,hide,'x')
    for(const [i,[key,name]] of entries.entries()){
      const left=x+19+i%cols*bw/cols,top=y+58+Math.floor(i/cols)*dy
      const track=bw/cols-38
      if(Object.hasOwn(cues,key)){
        label(name,left,top,13,ink,580)
        label(Math.round(expression[key]*100)+'%',left+track,top,12,teal,670,'right')
        slider(key,name,expression[key],0,1,.01,left,top+Math.min(19,dy*.46),track,v=>{
          expression[key]=v
          redraw()
        })
        continue
      }
      if(key==='flexion'){
        label(name,left,top,13,ink,580)
        label(pose==='flex'?angle+'°':'Manual',left+track,top,12,teal,670,'right')
        slider(key,name,angle,0,120,1,left,top+Math.min(19,dy*.46),track,v=>{
          pose='flex'
          guides=false
          angle=v
          render.pose(pose,v)
          redraw()
        })
        continue
      }
      const [min,max]=controlRange(key),value=draft.body[key]??draft.look[key]
      const display=key==='age'?value+' anos':fmt(value)+(key==='height'?' m':'')
      const short=portrait||pw<255?name.replace('Comprimento d','D').replace('Do ','').replace('Da ','').replace('Envergadura dos ',''):name
      label(short[0].toUpperCase()+short.slice(1),left,top,portrait?11:13,ink,580)
      label(display,left+track,top,12,teal,670,'right')
      slider(key,name,value,min,max,key==='age'?1:.01,left,top+Math.min(19,dy*.46),track,v=>change(key,v))
    }
  }
  function stylePanel({width:w,height:h,portrait,rail}){
    const clothes=tab==='Roupa',field=clothes?'outfit':'look',v=draft[field]
    const bw=portrait?w-24:rail-20,x=portrait?12:w-bw-18
    const row=clamp((h-(portrait?h*.53+157:300))/3,43,64)
    const bh=3*row+(clothes?155:106),y=portrait?h-70-bh:(h-bh)/2
    const set=(k,value)=>replace({...draft,[field]:{...v,[k]:value}})
    box(x,y,bw,bh,20,'#f3fcfbed','#fff',22)
    label(tab,x+18,y+24,19,ink,680)
    iconButton('close-panel','Fechar ajustes',x+bw-24,y+24,29,hide,'x')
    if(clothes)select('cut','Modelo da roupa',{pilgrim:'Túnica de peregrino',travel:'Traje de viagem',ceremony:'Veste cerimonial'},v.cut,x+13,y+46,bw-26,34,k=>set('cut',k))
    else select('haircut','Penteado',hairStyles,v.style,x+13,y+46,bw-26,34,k=>set('style',k))
    const entries=clothes?{fabric:'Tecido',lining:'Forro',trim:'Acabamento'}:{hair:'Cabelo',skin:'Pele',iris:'Íris'}
    for(const [i,[k,title]] of Object.entries(entries).entries()){
      const top=y+96+i*row,step=(bw-24)/8,d=Math.min(step-4,row-19,28)
      label(title,x+16,top,13,ink,600)
      label(v[k].toUpperCase(),x+bw-17,top,11,teal,650,'right')
      for(let j=0;j<8;j++){
        const c=swatches[k][j],px=x+12+step*(j+.5)-d/2,py=top+10
        const active=v[k]===c
        if(c)button(k+j,title+' '+(j+1),px,py,d,d,()=>set(k,c),{pressed:active})
        else{
          const el=ui.target('color-'+k,'Cor personalizada · '+title,px,py,d,d,'input')
          if(el.type!=='color')el.type='color'
          el.value=v[k]
          el.onchange=()=>set(k,el.value)
        }
        if(active)box(px-2,py-2,d+4,d+4,d,'white',teal)
        box(px,py,d,d,d,c??'#d3e6e8','#22414a26')
        if(!c)icon('plus',px+d/2,py+d/2,d*.68,ink)
      }
    }
    if(clothes)for(const [i,[k,title]] of [['hood','Capuz'],['cape','Manto']].entries()){
      button(k,title,x+14+i*(bw/2-8),y+bh-51,bw/2-20,36,()=>set(k,!v[k]),{
        active:v[k],pressed:v[k],caption:title,symbol:v[k]?'check':'plus',sz:16})
    }
  }
  function recipePanel(w,h){
    const bw=Math.min(288,w-24),x=w-bw-15,y=h<500?58:83
    box(x,y,bw,278,19,'#effbfb','#fff',24)
    label('Receita corporal',x+17,y+24,17,ink,650)
    iconButton('close-recipe','Fechar receita',x+bw-25,y+24,29,hide,'x')
    label('Semente',x+18,y+56,13,muted)
    const field=ui.target('seed','Semente',x+18,y+70,bw-116,35,'input')
    if(field.type!=='number')Object.assign(field,{type:'number',min:0,max:4294967295,step:1,placeholder:'0'})
    if(field.value!==String(seed))field.value=seed
    field.oninput=()=>{seed=field.value}
    field.onkeydown=e=>{if(e.key==='Enter')generate(false)}
    button('draw','Gerar',x+bw-89,y+70,72,35,()=>generate(false),{caption:'Gerar',active:true})
    button('load','Importar',x+17,y+121,bw/2-21,36,()=>file.click(),{caption:'Importar'})
    button('save','Salvar JSON',x+bw/2+4,y+121,bw/2-21,36,save,{caption:'Salvar JSON'})
    const pilot=draft.referenceProfile===shoulderProfile
    button('shoulder-profile','Calibrar ombros e braços',x+17,y+170,bw-34,36,
      ()=>replace({...draft,referenceProfile:pilot?undefined:shoulderProfile}),
      {caption:'Ombros e braços · '+(pilot?'Perfil v1':'Padrão'),active:pilot,pressed:pilot})
    button('reset','Restaurar base',x+17,y+216,bw-34,40,()=>replace({model:draft.model,outfit:draft.outfit}),{caption:'Restaurar base',symbol:'reset'})
  }

  function brushPanel(x,y,bw,compact){
    const bh=compact?212:270
    box(x,y,bw,bh,20,'#f8ffffb3','#ffffffba',17)
    if(!compact){
      label('ESCULTURA',x+16,y+22,11,muted,730)
      label(tool,x+bw-16,y+22,13,teal,680,'right')
    }
    const top=y+(compact?10:41),step=(bw-22)/4
    for(const [i,[id,symbol]] of Object.entries(tools).entries()){
      const active=tool===id
      button('tool-'+i,id,x+11+i*step,top,step-3,36,()=>setTool(id),{symbol,active,sz:20,pressed:active,radius:11,fill:'transparent'})
    }
    for(const [index,name] of ['Raio','Força','Grade'].entries()){
      const sy=top+54+index*(compact?36:44)
      label(name,x+17,sy,13)
      label(index===2?['','Fina','Média','Ampla'][spacing]:index?Math.round(force*100)+'%':radius+' mm',x+bw-17,sy,12,teal,670,'right')
      if(!index)slider('radius',name,radius,6,160,1,x+17,sy+15,bw-34,v=>{radius=v;redraw()})
      else if(index===2)slider('grid','Tamanho da grade',spacing,1,3,1,x+17,sy+15,bw-34,v=>{spacing=v;redraw()})
      else slider('force',name,force,.05,1,.05,x+17,sy+15,bw-34,v=>{force=v;redraw()})
    }
    button('mirror','Simetria',x+11,y+bh-40,bw-22,32,symmetry,{symbol:'mirror',caption:'Simetria',pressed:mirror,fill:mirror?'#c2efe3':'transparent',color:mirror?teal:ink})
    icon(mirror?'check':'minus',x+bw-31,y+bh-24,16,teal)
  }
  function draw(size){
    const {width:w,height:h,cx,cy,span,portrait,compact,card,rail}=size
    if(guides&&source)drawGuides(ui,size,render.guides(view==='Rosto',h),view==='Rosto')
    const tight=w<830||h<515
    const margin=tight?12:26,top=tight?13:22,bh=tight?35:40
    const page=w-rail
    const toolOpen=!controls[layer]&&(!compact||smallBrush)
    if(!portrait){
      if(world)box(margin-10,top-10,Math.min(188,w*.21),94,16,'#f4ffffbf',null)
      label('T R A V E S S I A',margin,top+5,11,ink,740)
      label('Editar corpo',margin,top+33,tight?21:28,ink,660)
    }
    if(source){
      const {height,mass,proportions}=source.physics
      const summary=guides ? fmt(proportions.heads)+' cabeças' : fmt(height)+' m   ·   '+Math.round(mass)+' kg'
      label(summary,margin,portrait?top+53:top+63,13,ink,550)
    }
    const mid=portrait?12:Math.max(tight?146:201,w*.5-(tight?105:215))
    const moveW=tight?99:126
    select('motion','Movimento',motions,pose,mid,top,moveW,bh,id=>{pose=id;if(id&&id!=='idle')guides=false;render.pose(id);redraw()},tight?null:'play')
    button('skeleton','Esqueleto',mid+moveW+5,top,bh,bh,()=>{bones=render.toggle();redraw()},{active:bones,symbol:'bones',pressed:bones})
    const rw=tight?96:121,tw=tight?bh:103
    const toolsX=w-margin-tw-bh-rw-12
    select('model','Base',{man:'Masculina',woman:'Feminina'},draft.model,toolsX,top,rw,bh,model=>replace({...draft,model,look:draft.seed===null&&['#c58b66','#d7a17d'].includes(draft.look.skin)?{...draft.look,skin:model==='woman'?'#d7a17d':'#c58b66'}:draft.look}))
    button('random','Sortear',toolsX+rw+6,top,bh,bh,()=>generate(true),{symbol:'dice'})
    button('recipe','Receita',w-margin-tw,top,tw,bh,()=>{tab=tab==='recipe'?'':'recipe';redraw()},{symbol:'file',caption:tight?'':'Receita',active:tab==='recipe'})
    const historyY=portrait?78:top+(tight?78:94)
    const gx=margin+80
    button('guides','Proporções',gx,historyY,compact?35:116,35,()=>{
      if(!guides){
        if(view!=='Corpo'&&view!=='Rosto')focus('Corpo')
        if(pose&&pose!=='idle'){pose='idle';render.pose(pose)}
        render.align(0)
      }
      guides=!guides
      redraw()
    },{symbol:'ruler',caption:compact?'':'Proporções',sz:17,pressed:guides,active:guides})
    for(const [i,title] of ['Desfazer','Refazer'].entries()){
      button(i?'redo':'undo',title,margin+i*40,historyY,35,35,()=>history(!i),{
        symbol:'undo',reverse:!!i,disabled:!(i?future:past).length})
    }
    const lx=compact?margin+120:margin,ly=compact?historyY:historyY+42
    const choices=world?{...layers,clothes:'Roupa'}:layers
    select('layers','Camadas do corpo',choices,layer,lx,ly,compact?133:190,35,inspect,null,compact?'Camadas':('Camadas · '+choices[layer]))
    if(compact&&!controls[layer]){
      button('brush','Escultura',margin,historyY+40,36,36,()=>{smallBrush=!smallBrush;redraw()},{symbol:'brush',active:smallBrush})
    }
    const d=portrait?38:compact?41:Math.min(53,h*.063)
    const gap=portrait&&card?clamp(h*.058,40,57):Math.min((h-192)/(regions.length-1),d+12)
    const orbit=Math.min(page*.5-d*.68-8,Math.max(h*(view==='Rosto'?.39:.296),compact?128:214))
    const lift=portrait&&card?65:0
    const arcCenter=portrait&&card?Math.min(cy,185):cy
    for(const [i,[name,symbol]] of regions.entries()){
      if(portrait&&card&&i>=5)continue
      const dx=i-(portrait&&card?2:(regions.length-1)/2)
      const x=cx+orbit-dx*dx*(compact?1.5:3.2),y=arcCenter+dx*gap+lift
      const active=tab===name||!card&&name===view
      const key='region-'+i
      const byPanel=tab==='recipe'&&y-d/2<(h<500?58:83)+278
      if(byPanel&&x+d/2>w-310)continue
      if(active)box(x-d/2-5,y-d/2-5,d+10,d+10,d,'#ffffff45','#fff')
      const go=()=>{
        if(active&&card){hide();return}
        smallBrush=false
        focus(name)
      }
      button(key,name,x-d/2,y-d/2,d,d,go,{symbol,active,sz:d*.53,pressed:active})
      if(!compact&&!card||!portrait&&ui.hover(key)){
        const left=x+d/2+11,flip=left+85>(byPanel?w-310:page)
        if(!flip||ui.hover(key)){
          const px=flip?x-d/2-12:left
          if(world||ui.hover(key))box(flip?px-80:px-5,y-13,84,26,10,'#effffc',null)
          label(name,px,y,13,ink,660,flip?'right':'left')
        }
      }
    }
    if(!guides&&!portrait&&view==='Corpo'&&!card&&h>545){
      const px=cx-orbit-20,sy=cy-69
      if(px>(compact?96:245)){
        for(const [i,[key,title,symbol]] of [['mass','Massa','width'],['muscle','Musculatura','arm']].entries()){
          const x=px+46*i
          box(x-17,sy-42,34,222,17,'#ffffff56','#ffffff82')
          icon(symbol,x,sy-23,20,ink)
          slider('quick-'+key,title,draft.body[key],-1,1,.01,x,sy,138,v=>change(key,v),true)
          icon('minus',x,sy+159,16,muted)
          if(ui.hover('quick-'+key))label(title,x,sy+198,12,ink,600,'center')
        }
      }
    }
    if(toolOpen){
      const by=compact?clamp(historyY+82,61,h-278):Math.max(historyY+84,cy-135)
      brushPanel(margin,by,compact?180:190,compact)
    }
    const bottom=h-(tight?54:65),cancelW=compact?38:119,applyW=compact?42:155
    button('cancel','Cancelar',margin,bottom,cancelW,42,()=>dialog.close(),{symbol:'x',caption:compact?'':'Cancelar'})
    button('apply','Aplicar corpo',w-margin-applyW,bottom,applyW,42,apply,{symbol:'check',caption:compact?'':'Aplicar corpo',active:true,disabled:!!pending||broken})
    const rotX=portrait?w/2:cx
    const gapX=tight?40:48
    iconButton('turn-left','Girar à esquerda',rotX-2*gapX,bottom+21,36,()=>render.turn(-Math.PI/8),'next',false,true)
    iconButton('front','Frente',rotX-gapX,bottom+21,36,()=>render.align(0),'face')
    iconButton('whole','Corpo',rotX,bottom+21,40,()=>focus('Corpo'),'body')
    iconButton('profile','Perfil',rotX+gapX,bottom+21,36,()=>render.align(Math.PI/2),'profile')
    iconButton('turn-right','Girar à direita',rotX+gapX*2,bottom+21,36,()=>render.turn(Math.PI/8),'next')
    if(!compact&&h>=680&&view==='Corpo'){
      if(world)box(margin-10,h-145,guides?222:306,62,15,'#f4ffffb8',null)
      label(controls[layer]?'Camada · '+layers[layer]:guides&&source?'Envergadura de '+fmt(source.physics.proportions.span*source.physics.height)+' m':hints[tool],margin,h-125,13,ink,600)
      label(controls[layer]?(layer==='flexors'?'Ajuste a flexão para ver a contração.':layer==='physics'?'Volumes derivados da anatomia':'A cor indica a intensidade do relevo.'):guides?'Altura de '+fmt(source.physics.height)+' m':'Arraste o fundo para girar. Use a roda para aproximar.',margin,h-103,12,ink,480)
    }
    if(groups[tab])groupSliders(size)
    else if(card)stylePanel(size)
    if(tab==='recipe')recipePanel(w,h)
    if(notice){
      const width=Math.min(w-18,notice.length*7+38)
      box(w/2-width/2,top+bh+12,width,34,14,'#103948ee',null)
      label(notice,w/2,top+bh+29,12,'white',600,'center')
    }
  }
  dialog.onclose=()=>{
    clearTimeout(timer)
    cancelAnimationFrame(pending)
    activityListeners.abort()
    render.dispose()
    dialog.remove()
  }
  update()
  return dialog
}
