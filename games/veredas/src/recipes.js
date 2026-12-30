// Costs and action envelopes belong to the game, not the engine.
export const recipes = {
  axe:{label:'Machado',cost:{twig:1,stone:1},energy:2450,hardness:.62,edge:.95,radius:.44},
  pick:{label:'Picareta',cost:{twig:1,stone:2},energy:24500,hardness:1,edge:.18,radius:.51},
  hoe:{label:'Pá / enxada',cost:{twig:1,stone:1},energy:2520,hardness:.4,edge:.35,radius:.49},
  board:{label:'Tábuas',cost:{wood:1},amount:2},
  shed:{label:'Galpão',cost:{board:4,grain:1},width:2.8,depth:2.2},
  fence:{label:'Cerca',cost:{board:1},width:2,depth:.12}
}
export const labels = {twig:'Galhos',stone:'Pedras',wood:'Toras',seed:'Sementes',grain:'Trigo',
  ...Object.fromEntries(Object.entries(recipes).map(([k,v])=>[k,v.label]))}
export const isTool = id => Object.hasOwn(recipes,id) && !!recipes[id].energy
const single={twig:'galho',stone:'pedra',board:'tábua',wood:'tora'}
export function ingredients(r) {
  return Object.entries(r.cost).map(([k,v])=>v+' '+(v===1&&single[k]||labels[k].toLowerCase())).join(' + ')
}

export function blueprint(kind) {
  const {width:w,depth:d}=recipes[kind]
  const fence={kind:'fence',id:'fence',at:[0,0,0],size:[w,1,d],count:2}
  const posts=[[-1,-1],[1,-1],[-1,1],[1,1]].map(([x,z],i)=>({
    kind:'column',id:'post-'+i,at:[x*1.12,-.21,z*.86],size:[.16,2.42,.16],trim:false,bind:{stone:'wood'}
  }))
  const roof={kind:'roof',id:'roof',at:[0,2.21,0],size:[w,.73,d],count:7,bind:{wall:'wood'}}
  const back={kind:'wall',id:'back',at:[0,0,-.86],size:[2.08,.94,.12],bind:{wall:'wood'}}
  return {version:1,seed:136,palette:{tile:'#b34025',wood:'#98532c'},
    elements:kind==='shed'?[...posts,back,roof]:[fence]}
}
