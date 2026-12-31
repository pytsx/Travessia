// Reproducible scenario sampling and descriptive statistics only.
export function randomStream(seed){
  if(!Number.isSafeInteger(seed)||seed<0||seed>0xffffffff)throw RangeError('Seed')
  let x=seed
  return ()=>((x=(Math.imul(x,1664525)+1013904223)>>>0)/4294967296)
}
const clamp=x=>Math.max(-1,Math.min(1,x))
export function featureMean(rows,from=0,to=rows.length-1){
  if(!Number.isInteger(from)||!Number.isInteger(to)||from<0||to>=rows.length||from>to)throw RangeError('Intervalo inválido')
  const v=Array(6).fill(0)
  for(let i=from;i<=to;i++)rows[i].features.forEach((x,k)=>{v[k]+=x})
  return v.map(x=>clamp(x/(to-from+1)))
}
