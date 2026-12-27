// Projection of the native <option>s. Only the host issues ids and chooses assets.
export function project(options, kinds, species) {
  const labels = new Map(Object.entries(kinds).map(([type,name])=>[name,type]))
  for (const entry of species) labels.set(entry.label,entry.value)
  return Array.from(options).filter(o=>o.value).map(o=>{
    const name = o.label.replace(/ #\d+$/, '')
    return {id:o.value, name, type:labels.get(name) ?? 'unknown'}
  })
}

export function matches(term, ...words) {
  const flat = s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
  const haystack = flat(words.join(' '))
  return flat(term).trim().split(/\s+/).every(token=>haystack.includes(token))
}

export function preferences(stored) {
  const number=(key,min,max,fallback)=> Number.isFinite(stored?.[key])
    ? Math.max(min,Math.min(max,stored[key])) : fallback
  return {
    left:number('left',196,390,232), right:number('right',268,460,294),
    bottom:number('bottom',142,450,190),
    favorites:Array.isArray(stored?.favorites)
      ? [...new Set(stored.favorites.filter(v=>typeof v==='string'))].slice(0,40) : [],
    leftHidden:stored?.leftHidden===true,rightHidden:stored?.rightHidden===true
  }
}
