# Declarative HUD binding v1

This is a small presentation capability, not another game runtime or UI
framework. Games retain their semantic state, formatting, layout, styles,
input, accessibility roles and authority. The engine compiles a declarative
mapping once against the host's real DOM and applies complete snapshots
inside the host's existing render call. The current implementation never
creates markup or receives scripts.

```js
const view=createHudBindings(root,{
  version:1,
  bindings:[
    {id:'title',selector:'#title',kind:'text'},
    {id:'ready',selector:'#title',kind:'class',className:'ready'},
    {id:'bar',selector:'#resource > i',kind:'percent'},
    {id:'visible',selector:'#hint',kind:'visible'}
  ]
})
view.apply({title:'A localized host string',ready:true,bar:74.5,visible:false})
```

Validation is bounded: 1–128 unique identifiers, at most 128 characters in
each selector, only four writable field types, finite percentages in 0–100,
bounded literal text, boolean visibility/classes. An authored spec must
resolve each selector to exactly one stable DOM element within the root and cannot bind the
same property twice, including selector aliases. A text target must be a
leaf (an existing accessible structure is not silently replaced). Any invalid
field, missing or extra identifier or detached target fails before a snapshot changes any field.
The plan is frozen and JSON round-trippable. The adapter writes only changed
properties, including CSS serialization normalization, and corrects
independent external edits rather than keeping a stale cache. It owns no
animation clock, interval, event listeners or GPU resources.

The Divina and Titanic consumer specs intentionally keep formatting and
rules in their host. Divina maps eight stable mission/status fields including three
resource bars; Titanic maps ten stable mission/navigation/integrity/visibility
fields. Existing boss layout, spell slot structure, world pointer projection,
radar drawing, interaction button and all other specialized fields remain
host responsibilities for this first slice. Existing HTML/CSS remain exactly
unchanged.

## Verification

```sh
node --test tests/hud-bindings.test.mjs
node tools/build.mjs divina-comedia titanic
node tools/build.mjs --test divina-comedia titanic
CHROME_BIN=/path/to/chromium node tools/hud-bindings-browser.mjs
```

The browser fixture uses both actual game menus and trusted movement,
freezes the same real simulation state, then compares migrated fields with
their exact previous DOM assignments. A screenshot of the same frozen
presentation before/after the legacy oracle must match. Repeated snapshots
must write zero bound properties. Both production HTML files also run offline
through the ordinary menu with no test API. This is a same-state oracle,
not a rebuilt historic version of either game's entire UI.

## Studio follow-up (not implemented by v1)

A Studio authoring document should store layout elements (bounded IDs,
existing component kinds, accessibility metadata and explicit placement),
field names with types, bindings to those authored elements, and the
validated v1 plan. Selector strings generated from the document should be
internal; imported user-authored arbitrary scripts or HTML should never be
executed. The Preview and published HTML should both use this engine binding,
not a separate Studio HUD interpreter. Authoring acceptance includes
select/edit, invalid changes before history, undo/redo, save/reopen,
same-document preview, export/open offline, visual parity and a second host
consuming the same declaration. Those document/UI/publishing features are a
separate follow-up and are not represented as delivered in this slice.

## Actual native receipt

Both game bundles (production 49.03 MiB / 3.62 MiB, and their test
counterparts) built successfully. On actual Chrome/WebGL2 with fixed
viewport 900 × 568, the four public menu cases passed. Trusted W movement
preceded the test-build comparison; the game simulation snapshot remained
identical across the candidate and the legacy property-writing oracle.
Divina's eight and Titanic's ten bound fields each performed zero writes
when repeated unchanged. The native whole-viewport PNGs were byte-identical
in each same-state pair:

- Divina candidate / oracle SHA256:
  `1654082ff6ef3c7c81756d0428a96fbce6d302867d16e75d1d7ebe9d3cd44bd7`
- Titanic candidate / oracle SHA256:
  `4752be01160dc79bf9f035bc6d0aa0f22c269ecb5740d49b7d4e2749a6befb73`

Both normal production HTMLs loaded via ordinary menus and accepted
keyboard movement offline without the test lab, JS/GL errors or network
requests. For the diagnostic only, each case runs in a new browser process
and Titanic uses its visible, enabled canonical `#primary` control, with
exact label checked. These are actual receipts, not a performance/FPS claim
or an authoring/publishing contract for HUD documents.
