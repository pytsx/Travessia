import {BoxGeometry} from '@travessia/engine/three'
import {document,makeGLB} from './studio-glb.mjs'

export const operationBoxCollider=Object.freeze({shape:'box',halfX:.5,halfZ:.5,height:1})
export function operationBoxGLB(explicit){
  // Actual unit cube, with optional native collider matching the
  // normalized geometry. No external URL or test-only asset loader.
  const indexed=new BoxGeometry(1,1,1)
  const geometry=indexed.toNonIndexed();indexed.dispose()
  geometry.translate(0,.5,0)
  try{
    const positions=geometry.attributes.position.array
    const bytes=new Uint8Array(positions.buffer,positions.byteOffset,positions.byteLength)
    const raw=document()
    raw.buffers[0].byteLength=bytes.byteLength;raw.bufferViews[0].byteLength=bytes.byteLength
    raw.accessors[0]={bufferView:0,componentType:5126,count:positions.length/3,type:'VEC3',min:[-.5,0,-.5],max:[.5,1,.5]}
    if(explicit!==undefined)raw.asset.extras={travessia:{collider:explicit}}
    return makeGLB(raw,bytes)
  }finally{geometry.dispose()}
}
