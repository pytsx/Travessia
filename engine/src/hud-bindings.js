// Declarative, presentation-only DOM bindings. A host owns the markup,
// localized text and gameplay values. No input, timing, render loop or HTML
// injection belongs here. A compiled view holds only its stable DOM targets.
const plain=value=>value!==null&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype
const identifier=/^[A-Za-z][A-Za-z0-9_-]{0,63}$/
const fields=new Set(['text','visible','percent','class'])
const textLimit=4096

export function defineHudBindings(spec){
  if(!plain(spec)||spec.version!==1||Object.keys(spec).some(k=>!['version','bindings'].includes(k))||
    !Array.isArray(spec.bindings)||!spec.bindings.length||spec.bindings.length>128)throw TypeError('Invalid HUD bindings')
  const ids=new Set()
  const bindings=Array.from(spec.bindings,binding=>{
    if(!plain(binding)||typeof binding.id!=='string'||!identifier.test(binding.id)||ids.has(binding.id)||
      typeof binding.selector!=='string'||!binding.selector.trim()||binding.selector.length>128||
      !fields.has(binding.kind)||Object.keys(binding).some(k=>!['id','selector','kind','className'].includes(k))||
      (binding.kind==='class'?(typeof binding.className!=='string'||!identifier.test(binding.className)):Object.hasOwn(binding,'className')))
      throw TypeError('Invalid HUD binding')
    ids.add(binding.id)
    return Object.freeze({id:binding.id,selector:binding.selector,kind:binding.kind,...(binding.kind==='class'?{className:binding.className}:{})})
  })
  return Object.freeze({version:1,bindings:Object.freeze(bindings)})
}

function valueFor(binding,value){
  switch(binding.kind){
    case 'text':
      if(typeof value!=='string'||value.length>textLimit)throw TypeError('Invalid HUD text: '+binding.id)
      return value
    case 'visible':
    case 'class':
      if(typeof value!=='boolean')throw TypeError('Invalid HUD flag: '+binding.id)
      return value
    case 'percent':
      if(typeof value!=='number'||!Number.isFinite(value)||value<0||value>100)throw RangeError('Invalid HUD percent: '+binding.id)
      return value===0?0:value
  }
}

export function createHudBindings(root,spec){
  const plan=defineHudBindings(spec)
  if(!root||typeof root.querySelectorAll!=='function'||typeof root.contains!=='function')throw TypeError('Invalid HUD root')
  const fieldsByElement=new Map(),compiled=plan.bindings.map(binding=>{
    const matches=root.querySelectorAll(binding.selector)
    if(matches.length!==1)throw Error('HUD selector must match exactly one element: '+binding.id)
    const el=matches[0],slot=binding.kind==='class'?'class:'+binding.className:binding.kind
    if(!root.contains(el))throw Error('HUD target outside its root: '+binding.id)
    let occupied=fieldsByElement.get(el);if(!occupied)fieldsByElement.set(el,occupied=new Set())
    if(occupied.has(slot))throw Error('Duplicate HUD target: '+binding.id)
    occupied.add(slot)
    if(binding.kind==='class'&&(!el.classList||typeof el.classList.toggle!=='function'||typeof el.classList.contains!=='function')||
      binding.kind==='percent'&&(!el.style||typeof el.style.width!=='string')||
      binding.kind==='text'&&(typeof el.textContent!=='string'||(el.childElementCount??0)!==0)||
      binding.kind==='visible'&&typeof el.hidden!=='boolean')throw TypeError('Invalid HUD element: '+binding.id)
    const read=()=>binding.kind==='text'?el.textContent:binding.kind==='visible'?!el.hidden:
      binding.kind==='class'?el.classList.contains(binding.className):el.style.width
    const write=value=>{
      if(binding.kind==='text')el.textContent=value
      else if(binding.kind==='visible')el.hidden=!value
      else if(binding.kind==='class')el.classList.toggle(binding.className,value)
      else el.style.width=value+'%'
    }
    return {binding,el,read,write,last:undefined,actual:undefined}
  })
  const ids=new Set(plan.bindings.map(b=>b.id))
  return Object.freeze({
    plan,
    apply(snapshot){
      if(!plain(snapshot)||Object.keys(snapshot).length!==compiled.length||Object.keys(snapshot).some(id=>!ids.has(id)))
        throw TypeError('HUD snapshot must contain every binding exactly once')
      // Validate the entire candidate before touching any DOM property.
      const values=compiled.map(({binding,el})=>{
        if(!root.contains(el)||binding.kind==='text'&&(el.childElementCount??0)!==0)throw Error('HUD target changed: '+binding.id)
        return valueFor(binding,snapshot[binding.id])
      })
      let writes=0
      for(let i=0;i<compiled.length;i++){
        const state=compiled[i],value=values[i],current=state.read()
        // Browsers may normalize a percentage to a shorter CSS string.
        // Keep the accepted value and actual post-write property; external
        // edits are corrected on the next apply, not silently cached away.
        const desired=state.binding.kind==='percent'?value+'%':value
        if(current!==desired&&!(state.last===value&&state.actual===current)){
          state.write(value);writes++
        }
        state.last=value;state.actual=state.read()
      }
      return Object.freeze({writes,unchanged:compiled.length-writes})
    }
  })
}
