import {defaultRiverCrossing,validateRiverCrossing} from '@travessia/engine/river-crossing'
import {environmentValues} from './environment.js'
const node=(tag,text)=>{const el=document.createElement(tag);if(text)el.textContent=text;return el}
const rgb=n=>'#'+n.toString(16).padStart(6,'0')
export function mountRiverCrossingPanel(container,{document:read,edit,canEdit}){
 const panel=node('details'),summary=node('summary','Rio e ponte nativos'),fields=node('fieldset'),state=node('output'),error=node('output')
 state.id='lab-river-crossing-state';error.id='lab-river-crossing-error';error.setAttribute('aria-live','polite');panel.append(summary,state,fields,error)
 const specs=[['columns','Colunas de água','number',24,512,1],['rows','Linhas de água','number',12,96,1],['edgeInset','Recuo da margem visual (m)','number',0,12,.25],['bankPadding','Faixa além da margem (m)','number',.25,4,.05],['roughness','Rugosidade da água','number',.09,1,.01],['deep','Água profunda','color'],['shallow','Água rasa','color'],['stone','Pedra','color'],['alternate','Pedra alternativa','color'],['trim','Acabamento','color'],['metal','Metal','color']]
 const inputs=new Map()
 for(const [key,label,type,min,max,step] of specs){const line=node('label',label),input=node('input');input.type=type;input.id='lab-river-crossing-'+key;if(type==='number'){input.min=min;input.max=max;input.step=step}line.append(input);fields.append(line);inputs.set(key,input)}
 const apply=node('button','Aplicar rio e ponte'),remove=node('button','Desativar rio e ponte');apply.type=remove.type='button';apply.id='lab-river-crossing-apply';remove.id='lab-river-crossing-remove';fields.append(apply,remove)
 function available(){const d=read();return canEdit()&&!!d.terrainProfile?.valley&&environmentValues(d).mode==='outdoor'&&!d.water}
 function sync(){const d=read(),recipe=d.riverCrossing??defaultRiverCrossing,enabled=available();state.value=d.riverCrossing?'Rio + ponte autorados; execução depende da ativação nativa.':'Requer vale fluvial e ambiente exterior. Sem receita, apenas leito.';fields.disabled=!enabled;remove.disabled=!canEdit()||!d.riverCrossing;for(const [key,,type] of specs){inputs.get(key).value=type==='color'?rgb(recipe[key]):String(recipe[key])}}
 function attempt(fn){try{fn();error.value='';sync()}catch(e){error.value=e.message}}
 apply.onclick=()=>attempt(()=>{if(!available())throw Error('Pause e selecione um vale fluvial exterior.');const value={version:1};for(const [key,,type] of specs)value[key]=type==='color'?Number.parseInt(inputs.get(key).value.slice(1),16):inputs.get(key).valueAsNumber;const recipe=validateRiverCrossing(value);edit(d=>{d.riverCrossing=recipe})})
 remove.onclick=()=>attempt(()=>{if(!canEdit())throw Error('Pause antes de alterar a travessia.');edit(d=>{delete d.riverCrossing})})
 container.append(panel);sync();return {sync,dispose(){panel.remove()}}
}
