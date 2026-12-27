// Keep the original nodes, including their listeners, disabled state and validity.
// The shell never edits JSON, patches the host, or installs an animation loop.
import {project} from './model.js'
export const $ = id=>document.getElementById(id)
export const lab = key=>$('lab-'+key)
export function watch(node,callback,attributeFilter) {
  const observer=new MutationObserver(callback)
  observer.observe(node,attributeFilter?{attributeFilter}:{childList:true})
  return observer
}
export function host(kinds) {
  const selection=lab('selection'), gizmo=lab('gizmo-mode')
  const set=(node,value)=>{
    if(node.matches(':disabled')) return
    node.value=value
    node.dispatchEvent(new Event('change',{bubbles:true}))
  }
  return {
    get playing(){return !lab('exit-player').hidden},
    get running(){return lab('run').textContent==='Pausar'},
    get posing(){return lab('pose-status').dataset.state==='active'},
    get selected(){return selection.value},
    objects:()=>project(selection.options,kinds,lab('vegetation-species').options),
    choose:id=>set(selection,id),
    focus:()=>selection.dispatchEvent(new MouseEvent('dblclick')),
    mode:value=>set(gizmo,value),
    insert(type) {
      const native=document.querySelector('[data-add="'+CSS.escape(type)+'"]')
      if(native) native.click()
      else if(type==='import') lab('import').click()
      else {
        const species=lab('vegetation-species')
        species.value=type
        if(species.value) lab('add-vegetation').click()
      }
    },
    async load(file) {
      const files=new DataTransfer()
      files.items.add(file)
      const input=lab('file')
      input.files=files.files
      // Same asynchronous importer and authoring transaction as Abrir mundo.
      await input.onchange()
    }
  }
}
