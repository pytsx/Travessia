import { mapProjection,mapMarkers } from '@travessia/engine'
import { ice,liner,refuge,pickupRadius } from './voyage.js'

const projection=mapProjection({width:320,height:320,playerUp:true,radius:153})

export function drawRadar(c,g) {
  const p = g.boat
  projection.view(p)
  c.clearRect(0, 0, 320, 320)
  c.save()
  c.translate(160, 160)
  function dot(x, z, r, color) {
    c.fillStyle = color
    c.beginPath()
    c.arc(x, z, r, 0, Math.PI * 2)
    c.fill()
  }
  dot(0, 0, 153, '#021522bc')
  c.clip()
  c.strokeStyle = '#f2d09877'
  c.lineWidth = 2
  for (const r of [151, 102, 51]) {
    c.beginPath()
    c.arc(0, 0, r, 0, Math.PI * 2)
    c.stroke()
  }
  c.save()
  projection.worldTransform(c)
  for (const o of ice) dot(o.x, o.z, o.r, '#98ccdf99')
  c.fillStyle = '#72929c'
  c.fillRect(liner.x - 67, liner.z - 8, 134, 16)
  c.fillRect(-106, 44, 6, 26)
  mapMarkers(g.pending,'rescue',(_,id,x,z)=>dot(x,z,4,'#fb815a'))
  dot(refuge.x, refuge.z, 4, '#72ffbe')
  c.strokeStyle = '#ffdd97'
  c.setLineDash([5, 5])
  c.beginPath()
  c.moveTo(p.x, p.z)
  c.lineTo(g.target.x, g.target.z)
  c.stroke()
  c.setLineDash([])
  c.beginPath()
  c.arc(g.target.x, g.target.z, g.pending.length ? pickupRadius : 10, 0, Math.PI * 2)
  c.stroke()
  c.restore()
  c.fillStyle = '#fff'
  c.beginPath()
  c.moveTo(0, -12)
  c.lineTo(-8, 8)
  c.lineTo(0, 5)
  c.lineTo(8, 8)
  c.fill()
  c.restore()
}
