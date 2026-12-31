// One native hint projection. Some authored preview modes intentionally
// provide no interaction host; absence is not an error or fabricated action.
export function writeStudioInteractionHint(hint,interaction,updateOperations,operationActionLabels,diagnosticIds=true){
 if(!interaction){
  hint.value='Sem interações neste modo'
  for(const key of ['checkpoints','target','committed','cancelled','lastTarget','x','z'])delete hint.dataset[key]
  return
 }
 if(interaction.operations){
  const action=interaction.active?.actionId??interaction.targetAction
  const name=interaction.turn?'Virar e interagir · '+interaction.targetLabel:operationActionLabels[action]??'Interagir'
  hint.value=interaction.active
    ? (interaction.active.committed?'Ação aceita':'Executando')+' · '+name+(diagnosticIds?' · #'+interaction.active.entityId:'')
    : interaction.target!=null?'E · '+name+(diagnosticIds?' · #'+interaction.target:''):'Nenhuma interação ao alcance'
  updateOperations(interaction.operations)
  hint.dataset.checkpoints=interaction.operations.switches.join(',')
 }else{
  hint.value=interaction.active
    ? (interaction.active.committed ? 'Objeto empurrado':'Empurrando')+(diagnosticIds?' · #'+interaction.active.targetId:'')
    : interaction.target!=null?'E · Empurrar objeto'+(diagnosticIds?' #'+interaction.target:''):'Nenhuma interação ao alcance'
  delete hint.dataset.checkpoints
 }
 Object.assign(hint.dataset,{target:String(interaction.target??''),committed:String(interaction.committed),
   cancelled:String(interaction.cancelled),lastTarget:String(interaction.lastTarget??''),
   x:String(interaction.position?.x??''),z:String(interaction.position?.z??'')})
}
