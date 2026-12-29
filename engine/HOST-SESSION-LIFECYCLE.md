# Host session lifecycle

Baseline: main `1798a316c2f41e58d04886ecabbad5c8c87b6276`.
This module is adopted by both existing games; Studio is not changed.

`@travessia/engine/host-session-lifecycle` composes trusted synchronous host
callbacks. It does not retain a second phase, perform input, bind DOM,
schedule a loop, load scenes, persist saves or know rules/content.

The host maps its authoritative phase to idle, active, paused, ended, or
unavailable. Valid transitions are start idle→active, pause active→paused,
resume paused→active, restart paused/ended→active and exit
active/paused/ended→idle. An unsupported operation, wrong phase, boolean
guard denial, changed phase after the guard, or reentrant dispatch invokes
no effects. Configuration validates all plans and capability names before
use; each plan contains one commit slot. Guards and phase readers must be
read-only. Steps are synchronous trusted functions. Callback order is
explicit, unique and bounded: prepare, neutral, release, commit, activate,
audio, present, focus, finish. Not all steps are mandatory. All receive an
immutable transition envelope and the host's opaque context by reference.
Only the host commit changes authoritative phase. Completion verifies
the host reached the declared target; thrown callbacks propagate and
never imply rollback (effects already performed are host-owned).
Do not use as an author-supplied script runner or async scene loader.

## Real host audit and adapters

* Divina `games/divina-comedia/src/main.js`: lines 137–144 neutralize
  game-specific held buttons/charge and existing control session; 190–249
  release pointer, clear menu and return home. Lines 685–724 pause, retain
  film and resume: cancel accepted strike (host), set paused, suspend audio,
  save (host), compose modal and release controls; resume clears modal and
  controls before setting paused=false, resumes audio, updates world/film
  clock and presentation, locks viewport, restores caption and skip window.
  Rank vignette, film, loading and story may veto or own boundaries. Initial
  async world build and save policy remain entirely in the host; an adapter
  may dispatch start only at the existing synchronous successful admission.
* Titanic `games/titanic/src/main.js`: lines 52–73 start/restart versus
  retained resume. Fresh voyage resets monitor/physics/camera; existing
  controls suspend, panel/HUD update, authoritative status becomes play,
  input becomes active, viewport takes focus, sound starts. Lines 99–142
  panel changes status, neutralizes input/releases pointer/resets look,
  suspends sound and shows/focuses menu. Terminal status belongs to Voyage;
  replay differs from retained pause. Existing async character readiness
  and disposal remain host callbacks. Home panel repaint while already
  idle is not an exit transition.

Use `createSessionMenu` to map trusted capability callbacks to the
lifecycle, not to implement another menu. Keep author profiles, UI,
checkpointStorage, createControlSession and gameSystems unchanged. Do not
route film/rank/story logic or duplicate saves through this neutral API.

The adapters maintain explicit native callback ordering. Divina admits the game
only during its existing successful build RAF; loading is mapped to not yet
admitted. A game modal is suspended presentation, including dialogue, while
film/story state remains game-owned. Idle title repaint and Titanic terminal
panel events keep their existing host routines. A terminal restart enters the
same fresh Voyage path as before. Studio remains untouched; its menu replay
is teardown/restart, never simulated retained resume.

## Native evidence

Compared actual production builds of baseline 1798a316 and the two-game
adapter product 62a4afd (both Divina 49.05 MiB and Titanic 3.63 MiB).
Both revisions passed ordinary offline entry, actual trusted menu actions,
identical settled DOM geometry/styles/labels/focus, native WebAudio
running→suspended→running→suspended, real W held across P pause and release
after resume, unchanged Divina saved profile fields and Titanic speed
coasting rather than rearming the held key. Native viewport focus was
verified; pointer lock is unavailable in this headless fixture, so physical
pointer capture was not verified. No GL/JS/network errors in the four
pages. CSS focus-visible transitions settle before the exact DOM receipt.

Separate native test HTML used the same real Voyage fixed dt=1/60 ticks
until its own existing 240s timeout predicate: 14,400 baseline and 14,392
candidate ticks (different initial normal frames), both reached
240.00000000008s. The trusted normal native terminal button creates a fresh
Voyage, HP100, people0, speed0, focused viewport, running audio. This was
accelerated fixed simulation, **not** real wall-clock replay. Neither time
nor game state was assigned by the fixture. Source of story, rank, film,
physics, save rules and control implementation unchanged; native rank film
and physical pointer lock are not separately exercised here.

Commands: existing production A/B `tools/session-menu-browser.mjs` with
`HOST_LIFECYCLE=1 BASELINE_DIR=... SNAP_DIR=... CHROME_BIN=...`; terminal
test builds `node tools/build.mjs titanic --test` and
`tools/host-session-terminal-browser.mjs` with `BASELINE_DIR=...`,
`TERMINAL_RECEIPT=...` and `CHROME_BIN=...`. No test hook or accelerated
clock enters the production build.
