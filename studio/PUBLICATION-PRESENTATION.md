# Apresentação do jogo publicado

The optional world property `publicationProfile` independently controls
presentation of the ordinary standalone HTML. It is not a game session,
save, progression or rendering profile.

```json
{
  "version": 1,
  "title": "Vigília",
  "mode": "clean",
  "showControls": false
}
```

Author in Components → Apresentação do jogo. The title is bounded literal
text, used for the browser tab and existing exported header. If an authored
`sessionMenu` is also present, its headline remains independent. The
optional property is validated before the existing history edit and
roundtrips through the existing world save/reopen/export. Remove the profile
to retain the legacy exported experience.

- **Clean** explicitly suppresses technical world/player coordinates,
  motion diagnostics, audio diagnostics, performance, transition and
  navigation readouts, as well as ordinary technical status messages.
  Native interaction hints lose only internal object IDs; objective
  title/progress/hold duration remain from the existing accepted runtime,
  without raw event/tick commentary.
- **Diagnostic** retains the original technical presentation.
- The controls legend can be independently enabled or disabled. Neither
  mode suppresses actual authored HUD, objective/interaction feedback,
  runtime errors, or explicit audio enable/mute.
- The editor always retains its diagnostics. Omitted profiles preserve
  legacy direct play and presentation; no new state machine, save, input,
  simulation, HUD or operation runtime has been created.

Native verification (after the normal production game and Studio builds):

```sh
CHROME_BIN=/path/to/chromium node studio/workspace/publication-presentation-browser.mjs
```

The fixture compares the same authored world in the editor, legacy,
diagnostic, clean and clean+authored-menu standalone HTML. It checks actual
accepted checkpoint/goal progress, actual movement, explicitly enabled
native audio, safe literal title, unchanged embedded document, and measured
bottom-overlay geometry. Runtime errors are kept visible by the policy and
CSS; the normal flow is expected to generate no errors, not fabricate one.

Focused CPU tests validate strict schema, history/no-op/undo/reset, role
policy and exact diagnostic text parity against the existing accepted
operation trace. Native browser proof is required before release.
