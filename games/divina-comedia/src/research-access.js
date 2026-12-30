// Host ingress only. The engine's contracts and old saved geometry remain
// available. The ordinary release cannot acquire a research visit by URL.
const keys=new Set(['dizimo-body','heightfield-impact','brasa-impact','materialPlayground',
 'voxelStreamed','voxelSelvaBlend','voxelSelvaFar','voxelSelvaStreamedNatural',
 'voxelSelvaNatural','voxelSelvaFine','voxelSelva','voxelWorld'])
export function researchAccess(search,{testing=false,preview=false}={}){
 const enabled=testing===true||preview===true
 const params=enabled?new URLSearchParams(search):null
 return Object.freeze({enabled,requested:key=>enabled&&keys.has(key)&&params.get(key)==='1'})
}
