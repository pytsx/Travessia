// One projection of the native authored wind azimuth, clockwise from north.
// Keep the exact existing select and delegate every edit to its host owner.
const directions=Object.freeze([
 ['0','Norte','↑'],['45','Nordeste','↗'],['90','Leste','→'],['135','Sudeste','↘'],
 ['180','Sul','↓'],['225','Sudoeste','↙'],['270','Oeste','←'],['315','Noroeste','↖']
])
const permitted=value=>value===undefined||typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<360
export function syncWindSelect(select,bearing){
 if(!permitted(bearing))throw RangeError('Direção de vento inválida.')
 const value=bearing===undefined?'':String(bearing)
 const exact=[...select.options].find(o=>o.dataset.windExact==='true')
 const listed=Array.from(select.options).some(o=>o!==exact&&o.value===value)
 if(exact&&(listed||exact.value!==value))exact.remove()
 if(!listed&&(!exact||exact.value!==value)){
  const option=select.ownerDocument.createElement('option')
  option.dataset.windExact='true';option.value=value;option.textContent=value.replace('.',',')+'° · direção autorada'
  select.append(option)
 }
 select.value=value
 return value
}
export function mountEcologyWindControl(mount,select,{read,change,canEdit,canChoose=canEdit}){
 const dom=mount.ownerDocument,node=(tag,text)=>{const el=dom.createElement(tag);if(text)el.textContent=text;return el}
 const group=node('div'),label=node('span'),arrow=node('span'),text=node('span'),buttons=[]
 group.setAttribute('role','group');group.setAttribute('aria-label','Vento predominante no mapa')
 Object.assign(group.style,{display:'flex',alignItems:'center',justifyContent:'flex-end',flexWrap:'wrap',gap:'2px',minWidth:'0'})
 Object.assign(label.style,{display:'inline-flex',alignItems:'center',gap:'3px',whiteSpace:'nowrap',marginRight:'3px'})
 arrow.textContent='↑';arrow.setAttribute('aria-hidden','true');arrow.style.display='inline-block'
 text.setAttribute('aria-live','polite');label.append(arrow,text);group.append(label)
 let pending=false
 async function choose(value,visual=false){
  if(pending||!canEdit()||visual&&!canChoose()){sync();return false}
  const bearing=value===''?undefined:Number(value)
  if(!permitted(bearing)||bearing===read()){sync();return false}
  pending=true;sync()
  try{return await change(bearing)}
  finally{pending=false;sync()}
 }
 for(const [value,name,glyph] of [...directions,['','Natural','Natural']]){
  const b=node('button',glyph);b.type='button';b.dataset.windBearing=value
  b.setAttribute('aria-label','Vento para '+name);b.title='Vento para '+name
  Object.assign(b.style,{minWidth:value===''?'48px':'22px',height:'24px',padding:'0 3px',fontSize:value===''?'10px':'14px'})
  b.onclick=()=>choose(value,true)
  buttons.push(b);group.append(b)
 }
 mount.append(group)
 function sync(){
  const bearing=read(),value=syncWindSelect(select,bearing)
  arrow.hidden=bearing===undefined
  if(bearing!==undefined)arrow.style.transform='rotate('+value+'deg)'
  text.textContent=bearing===undefined?'Vento natural':'Vento '+value.replace('.',',')+'°'
  label.title=text.textContent+' · direção para onde o vento se desloca'
  select.disabled=pending||!canEdit()
  for(const b of buttons){
   b.disabled=pending||!canEdit()||!canChoose()
   b.setAttribute('aria-pressed',String(b.dataset.windBearing===value))
  }
 }
 sync()
 return {sync,choose,element:group}
}
