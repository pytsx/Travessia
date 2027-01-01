// Presentation-only cartography. Hosts own the map artwork, marker visibility
// and all gameplay authority. Coordinates remain in the physical X/Z plane.
export function mapProjection({width,height,scale=1,x=0,z=0,yaw=0,playerUp=false,originX=0,originZ=0,radius=null}){
  if(!(width>0&&height>0)||!Number.isFinite(width+height)||radius!==null&&(!(radius>0)||!Number.isFinite(radius)))throw Error('Invalid map bounds')
  const halfWidth=width/2,halfHeight=height/2
  let cx,cz,angle,cos,sin,zoom,ox,oz,left,top,heading
  function view(v={}){
    const nextX=v.x??cx??x,nextZ=v.z??cz??z,nextYaw=v.yaw??heading??yaw,
      nextScale=v.scale??zoom??scale,nextOX=v.originX??ox??originX,nextOZ=v.originZ??oz??originZ
    if(!Number.isFinite(nextX)||!Number.isFinite(nextZ)||!Number.isFinite(nextYaw)||!Number.isFinite(nextScale)||!Number.isFinite(nextOX)||!Number.isFinite(nextOZ)||nextScale<=0)throw Error('Invalid map view')
    cx=nextX;cz=nextZ;heading=nextYaw;zoom=nextScale;ox=nextOX;oz=nextOZ
    angle=playerUp?-heading:0;cos=Math.cos(angle);sin=Math.sin(angle)
    left=cx-halfWidth/zoom;top=cz-halfHeight/zoom
  }
  view()
  return Object.freeze({
    view,
    global(x,z,out={}){out.x=x+ox;out.z=z+oz;return out},
    local(x,z,out={}){out.x=x-ox;out.z=z-oz;return out},
    project(x,z,out={}){const dx=x-cx,dz=z-cz;out.x=halfWidth+(dx*cos-dz*sin)*zoom;out.z=halfHeight+(dx*sin+dz*cos)*zoom;return out},
    unproject(x,z,out={}){const dx=(x-halfWidth)/zoom,dz=(z-halfHeight)/zoom;out.x=cx+dx*cos+dz*sin;out.z=cz-dx*sin+dz*cos;return out},
    // Exact axis-aligned raster sampling with no per-pixel object allocation.
    sampleX(pixel){if(playerUp)throw Error('Rotating map requires unproject');return pixel/zoom+left},
    sampleZ(pixel){if(playerUp)throw Error('Rotating map requires unproject');return pixel/zoom+top},
    contains(x,z,margin=0){const dx=x-halfWidth,dz=z-halfHeight;return radius===null?Math.abs(dx)<=halfWidth+margin&&Math.abs(dz)<=halfHeight+margin:dx*dx+dz*dz<=(radius+margin)**2},
    // Keep the same Canvas transforms rather than baking coordinates into
    // artwork, which would alter line widths, geometry and rounding.
    transform(ctx){ctx.translate(halfWidth,halfHeight);if(playerUp)ctx.rotate(angle);if(zoom!==1)ctx.scale(zoom,zoom);if(cx||cz)ctx.translate(-cx,-cz)},
    worldTransform(ctx){if(playerUp)ctx.rotate(angle);if(zoom!==1)ctx.scale(zoom,zoom);if(playerUp||cx||cz)ctx.translate(-cx,-cz)},
  })
}

// Visit only host-authorized markers. Scalar values avoid exposing mutable
// actor objects or allocating marker wrappers per animation frame. Hosts may
// set a budget or filter at their cadence; unvisited markers are not retained.
export function mapMarkers(source,category,emit,{visible=null,budget=Infinity}={}){
  if(!(budget>=0)||(!Number.isInteger(budget)&&budget!==Infinity))throw Error('Invalid marker budget')
  let count=0
  for(const marker of source){
    if(count>=budget)break
    if(visible&&!visible(marker))continue
    if(!Number.isFinite(marker.x)||!Number.isFinite(marker.z))continue
    emit(category,marker.id??null,marker.x,marker.z,marker.yaw??0)
    count++
  }
  return count
}

// Immutable static data cache scoped by the field/model identity; new terrain
// seed or region naturally misses. The caller handles presentation cadence.
export function mapLayerCache(){
  const layers=new WeakMap()
  return Object.freeze({
    get(key,create,revision=undefined){
      const previous=layers.get(key)
      if(previous&&Object.is(previous.revision,revision))return previous.value
      const value=create()
      layers.set(key,{revision,value})
      return value
    },
    invalidate(key){return layers.delete(key)},
  })
}
