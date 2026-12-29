# Native double-tap input producer isolation (test only)

The gameplay test retains its exact 250 ms acceptance boundary, four accepted
W/A/S/D pairs (110 ms planned), held W repeat, deliberately late A pair (350
ms planned), and all original trusted event, DOM/host timestamp, order, energy,
cooldown and direction assertions. The planned timestamp is never supplied as
an event timestamp. No product input, motion, rendering quality, settings or
workflow is changed.

The old test used Node's main Playwright event loop to schedule the physical
pair. Under a **controlled injected** parent-loop block of 350 ms, a real
native D pair was issued 361.524 ms apart, reported 361.4 ms in the DOM and
was correctly rejected. A local actual Chromium test using a dedicated
worker's direct CDP socket during the same parent block produced a 109.157 ms
physical D pair, 109.1 ms DOM, accepted with the original energy and direction.
The other accepted directions and held W repeat passed the strict oracle;
the deliberately late A pair still failed to dash. This isolates parent-event-
loop delay as a cause under the injection, not every Windows runner stall.

The final integrated helper also passed the standalone native fixture twice:
normal W/A/S/D host intervals 108.77–110.41 ms; with a 350.31 ms parent-only
block, 109.26–110.75 ms (D 109.271 ms host, 109.3 ms DOM). The deliberate
late pair remained denied at 350.64 and 349.31 ms; accepted energy was exactly
78 and late energy 100, all directions/repeat/trust checks passed, maximum
clock error 0.138 ms, no JS/GL/network errors, original HDR restored. The
worker verified the actual connected page target identity. This is local
Chromium evidence, not a Windows runner reliability guarantee.

The pinned Playwright 1.56.1 launch protocol supports `cdpPort: 0` (internal
protocol option in this pinned version). Only the test process opts into
an ephemeral loopback Chromium debugging port. The ordinary Playwright API
continues to drive the entire browser journey; its underlying transport is
WebSocket in this test launch. The worker verifies the exact already-owned
page's target via CDP, reads the port from its own temporary Chromium profile,
and connects only to `127.0.0.1`. Its monotonic timestamp is measured immediately
before each actual `Input.dispatchKeyEvent` socket send. Acknowledgements are
recorded when received. No synthetic movement event, backdating, clock
allowance increase, or fallback path is used. An intended positive pair
physically outside 250 ms in both clocks, with the full valid event sequence
and a correct gameplay denial, may be reacquired in the same direction
after a real gap of at least 300 ms (maximum three total attempts). Every
receipt is logged; every direction still requires a genuine timely acceptance.
Clock disagreement, wrong gameplay, malformed/trust/order errors, and
deliberately late failures fail immediately. Failure to connect or
receive an acknowledgement fails the test. The worker's own socket/thread is
terminated on every exit; the normal browser close owns the ephemeral profile
and port. Revisit the pinned launch adapter when upgrading Playwright.

A separate CPU-only control with actual loopback socket writes demonstrated
six main-loop blocked pairs outside 250 ms and six independent worker pairs
inside it. This does not claim native game delivery on its own. The actual
standalone proof runs the same strict gameplay oracle twice, once normally
and once blocking only the parent test loop on every D attempt, with the existing temporary HDR
preference off/on path preserved. An OS pause affecting the entire process
or worker, transport loss, or missing/incorrect trusted renderer events can
still fail; the original strict thresholds remain decisive. Windows CI is
required before considering the harness reliable on that host.

```sh
node --test tests/native-input-worker.test.mjs tests/double-tap-oracle.test.mjs
node tools/build.mjs --test divina-comedia
node games/divina-comedia/tests/native-input-worker-browser.mjs
```

`CHROME_BIN` and `NATIVE_INPUT_HTML` can point to the same authorized Chromium
and exact generated test HTML used by the other native fixture.

Local native validation of the bounded-reacquisition oracle on the exact
cumulative campaign product (sky and regional materials) passed both standalone
journeys: all eight timely directional pairs accepted on their first physical
attempt, both deliberate late pairs denied, held W remained non-dashing, and
the parent D control blocked for 351.47 ms with genuine accepted native input.
The original HUD/HDR restoration and no-JS/GL/network checks passed. No actual
reacquisition was needed in this local run; the pure oracle unit tests cover
the recorded 264.063 ms host/264 ms DOM late case, mandatory denial and bounded
fresh reacquisition, invalid timing/trust/order, deliberate negative, stale
gestures and exhaustion. This remains local evidence, not a Windows reliability
guarantee.
