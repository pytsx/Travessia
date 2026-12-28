import {materialCatalogue} from '@travessia/engine/material-catalogue'
import {prototypePhysicalMaterials} from '@travessia/engine/physical-materials'
import {createVoxelTerrainAuthor,voxelPreset,voxelDocumentBounds} from './voxel-terrain.js'
// Same Studio terrain slot and immutable history port; no editor or renderer.
export function mountVoxelTerrainPanel(container,{document:read,edit,canEdit,diagnostics=()=>null,editVolume}){
 if(!container?.ownerDocument)throw TypeError('Invalid volumetric terrain panel')
 const dom=container.ownerDocument,make=(tag,text)=>{const a=dom.createElement(tag);if(text)a.textContent=text;return a}
 const author=createVoxelTerrainAuthor({document:read,edit,canEdit})
 const panel=make('details');panel.id='lab-voxel-terrain';panel.append(make('summary','Terreno volumétrico · prévia de autoria'))
 const note=make('small','Cena vazia, Ambiente exterior / superfície simples. Prévia nativa. Edite volume explicitamente no editor; jogar/explorar em primeira pessoa requer ponto de apoio nativo. Salvar JSON mantém receita e snapshot; projéteis e ações de jogo ainda indisponíveis.')
 const controls=make('div'),output=make('output'),error=make('output'),resetSnapshot=make('input')
 resetSnapshot.type='checkbox';output.id='lab-voxel-terrain-state';error.id='lab-voxel-terrain-error';output.setAttribute('aria-live','polite');error.setAttribute('aria-live','polite')
 panel.append(note,controls)
 const fields={},field=(host,key,label,min,max,step=1)=>{
  const input=make('input'),line=make('label',label+' ');input.type='number';input.min=String(min);input.max=String(max);input.step=String(step);input.dataset.field=key
  line.append(input);host.append(line);return input
 }
 for(const [id,label,min,max,step] of [['seed','Semente',0,4294967295,1],['chunkX','Chunks X',1,3,1],['chunkY','Chunks Y',1,3,1],['chunkZ','Chunks Z',1,3,1],['cellSize','Célula (m)',.5,2,.05],['ground','Solo (células)',2,22,.1],['relief','Relevo (células)',0,2,.1]])fields[id]=field(controls,id,label,min,max,step)
 const cave=make('input');cave.type='checkbox';const caveLabel=make('label','Caverna tubular ');caveLabel.append(cave);controls.append(caveLabel)
 for(const [id,label] of [['caveY','Centro Y (células)'],['caveZ','Centro Z (células)'],['caveRadius','Raio (células)']])fields[id]=field(controls,id,label,1,24,.1)
 const mechanics=make('input');mechanics.type='checkbox';const mechanicsLabel=make('label','Propriedades mecânicas (separadas da aparência) ');mechanicsLabel.append(mechanics);controls.append(mechanicsLabel)
 fields.count=field(controls,'count','Quantidade de materiais',2,4,1)
 const names=Object.keys(materialCatalogue).filter(id=>materialCatalogue[id].recipe.opacity===1)
 const matRows=[],profileKeys=[['densityKgM3','Densidade kg/m³',1,30000,1],['friction','Atrito',0,4,.01],['restitution','Restituição',0,1,.01],['excavationJPerM3','Escavação J/m³',1,1e9,1],['placementJPerM3','Preenchimento J/m³',1,1e9,1]]
 function select(host,options){const s=make('select');for(const id of options){const opt=make('option',materialCatalogue[id]?.label??id);opt.value=id;s.append(opt)}host.append(s);return s}
 function assignProfile(row,p){for(const [key] of profileKeys)row.profile[key].value=p?.[key]??''}
 for(let i=0;i<4;i++){
  const row=make('fieldset');row.append(make('legend','Material '+(i+1)));const key=select(row,names),profile={}
  for(const [id,label,min,max,step] of profileKeys)profile[id]=field(row,id,label,min,max,step)
  const defaults=make('button','Carregar parâmetros de protótipo');defaults.type='button';defaults.onclick=()=>assignProfile({profile},prototypePhysicalMaterials[key.value]);row.append(defaults)
  key.onchange=()=>{assignProfile({profile},null);defaults.disabled=!prototypePhysicalMaterials[key.value]}
  matRows.push({row,key,profile,defaults});controls.append(row)
 }
 fields.zoneCount=field(controls,'zoneCount','Zonas de material (opcionais)',0,4,1)
 const zones=[]
 for(let i=0;i<4;i++){const row=make('fieldset');row.append(make('legend','Zona '+(i+1)+' · índices X/Z inclusivos'));const material=select(row,names),limits={}
  for(const id of ['minX','minZ','maxX','maxZ'])limits[id]=field(row,id,id,0,24)
  zones.push({row,material,limits});controls.append(row)
 }
 const resetLabel=make('label','Descartar explicitamente snapshot/alterações ao aplicar ');resetLabel.append(resetSnapshot);panel.append(resetLabel)
 const apply=make('button','Aplicar terreno volumétrico'),restore=make('button','Voltar ao terreno legado'),preset=make('button','Carregar exemplo no rascunho')
 for(const b of [apply,restore,preset])b.type='button';panel.append(preset,apply,restore,output,error);container.append(panel)
 const brush=make('fieldset');brush.id='lab-voxel-brush';brush.append(make('legend','Editar volume autorado · operação nativa'))
 const mode=make('select');mode.id='lab-voxel-brush-mode';mode.setAttribute('aria-label','Operação volumétrica');for(const [id,label] of [['dig','Escavar'],['fill','Preencher']]){const o=make('option',label);o.value=id;mode.append(o)}brush.append(mode);mode.value='dig'
 const brushFields={};for(const [id,label,min,max,step] of [['x','Índice X',1,23,1],['y','Índice Y',1,23,1],['z','Índice Z',1,23,1],['radius','Raio (células)',1,3,1],['workBudget','Trabalho disponível (J)',0,1e13,1]])brushFields[id]=field(brush,'brush-'+id,label,min,max,step)
 for(const key of ['x','y','z'])brushFields[key].value=4;brushFields.radius.value=1;brushFields.workBudget.value=0
 const brushMaterial=make('select');brushMaterial.id='lab-voxel-brush-material';brushMaterial.setAttribute('aria-label','Material de preenchimento');brush.append(brushMaterial)
 const brushApply=make('button','Aplicar edição nativa');brushApply.id='lab-voxel-brush-apply';brushApply.type='button';brush.append(brushApply);const brushOutput=make('output');brushOutput.id='lab-voxel-brush-state';brush.append(brushOutput);panel.append(brush)
 let loaded=null
 const num=id=>fields[id].valueAsNumber
 function layout(){const count=num('count'),zonesN=num('zoneCount');matRows.forEach((m,i)=>{m.row.hidden=i>=count;for(const key of Object.keys(m.profile))m.profile[key].disabled=!mechanics.checked;m.defaults.disabled=!mechanics.checked||!prototypePhysicalMaterials[m.key.value]});zones.forEach((z,i)=>z.row.hidden=i>=zonesN);for(const key of ['caveY','caveZ','caveRadius'])fields[key].disabled=!cave.checked}
 function load(r){for(const id of ['seed','cellSize','ground','relief'])fields[id].value=r[id];[fields.chunkX.value,fields.chunkY.value,fields.chunkZ.value]=r.chunks
  cave.checked=!!r.cave;fields.caveY.value=r.cave?.y??2.5;fields.caveZ.value=r.cave?.z??8;fields.caveRadius.value=r.cave?.radius??1.5
  mechanics.checked=!!r.mechanics;fields.count.value=r.materials.length
  matRows.forEach((m,i)=>{m.key.value=r.materials[i]??names[i];assignProfile(m,r.mechanics?.profiles[m.key.value])})
  fields.zoneCount.value=r.materialZones?.length??0
  zones.forEach((z,i)=>{const a=r.materialZones?.[i];z.material.value=a?.material??r.materials[0];z.limits.minX.value=a?.min[0]??0;z.limits.minZ.value=a?.min[1]??0;z.limits.maxX.value=a?.max[0]??2;z.limits.maxZ.value=a?.max[1]??2})
  layout()
 }
 function draft(){
  const count=num('count'),zoneCount=num('zoneCount');if(!Number.isInteger(count)||count<2||count>4||!Number.isInteger(zoneCount)||zoneCount<0||zoneCount>4)throw Error('Limites de materiais e zonas inválidos.')
  const rows=matRows.slice(0,count),materials=rows.map(m=>m.key.value),out={version:1,seed:num('seed'),chunks:[num('chunkX'),num('chunkY'),num('chunkZ')],cellSize:num('cellSize'),ground:num('ground'),relief:num('relief'),cave:cave.checked?{y:num('caveY'),z:num('caveZ'),radius:num('caveRadius')}:null,materials}
  if(mechanics.checked)out.mechanics={version:1,profiles:Object.fromEntries(rows.map(m=>[m.key.value,{version:1,...Object.fromEntries(profileKeys.map(([key])=>[key,m.profile[key].valueAsNumber]))}]))}
  if(zoneCount)out.materialZones=zones.slice(0,zoneCount).map(z=>({min:[z.limits.minX.valueAsNumber,z.limits.minZ.valueAsNumber],max:[z.limits.maxX.valueAsNumber,z.limits.maxZ.valueAsNumber],material:z.material.value}))
  return out
 }
 function attempt(fn){try{fn();error.value='';sync()}catch(e){error.value=e.message}}
 apply.onclick=()=>attempt(()=>{author.apply(draft(),{resetSnapshot:resetSnapshot.checked});resetSnapshot.checked=false})
 restore.onclick=()=>attempt(()=>author.reset());preset.onclick=()=>load(voxelPreset())
 brushApply.onclick=()=>attempt(()=>{const a=author.read();if(!a||typeof editVolume!=='function')throw Error('Aplique a receita antes de editar.')
  const request={revision:a.snapshot?.revision??0,mode:mode.value,center:['x','y','z'].map(k=>brushFields[k].valueAsNumber),radius:brushFields.radius.valueAsNumber,material:Number(brushMaterial.value),...(a.recipe.mechanics?{workBudget:brushFields.workBudget.valueAsNumber}:{})}
  const receipt=editVolume(request);brushOutput.value=receipt.status+' · revisão '+receipt.revision+(receipt.effort?' · trabalho '+Math.round(receipt.effort.spentJ??receipt.effort.requiredJ)+' J':'')
 })
 controls.addEventListener('change',layout)
 function sync(){const a=author.read(),key=JSON.stringify(a??null);if(key!==loaded){loaded=key;load(a?.recipe??voxelPreset());while(brushMaterial.firstChild)brushMaterial.removeChild(brushMaterial.firstChild);if(a){a.recipe.materials.forEach((id,i)=>{const o=make('option',materialCatalogue[id].label);o.value=String(i);brushMaterial.append(o)});brushFields.workBudget.disabled=!a.recipe.mechanics;brushMaterial.value='0'}}
  const enabled=canEdit();apply.disabled=preset.disabled=!enabled;restore.disabled=!enabled||!a;resetSnapshot.disabled=!enabled;brushApply.disabled=!enabled||!a||typeof editVolume!=='function';brush.hidden=!a
  const s=a?diagnostics():null,b=a?voxelDocumentBounds(a):null
  output.value=a?('Receita autorada · '+b.width+' m físicos · '+b.playable*2+' m internos · '+(s?s.render+' chunks visuais, '+s.triangles+' triângulos, '+s.characterColliders+'/'+s.rigidColliders+' registros nativos':'aguardando montagem nativa')):'Terreno legado permanece ativo.'
 }
 sync();return {sync,dispose(){panel.remove()}}
}
