// Native DOM controls remain mounted only where they are the editor itself
// (forms, recipe editors, diagnostics). The shell never infers state from them.
export const $ = id=>document.getElementById(id)
export const lab = key=>$('lab-'+key)
export function host(port) {
  if(port?.version!==1)throw Error('Versão incompatível da porta do Lab.')
  let state=port.snapshot()
  const listeners=new Set()
  port.subscribe(next=>{
    const previous=state
    state=next
    for(const listener of listeners)listener(next,previous)
  })
  const command=(type,...args)=>port.command(type,...args)
  return Object.freeze({
    get state(){return state},
    get playing(){return state.playing},
    get running(){return state.running},
    get posing(){return state.posing},
    get selected(){return state.selected},
    objects:()=>state.objects,
    catalog:()=>state.catalogue,
    choose:id=>command('select',id),
    focus:()=>command('focus'),
    mode:value=>command('mode',value),
    insert:type=>command('insert',type),
    load:file=>command('load',file),
    command,
    subscribe(listener){listeners.add(listener);return()=>listeners.delete(listener)}
  })
}
