import {validatePlayerSpawn} from './player-spawn.js'
export function mountPlayerSpawnPanel(container,{document:read,edit,canEdit}){
 const details=document.createElement('details'),summary=document.createElement('summary');summary.textContent='Ponto inicial do jogador';details.append(summary)
 const fields=document.createElement('fieldset'),inputs={}
 for(const [key,label] of [['x','X (m)'],['z','Z (m)'],['yaw','Orientação (graus)']]){
  const row=document.createElement('label'),input=document.createElement('input');row.textContent=label;input.type='number';input.step='any';input.id='lab-spawn-'+key;inputs[key]=input;row.append(input);fields.append(row)
 }
 const state=document.createElement('output');state.id='lab-spawn-state'
 const button=(id,label,fn)=>{const b=document.createElement('button');b.type='button';b.id='lab-spawn-'+id;b.textContent=label;b.onclick=()=>{try{fn();sync()}catch(e){state.value=e.message}};fields.append(b);return b}
 const apply=button('apply','Aplicar ponto inicial',()=>{if(!canEdit())throw Error('Finalize a operação atual.');const next=validatePlayerSpawn({version:1,x:inputs.x.valueAsNumber,z:inputs.z.valueAsNumber,yaw:inputs.yaw.valueAsNumber*Math.PI/180});edit(doc=>{doc.playerSpawn=next})})
 const reset=button('reset','Restaurar ponto legado',()=>{if(!canEdit())throw Error('Finalize a operação atual.');edit(doc=>{delete doc.playerSpawn})})
 details.append(fields,state);container.append(details)
 function sync(){const v=read().playerSpawn??{x:0,z:7,yaw:0};for(const key of Object.keys(inputs))inputs[key].value=String(key==='yaw'?v[key]*180/Math.PI:v[key]);fields.disabled=!canEdit();reset.disabled=!read().playerSpawn;state.value=read().playerSpawn?'Ponto autorado; apoio e obstáculos verificados antes de jogar.':'Ponto legado.'}
 sync();return {sync,dispose(){details.remove()}}
}
