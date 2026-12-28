// Presentation only: never claims that browser-local storage is portable,
// never controls the terrain edit transaction, never silently imports data.
const reasons=Object.freeze({quota:'sem espaço no armazenamento',denied:'acesso negado',unavailable:'armazenamento indisponível',invalid:'dados inválidos',blocked:'cópia existente protegida',conflict:'cópia local mudou em outra sessão'})
export function voxelPersistenceLabel(receipt){
 if(!receipt)return ''
 const {status,revision,phase}=receipt
 if(phase==='read'){
  if(status==='empty')return 'Sem cópia local · alterações são salvas quando o navegador permite.'
  if(status==='loaded')return `Cópia local carregada · edição ${revision}.`
  if(status==='invalid')return 'Cópia local inválida preservada · edições desta sessão não a sobrescrevem.'
  return `Salvamento local indisponível (${reasons[status]??'não confirmado'}) · exporte JSON pela pausa.`
 }
 const applied=`Edição ${revision} aplicada`
 if(status==='saved')return `${applied} e salva neste navegador.`
 if(status==='unverified')return `${applied}; salvamento não confirmado · exporte uma cópia.`
 return `${applied}; não salva (${reasons[status]??'falha não confirmada'}) · exporte JSON.`
}
// Must be invoked only by an explicit user action against the live committed
// snapshot. Export validates the exact recipe before constructing the Blob.
// A click requests browser download; it does not prove disk write or import.
export function requestVoxelTerrainDownload({persistence,snapshot,document=globalThis.document,urls=globalThis.URL,BlobType=globalThis.Blob,schedule=globalThis.setTimeout}={}){
 if(!persistence||typeof persistence.export!=='function'||!snapshot)throw TypeError('Terreno indisponível')
 const text=persistence.export(snapshot),revision=JSON.parse(text).revision
 const blob=new BlobType([text],{type:'application/json'}),url=urls.createObjectURL(blob);let link
 try{link=document.createElement('a');link.href=url;link.download=`selva-terreno-edicao-${revision}.json`;document.body.append(link);link.click()}
 finally{link?.remove();schedule(()=>urls.revokeObjectURL(url),30000)}
 return Object.freeze({status:'download-requested',revision})
}
