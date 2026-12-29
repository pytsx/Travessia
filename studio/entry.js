const npc=document.getElementById('travessia-npc')
if(npc){
  import('./body-player.js').then(({playNpc})=>playNpc(npc.textContent))
    .catch(error=>{document.getElementById('state').textContent=error.message})
} else {
  import('./main.js')
}
