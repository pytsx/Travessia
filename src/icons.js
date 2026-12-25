const icons = {
  sword: 'M4 20 8 16M3 14l7 7M7 11 17 2h5l-1 5-10 10M10 14l8-9',
  compass:
    'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM16 7l-2 7-7 3 3-7zM12 2V0m0 24v-2M0 12h2m20 0h2',
  tune: 'M3 5h5m4 0h9M3 12h11m4 0h3M3 19h4m4 0h10M8 5a2 2 0 1 0 4 0 2 2 0 1 0-4 0M14 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0M7 19a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  book: 'M12 6Q7 2 2 4v15q5-2 10 2 5-4 10-2V4q-5-2-10 2v15',
  expand: 'M8 3H3v5m13-5h5v5M3 16v5h5m8 0h5v-5',
  sound: 'M11 3 5 8H2v8h3l6 5zM15 8q4 4 0 8m3-11q7 7 0 14',
  mute: 'M11 3 5 8H2v8h3l6 5zM16 9l6 6m0-6-6 6',
  close: 'M5 5l14 14M5 19 19 5',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  fire: 'M12 2C16 9 4 9 5 16a7 7 0 0 0 14-2q-.2-3-3-6 0 3-2 4 2-6-2-10Zm0 12q-5 7 0 7t0-7',
  ice: 'M12 1v22M3 7l18 10M3 17 21 7M9 4l3 3 3-3M9 20l3-3 3 3M4 11l3-1-1-4M18 18l-1-4 4-1M4 13l3 1-1 4M18 6l-1 4 4 1',
  heal: 'M12 1 9 9l-8 3 8 3 3 8 3-8 8-3-8-3zM4 4l3 3m10 10 3 3M4 20l3-3M17 7l3-3',
  dash: 'M2 12h17m-7-7 8 7-8 7M4 6l6 6-6 6',
  soul: 'M12 1 5 8l7 15 7-15zM12 1v22M5 8l7 4 7-4',
}
export const icon = (id) =>
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + icons[id] + '"/></svg>'
export const crest =
  '<svg viewBox="0 0 180 90"><circle cx="90" cy="39" r="28"/><circle cx="90" cy="39" r="24"/><path d="M90 2v84m-3-71 3-12 3 12-3 52zM57 39h66M1 39h43l6-4 6 4-6 4-6-4M179 39h-43l-6 4-6-4 6-4 6 4M78 53l12 5 12-5m-12 4-6 10 6 10 6-10-6-10M55 5l63 64m7-64L62 69"/><path d="M76 22 90 7l14 15-14 28zM71 44l19-32 19 32z"/></svg>'
