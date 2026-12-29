// The first authored exposure is deliberately one real ordinary Selva
// brazier, not a global rule for all magical/indoor/custom/voxel sources.
export function authoredTorchExposure(game,fires){
 if(game?.i!==0||game.data?.free||game.voxelMode||!game.materialRegion)return null
 return fires.find(f=>f.x===4.6&&f.z===38)??null
}
// Streamed/hidden/retired sources stay at legacy gain. A retained instance
// slot is never reassigned to another source as the light list is sorted.
export function torchExposureActive(source,fires,game,mist){
 return !!source&&fires.includes(source)&&!!source.halo?.parent&&source.halo.visible&&
   !!game.materialRegion&&!game.connection?.active&&mist===0
}
