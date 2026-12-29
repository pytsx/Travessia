# Menu inicial de jogo (opcional)

The authored world may include a version-1 menu:

```json
{
  "version": 1,
  "title": "Vigília",
  "subtitle": "Explore o mundo",
  "startLabel": "Jogar",
  "replayLabel": "Jogar novamente",
  "help": {
    "label": "Como jogar",
    "text": "WASD move · Espaço pula · E interage",
    "backLabel": "Voltar"
  }
}
```

The optional document property is `sessionMenu`. Omit it (or remove the
menu in Components → Menu inicial do jogo) to retain the original exported
HTML direct-play behavior. `help` may be `null`; labels are bounded,
plain text and never HTML, scripts or arbitrary action names.

Studio validates the complete candidate before its existing history edit,
uses the existing undo/redo/save/load/HTML export paths, and preserves the
document while playing. The editor's own Play always remains direct play.

The normal published HTML mounts the same declared menu only when the
property exists. The presentation adapter resolves explicitly registered
start/help/back capabilities. Start calls the existing native player entry.
Escape or the existing exit button tears down that player and returns to
the menu. Replay calls the existing world refresh and native entry to reset
actual simulation, player spawn and operations; it is not a retained-state
resume. The legacy untouched export does not gain a start screen. No extra
physics, input, animation loop, state authority or save system is introduced.

Reproduction after the production Studio build:

```sh
CHROME_BIN=/path/to/chromium node studio/workspace/session-menu-authoring-browser.mjs
```

The fixture exercises authoring, invalid edit denial, undo/redo, JSON
save/reopen, ordinary offline HTML export, Help/Back, trusted native
movement and accepted checkpoint, Escape, and actual replay/reset of
position, tick and objective progress. The same document without
`sessionMenu` must still start directly. Native proof is required before
claiming the editor/export integration as tested; focused CPU tests cover
schema, history and presentation ports independently.
