import {createHudBindings} from '@travessia/engine/hud-bindings'
import {validateStudioHud,studioHudPlan,studioHudProjection,hudAnchors,hudElementId} from './hud-profile.js'

// Same host is mounted in the editor's real Play canvas and the exported
// offline game's existing lab. It creates only DOM presentation, no clock.
export function studioHudRuntime(root){
  if(!root?.ownerDocument)throw TypeError('HUD host requires a DOM root')
  const dom=root.ownerDocument,node=(tag,klass,text)=>{
    const el=dom.createElement(tag)
    if(klass)el.className=klass
    if(text!==undefined)el.textContent=text
    return el
  }
  let profile=null,view=null,project=null,signature='',active=false
  const visibility=()=>{root.hidden=!(active&&profile)}
  function setDocument(value){
    const next=validateStudioHud(value),key=JSON.stringify(next??null)
    if(key===signature)return
    signature=key;profile=next??null;view=project=null
    root.replaceChildren()
    if(profile){
      const corners=new Map()
      for(const anchor of Object.keys(hudAnchors)){
        const corner=node('div','studio-hud-corner');corner.dataset.anchor=anchor
        root.append(corner);corners.set(anchor,corner)
      }
      for(const w of profile.widgets){
        const card=node('section','studio-hud-card studio-hud-'+w.kind)
        card.id=hudElementId(w.id,'card');card.hidden=true
        if(w.source!=='static')card.append(node('small','studio-hud-caption',w.label))
        const text=node(w.kind==='title'?'h2':'output','studio-hud-value')
        text.id=hudElementId(w.id,'text')
        if(w.source==='player-speed')text.setAttribute('aria-live','off')
        card.append(text)
        if(w.kind==='progress'){
          const bar=node('div','studio-hud-bar'),fill=node('i')
          bar.setAttribute('aria-hidden','true');fill.id=hudElementId(w.id,'fill')
          bar.append(fill);card.append(bar)
        }
        corners.get(w.anchor).append(card)
      }
      view=createHudBindings(root,studioHudPlan(profile));project=studioHudProjection(profile)
    }
    visibility()
  }
  const setActive=value=>{active=value===true;visibility()}
  setActive(false)
  return Object.freeze({setDocument,setActive,
    update(state){if(active&&view)return view.apply(project(state))},
    clear(){setActive(false);setDocument(undefined)}
  })
}
