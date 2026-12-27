import { clamp } from './physics.js'
import { validatedPreferences } from './preferences.js'

export function stick(x, y, dead = 0.16, curve = 1) {
  const r = Math.hypot(x, y)
  if (!r || r <= dead) return [0, 0]
  const gain = clamp((r - dead) / (1 - dead), 0, 1) ** curve / r
  return [x * gain, y * gain]
}
export function controller() {
  const defaults={dead:0.16,gain:1,curve:1.55,invert:false,vibration:true}
  let saved=null
  try{saved=JSON.parse(localStorage.getItem('travessia.pad'))}catch{}
  const config=validatedPreferences(defaults,saved,{dead:{min:.03,max:.45},gain:{min:.25,max:2.5},curve:{min:1,max:2.5}})
  let device,
    previous = 0,
    held = 0
  const state = {
    config,
    x: 0,
    z: 0,
    look: 0,
    tilt: 0,
    down: (i) => !!(held & (1 << i)),
    pressed: (i) => !!(held & ~previous & (1 << i)),
    sample(pads) {
      if (!pads) {
        try {
          pads = navigator.getGamepads?.() ?? []
        } catch {
          pads = []
        }
      }
      previous = held
      held = 0
      state.x = state.z = state.look = state.tilt = 0
      const pad = Array.from(pads).find((p) => p?.connected && p.mapping === 'standard')
      if (!pad) {
        device = null
        return state
      }
      device = pad
      for (let i = 0; i < pad.buttons.length; i++) if (pad.buttons[i].pressed) held |= 1 << i
      const [x, z] = stick(pad.axes[0], -pad.axes[1], config.dead)
      const [a, b] = stick(pad.axes[2], pad.axes[3], config.dead, config.curve)
      Object.assign(state, {
        x,
        z,
        look: a * config.gain,
        tilt: b * config.gain * (config.invert ? 1 : -1),
      })
      return state
    },
    pulse(power = 0.4, duration = 110) {
      if (!config.vibration) return
      try {
        device?.vibrationActuator
          ?.playEffect('dual-rumble', {
            duration,
            strongMagnitude: power,
            weakMagnitude: power * 0.65,
          })
          ?.catch(() => {})
      } catch {}
    },
    menu(root = document) {
      if (!held || held === previous) return
      const buttons = [...root.querySelectorAll('button:enabled')].filter(
        (b) => b.getClientRects().length,
      )
      if (!buttons.length) return
      let i = buttons.indexOf(document.activeElement)
      if (state.pressed(0)) buttons[Math.max(0, i)].click()
      else if (state.pressed(12) || state.pressed(13)) {
        i = (i + (state.pressed(12) ? -1 : 1) + buttons.length) % buttons.length
        buttons[i].focus()
      }
    },
    settings() {
      const dialog = document.createElement('dialog')
      dialog.style.cssText =
        'background:#152026;color:#f7eddf;border:1px solid #827355;padding:26px;width:min(420px,90vw);font:16px system-ui;max-height:90vh;overflow:auto;margin:auto'
      const title = document.createElement('h2')
      title.textContent = 'Controle analógico'
      dialog.append(title)
      for (const [key, label, min, max] of [
        ['dead', 'Zona morta', 0.03, 0.45],
        ['gain', 'Sensibilidade', 0.25, 2.5],
        ['curve', 'Curva da câmera', 1, 2.5],
        ['invert', 'Inverter vertical'],
        ['vibration', 'Vibração'],
      ]) {
        const row = document.createElement('label'),
          input = document.createElement('input'),
          value = document.createElement('span')
        row.style.cssText =
          'display:flex;justify-content:space-between;align-items:center;gap:8px;padding:12px 0'
        if (max) Object.assign(input, { type: 'range', min, max, step: 0.01, value: config[key] })
        else Object.assign(input, { type: 'checkbox', checked: config[key] })
        input.style.cssText = 'width:auto;accent-color:#e7c88c'
        const show = () => (value.textContent = label + (max ? ' ' + config[key].toFixed(2) : ''))
        input.oninput = () => {
          config[key] = max ? +input.value : input.checked
          show()
          try {
            localStorage.setItem('travessia.pad', JSON.stringify(config))
          } catch {}
        }
        show()
        row.append(value, input)
        dialog.append(row)
      }
      const close = document.createElement('button')
      close.textContent = 'Concluir'
      close.onclick = () => dialog.close()
      close.style.cssText = 'color:white;background:#36464a;padding:10px;cursor:pointer'
      dialog.append(close)
      dialog.onclose = () => dialog.remove()
      document.body.append(dialog)
      dialog.showModal()
    },
  }
  return state
}
