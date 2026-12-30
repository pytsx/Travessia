import { mapProjection, mapMarkers, mapLayerCache } from '@travessia/engine'
import { exit, clamp } from './mundo.js'
import {climateMapLegend,paintClimateMap} from './carta-clima.js'

const staticTerrain=mapLayerCache()
const projection=mapProjection({width:560,height:560,scale:5})

// The compass is always north-up. Sample the same elevation field as movement.
export function chart(g,{layer='terrain',snapshot=null}={}) {
  const map = document.createElement('canvas')
  map.width = map.height = 560
  const legend=climateMapLegend(layer,snapshot)
  map.setAttribute('aria-label', legend?'Mapa de '+legend.label.toLowerCase()+' com sua posição, ponte, passagem e objetivo':'Mapa topográfico com sua posição, ponte, passagem e objetivo')
  const c = map.getContext('2d'),
    f = g.field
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
  })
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
  return map
}
