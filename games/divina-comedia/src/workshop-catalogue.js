import { catalogueDrag } from '@travessia/engine/construction-catalogue'

export function workshopCatalogue(pieces, samples, {select,preview,leave,drop,over,available}) {
  const panel = document.createElement('aside')
  panel.id = 'workshop-catalogue'
  panel.setAttribute('aria-label','Catálogo de construção')
  const title = document.createElement('h2')
  title.textContent = 'Peças'
  const slots = document.createElement('div')
  slots.className = 'construction-slots'
  panel.append(title,slots)
  const drag = catalogueDrag({select,preview,leave,drop})
  const buttons = new Map()
  let selected, hidden

  for (const [kind,label] of Object.entries(pieces)) {
    const cost = kind === 'room' ? '6 lenhas por cômodo' : '1 lenha'
    const button = document.createElement('button')
    button.type = 'button'
    button.dataset.part = kind
    button.setAttribute('aria-label',label)
    button.title = label + ' · ' + cost
    const picture = samples[kind]?.image
    if (picture) {
      const image = new Image()
      image.alt = ''
      image.draggable = false
      image.src = picture
      button.append(image)
    }
    const name = document.createElement('span')
    name.textContent = label
    button.append(name)
    slots.append(button)
    buttons.set(kind,button)
    let dragged = false
    button.addEventListener('pointerdown', e => {
      if (!available() || !drag.begin(kind,e)) return
      dragged = false
      button.setPointerCapture(e.pointerId)
    })
    button.addEventListener('pointermove', e => {
      if (!drag.move(e,over(e))) return
      dragged = true
      panel.classList.add('dragging')
      e.preventDefault()
    })
    button.addEventListener('pointerup', e => {
      if (drag.end(e,over(e))) dragged = true
      panel.classList.remove('dragging')
    })
    button.addEventListener('lostpointercapture', e => {
      if (drag.cancel(e.pointerId)) dragged = true
      panel.classList.remove('dragging')
    })
    button.addEventListener('click', e => {
      if (available() && (!dragged || e.detail === 0)) select(kind)
    })
  }
  panel.addEventListener('contextmenu',e=>e.preventDefault())
  document.body.append(panel)
  return {
    sync(kind,contextOpen) {
      if (selected !== kind) {
        selected = kind
        for (const [id,button] of buttons) button.setAttribute('aria-pressed',String(id===kind))
      }
      if (hidden !== contextOpen) {
        hidden = contextOpen
        panel.hidden = contextOpen
      }
    },
    cancel() {
      drag.cancel()
      panel.classList.remove('dragging')
    },
    get dragging() { return drag.active },
    dispose() { panel.remove() },
  }
}
