import {PresentationDirector,presentationCurve} from '@travessia/engine'
// An informational marker: no document edit, gameplay action or sim tick.
export const createPosePreview=()=>new PresentationDirector({duration:2,maxDelta:.12,capacity:1,
 markers:[{id:'pose',at:0},{id:'event',at:1},{id:'restore',at:2}]})
export const previewPoseProgress=presentationCurve([{at:0,value:0},{at:2,value:1}])
