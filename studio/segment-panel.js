import {studioSegmentPlan} from './scene-transition.js'
const node=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e}
const initial=()=>({version:1,axis:'z',cuts:[0],ahead:6,behind:6})
export function mountSegmentPanel(container,{document:read,edit,canEdit}){
 const panel=node('details'),summary=node('summary','Segmentos contínuos · residência visual'),state=node('output'),fields=node('fieldset'),error=node('output')
 state.id='lab-segment-status';error.id='lab-segment-error';error.setAttribute('aria-live','polite');panel.append(summary,state,fields,error)
 const axis=node('select');axis.id='lab-segment-axis';for(const [value,text] of [['z','Norte / Sul (Z)'],['x','Oeste / Leste (X)']]){const option=node('option',text);option.value=value;axis.append(option)}
 const axisLabel=node('label','Eixo contínuo');axisLabel.append(axis);fields.append(axisLabel)
 const cuts=node('div');cuts.id='lab-segment-cuts';fields.append(cuts)
 const number=(id,title,min,max,step)=>{const label=node('label',title),input=node('input');input.id='lab-segment-'+id;input.type='number';Object.assign(input,{min,max,step});label.append(input);return [label,input]}
 const [aheadLabel,ahead]=number('ahead','Preparar à frente (m)',1,32,.5),[behindLabel,behind]=number('behind','Manter atrás (m)',0,32,.5)
 const actions=node('div');actions.className='studio-actions'
 function button(id,text){const e=node('button',text);e.id='lab-segment-'+id;e.type='button';actions.append(e);return e}
 const append=button('add','Adicionar divisão'),removeCut=button('remove-cut','Remover última divisão'),apply=button('apply','Aplicar segmentos'),clear=button('clear','Remover configuração')
 fields.append(aheadLabel,behindLabel,actions)
 const available=()=>canEdit()&&read().worldSize!==256&&read().terrainProfile===undefined
 const cutInputs=()=>Array.from(cuts.querySelectorAll('input'))
 function renderCuts(values){cuts.replaceChildren();values.forEach((value,i)=>{const [label,input]=number('cut-'+i,'Divisão '+(i+1)+' (m)',-28,28,.5);input.value=String(value);cuts.append(label)});append.disabled=values.length>=7;removeCut.disabled=values.length<=1}
 function draft(){return {version:1,axis:axis.value,cuts:cutInputs().map(i=>i.valueAsNumber),ahead:ahead.valueAsNumber,behind:behind.valueAsNumber}}
 function sync(){const doc=read(),value=doc.sceneSegments??initial();state.value=doc.sceneSegments?`${value.cuts.length+1} regiões · ativo em Jogar e no HTML exportado.`:'Opcional · terreno residente de 64 m. Mantém a física e libera somente visibilidade de objetos.';fields.disabled=!available();clear.disabled=!available()||!doc.sceneSegments;axis.value=value.axis;ahead.value=String(value.ahead);behind.value=String(value.behind);renderCuts(value.cuts);if(!available())state.value='Disponível apenas no mundo residente de 64 m, durante edição.'}
 function attempt(fn){try{if(!available())throw Error('Pause a simulação e use mundo residente de 64 m.');fn();error.value=''}catch(e){error.value=e.message}}
 append.onclick=()=>attempt(()=>{const value=draft();studioSegmentPlan(value);const values=value.cuts,limits=[-32,...values,32],gaps=limits.slice(0,-1).map((lo,i)=>({lo,hi:limits[i+1]})).sort((a,b)=>(b.hi-b.lo)-(a.hi-a.lo));if(gaps[0].hi-gaps[0].lo<8)throw Error('Sem espaço para mais uma divisão.');const split=(gaps[0].lo+gaps[0].hi)*.5;renderCuts([...values,split].sort((a,b)=>a-b))})
 removeCut.onclick=()=>attempt(()=>{const values=draft().cuts;if(values.length<=1)throw Error('Mantenha ao menos uma divisão.');renderCuts(values.slice(0,-1))})
 apply.onclick=()=>attempt(()=>{const value=draft();studioSegmentPlan(value);edit(doc=>{doc.sceneSegments=value});sync()})
 clear.onclick=()=>attempt(()=>{edit(doc=>{delete doc.sceneSegments});sync()})
 container.append(panel);sync();return {sync,dispose(){panel.remove()}}
}
