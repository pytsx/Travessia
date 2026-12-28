import {Vector2} from '@travessia/engine/three'

// Three's setDrawingBufferSize writes both canvas attributes even when the
// dimensions are unchanged. Compare logical size, effective DPR and actual
// backing pixels; comparing CSS directly to backing pixels loops at DPR≠1.
export function canvasBackbuffer(renderer){
  const size=new Vector2()
  return (width,height,ratio=renderer.getPixelRatio())=>{
    renderer.getSize(size)
    const canvas=renderer.domElement
    if(size.x===width&&size.y===height&&renderer.getPixelRatio()===ratio&&
      canvas.width===Math.floor(width*ratio)&&canvas.height===Math.floor(height*ratio))return false
    renderer.setDrawingBufferSize(width,height,ratio)
    return true
  }
}
