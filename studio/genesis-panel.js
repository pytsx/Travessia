import {genesisRecipe} from '@travessia/engine/world-genesis'
import {drawGenesisMap,drawGenesisPanorama,genesisStages,historicalDate,coverMean} from '@travessia/engine/genesis-view'
import {makeWorld} from './world.js'

const layers={land:'Paisagem',height:'Altitude',water:'Água superficial',flow:'Escoamento',wear:'Erosão',
 rainWear:'Erosão pluvial',riverWear:'Erosão fluvial',windWear:'Erosão eólica',dust:'Depósito eólico',
 windLoad:'Vento acumulado',shelter:'Abrigo',weathering:'Intemperismo',sediment:'Sedimentos',soil:'Solo fértil',moisture:'Umidade',rain:'Chuva',temperature:'Temperatura',
 exposure:'Insolação',rock:'Rocha',pioneer:'Pioneiras',canopy:'Copa',moss:'Musgo',litter:'Matéria morta',reserve:'Áreas protegidas'}
const options=items=>Object.entries(items).map(([id,name])=>'<option value="'+id+'">'+name+'</option>').join('')
const limits={rainWear:.10,riverWear:.10,windWear:.03,dust:.02,flow:4,wear:.16,sediment:.12,litter:.5}
const count=(n,one,many=one+'s')=>n.toLocaleString('pt-BR')+' '+(n===1?one:many)
const percent=n=>Math.round(n*100)+'%'
const one=n=>n.toFixed(1).replace('.',',')
function describe(k,v){
 if(k==='height')return one(v)+' m'
 if(k==='flow')return v.toFixed(2)
 if(['sediment','wear','rainWear','riverWear','windWear','dust'].includes(k))return one(v*100)+' cm'
 return percent(v)
}

// Local, discardable preview. Apply is one normal document transaction.
// Editing time is independent of any runtime, save checkpoint or GPU frame.
export function openGenesis({doc,assets,apply}){
 const dialog=document.createElement('dialog')
 dialog.id='lab-genesis'
 dialog.setAttribute('aria-label','Gênese de mundos vivos')
 const recipe=structuredClone(genesisRecipe(doc.ecology.genesis??{...genesisRecipe(),oakProfileVersion:1}))
 dialog.innerHTML=`
   <div class="gn-head"><div><small>AMBIENTE &nbsp; / &nbsp; TRAVESSIA STUDIO</small><h2>Gênese de mundos vivos</h2></div>
     <span id="gn-seed"></span><button id="gn-close" aria-label="Fechar sem aplicar">×</button></div>
   <div class="gn-main">
    <div class="gn-scene">
     <div class="gn-views"><button id="gn-map">Mapa</button><button id="gn-perspective">Panorâmica</button>
       <select aria-label="Campo observado" id="gn-layer">${options(layers)}</select></div>
     <div class="gn-stage"><div id="gn-square"><canvas id="gn-paper" width="800" height="800" aria-label="Mapa do período selecionado"></canvas>
       <canvas id="gn-overlay" width="800" height="800"></canvas></div>
       <canvas id="gn-landscape" width="1120" height="602" hidden></canvas></div>
     <div class="gn-sample"><span id="gn-local"></span><span id="gn-scale"></span></div>
     <div class="gn-time"><div><b id="gn-phase"></b><span id="gn-year"></span></div>
       <div><button id="gn-back" title="Etapa anterior" aria-label="Etapa anterior">‹</button>
       <button id="gn-play">Reproduzir</button><input type="range" id="gn-frame" min="0" step="1" aria-label="Etapa da gênese">
       <button id="gn-next" title="Próxima etapa" aria-label="Próxima etapa">›</button></div>
     </div>
    </div>
    <div class="gn-tools">
     <h3>Condição inicial</h3>
     <label>Idade em anos<input type="number" id="gn-age" min="0" max="200000" step="1" value="${recipe.age}"></label>
     <p id="gn-origin"></p>
     <h3>Regras globais</h3>
     ${[['rain','Chuva'],['erosion','Erosão'],['fertility','Fertilidade']].map(([k,label])=>
       '<label>'+label+'<input type="range" min="0" max="2" step=".05" id="gn-'+k+'" value="'+recipe[k]+'"><output id="gn-'+k+'-value"></output></label>').join('')}
     <h3>No mundo jogável</h3>
     <p id="gn-result"></p>
     <p id="gn-guide"></p>
     <h3>Como ler a história</h3>
     <p>A panorâmica mostra a densidade de copas. No mapa, escolha um campo e passe o cursor para consultar o valor local.</p>
     <p>Pinte o território e proteja áreas em Ambiente. Aplique o presente para levar o resultado à cena.</p>
     <button id="gn-remove" ${doc.ecology.genesis?'':'hidden'}>Retirar gênese e manter a pintura</button>
    </div>
   </div>
   <div class="gn-bottom"><span role="status" id="gn-status"></span><button id="gn-cancel">Cancelar</button><button id="gn-apply">Aplicar presente</button></div>`
 document.body.append(dialog)
 const el=id=>dialog.querySelector('#gn-'+id)
 const paper=el('paper'),overlay=el('overlay'),tip=overlay.getContext('2d')
 let frames=[],index=0,timer=0,panorama=true,applying=false
 const biome={humid:'Úmido',temperate:'Temperado',arid:'Árido'}
 el('origin').textContent='Bioma '+biome[doc.ecology.biome].toLowerCase()+' · '+count(doc.ecology.strokes.length,'traço')+' · '+count(doc.entities.length,'objeto manual','objetos manuais')
 el('seed').textContent='Semente '+doc.ecology.seed
 const guide=()=>{
   for(const k of ['rain','erosion','fertility'])el(k+'-value').value=percent(el(k).valueAsNumber)
 }
 function position(e){
   const box=overlay.getBoundingClientRect(),f=frames[index],span=f.step*f.cells
   const x=Math.max(0,Math.min(1,(e.clientX-box.left)/box.width)),z=Math.max(0,Math.min(1,(e.clientY-box.top)/box.height))
   return {x:f.x0+x*span,z:f.z0+z*span}
 }
 function inspect(p){
   const f=frames[index],g=f.sampleAt(p.x,p.z),layer=el('layer').value
   const v=layer==='land'?'Umidade '+percent(g.moisture)+'  ·  Copa '+percent(g.canopy)+'  ·  Musgo '+percent(g.moss):
     layers[layer]+' '+describe(layer,g[layer])
   el('local').textContent='X '+one(p.x)+'   Z '+one(p.z)+'　'+v
 }
 function pointer(p){
   tip.clearRect(0,0,overlay.width,overlay.height)
   if(!p)return
   const f=frames[index],scale=overlay.width/(f.step*f.cells)
   tip.beginPath();tip.arc((p.x-f.x0)*scale,(p.z-f.z0)*scale,6,0,Math.PI*2)
   tip.strokeStyle='#ffffff';tip.lineWidth=2;tip.stroke()
   inspect(p)
 }
 function draw(){
   const f=frames[index]
   if(!f)return
   el('map').setAttribute('aria-pressed',String(!panorama))
   el('perspective').setAttribute('aria-pressed',String(panorama))
   el('landscape').hidden=!panorama;el('square').hidden=panorama
   el('layer').hidden=panorama
   if(panorama)drawGenesisPanorama(el('landscape'),f,.27+.21*f.year/Math.max(1,f.age))
   else {drawGenesisMap(paper,f,el('layer').value);pointer()}
   const field=el('layer').value,span=Math.round(f.cells*f.step)
   el('scale').textContent=panorama||['land','height'].includes(field)?span+' × '+span+' m':'0 – '+describe(field,limits[field]??1)
   if(panorama)el('local').textContent='Umidade '+coverMean(f,'moisture')+'%   ·   Copa '+coverMean(f,'canopy')+'%   ·   Musgo '+coverMean(f,'moss')+'%'
   else inspect({x:0,z:0})
   el('frame').value=index
   el('back').disabled=index===0;el('next').disabled=index===frames.length-1
   el('phase').textContent=genesisStages[f.stage]
   el('year').textContent=historicalDate(f)
 }
 function pause(){
   clearInterval(timer);timer=0;el('play').textContent='Reproduzir'
 }
 function rebuild(){
   pause()
   el('apply').disabled=true
   try{
     if(!el('age').checkValidity()||!Number.isInteger(el('age').valueAsNumber))throw Error('Use de 0 a 200.000 anos inteiros.')
     const atEnd=index===frames.length-1||!frames.length
     for(const k of ['age','rain','erosion','fertility'])recipe[k]=el(k).valueAsNumber
     doc.ecology.genesis=genesisRecipe(recipe)
     const nextFrames=[]
     const {field}=makeWorld(doc,null,null,{assets,genesisFrame:stage=>nextFrames.push(stage)})
     frames=nextFrames
     el('frame').max=frames.length-1
     el('play').disabled=frames.length<2
     index=atEnd?frames.length-1:Math.min(index,frames.length-1)
     const e=field.ecology,trees=e.points.filter(o=>o.layer===0).length
     el('result').textContent=count(trees,'árvore')+' · '+count(e.points.length-trees,'elemento')+' de sub-bosque e rochas'
     el('guide').textContent=e.day?'O cenário climático de '+count(e.day,'dia')+' é aplicado depois da formação.':'A evolução continua com o clima da partida.'
     el('status').textContent=count(frames.length,'etapa')+' · '+count(e.river?.courses.length??0,'curso pintado','cursos pintados')
     el('apply').disabled=false
     draw()
   }catch(e){el('status').textContent=e.message}
   guide()
 }
 el('map').onclick=()=>{panorama=false;draw()}
 el('perspective').onclick=()=>{panorama=true;draw()}
 for(const k of ['rain','erosion','fertility'])el(k).oninput=guide
 for(const k of ['age','rain','erosion','fertility'])el(k).onchange=rebuild
 el('layer').onchange=draw
 overlay.onpointermove=e=>{if(frames.length)pointer(position(e))}
 overlay.onpointerleave=()=>pointer()
 el('frame').oninput=()=>{pause();index=el('frame').valueAsNumber;draw()}
 el('next').onclick=()=>{pause();index++;draw()}
 el('back').onclick=()=>{pause();index--;draw()}
 el('play').onclick=()=>{
   if(timer)return pause()
   if(index===frames.length-1){index=0;draw()}
   el('play').textContent='Pausar'
   timer=setInterval(()=>{index++;draw();if(index===frames.length-1)pause()},330)
 }
 dialog.onkeydown=e=>e.stopPropagation()
 dialog.oncancel=e=>{if(applying)e.preventDefault()}
 dialog.onclose=()=>{pause();dialog.remove()}
 el('close').onclick=el('cancel').onclick=()=>dialog.close()
 el('apply').onclick=()=>save(genesisRecipe(recipe))
 el('remove').onclick=()=>save(null)
 async function save(value){
   pause();applying=true
   dialog.querySelectorAll('button,input,select').forEach(node=>node.disabled=true)
   el('status').textContent='Preparando o terreno e a vegetação…'
   try{await apply(value);dialog.close()}
   catch(e){
     applying=false
     dialog.querySelectorAll('button,input,select').forEach(node=>node.disabled=false)
     guide();draw();el('status').textContent=e.message
   }
 }
 dialog.showModal()
 rebuild()
}
