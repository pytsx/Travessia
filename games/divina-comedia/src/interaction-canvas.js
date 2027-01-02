const gold = '#edc88a'
const cream = '#fff2d9'
const circle = Math.PI * 2

export function interactionCanvas() {
  const layer = document.createElement('canvas')
  layer.id = 'game-context'
  layer.hidden = true
  const ctx = layer.getContext('2d')
  document.body.append(layer)
  let panel, wheel, bounds, selected = 0, cells = [], hint = '', controls = '', marked = false
  let longPress, last = '', placement, gesture, pointer

  function text(value, x, y, size, color = cream, align = 'left', maxWidth) {
    ctx.font = size + 'px system-ui, sans-serif'
    ctx.fillStyle = color
    ctx.textAlign = align
    ctx.textBaseline = 'middle'
    ctx.fillText(value, x, y, maxWidth)
  }

  function box(x, y, w, h, fill, stroke) {
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, 9)
    ctx.fillStyle = fill
    ctx.fill()
    if (stroke) { ctx.strokeStyle = stroke; ctx.stroke() }
  }

  function lines(value, width) {
    ctx.font = '15px system-ui, sans-serif'
    const result = []
    let row = ''
    for (const word of value.split(/\s+/)) {
      const next = row ? row + ' ' + word : word
      if (row && ctx.measureText(next).width > width) { result.push(row); row = word }
      else row = next
    }
    if (row) result.push(row)
    return result
  }

  function draw(force = false) {
    const w = innerWidth, h = innerHeight, ratio = Math.min(2, devicePixelRatio)
    const stamp = [w, h, ratio, hint, controls, marked].join('/')
    if (!force && stamp === last) return
    last = stamp
    layer.hidden = !panel && !wheel && !hint && !placement
    if (layer.hidden) return
    const width = Math.round(w * ratio), height = Math.round(h * ratio)
    if (layer.width !== width || layer.height !== height) {
      layer.width = width
      layer.height = height
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.clearRect(0, 0, w, h)
    cells = []
    bounds = null
    if (panel) {
      ctx.fillStyle = '#090b10aa'
      ctx.fillRect(0, 0, w, h)
      const inventory=panel.id==='backpack'
      const cols = w < 520 ? 3 : 4
      const rows = Math.ceil(panel.items.length / cols)
      const width = Math.min(w - 24,inventory?cols*84+40:642), x = (w - width) / 2
      const message = panel.message ? lines(panel.message,width-40) : []
      const extra = message.length ? 14 + message.length * 21 : 0
      const size = Math.min(inventory?(width-40)/cols:82, Math.max(36, (h - 178 - extra) / rows))
      const height = 158 + extra + rows * size
      const y = Math.max(5, (h - height) / 2), cellWidth = inventory?size:(width - 40) / cols
      bounds = {x,y,w:width,h:height}
      box(x, y, width, height, '#12161bf8', '#8d7551')
      text(panel.title, x + 20, y + 29, 24, gold)
      text(panel.note, x + 20, y + 58, 12, '#c9bca7', 'left', width - 40)
      const portrait = panel.portrait
      if (portrait?.image.naturalWidth) {
        const {image,index} = portrait, size = image.naturalWidth / 3
        ctx.drawImage(image,index%3*size,Math.floor(index/3)*size,size,size,x+width-74,y+12,54,54)
      }
      message.forEach((line,i) => text(line,x+20,y+85+21*i,15))
      panel.items.forEach((item, i) => {
        const left = x + 20 + i % cols * cellWidth
        const top = y + 79 + extra + Math.floor(i / cols) * size
        box(left, top, cellWidth - 6, size - 6, selected === i ? '#63422c' : '#22262d',
          selected === i ? gold : '#6b604d')
        if(inventory){
          slotIcon(item,left+(cellWidth-6)/2,top+(size-6)*.38)
          text(item.count ?? '',left+cellWidth-13,top+size-15,12,gold,'right')
          text(item.label,left+5,top+size-15,11,cream,'left',cellWidth-30)
        }else{
          text(item.icon, left + 10, top + (size - 6) * .30, 15, gold)
          text(item.count ?? '', left + cellWidth - 15, top + (size - 6) * .30, 14, gold, 'right')
          text(item.label, left + 10, top + (size - 6) * .73, 13, cream, 'left', cellWidth - 26)
        }
        cells.push({x:left, y:top, w:cellWidth - 6, h:size - 6})
      })
      const item = panel.items[selected]
      text(item?.detail ?? '', x + 20, y + height - 50, 13, cream, 'left', width - 40)
      const help = matchMedia('(pointer: coarse)').matches ?
        'Toque para selecionar · Segure para ações · Toque fora para voltar' :
        inventory?'Clique ou arraste a muda · Direito opções · Esc voltar':
          'Esquerdo selecionar · Direito ações · Esc voltar'
      text(help, x + 20, y + height - 23, 12, '#c9bca7', 'left', width - 40)
    } else if (hint && !wheel) {
      const width = Math.min(380, w - 18), y=placement?h-74:h/2+37
      box((w - width) / 2,y,width,controls?43:28,'#111419e8',marked?gold:'#776347')
      text(hint,w/2,y+13,13,cream,'center',width-14)
      if(controls)text(controls,w/2,y+30,11,gold,'center')
    }
    if (wheel) drawWheel(w, h)
  }

  function slotIcon(item,x,y){
    if(item.id==='sapling'||item.id==='herb'){
      ctx.strokeStyle='#c4aa72'
      ctx.lineWidth=2
      ctx.beginPath();ctx.moveTo(x,y+12);ctx.quadraticCurveTo(x-3,y+1,x+3,y-12);ctx.stroke()
      for(const [dx,dy,angle] of [[-7,-2,.55],[8,-8,-.62]]){
        ctx.fillStyle=dx<0?'#779957':'#a3bb6d'
        ctx.beginPath();ctx.ellipse(x+dx,y+dy,9,4,angle,0,circle);ctx.fill()
      }
    }else text(item.icon,x,y,25,gold,'center')
  }

  function geometry(w = innerWidth, h = innerHeight) {
    const r = Math.min(145, w * .46, h * .44)
    const fit = (v, span) => Math.max(r + 4, Math.min(span - r - 4, v))
    return {r, x:fit(wheel.x,w), y:fit(wheel.y,h)}
  }

  function drawWheel(w, h) {
    const {r, x, y} = geometry(w,h)
    const single = wheel.actions.length === 1
    const step = single ? Math.PI * .78 : circle / wheel.actions.length
    ctx.fillStyle = '#05070955'
    ctx.fillRect(0, 0, w, h)
    ctx.save()
    ctx.translate(x,y)
    ctx.beginPath()
    ctx.arc(0,0,single ? r*.37 : r,0,circle)
    ctx.fillStyle = '#111419'
    ctx.fill()
    wheel.actions.forEach((action, i) => {
      const a = step * i - Math.PI / 2
      ctx.beginPath()
      ctx.arc(0,0,r-2,a-step/2+.009,a+step/2-.009)
      ctx.arc(0,0,r*.37,a+step/2-.009,a-step/2+.009,true)
      ctx.closePath()
      ctx.fillStyle = i === wheel.pick && !action.disabled ? '#70442c' : '#22262d'
      ctx.fill()
      ctx.strokeStyle = '#8d7551'
      ctx.stroke()
      text(action.label, Math.cos(a)*r*.69, Math.sin(a)*r*.69, 12,
        action.disabled ? '#a29a8d' : cream, 'center', r*.79)
    })
    text(wheel.title,0,-8,13,gold,'center',r*.64)
    text('Cancelar',0,10,11,'#c9bca7','center')
    const detail = wheel.actions[single ? 0 : wheel.pick]?.detail
    if (detail) {
      const width = Math.min(w-16, r*2)
      box(-width/2, single ? r*.49 : r-35, width, 28, '#101318')
      text(detail,0,(single ? r*.49 : r-35)+14,11,cream,'center',width-12)
    }
    ctx.restore()
  }

  function closeWheel() {
    wheel = null
    delete layer.dataset.actions
  }

  function openActions(item, x, y, back) {
    if (!item.actions?.length) return
    wheel = {title:item.label, actions:item.actions, x, y, back, pick:-1}
    layer.dataset.actions = item.id
    draw(true)
  }

  function hit(e) {
    const {x,y,r} = geometry()
    const dx = e.clientX-x, dy = e.clientY-y, radius = Math.hypot(dx,dy)
    const n = wheel.actions.length
    if (radius < r*.37 || radius > r) return -1
    const angle = Math.atan2(dx,-dy)
    if (n === 1) return Math.abs(angle) <= Math.PI*.39 ? 0 : -1
    return (Math.round(angle*n/circle)+n)%n
  }

  function activate(index) {
    const action = wheel.actions[index]
    if (action?.disabled) return
    const back = wheel.back
    closeWheel()
    draw(true)
    if (action) action.run()
    else back?.()
  }

  const contains = ({x,y,w,h}, e) => e.clientX >= x && e.clientX < x+w && e.clientY >= y && e.clientY < y+h

  layer.addEventListener('contextmenu', e => e.preventDefault())
  layer.addEventListener('pointerdown', e => {
    e.preventDefault()
    if(placement){
      if(e.button===2)placement.back()
      if(e.button===0)placement.commit(e)
      return
    }
    if (wheel) {
      if (e.button === 0) activate(hit(e))
      if (e.button === 2) activate(-1)
      return
    }
    const i = cells.findIndex(cell => contains(cell,e))
    if (i < 0) {
      if (e.button === 0 && bounds && !contains(bounds,e)) panel.back()
      return
    }
    selected = i
    draw(true)
    const item=panel.items[i]
    if(e.button===0&&item.place){
      gesture={id:e.pointerId,item,x:e.clientX,y:e.clientY,drag:false}
      layer.setPointerCapture(e.pointerId)
      return
    }
    if (e.button === 2) openActions(panel.items[i],e.clientX,e.clientY)
    if (e.pointerType === 'touch') {
      const current = panel
      longPress = setTimeout(() => {
        if (panel === current) openActions(panel.items[i],e.clientX,e.clientY)
      },480)
    }
  })
  layer.addEventListener('pointermove', e => {
    if(gesture?.id===e.pointerId&&!gesture.drag&&Math.hypot(e.clientX-gesture.x,e.clientY-gesture.y)>=8){
      gesture.drag=true
      gesture.item.place(e)
    }
    if(placement){pointer=e;placement.preview(e);return}
    if (wheel && wheel.pick !== hit(e)) { wheel.pick = hit(e); draw(true) }
  })
  layer.addEventListener('pointerup',e=>{
    if(gesture?.id!==e.pointerId)return
    const {item,drag}=gesture
    gesture=null
    if(drag)placement?.commit(e)
    else item.place()
  })
  layer.addEventListener('pointercancel',e=>{
    if(gesture?.id!==e.pointerId)return
    gesture=null
    placement?.back()
  })
  for (const event of ['pointerup','pointercancel','pointerleave']) layer.addEventListener(event, () => clearTimeout(longPress))

  return {
    get active() { return !!(panel || wheel || placement) },
    place(config,where) {
      closeWheel()
      placement=config
      pointer=where
      panel=null
      layer.dataset.panel='placement'
      layer.classList.add('capturing','placing')
      draw(true)
    },
    show(config) {
      closeWheel()
      panel = config
      selected = 0
      layer.dataset.panel = config.id
      if (config.message) layer.dataset.message = config.message
      else delete layer.dataset.message
      layer.classList.add('capturing')
      draw(true)
    },
    focus(value = '', instructions = '', isSelected = false) {
      if (hint !== value) layer.dataset.focus = value
      hint = value
      controls = instructions
      marked = isSelected
      draw()
    },
    keydown(e) {
      if(placement){
        if(e.code==='Escape'||e.code==='KeyR'){if(!e.repeat)placement.back();return true}
        if(e.code==='Enter'&&!e.repeat&&pointer)placement.commit(pointer)
        const dx=Number(e.code==='ArrowRight')-Number(e.code==='ArrowLeft')
        const dy=Number(e.code==='ArrowDown')-Number(e.code==='ArrowUp')
        if(pointer&&(dx||dy)){
          pointer={clientX:pointer.clientX+dx*16,clientY:pointer.clientY+dy*16}
          placement.preview(pointer)
        }
        return true
      }
      if (!wheel && !panel) return false
      if (e.code === 'Escape' || e.code === 'KeyR' && panel?.id === 'backpack') {
        if (e.repeat) return true
        if (wheel) activate(-1)
        else panel.back()
      } else if (e.code === 'Enter' || e.code === 'ContextMenu' || e.shiftKey && e.code === 'F10') {
        if (e.repeat) return true
        if (wheel) activate(wheel.pick)
        else if(e.code==='Enter'&&panel.items[selected].place){
          panel.items[selected].place()
        }else {
          const cell = cells[selected]
          openActions(panel.items[selected],cell.x+cell.w/2,cell.y+cell.h/2)
        }
      } else {
        const shift = {ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1}[e.code]
        if (shift && wheel) {
          const n = wheel.actions.length
          wheel.pick = wheel.pick < 0 ? (shift > 0 ? 0 : n - 1) : (wheel.pick + shift + n) % n
        }
        if (shift && !wheel) selected = (selected+shift+panel.items.length)%panel.items.length
        if (shift) draw(true)
      }
      return true
    },
    clear() {
      closeWheel()
      panel = null
      placement = gesture = pointer = null
      hint = ''
      delete layer.dataset.panel
      delete layer.dataset.message
      delete layer.dataset.focus
      layer.classList.remove('capturing','placing')
      draw(true)
    },
  }
}
