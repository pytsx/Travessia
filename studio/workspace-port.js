// Native Lab boundary. Only the host owns document, assets, history and viewport.
// Snapshots are immutable values, never live references or UI labels.
const freeze = value => {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child)
    Object.freeze(value)
  }
  return value
}
export function workspacePort(read, handlers, argumentsFor = {}) {
  const listeners = new Set()
  let pending = false
  const snapshot = () => freeze(structuredClone(read()))
  const notify = () => {
    if (pending || !listeners.size) return
    pending = true
    queueMicrotask(() => {
      pending = false
      const state = snapshot()
      for (const listener of [...listeners]) listener(state)
    })
  }
  const command = (type, ...args) => {
    if (typeof type!=='string'||!Object.hasOwn(handlers, type)) throw Error('Comando do workspace desconhecido.')
    const validators=argumentsFor[type]??[]
    if(args.length!==validators.length||!validators.every((validate,i)=>validate(args[i])))
      throw Error('Argumentos do workspace inválidos.')
    return handlers[type](...args)
  }
  return {
    port: Object.freeze({
      version: 1, snapshot, command,
      subscribe(listener) {
        if (typeof listener !== 'function') throw Error('Observador inválido.')
        listeners.add(listener)
        return () => listeners.delete(listener)
      }
    }),
    notify
  }
}
