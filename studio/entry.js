import { laboratory } from './lab.js'

const published = document.getElementById('travessia-world')
const npc=document.getElementById('travessia-npc')
if(npc){
  import('./body-player.js').then(({playNpc})=>playNpc(npc.textContent))
    .catch(error=>{document.getElementById('state').textContent=error.message})
} else if (published) {
  laboratory(published.textContent).then(show => {
    show(true)
    if(show.startPublished)show.startPublished()
    else document.getElementById('lab-play').click()
  }).catch(error => {
    const status = document.getElementById('lab-status')
    status.textContent = error.message
    status.setAttribute('data-error', '')
  })
} else if (__TEST__ && new URLSearchParams(location.search).get('view') === 'body') {
  import('./body.js').then(({bodyEditor})=>bodyEditor(document.body))
} else {
  import('./main.js')
}
