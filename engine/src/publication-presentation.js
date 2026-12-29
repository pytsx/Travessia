// Optional public-facing presentation policy. The host classifies existing
// outputs by role; this contract neither creates UI nor owns game state.
// An absent profile is intentionally left absent so legacy hosts can retain
// their exact previous presentation path.
const plain=v=>v!==null&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype
const exact=(o,ks)=>plain(o)&&Object.keys(o).length===ks.length&&ks.every(k=>Object.hasOwn(o,k))
export const publicationRoles=Object.freeze(['diagnostics','controls','interaction','objective','hud','error','audio-unlock'])
export function definePublicationPresentation(value){
  if(value===undefined)return undefined
  if(!exact(value,['version','title','mode','showControls'])||value.version!==1||
    typeof value.title!=='string'||!value.title.trim()||value.title.length>80||/[\u0000-\u001f]/.test(value.title)||
    !['clean','diagnostic'].includes(value.mode)||typeof value.showControls!=='boolean')
    throw Error('Perfil de publicação inválido.')
  return Object.freeze({version:1,title:value.title,mode:value.mode,showControls:value.showControls})
}
export function publicationPresentation(value){
  const profile=definePublicationPresentation(value)
  if(!profile)return undefined
  return Object.freeze({profile,
    allows(role){
      if(!publicationRoles.includes(role))throw TypeError('Unknown publication role')
      if(role==='diagnostics')return profile.mode==='diagnostic'
      if(role==='controls')return profile.showControls
      // Never suppress actual game status, HUD, errors or audio activation
      // simply because technical diagnostic instrumentation is hidden.
      return true
    }
  })
}
