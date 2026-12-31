export function matches(term, ...words) {
  const flat = s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
  const haystack = flat(words.join(' '))
  return flat(term).trim().split(/\s+/).every(token=>haystack.includes(token))
}

export function preferences(stored) {
  const number=(key,min,max,fallback)=> Number.isFinite(stored?.[key])
    ? Math.max(min,Math.min(max,stored[key])) : fallback
  return {
    left:number('left',196,390,206), right:number('right',268,460,270),
    bottom:number('bottom',142,450,190),
    favorites:Array.isArray(stored?.favorites)
      ? [...new Set(stored.favorites.filter(v=>typeof v==='string'))].slice(0,40) : [],
    leftHidden:stored?.leftHidden!==false,rightHidden:stored?.rightHidden!==false
  }
}
