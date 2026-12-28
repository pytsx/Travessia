// Optional authored standalone-game menu. A missing profile preserves the
// legacy auto-start entry. The host calls this only from its genuine native
// session lifecycle; a torn-down player starts again, not "resumes".
import {defineSessionMenu} from '@travessia/engine/session-menu'
const plain=v=>v!==null&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype
const exact=(o,ks)=>plain(o)&&Object.keys(o).length===ks.length&&ks.every(k=>Object.hasOwn(o,k))
const bounded=(v,n,required=true)=>typeof v==='string'&&v.length<=n&&!/[\u0000-\u001f]/.test(v)&&(!required||!!v.trim())
export const defaultStudioSessionMenu=Object.freeze({version:1,title:'Meu jogo',subtitle:'',
  startLabel:'Jogar',replayLabel:'Jogar novamente',help:null})
export function validateStudioSessionMenu(value){
  if(value===undefined)return undefined
  if(!exact(value,['version','title','subtitle','startLabel','replayLabel','help'])||value.version!==1||
    !bounded(value.title,80)||!bounded(value.subtitle,160,false)||!bounded(value.startLabel,48)||!bounded(value.replayLabel,48)||
    value.help!==null&&(!exact(value.help,['label','text','backLabel'])||!bounded(value.help.label,48)||
      !bounded(value.help.text,320)||!bounded(value.help.backLabel,48)))throw Error('Menu do jogo inválido.')
  const {version,title,subtitle,startLabel,replayLabel,help}=value
  return Object.freeze({version,title,subtitle,startLabel,replayLabel,help:help===null?null:Object.freeze({...help})})
}
export function studioSessionMenuView(profile,{played=false,helpOpen=false}={}){
  const p=validateStudioSessionMenu(profile)
  if(!p)return undefined
  if(typeof played!=='boolean'||typeof helpOpen!=='boolean'||helpOpen&&!p.help)throw TypeError('Invalid Studio menu state')
  return defineSessionMenu(helpOpen?{
    version:1,id:'help',title:p.title,subtitle:p.help.text,
    actions:[{id:'back',label:p.help.backLabel,capability:'back',primary:true}]
  }:{
    version:1,id:played?'replay':'home',title:p.title,subtitle:p.subtitle,
    actions:[{id:'play',label:played?p.replayLabel:p.startLabel,capability:'start',primary:true},
      ...(p.help?[{id:'help',label:p.help.label,capability:'help',primary:false}]:[])]
  })
}
export function createStudioSessionMenuAuthor({document:readDocument,edit,canEdit=()=>true}){
  if(![readDocument,edit,canEdit].every(f=>typeof f==='function'))throw TypeError('Invalid session menu authoring ports')
  function read(){return validateStudioSessionMenu(readDocument().sessionMenu)}
  function apply(command){
    if(!canEdit())throw Error('Saia do modo de jogo antes de editar o menu.')
    let next
    if(exact(command,['type','profile'])&&command.type==='set'&&command.profile!==undefined)next=validateStudioSessionMenu(command.profile)
    else if(exact(command,['type'])&&command.type==='reset')next=undefined
    else throw Error('Edição do menu inválida.')
    if(JSON.stringify(next)===JSON.stringify(read()))return false
    edit(d=>{if(next)d.sessionMenu=structuredClone(next);else delete d.sessionMenu})
    return true
  }
  return Object.freeze({read,apply})
}
