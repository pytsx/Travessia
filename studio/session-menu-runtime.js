// Native published-world presentation, mounted only for an authored menu.
// Actual player creation/teardown and simulation reset are existing host ports.
import {createSessionMenu} from '@travessia/engine/session-menu'
import {validateStudioSessionMenu,studioSessionMenuView} from './session-menu-profile.js'
export function publishedSessionMenu(root,{profile,start}){
  const p=validateStudioSessionMenu(profile)
  if(!p||!root?.ownerDocument||typeof start!=='function')throw TypeError('Invalid published session menu')
  const dom=root.ownerDocument,node=(tag,text)=>{const el=dom.createElement(tag);if(text!==undefined)el.textContent=text;return el}
  const card=node('section'),title=node('h1'),subtitle=node('p'),actions=node('div'),feedback=node('output')
  card.className='studio-session-card';title.id='lab-published-menu-title';subtitle.id='lab-published-menu-subtitle'
  actions.className='studio-session-actions';feedback.id='lab-session-menu-feedback';feedback.setAttribute('role','status')
  root.setAttribute('role','dialog');root.setAttribute('aria-modal','true');root.setAttribute('aria-labelledby',title.id)
  root.setAttribute('aria-describedby',subtitle.id)
  card.append(title,subtitle,actions,feedback);root.replaceChildren(card)
  let shown=false,played=false,helpOpen=false,pending=false
  const menu=createSessionMenu({start:()=>void begin(),help:()=>{helpOpen=true;paint()},back:()=>{helpOpen=false;paint()}})
  function paint({focus=true}={}){
    const view=menu.present(studioSessionMenuView(p,{played,helpOpen}))
    root.dataset.menuState=view.id
    root.setAttribute('aria-busy',String(pending))
    title.textContent=view.title;subtitle.textContent=view.subtitle;actions.replaceChildren()
    let primary
    for(const a of view.actions){
      const b=node('button',a.label);b.type='button';b.id='lab-session-action-'+a.id
      b.className=a.primary?'primary':'';b.disabled=pending;b.onclick=a.activate
      if(a.primary)primary=b;actions.append(b)
    }
    if(focus&&shown&&!pending)primary?.focus({preventScroll:true})
  }
  async function begin(){
    if(!shown||pending)return
    pending=true;feedback.value='Preparando o mundo…';paint({focus:false})
    try{
      if(await start()!==true)throw Error('Não foi possível iniciar o mundo. Tente novamente.')
      shown=false;root.hidden=true;menu.clear();feedback.value=''
    }catch(error){feedback.value=error.message||'Não foi possível iniciar o mundo.'}
    finally{pending=false;root.setAttribute('aria-busy','false');if(shown)paint()}
  }
  function show(replay=false,message=''){
    if(typeof replay!=='boolean'||typeof message!=='string')throw TypeError('Invalid session menu replay')
    played=replay;helpOpen=false;shown=true;root.hidden=false;feedback.value=message;paint()
  }
  return Object.freeze({show,get visible(){return shown},get starting(){return pending}})
}
