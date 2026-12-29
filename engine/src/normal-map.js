import {finishSteps} from './preparation.js'
// Shared tangent-space normal encoder for a scalar height field. The PBR
// procedural generator uses periodic edges; image terrain uses mirrored edges.
export function encodeHeightNormals(heights,n,slope,normal,options={}){return finishSteps(encodeHeightNormalsSteps(heights,n,slope,normal,{...options,rows:n}))}
export function* encodeHeightNormalsSteps(heights,n,slope,normal,{mirror=false,rows=8}={}){
  if(!Number.isSafeInteger(rows)||rows<1)throw RangeError('Invalid normal row budget')
  const at=i=>mirror?Math.max(0,Math.min(n-1,i)):(i+n)%n
  const byte=x=>Math.round(255*Math.max(0,Math.min(1,x)))
  for(let y=0;y<n;y++){
    if(y>0&&y%rows===0)yield
    for(let x=0;x<n;x++){
    const i=4*(y*n+x),dx=(heights[y*n+at(x-1)]-heights[y*n+at(x+1)])*slope,
      dy=(heights[at(y-1)*n+x]-heights[at(y+1)*n+x])*slope,inv=1/Math.sqrt(1+dx*dx+dy*dy)
    normal[i]=byte(.5+.5*dx*inv);normal[i+1]=byte(.5+.5*dy*inv);normal[i+2]=byte(.5+.5*inv)
    }
  }
  return normal
}
