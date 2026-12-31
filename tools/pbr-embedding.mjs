export async function pbrEmbedding(bundle,enabled=true){
  const source=enabled?await bundle('engine/src/pbr.worker.js',{format:'iife',platform:'browser'}):''
  return {name:'pbr-worker',setup(b){
    b.onResolve({filter:/^pbr-worker-local$/},()=>({path:'worker',namespace:'pbr-embedded'}))
    b.onLoad({filter:/.*/,namespace:'pbr-embedded'},()=>({contents:source,loader:'text'}))
  }}
}
