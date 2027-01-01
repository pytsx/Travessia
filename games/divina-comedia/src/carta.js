import { mapProjection, mapMarkers, mapLayerCache } from '@travessia/engine'
import { exit, clamp } from './mundo.js'
import {climateMapLegend,paintClimateMap} from './carta-clima.js'

const staticTerrain=mapLayerCache()
const projection=mapProjection({width:560,height:560,scale:5})

// The regional raster remains the same reference during a connection. Draw
// only the authored bridge ribbon in a separate inset: no extrapolation
// from a clamped terrain grid and no claim that a known span is resident.
function connectionInset(g) {
  const link=g.connection,route=link?.route,stations=route?.stations
  if(!link?.active||!Array.isArray(stations)||stations.length<2||
    ![link.origin,route.length,g.p.x,g.p.z,g.p.yaw].every(Number.isFinite)||route.length<=0||
    !stations.every(s=>[s.point?.x,s.point?.z,s.normal?.x,s.normal?.z,s.width].every(Number.isFinite)&&s.width>0))return null
  const player={x:g.p.x,z:g.p.z+link.origin}
  if(!Number.isFinite(player.z))return null
  const left=[],right=[]
  let minX=player.x,maxX=player.x,minZ=player.z,maxZ=player.z
  for(const s of stations){
    const {point:p,normal:n,width}=s,w=width/2
    const a=[p.x+n.x*w,p.z+n.z*w],b=[p.x-n.x*w,p.z-n.z*w]
    left.push(a);right.push(b)
    for(const [x,z] of [a,b]){
      minX=Math.min(minX,x);maxX=Math.max(maxX,x)
      minZ=Math.min(minZ,z);maxZ=Math.max(maxZ,z)
    }
  }
  // Pixel padding keeps both the heading arrow and the end labels in view.
  // Identical global positions produce identical zoom and marker after rebase.
  const panel={x:348,y:35,width:200,height:506},body={x:356,y:103,width:184,height:380}
  const scale=Math.min(body.width/(maxX-minX+18),body.height/(maxZ-minZ+24))
  const projection=mapProjection({width:body.width,height:body.height,scale,
    x:(minX+maxX)/2,z:(minZ+maxZ)/2})
  const pixel=(x,z)=>{const p=projection.project(x,z);return [body.x+p.x,body.y+p.z]}
  return {panel,route,stations,left,right,player,pixel,progress:clamp(Number.isFinite(link.progress)?link.progress/route.length:0,0,1)}
}
function paintConnectionInset(c,g,inset){
  const {panel,stations,left,right,player,pixel,progress}=inset
  c.save()
  c.fillStyle='#1b2931';c.fillRect(panel.x,panel.y,panel.width,panel.height)
  c.strokeStyle='#dbc49c';c.lineWidth=1.5;c.strokeRect(panel.x,panel.y,panel.width,panel.height)
  c.font='bold 14px serif';c.fillStyle='#fff4db'
  c.fillText('Trajeto conhecido',panel.x+12,panel.y+22)
  c.font='12px sans-serif'
  c.fillText('Carta ao fundo: referência',panel.x+12,panel.y+40)
  c.fillText('Não indica residência',panel.x+12,panel.y+56)
  const polygon=[...left,...right.slice().reverse()]
  c.beginPath()
  polygon.forEach(([x,z],i)=>{const p=pixel(x,z);if(i)c.lineTo(...p);else c.moveTo(...p)})
  c.closePath();c.fillStyle='#bfad87';c.fill();c.strokeStyle='#f1deb7';c.lineWidth=1;c.stroke()
  c.beginPath()
  stations.forEach(({point:p},i)=>{const at=pixel(p.x,p.z);if(i)c.lineTo(...at);else c.moveTo(...at)})
  c.strokeStyle='#655943';c.lineWidth=1;c.setLineDash([3,3]);c.stroke();c.setLineDash([])
  const ends=[['Origem',stations[0].point],['Destino',stations.at(-1).point]]
  for(const [label,p] of ends){
    const [x,z]=pixel(p.x,p.z)
    c.beginPath();c.arc(x,z,3.5,0,2*Math.PI);c.fillStyle='#f9f0d5';c.fill()
    c.fillStyle='#fff4db';c.font='12px sans-serif'
    c.fillText(label,clamp(x+6,panel.x+8,panel.x+panel.width-54),z+4)
  }
  const [x,z]=pixel(player.x,player.z)
  c.save();c.translate(x,z);c.rotate(g.p.yaw)
  c.beginPath();c.moveTo(0,-7);c.lineTo(5,5);c.lineTo(0,3);c.lineTo(-5,5);c.closePath()
  c.fillStyle='#fff';c.strokeStyle='#132d42';c.lineWidth=1.5;c.stroke();c.fill();c.restore()
  c.font='bold 12px sans-serif';c.fillStyle='#fff4db'
  c.fillText('Você',clamp(x+8,panel.x+8,panel.x+panel.width-32),z-8)
  c.fillText('Ponte · '+Math.round(progress*100)+'%',panel.x+12,panel.y+panel.height-18)
  c.restore()
}

// The compass is always north-up. Sample the same elevation field as movement.
export function chart(g,{layer='terrain',snapshot=null}={}) {
  const map = document.createElement('canvas')
  map.width = map.height = 560
  const legend=climateMapLegend(layer,snapshot),inset=connectionInset(g)
  map.setAttribute('aria-label', inset?'Carta regional de referência e trajeto conhecido da ponte com sua posição; não indica residência':legend?'Mapa de '+legend.label.toLowerCase()+' com sua posição, ponte, passagem e objetivo':'Mapa topográfico com sua posição, ponte, passagem e objetivo')
  const c = map.getContext('2d'),
    f = g.field
  // A normal regional field is immutable for its identity. The optional
  // heightfield visit intentionally keeps a stable facade through commits;
  // only its actual owner's committed revision invalidates the raster.
  const visit=g.heightfieldVisit
  const terrainRevision=visit?.field===f&&visit.receiver?.field===f?visit.receiver.revision:undefined
  const image = staticTerrain.get(f,()=>{
    const image = c.createImageData(560, 560)
    for (let j = 0; j < 560; j++)
      for (let k = 0; k < 560; k++) {
        const x = projection.sampleX(k),
          z = projection.sampleZ(j),
          y = f.bed(x, z)
        const light = clamp(0.75 + (y - f.bed(x - 0.5, z - 0.5)) * 0.56 + 0.008 * y, 0.3, 1.28)
        const contour = Math.abs(y / 2 - Math.round(y / 2)) < 0.027 ? 0.72 : 1
        const wet = f.depth(x, z) > 0
        const value = wet ? [49, 117, 139] : [174, 148, 102]
        const index = (j * 560 + k) * 4
        for (let b = 0; b < 3; b++) image.data[index + b] = value[b] * light * (wet ? 1 : contour)
        image.data[index + 3] = 255
      }
    return image
  },terrainRevision)
  c.putImageData(image, 0, 0)
  if(legend)paintClimateMap(c,layer,snapshot,projection,document)
  c.save()
  projection.transform(c)
  c.fillStyle = '#24251e85'
  for (const o of g.obstacles) {
    c.beginPath()
    c.arc(o.x, o.z, o.r, 0, Math.PI * 2)
    c.fill()
  }
  c.strokeStyle = '#ffedbaae'
  c.lineWidth = 0.42
  c.setLineDash([1, 0.7])
  c.beginPath()
  for (let z = -43; z <= 43; z++) c.lineTo(f.path(z), z)
  c.stroke()
  c.setLineDash([])
  c.fillStyle = '#3b261c'
  c.fillRect(-2.1, f.crossing - 8, 4.2, 16)
  c.fillStyle = '#dcc39b'
  c.fillRect(-1.6, f.crossing - 8, 3.2, 16)
  c.lineWidth = 0.45
  c.strokeStyle = '#181a1e'
  function dot(x,z,fill,size) {
    c.beginPath()
    c.arc(x,z, size, 0, 2 * Math.PI)
    c.fillStyle = fill
    c.fill()
    c.stroke()
  }
  dot(exit.x,exit.z, '#f9f4de', 1.5)
  mapMarkers(g.items,'objective',(_,id,x,z)=>dot(x,z,'#f4cf6a',0.98),{visible:p=>!p.taken})
  mapMarkers(g.friends,'ally',(_,id,x,z)=>dot(x,z,'#88f4d7',1))
  const goal = g.target
  if (goal) {
    c.beginPath()
    c.arc(goal.x, goal.z, 2.36, 0, Math.PI * 2)
    c.strokeStyle = '#291d10'
    c.lineWidth = 1.12
    c.stroke()
    c.strokeStyle = '#ffe287'
    c.lineWidth = 0.65
    c.stroke()
  }
  c.translate(g.p.x, g.p.z)
  c.rotate(g.p.yaw)
  c.beginPath()
  c.moveTo(0, -2.8)
  c.lineTo(1.85, 2)
  c.lineTo(0, 1.3)
  c.lineTo(-1.85, 2)
  c.closePath()
  c.fillStyle = '#fff'
  c.strokeStyle = '#132d42'
  c.stroke()
  c.fill()
  c.restore()
  c.fillStyle = legend?'#fff8e9':'#191d22'
  c.font = 'bold 16px serif'
  if(legend){c.strokeStyle='#172531';c.lineWidth=3;c.strokeText('N',272,22);c.strokeText('20 m',45,524)}
  c.fillText('N', 272, 22)
  c.fillRect(18, 532, 100, 3)
  c.fillText('20 m', 45, 524)
  if(inset)paintConnectionInset(c,g,inset)
  return map
}
