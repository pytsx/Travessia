// Standalone game entry. Imports the SAME scene host, compiled without authoring.
import {laboratory} from './lab.js'
const source=document.getElementById('travessia-world')
laboratory(source?.textContent).then(async show=>{
  show(true)
  await show.startPublished()
}).catch(error=>{
  const status=document.getElementById('lab-status')
  status.textContent=error.message;status.setAttribute('data-error','')
})
