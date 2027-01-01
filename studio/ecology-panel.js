import {livingAsset} from './living-landscape.js'
import {territory,paintTerritory} from '@travessia/engine/living-environment'
import {openGenesis} from './genesis-panel.js'
import {environmentValues} from './environment.js'
import {mountEcologyWindControl} from './ecology-wind-control.js'

const palette={
 forest:['Floresta','#54b885'],meadow:['Campo','#cedb74'],marsh:['Brejo','#59c6c6'],
 raise:['Elevar','#cc9868'],lower:['Rebaixar','#968067'],
 stone:['Rocha','#b8af9e'],river:['Rio','#54b1fa'],reserve:['Reserva','#f3ac70'],
}
const layers={intent:['Intenções'],moisture:['Umidade','#ba7d44','#61d7fa'],exposure:['Insolação','#37425f','#ffd577'],
 rock:['Solo e rocha','#8c633d','#d9dcdf'],porosity:['Porosidade','#554338','#e4ad76'],slope:['Declive','#45715f','#ff995b'],
 humidity:['Clima de origem','#bc884e','#4ed2cd'],cover:['Cobertura vegetal','#594530','#9ee574'],
 moss:['Colonização','#494439','#bcdc56'],sediment:['Sedimentos','#354552','#f2c787'],drainage:['Drenagem','#565c49','#63d7f7']}
const options=o=>Object.entries(o).map(([key,[name]])=>'<option value="'+key+'">'+name+'</option>').join('')
const clamp=v=>Math.max(0,Math.min(1,v))
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16))
const colors=Object.entries(palette).map(([k,[,c]])=>[k,rgb(c)])
const size=896

// A cartographic consumer only. The painted channel exposes its committed
// stage through sample(); the activated native valley exposes the rest bed
// depth (including a frozen river). No new wet mask, current or solver.
function riverMapSource(field){
 const painted=field.ecology?.river
 if(painted&&field.riverWater===painted&&typeof painted.sample==='function')
  return {kind:'stage',label:'Azul: rio no nível atual',depth:(x,z)=>painted.sample(x,z)?.depth}
 if(field.riverWater&&field.spec?.valley&&typeof field.depth==='function')
  return {kind:field.frozen?'ice':'rest',label:field.frozen?'Azul-claro: rio congelado':'Azul: rio no nível médio',depth:(x,z)=>field.depth(x,z)}
 return null
}

// Voxel habitat channels live on a deliberately coarse ecological grid.
// Topographic coverage and altitude must instead read its exact native
// exposed-surface source. Cache only the presentation shade/coverage for
// this static map; an edited/reopened surface has a fresh identity.
const voxelReliefCache=new WeakMap()
function surfaceHeight(surface,x,z,extent){
 if(!surface||!Number.isFinite(x)||!Number.isFinite(z)||Math.abs(x)>extent||Math.abs(z)>extent)return null
 // The exact native height API returns zero for absence. A real zero
 // elevation is also valid, so confirm presence only for that sentinel.
 // Nonzero finite heights already witness an exposed native triangle.
 const y=surface.height(x,z)
 return Number.isFinite(y)&&(y!==0||surface.hasSurface(x,z))?y:null
}
function contourHeight(surface,x,z,extent){
 if(Math.abs(x)<=extent&&Math.abs(z)<=extent)return surfaceHeight(surface,x,z,extent)
 // Presentation-only derivative halo: preserve the existing exposed
 // neighbour check and boundary-height sample at the exact map rim. This
 // cannot publish an out-of-domain height or coverage tile.
 if(!surface.hasSurface(x,z))return null
 const y=surface.height(Math.max(-extent,Math.min(extent,x)),Math.max(-extent,Math.min(extent,z)))
 return Number.isFinite(y)?y:null
}
function voxelRelief(surface,extent){
 if(!surface)return null
 const old=voxelReliefCache.get(surface)
 if(old?.extent===extent)return old
 const side=size/2,count=side*side,coverage=new Uint8Array(count),shade=new Float32Array(count),height=new Float64Array(count)
 const units=size/(2*extent),step=2/units
 // Every interior contour neighbour is the next published map sample.
 // Reuse it instead of casting another native query per raster block.
 for(let j=0,k=0;j<size;j+=2)for(let i=0;i<size;i+=2,k++){
  const h=surfaceHeight(surface,(i+.5)/units-extent,(j+.5)/units-extent,extent)
  if(h!==null){coverage[k]=1;height[k]=h}
 }
 for(let j=0,k=0;j<size;j+=2)for(let i=0;i<size;i+=2,k++){
  if(!coverage[k])continue
  const x=(i+.5)/units-extent,z=(j+.5)/units-extent,h=height[k],next=k+side+1
  const light=contourHeight(surface,x+.3,z+.3,extent),
   contour=i+2<size&&j+2<size?(coverage[next]?height[next]:null):contourHeight(surface,x+step,z+step,extent)
  shade[k]=Math.max(-35,Math.min(35,(h-(light??h))*76))+
    (contour!==null&&Math.floor(h*2)!==Math.floor(contour*2)?14:0)
 }
 const next={extent,coverage,shade}
 voxelReliefCache.set(surface,next)
 return next
}
// The cartographic canvas is an editor overlay. All data come from the same
// committed world used for Play, including the actual channel and exclusions.
function cartography(c,field,doc,extent,layer){
 const env=field.ecology,units=size/(2*extent),at=x=>(x+extent)*units,coord=i=>(i+.5)/units-extent
 const sample=(x,z)=>field.height(x,z),voxel=!!field.voxelDatum
 const relief=voxel?voxelRelief(field.cartographicSurface,extent):null
 const step=2/units,scale=layers[layer].slice(1).map(rgb),water=riverMapSource(field)
 const raster=c.createImageData(size,size),data=raster.data
 for(let j=0,k=0;j<size;j+=2)for(let i=0;i<size;i+=2,k++){
  // Do not colour holes or an unbound native surface as inhabited ground.
  // ImageData starts transparent; pointer() clears the old map underneath.
  if(voxel&&!relief?.coverage[k])continue
  const x=coord(i),z=coord(j),h=voxel?0:sample(x,z)
  const light=voxel?relief.shade[k]:Math.max(-35,Math.min(35,(h-sample(x+.3,z+.3))*76))
  const line=!voxel&&Math.floor(h*2)!==Math.floor(sample(x+step,z+step)*2)
  let r=75,g=88,b=77
  if(env&&layer!=='intent'){
   const v=clamp(env.sample(layer,x,z)),[a,q]=scale
   r=a[0]*(1-v)+q[0]*v;g=a[1]*(1-v)+q[1]*v;b=a[2]*(1-v)+q[2]*v
  }else if(env)for(const [k,q] of colors){
   const v=env.sample(k,x,z)*(k==='river'?.4:.82)
   r+=v*(q[0]-r);g+=v*(q[1]-g);b+=v*(q[2]-b)
  }
  // The center of each existing 2×2 raster block reads the water
  // authority once. Mixed bank triangles are not filled in their entirety.
  // Unknown/nonfinite depth is not rendered as committed water.
  const depth=water?.depth((i+1)/units-extent,(j+1)/units-extent)
  const wet=Number.isFinite(depth)&&depth>0
  if(wet)[r,g,b]=water.kind==='ice'?[174,212,224]:[71,189,244]
  const d=wet?0:light+(line?14:0)
  for(const p of [i+j*size,i+j*size+1,i+(j+1)*size,i+(j+1)*size+1]){
   const k=4*p;data[k]=r+d;data[k+1]=g+d;data[k+2]=b+d;data[k+3]=255
  }
 }
 c.putImageData(raster,0,0)
 c.lineWidth=1;c.strokeStyle='#cedec52b';c.beginPath()
 for(let k=-extent;k<=extent;k+=extent/4){
  c.moveTo(at(k),0);c.lineTo(at(k),size);c.moveTo(0,at(k));c.lineTo(size,at(k))
 }
 c.stroke()
 const dot=(x,z,r,color)=>{c.beginPath();c.arc(at(x),at(z),r,0,2*Math.PI);c.fillStyle=color;c.fill()}
 if(env&&layer==='intent')env.visit(0,0,extent*1.42,o=>{
  if(o.layer===0){
   dot(o.x,o.z,Math.max(2,units*.78*o.scale),'#1a4b3eaa')
   dot(o.x-.12,o.z-.16,Math.max(1.3,units*.59*o.scale),'#92d698')
  }else if(o.kind==='boulder')dot(o.x,o.z,Math.max(1,units*.32*o.scale),'#e2d2b2')
  else if(o.layer===1)dot(o.x,o.z,Math.max(1,units*.25*o.scale),'#446a40')
 })
 for(const e of doc.entities){
  dot(e.x,e.z,12,'#272928');dot(e.x,e.z,9,'#ffb05c');dot(e.x,e.z,4,'#fff4cd')
 }
 const spawn=doc.playerSpawn??{x:0,z:field.voxelDatum?extent*.45:7}
 c.save();c.translate(at(spawn.x),at(spawn.z));c.rotate(-(spawn.yaw??0))
 c.beginPath();c.moveTo(0,-16);c.lineTo(11,13);c.lineTo(0,8);c.lineTo(-11,13);c.closePath()
 c.fillStyle='#fff';c.strokeStyle='#203132';c.lineWidth=3;c.fill();c.stroke();c.restore()
 return raster
}

export function mountEcologyPanel({doc,assets,terrain,extent,prepare,allowed,edit,frame,stats}){
 let root,panel,chart,canvas,ctx,bed,windControl,brush='forest',erase=false,mark=false,open=false,plan=true,pending=null,writing=false,visible=false,contextVersion=0
 const el=k=>document.getElementById('eco-'+k),tool=()=>document.getElementById('ws-ecology')
 const active=()=>open&&root&&!root.hasAttribute('data-play')&&!root.hasAttribute('data-document')
 const sizeM=()=>extent(doc())
 const label=text=>{el('message').textContent=text}
 function cancelPending(){
  const stroke=pending;pending=null
  if(stroke&&canvas.hasPointerCapture(stroke.id))canvas.releasePointerCapture(stroke.id)
 }
 function show(){
  const next=!!active()
  if(visible!==next){visible=next;contextVersion++}
  root.toggleAttribute('data-ecology',open)
  tool().setAttribute('aria-pressed',open)
  panel.hidden=!visible;chart.hidden=!visible||!plan
  if(chart.hidden)cancelPending()
  // The scene owns the only canvas outside map editing. Release both 2D
  // backing stores when returning to the scene, keeping the input bindings.
  if(!chart.hidden&&!ctx){
   canvas.height=canvas.width=bed.height=bed.width=size
   ctx=canvas.getContext('2d')
   chart.insertBefore(canvas,el('ramp'))
  }else if(chart.hidden&&ctx){
   ctx=null
   canvas.remove()
   canvas.width=canvas.height=bed.width=bed.height=0
  }
  el('plan').setAttribute('aria-pressed',plan);el('view').setAttribute('aria-pressed',!plan)
  el('bank').hidden=plan;el('overview').hidden=plan
  if(visible)sync()
 }
 // Scene-document and Play transitions notify this owner directly. No DOM
 // observer or frame polling, and no change to the requested brush/view.
 function contextChanged(){
  if(root&&visible!==!!active())show()
 }
 function mode(kind){
  brush=kind;mark=false;el('protect').setAttribute('aria-pressed','false')
  for(const id of Object.keys(palette))el(id).setAttribute('aria-pressed',kind===id)
  el('mark').setAttribute('aria-pressed','false')
  const river=kind==='river',r=el('radius')
  r.min=river?1:Math.max(.75,Math.ceil(sizeM()/(sizeM()<=40?16:32)*3.28)/4)
  r.max=Math.min(sizeM(),river?10:32)
  r.value=river?2.5:kind==='forest'?9:5
  el('soft').disabled=river
  el('strengthLabel').textContent=river?'Profundidade':'Intensidade'
  ranges()
  label(river?'Arraste da nascente à foz. A saída procura a borda ou outro curso.':kind==='reserve'?'Mantenha a área livre de regeneração.':'Pinte no mapa. Cada traço pode ser desfeito.')
 }
 function ranges(){
  for(const id of ['radius','strength','soft'])el(id+'Value').textContent=el(id).value.replace('.',',')+(id==='radius'?' m':'%')
 }
 function sync(){
  if(!active()||!terrain()||!doc())return
  const env=terrain().ecology,d=doc().ecology,layer=el('layer').value
  windControl?.sync()
  el('weather-now').value=doc().environment?.weather??'clear'
  el('protect').disabled=!env||!!doc().voxelTerrain
  el('mark').disabled=el('river').disabled=!!doc().voxelTerrain
  el('genesis').disabled=!!doc().voxelTerrain
  el('genesis').textContent=d?.genesis?'Gênese · '+d.genesis.age.toLocaleString('pt-BR')+' anos':'Gênese de mundos vivos'
  el('raise').disabled=el('lower').disabled=!!(doc().voxelTerrain||doc().water||doc().terrainProfile?.valley)
  if(el(brush).disabled||doc().voxelTerrain&&mark)mode('forest')
  el('biome').value=d?.biome??'temperate';el('density').value=d?.density??1
  el('seed').textContent='Semente '+(d?.seed??doc().voxelTerrain?.recipe.seed??doc().terrainProfile?.seed??doc().seed)
  el('clear').disabled=!d;el('reset').disabled=!d?.history.length
  el('radius').min=brush==='river'?1:Math.max(.75,Math.ceil(sizeM()/(sizeM()<=40?16:32)*3.28)/4)
  el('radius').max=Math.min(sizeM(),brush==='river'?10:32);ranges()
  const f=env?.map.fields,pct=k=>env?Math.round(100*f[k].reduce((a,b)=>a+b,0)/f[k].length)+'%':'—'
  const trees=env?.points.filter(o=>o.layer===0).length??0
  const water=riverMapSource(terrain()),courses=env?.river?.courses.length??(water?1:0)
  el('summary').textContent=trees+(trees===1?' árvore':' árvores')+'  ·  '+courses+(courses===1?' rio':' rios')+'  ·  Dia '+(env?.day??0)
  el('summary').dataset.points=env?.points.length??0
  const mapWater=el('water-map');mapWater.hidden=!terrain().riverWater
  mapWater.textContent=water?.label??'Rio: contorno indisponível'

  el('balance').textContent='Umidade '+pct('moisture')+'   ·   Musgo '+pct('moss')+'   ·   Verde '+pct('cover')
  el('distance').textContent=2*sizeM()+' × '+2*sizeM()+' m'+(terrain().voxelDatum?(terrain().cartographicSurface?' · vazio: sem superfície':' · superfície indisponível'):'')
  el('title').textContent=layers[layer][0]
  el('ramp').hidden=layer==='intent'
  if(layer!=='intent')el('gradient').style.background='linear-gradient(90deg,'+layers[layer].slice(1).join(',')+')'
  if(plan){cartography(bed.getContext('2d'),terrain(),doc(),sizeM(),layer);pointer()}
 }
 function pointer(point){
  if(!ctx)return
  if(terrain().voxelDatum)ctx.clearRect(0,0,size,size)
  ctx.drawImage(bed,0,0)
  const px=x=>(x/sizeM()+1)*size*.5
  const r=mark?14:Number(el('radius').value)*size/(2*sizeM())
  if(pending&&pending.points.length){
   ctx.save();ctx.beginPath();ctx.lineWidth=r*2;ctx.lineCap=ctx.lineJoin='round'
   for(const [x,z] of pending.points)ctx.lineTo(px(x),px(z))
   ctx.strokeStyle=erase?'#ffbb88':palette[brush][1];ctx.globalAlpha=.62;ctx.stroke();ctx.restore()
  }
  if(!point)return
  const [x,z]=point
  ctx.beginPath();ctx.arc(px(x),px(z),r,0,Math.PI*2);ctx.lineWidth=2
  ctx.strokeStyle=erase?'#ffb07e':'#fff';ctx.stroke()
  const field=terrain(),env=field.ecology,layer=el('layer').value
  const height=field.voxelDatum?surfaceHeight(field.cartographicSurface,x,z,sizeM()):field.height(x,z)
  const readout=height===null?(field.cartographicSurface?'Sem superfície':'Superfície indisponível'):height.toFixed(1)+' m'
  el('xy').textContent='X '+x.toFixed(1)+'    Z '+z.toFixed(1)+'   ·   '+readout+
   (height!==null&&env&&layer!=='intent'?'   ·   '+Math.round(100*env.sample(layer,x,z))+'%':'')
 }
 function ensureTerritory(d){
  if(!d.ecology){
   d.ecology=territory((d.voxelTerrain?.recipe.seed??d.terrainProfile?.seed??d.seed)>>>0)
   if(!d.voxelTerrain){
     const values=environmentValues(d)
     d.environment={...values,mode:'outdoor',...(['forest','rocky'].includes(values.surface)
       ?{}:{surface:'procedural',ground:0xf4f1e6})}
   }
  }
  return d.ecology
 }
 async function commit(fn,message){
  if(writing||!allowed()||!active())return label('Pause a simulação e conclua a operação atual para pintar.')
  const saved=terrain(),version=contextVersion
  writing=true;panel.setAttribute('aria-busy','true')
  try{
   await prepare()
   if(!allowed()||saved!==terrain()||!active()||version!==contextVersion)throw Error('O mundo mudou. Repita a operação.')
   edit(d=>fn(ensureTerritory(d),d))
   label(message);sync()
   return true
  }catch(e){label(e.message);pointer()}
  finally{writing=false;panel.removeAttribute('aria-busy')}
 }
 function connect(ws,ui){
  root=ws;panel=document.createElement('aside');chart=document.createElement('section')
  panel.id='eco-panel';chart.id='eco-chart'
  panel.innerHTML=`
   <header><strong>Ambiente</strong><button id="eco-close" aria-label="Fechar ambiente">Fechar ×</button></header>
   <div class="eco-line"><button id="eco-plan">Mapa</button><button id="eco-view">Paisagem 3D</button></div>
   <div class="eco-line"><button id="eco-bank">Margem</button><button id="eco-overview">Vista alta</button></div>
   <button id="eco-genesis">Gênese de mundos vivos</button>
   <p id="eco-summary"></p><small id="eco-balance"></small>
   <h4>Território</h4><div id="eco-palette">${Object.entries(palette).map(([k,[name,color]])=>'<button id="eco-'+k+'"><i style="background:'+color+'"></i>'+name+'</button>').join('')}</div>
   <div class="eco-line"><button id="eco-erase">Apagador</button><button id="eco-mark">Árvore narrativa</button></div>
   ${[['radius','Raio',9,.25],['strength','Intensidade',100,1],['soft','Borda suave',45,1]].map(([k,name,v,step])=>'<label><span id="eco-'+k+'Label">'+name+'</span><output id="eco-'+k+'Value"></output><input type="range" id="eco-'+k+'" min="'+(k==='soft'?0:1)+'" max="100" step="'+step+'" value="'+v+'"></label>').join('')}
   <output role="status" id="eco-message"></output>
   <h4>Observação</h4><select aria-label="Camada visível" id="eco-layer">${options(layers)}</select>
   <button id="eco-protect" aria-pressed="false">Proteger árvore existente</button>
   <h4>Tempo e clima</h4>
   <label>Agora<select id="eco-weather-now" aria-label="Clima da região">${options({auto:['Natural'],clear:['Aberto'],rain:['Chuva'],storm:['Tempestade'],fog:['Névoa']})}</select></label>
   <label>Vento para<select id="eco-wind" aria-label="Direção predominante do vento"><option value="">Natural</option>${['Norte','Nordeste','Leste','Sudeste','Sul','Sudoeste','Oeste','Noroeste'].map((v,i)=>'<option value="'+i*45+'">'+v+'</option>').join('')}</select></label><div class="eco-line"><select id="eco-weather" aria-label="Cenário climático">${options({rain:['Chuva'],dry:['Seca'],spring:['Primavera'],summer:['Verão'],autumn:['Outono'],winter:['Inverno']})}</select>
   <select id="eco-days" aria-label="Intervalo"><option value="1">1 dia</option><option selected value="15">15 dias</option><option value="45">45 dias</option><option value="90">90 dias</option></select></div>
   <div class="eco-line"><button id="eco-advance">Avançar</button><button id="eco-reset">Dia inicial</button></div>
   <details><summary>Bioma e distribuição</summary><select id="eco-biome" aria-label="Bioma">${options({temperate:['Temperado'],humid:['Úmido'],arid:['Árido']})}</select>
   <label>Densidade<input type="range" id="eco-density" min=".1" max="1.75" step=".05"></label><small id="eco-seed"></small>
   <button id="eco-clear">Retirar camada de ambiente</button></details>
   <details id="eco-cost"><summary>Orçamento da cena</summary><small id="eco-perf"></small></details>`
  chart.innerHTML='<header><b id="eco-title"></b><span id="eco-distance"></span><span>↑ N</span></header><div id="eco-ramp">0% <i id="eco-gradient"></i> 100%</div><footer><span id="eco-xy">Arraste para pintar</span><span id="eco-water-map" hidden></span><span>▲ Início　<span style="color:#ffb05c">●</span> Protegido</span></footer>'
  root.querySelector('.ws-main').append(panel);root.querySelector('#ws-view').append(chart)
  canvas=document.createElement('canvas');bed=document.createElement('canvas')
  canvas.width=canvas.height=bed.width=bed.height=0
  canvas.id='eco-map';canvas.setAttribute('aria-label','Pintar território em metros')
  const toggle=()=>{open=!open;cancelPending();if(open){ui.open('');plan=true}show()}
  tool().onclick=el('close').onclick=toggle
  el('genesis').onclick=()=>{
   if(writing||!allowed())return label('Pause a simulação para rever a gênese.')
   const original=terrain(),version=contextVersion,draft=structuredClone(doc())
   ensureTerritory(draft)
   plan=true;show()
   openGenesis({doc:draft,assets:assets?.(),apply:async recipe=>{
    if(version!==contextVersion||original!==terrain())throw Error('O mundo mudou. Reabra a gênese.')
    const success=await commit(d=>{if(recipe)d.genesis=recipe;else delete d.genesis},
     recipe?'Presente aplicado ao território. Confira a paisagem 3D.':'Gênese retirada. Pintura e objetos preservados.')
    if(!success)throw Error(el('message').textContent)
   }})
  }
  el('plan').onclick=()=>{plan=true;show()}
  el('view').onclick=()=>{plan=false;show();frame('overview')}
  el('bank').onclick=()=>frame('bank');el('overview').onclick=()=>frame('overview')
  for(const k in palette)el(k).onclick=()=>{mode(k);plan=true;show()}
  el('erase').onclick=()=>{
   mark=false;erase=!erase
   el('mark').setAttribute('aria-pressed',false);el('erase').setAttribute('aria-pressed',erase)
   label(erase?(brush==='river'?'Toque no corredor para retirar o curso inteiro.':'Apague apenas a camada escolhida.'):'Arraste para pintar.')
   plan=true;show()
  }
  el('wind').onchange=()=>windControl.choose(el('wind').value)
  windControl=mountEcologyWindControl(chart.querySelector('header'),el('wind'),{
   read:()=>doc()?.environment?.windBearing,
   canEdit:()=>active()&&allowed()&&!writing&&!pending,
   canChoose:()=>plan&&!chart.hidden,
   change:bearing=>commit((d,w)=>{if(bearing===undefined)delete w.environment.windBearing;else w.environment.windBearing=bearing},'Corrente predominante alterada. Rajadas continuam locais.')
  })
  el('weather-now').onchange=()=>{
   const value=el('weather-now').value
   commit((d,w)=>{w.environment.weather=value},'Clima da região atualizado.')
  }
  el('protect').onclick=()=>{
    mark=mark==='existing'?false:'existing';erase=false
    el('protect').setAttribute('aria-pressed',!!mark)
    el('mark').setAttribute('aria-pressed',false);el('erase').setAttribute('aria-pressed',false)
    el('layer').value='intent';plan=true;show()
    label(mark?'Clique na copa verde que deve permanecer na cena.':'Arraste para pintar.')
  }
  el('mark').onclick=()=>{
   if(mark==='existing')mark=false
   el('protect').setAttribute('aria-pressed',false)
   mark=!mark;erase=false;el('erase').setAttribute('aria-pressed',false);el('mark').setAttribute('aria-pressed',mark)
   label(mark?'Clique no mapa para inserir um carvalho protegido, editável na cena.':'Arraste para pintar.');plan=true;show()
  }
  for(const k of ['radius','strength','soft'])el(k).oninput=ranges
  el('layer').onchange=()=>{plan=true;show()}
  for(const k of ['biome','density'])el(k).onchange=()=>commit(d=>{d[k]=k==='density'?Number(el(k).value):el(k).value},'Região recalculada a partir da origem.')
  el('advance').onclick=()=>{
   const regime=el('weather').value,days=Number(el('days').value)
   commit((d,w)=>{d.history.push({days,regime});w.environment.weather=regime==='rain'?'rain':'clear'},'História aplicada à região. Desfaça para comparar.')
  }
  el('reset').onclick=()=>commit((d,w)=>{d.history=[];w.environment.weather='clear'},'Equilíbrio inicial restaurado.')
  el('clear').onclick=()=>commit((d,w)=>{delete w.ecology},'Camada retirada. Os objetos manuais continuam na cena.')
  const updateStats=()=>{
   if(!el('cost').open)return
   const v=stats()
   el('perf').textContent=plan?'Abra Paisagem 3D para medir o desenho.':v.resident+' instâncias · '+v.draws+' chamadas · '+v.triangles+' triângulos · '+v.textures+' texturas'
  }
  el('cost').ontoggle=updateStats
  const pos=e=>{
   const b=canvas.getBoundingClientRect()
   return [[e.clientX,b.left,b.width],[e.clientY,b.top,b.height]].map(([x,a,w])=>Math.round((clamp((x-a)/w)*2-1)*sizeM()*100)/100)
  }
  canvas.onpointerdown=e=>{
   if(writing||pending||e.button!==0||!allowed()||!active()||!plan||!ctx)return
   e.preventDefault();canvas.setPointerCapture(e.pointerId)
   pending={id:e.pointerId,points:[pos(e)]};pointer(pos(e))
  }
  canvas.onpointermove=e=>{
   if(!active()||!plan||!ctx)return
   const p=pos(e)
   if(pending?.id===e.pointerId&&!mark){
    const [a,b]=pending.points.at(-1)
    if(Math.hypot(p[0]-a,p[1]-b)>.48&&pending.points.length<255)pending.points.push(p)
   }
   pointer(p)
  }
  canvas.onpointerleave=()=>{if(!pending)pointer()}
  canvas.onpointercancel=()=>{pending=null;pointer()}
  canvas.onlostpointercapture=()=>{if(pending){pending=null;pointer()}}
  canvas.onpointerup=e=>{
   if(pending?.id!==e.pointerId)return
   if(!active()||!plan||!ctx){cancelPending();return}
   const points=pending.points,[x,z]=pos(e);pending=null
   if(mark==='existing'){
    let tree,best=Math.max(.55,9*sizeM()*2/canvas.getBoundingClientRect().width)
    terrain().ecology?.visit(x,z,best,o=>{
     const dist=Math.hypot(o.x-x,o.z-z)
     if(o.layer===0&&dist<=best){tree={...o};best=dist}
    })
    if(!tree)return label('Nenhuma árvore aqui. Clique em uma copa verde.')
    mark=false;el('protect').setAttribute('aria-pressed',false)
    return commit((_,w)=>{
      const id=Math.max(0,...w.entities.map(o=>o.id))+1
      w.entities.push({kind:'vegetation',asset:livingAsset(tree.kind),id,x:tree.x,z:tree.z,y:0,scale:tree.scale,yaw:tree.yaw*180/Math.PI,solid:true,trunk:.23})
    },'Árvore protegida no lugar. A regeneração respeita sua posição.')
   }
   if(mark){
    mark=false;el('mark').setAttribute('aria-pressed',false)
    return commit((_,w)=>{
     const id=Math.max(0,...w.entities.map(o=>o.id))+1
     w.entities.push({kind:'vegetation',asset:'forest_oak_spreading',id,x,z,y:0,scale:1.12,yaw:0,solid:true,trunk:.23})
    },'Carvalho protegido. Selecione-o na cena para editar.')
   }
   if(x!==points.at(-1)[0]||z!==points.at(-1)[1])points.push([x,z])
   const stroke={points,kind:brush,radius:+el('radius').value,softness:el('soft').value/100,strength:el('strength').value/100,erase}
   commit(d=>paintTerritory(d,stroke),brush==='river'&&!erase?'Leito conectado. Confira a margem na vista 3D.':'Território atualizado. Objetos manuais preservados.')
  }
  mode('forest');show()
 }
 return {connect,sync,contextChanged,metrics(){if(active()&&el('cost').open)el('cost').ontoggle()},get coversWorld(){return active()&&plan}}
}
