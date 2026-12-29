// Modular authoring panel only. The eventual Lab host supplies the real
// legacy descriptor, history transaction, edit permission and lifecycle.
import {validateTerrainProfile,terrainProfileBounds,terrainProfileField} from './terrain-profile.js'
const clone=value=>structuredClone(value)
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])])):value
const flat={version:1,size:[64,64],margin:0,resolution:128,seed:42,biome:'neutral',weather:'clear',hour:10,relief:[]}
const hills={...flat,seed:99172,biome:'neutral-hills',relief:[{amplitude:3.2,frequency:.075},{amplitude:1.1,frequency:.2,x:3,z:-1}],paths:[{from:[-14,16],to:[9,-12],width:2.5}]}
const valley={version:1,size:[96,96],margin:8,resolution:224,seed:7812,biome:'neutral-valley',weather:'rain',hour:12,
 valley:{variant:2,amplitude:6,radius:2.7,grade:.06,ridges:'waves',crossingOffset:11,pathEnd:38,start:38,end:-38,frozen:false},water:{components:[[.8,.3,1.4,.03]],sharpness:.1,current:[.23,-.06]}}
const presets={flat,hills,valley}
export function terrainProfilePreset(id){
 if(!Object.hasOwn(presets,id))throw RangeError('Exemplo de terreno desconhecido.')
 return validateTerrainProfile(presets[id])
}
export function sampleTerrainProfile(profile,x,z){
 const bounds=terrainProfileBounds(profile)
 if(![x,z].every(Number.isFinite)||Math.abs(x)>bounds.extent||Math.abs(z)>bounds.extent)throw RangeError('Ponto fora do domínio físico do terreno.')
 const field=terrainProfileField(profile),bed=field.bed?.(x,z)??field.height(x,z),walk=field.height(x,z)
 return Object.freeze({...bounds,x,z,bed,walk,delta:walk-bed,waterDepth:field.depth?.(x,z)??0,
  crossing:field.crossing??null,bridge:field.bridge?.(x,z)??false,insidePlayable:Math.abs(x)<=bounds.playable&&Math.abs(z)<=bounds.playable,
  paths:field.paths?.length??0})
}

// No history commit while opening, typing, importing a recipe or diagnosing.
// One explicit validated Apply, one transaction. The legacy mapping is a
// host port so it cannot drift into a second implementation of world.js.
export function createTerrainProfileAuthor({document:readDocument,edit,legacyProfile,canEdit=()=>true}){
 if(![readDocument,edit,legacyProfile,canEdit].every(f=>typeof f==='function'))throw TypeError('Invalid terrain authoring ports')
 const read=()=>{
  const doc=readDocument(),authored=doc.terrainProfile!==undefined
  const profile=validateTerrainProfile(authored?doc.terrainProfile:legacyProfile(doc))
  if(!profile)throw RangeError('Perfil legado indisponível.')
  return {authored,profile}
 }
 function apply(draft){
  if(!canEdit())throw Error('Finalize a operação atual antes de alterar o terreno.')
  const next=validateTerrainProfile(draft)
  if(!next)throw RangeError('Perfil de terreno obrigatório. Use Restaurar legado para remover.')
  const previous=read()
  if(previous.authored&&JSON.stringify(canonical(previous.profile))===JSON.stringify(canonical(next)))return false
  edit(doc=>{doc.terrainProfile=clone(next);if(!next.valley)delete doc.riverCrossing})
  return true
 }
 function reset(){
  if(!canEdit())throw Error('Finalize a operação atual antes de alterar o terreno.')
  if(readDocument().terrainProfile===undefined)return false
  edit(doc=>{delete doc.terrainProfile;delete doc.riverCrossing});return true
 }
 return {read,apply,reset,sample:sampleTerrainProfile}
}
const baseSpecs=[['size','Lado jogável (m)','number',16,256,1],['margin','Margem por lado (m)','number',0,32,1],['resolution','Subdivisões','number',16,512,1],['seed','Semente','number',0,0xffffffff,1],['biome','Perfil de bioma','text'],['weather','Clima','select',[['auto','Automático'],['clear','Claro'],['rain','Chuva'],['fog','Neblina'],['storm','Tempestade']]],['hour','Hora inicial','number',0,23.99,'any']]
const valleySpecs=[['variant','Variante da formação','number',0,255,1],['amplitude','Amplitude (m)','number',0,32,'any'],['radius','Raio do rio (m)','number',.5,12,'any'],['grade','Inclinação da subida','number',0,.3,'any'],['ridges','Forma das cristas','select',[['none','Nenhuma'],['rings','Anéis'],['waves','Ondas'],['radial','Radial']]],['ridgeRoundness','Arredondamento das cristas','number',0,.25,.01],['rockRelief','Relevo mineral (m)','number',0,.25,.01],['earthRelief','Depressão de terra (m)','number',0,.25,.01],['reliefPatchSize','Escala dos depósitos (m)','number',3,20,.5],['crossingOffset','Centro nominal da travessia Z','number',-128,128,'any'],['pathEnd','Fim da faixa de caminho (m)','number',1,128,'any'],['start','Início do vale Z','number',-128,128,'any'],['end','Fim do vale Z','number',-128,128,'any'],['frozen','Vale congelado','checkbox']]
const rowSpecs={
 relief:[['amplitude','Amplitude (m)','number',-64,64,'any'],['frequency','Frequência','number',.0001,4,'any'],['x','Offset X','number',-10000,10000,'any'],['z','Offset Z','number',-10000,10000,'any']],
 wave:[['kx','Kx','number',-8,8,'any'],['kz','Kz','number',-8,8,'any'],['omega','Frequência angular','number',0,20,'any'],['amplitude','Amplitude (m)','number',0,.5,'any']],
 path:[['fromX','Origem X','number',-128,128,'any'],['fromZ','Origem Z','number',-128,128,'any'],['toX','Destino X','number',-128,128,'any'],['toZ','Destino Z','number',-128,128,'any'],['width','Largura (m)','number',.25,32,'any']]
}
const valleyDefaults={variant:0,amplitude:5,radius:2.7,grade:0,ridges:'none',ridgeRoundness:0,rockRelief:0,earthRelief:0,reliefPatchSize:6,crossingOffset:17,pathEnd:43,start:42,end:-43,frozen:false}

export function mountTerrainProfilePanel(container,{document:readDocument,edit,legacyProfile,canEdit=()=>true,canDiagnose=canEdit,onReport=()=>{}}){
 if(!container?.ownerDocument||typeof canDiagnose!=='function'||typeof onReport!=='function')throw TypeError('Invalid terrain panel ports')
 const author=createTerrainProfileAuthor({document:readDocument,edit,legacyProfile,canEdit})
 const dom=container.ownerDocument,node=(tag,text)=>{const n=dom.createElement(tag);if(text!==undefined)n.textContent=text;return n}
 const panel=node('details');panel.id='lab-terrain-profile';panel.append(node('summary','Perfil de terreno e vale'))
 const note=node('small','Rascunho autorado. Aplicar grava uma revisão. Perfil residente: até 112 m jogáveis; o campo nativo usa a extensão física completa. Clima e hora do perfil são metadados; aparência em Ambiente e iluminação. A amostra não garante ponte ou água renderizada/colisores.')
 const state=node('output');state.id='lab-terrain-profile-state';state.setAttribute('aria-live','polite')
 const error=node('output');error.id='lab-terrain-profile-error';error.setAttribute('aria-live','polite');panel.append(note,state)
 const fs=title=>{const el=node('fieldset');el.append(node('legend',title));return el}
 function field(group,spec,id){
  const [key,label,type,min,max,step]=spec,input=node(type==='select'?'select':'input'),line=node('label',label)
  if(id)input.id='lab-terrain-profile-'+id
  if(type==='select')for(const [value,text] of min){const o=node('option',text);o.value=value;input.append(o)}
  else{input.type=type;if(type==='number'){input.min=String(min);input.max=String(max);input.step=String(step)}else if(type==='text'){input.maxLength=64;input.autocomplete='off'}}
  if(type==='checkbox'){line.className='studio-inline';line.prepend(input)}else line.append(input)
  group.append(line);return input
 }
 const get=(input,type)=>type==='number'?input.valueAsNumber:type==='checkbox'?input.checked:input.value
 const set=(input,type,value)=>{if(type==='checkbox')input.checked=!!value;else input.value=String(value)}
 function button(group,id,text,click){const n=node('button',text);n.type='button';n.id='lab-terrain-profile-'+id;n.onclick=click;group.append(n);return n}
 const presetGroup=fs('Exemplos de configuração'),preset=field(presetGroup,['preset','Exemplo','select',[['flat','Plano neutro'],['hills','Colinas e caminho'],['valley','Vale e rio neutros']]],'preset')
 panel.append(presetGroup)
 const base=fs('Domínio, amostragem e sementes'),baseFields=new Map(baseSpecs.map(s=>[s[0],field(base,s,s[0])]))
 const kind=field(base,['kind','Forma do terreno','select',[['layered','Plano / camadas de colinas'],['valley','Vale fluvial']]],'kind');panel.append(base)
 const layerGroup=fs('Camadas de ruído'),valleyGroup=fs('Vale e água'),routeGroup=fs('Caminhos autorados')
 const valleyFields=new Map(valleySpecs.map(s=>[s[0],field(valleyGroup,s,s[0])]))
 const sharpness=field(valleyGroup,['sharpness','Crista das ondas','number',0,.45,'any'],'sharpness')
 const currentX=field(valleyGroup,['currentX','Corrente X (m/s)','number',-2,2,'any'],'current-x')
 const currentZ=field(valleyGroup,['currentZ','Corrente Z (m/s)','number',-2,2,'any'],'current-z')
 panel.append(layerGroup,valleyGroup,routeGroup)
 function rows(group,type,max,defaultRow){
  const list=[],body=node('div');group.append(body)
  const add=button(group,type+'-add',({relief:'Adicionar camada',wave:'Adicionar onda',path:'Adicionar caminho'})[type],()=>{append(defaultRow);invalidateSample()})
  function sync(){add.disabled=list.length>=max||!canEdit()}
  function append(data){
   if(list.length>=max)return
   const row=node('div');row.className='studio-row';row.dataset.terrainRow=type;const fields=new Map(rowSpecs[type].map(s=>[s[0],field(row,s)]))
   for(const [key,input] of fields)input.dataset.field=key
   for(const [key,,kind] of rowSpecs[type])set(fields.get(key),kind,data[key]??0)
   const entry={row,fields},remove=node('button','Remover');remove.type='button'
   remove.onclick=()=>{const i=list.indexOf(entry);if(i>=0){list.splice(i,1);row.remove();sync();invalidateSample()}}
   row.append(remove);body.append(row);list.push(entry);sync()
  }
  return {replace(values){body.replaceChildren();list.length=0;values.forEach(append);sync()},
   read(){return list.map(e=>Object.fromEntries(rowSpecs[type].map(([key,,kind])=>[key,get(e.fields.get(key),kind)])))},sync}
 }
 const reliefRows=rows(layerGroup,'relief',8,{amplitude:1,frequency:.1,x:0,z:0})
 const waveRows=rows(valleyGroup,'wave',4,{kx:.8,kz:.3,omega:1.4,amplitude:.03})
 const pathRows=rows(routeGroup,'path',64,{fromX:-4,fromZ:4,toX:4,toZ:-4,width:2})
 const routeNote=node('small','Caminhos são descritores de percurso, sem escavação ou pista renderizada automática.');routeGroup.append(routeNote)
 const draftGroup=fs('Receita JSON (opcional)'),json=node('textarea');json.rows=8;json.id='lab-terrain-profile-json';json.setAttribute('aria-label','Receita de terreno v1');draftGroup.append(json)
 panel.append(draftGroup)
 const commands=node('div');commands.className='studio-actions';panel.append(commands)
 const diagGroup=fs('Diagnóstico do campo nativo'),sampleX=field(diagGroup,['x','Amostra X (m)','number',-160,160,'any'],'sample-x'),sampleZ=field(diagGroup,['z','Amostra Z (m)','number',-160,160,'any'],'sample-z')
 sampleX.value=sampleZ.value='0'
 const output=node('output');output.id='lab-terrain-profile-sample';output.setAttribute('aria-live','polite')
 panel.append(diagGroup,error);let disposed=false,loaded
 function invalidateSample(){output.value='Amostre o rascunho para conferir leito e apoio.';for(const key of ['bed','walk','bridge','width'])delete output.dataset[key]}
 panel.addEventListener('input',invalidateSample)
 function layout(){layerGroup.hidden=kind.value==='valley';valleyGroup.hidden=kind.value!=='valley'}
 kind.onchange=()=>{layout();invalidateSample()}
 function load(profile){
  const p=validateTerrainProfile(profile);if(!p)throw Error('Receita de terreno vazia.');loaded=p
  for(const [key,,type] of baseSpecs)set(baseFields.get(key),type,key==='size'?p.size[0]:p[key])
  kind.value=p.valley?'valley':'layered'
  const v={...valleyDefaults,...p.valley},w=p.water??valley.water
  for(const [key,,type] of valleySpecs)set(valleyFields.get(key),type,v[key])
  sharpness.value=String(w.sharpness);currentX.value=String(w.current[0]);currentZ.value=String(w.current[1])
  reliefRows.replace((p.relief??[]).map(r=>({...r,x:r.x??0,z:r.z??0})))
  waveRows.replace(w.components.map(([kx,kz,omega,amplitude])=>({kx,kz,omega,amplitude})))
  pathRows.replace((p.paths??[]).map(p=>({fromX:p.from[0],fromZ:p.from[1],toX:p.to[0],toZ:p.to[1],width:p.width})))
  json.value=JSON.stringify(p,null,2);layout();invalidateSample()
 }
 function draft(){
  const p={version:1,...Object.fromEntries(baseSpecs.map(([key,,type])=>[key,get(baseFields.get(key),type)]))};p.size=[p.size,p.size]
  const paths=pathRows.read().map(r=>({from:[r.fromX,r.fromZ],to:[r.toX,r.toZ],width:r.width}));if(paths.length||loaded?.paths!==undefined)p.paths=paths
  if(kind.value==='valley'){
   p.valley=Object.fromEntries(valleySpecs.map(([key,,type])=>[key,get(valleyFields.get(key),type)]))
   if(loaded?.valley)for(const key of Object.keys(valleyDefaults))if(loaded.valley[key]===undefined&&p.valley[key]===valleyDefaults[key])delete p.valley[key]
   p.water={components:waveRows.read().map(r=>[r.kx,r.kz,r.omega,r.amplitude]),sharpness:sharpness.valueAsNumber,current:[currentX.valueAsNumber,currentZ.valueAsNumber]}
  }else {
   const layers=reliefRows.read().map((r,i)=>{for(const key of ['x','z'])if(loaded?.relief?.[i]?.[key]===undefined&&r[key]===0)delete r[key];return r})
   if(layers.length||loaded?.relief!==undefined)p.relief=layers
  }
  return validateTerrainProfile(p)
 }
 function attempt(action){if(disposed)return;try{action();error.value=''}catch(e){error.value=e.message;onReport({state:'error',message:e.message})}}
 const choosePreset=button(presetGroup,'load-preset','Carregar exemplo no rascunho',()=>attempt(()=>load(terrainProfilePreset(preset.value))))
 const importJson=button(draftGroup,'read-json','Carregar JSON no rascunho',()=>attempt(()=>load(JSON.parse(json.value))))
 const exportJson=button(draftGroup,'write-json','Mostrar JSON validado',()=>attempt(()=>{json.value=JSON.stringify(draft(),null,2)}))
 const apply=button(commands,'apply','Aplicar perfil',()=>attempt(()=>{author.apply(draft());sync();onReport({state:'applied'})}))
 const reset=button(commands,'reset','Restaurar legado',()=>attempt(()=>{author.reset();sync();onReport({state:'legacy'})}))
 const sample=button(diagGroup,'diagnose','Amostrar rascunho',()=>attempt(()=>{
  if(!canDiagnose())throw Error('Pause a simulação para diagnosticar o terreno.')
  const d=author.sample(draft(),sampleX.valueAsNumber,sampleZ.valueAsNumber)
  output.value=`Jogável ${2*d.playable} m · físico ${d.width} m · ${d.resolution} células · passo ${d.step.toFixed(3)} m · ${d.vertices} vértices. ${d.insidePlayable?'Dentro do jogo':'Margem física'}. Leito ${d.bed.toFixed(3)} m · apoio ${d.walk.toFixed(3)} m · profundidade ${d.waterDepth.toFixed(3)} m${d.bridge?' · travessia matemática do perfil; consulte estado da travessia ativa':''}.`
  output.dataset.bed=String(d.bed);output.dataset.walk=String(d.walk);output.dataset.bridge=String(d.bridge);output.dataset.width=String(d.width);onReport({state:'sample',sample:d})
 }));diagGroup.append(output)
 function sync(){
  if(disposed)return
  const {authored,profile}=author.read();load(profile);const enabled=canEdit()
  state.value=authored?'Perfil autorado.':'Perfil legado (sem gravar configuração).'
  for(const group of [base,layerGroup,valleyGroup,routeGroup,presetGroup,draftGroup])group.disabled=!enabled
  choosePreset.disabled=importJson.disabled=exportJson.disabled=apply.disabled=!enabled;reset.disabled=!enabled||!authored;sample.disabled=!canDiagnose()
 }
 container.append(panel);sync()
 return {element:panel,sync,dispose(){if(disposed)return;disposed=true;panel.remove()}}
}
