# Directional spatial weather clouds (v1)

The native meteorology field remains the single authority for cloud, humidity,
rain, fog, wind, storm and time. A sky may opt into two depth-separated layers
via `atmosphereDome({spatialWeather:{version:1,layers:[{height,speed},
{height,speed}],edgeCells}})`. Height is a local world datum in metres; layer
speeds are relative detail drift factors along the field's actual prevailing
advection vector. Each thick cloud layer integrates fixed samples along the actual world ray
through the existing 3D volume texture, with an optical transmission
approximation. This is not a full ray march, another climate simulation or
a new renderer pass.

`meteorology({sky:true})` packs R/G = humidity/cloud at the existing first
snapshot, B/A = humidity/cloud at the second into one optional linear RGBA8
image. The sky samples it once per cloud plane, hardware bilinear interpolation
and the existing temporal blend. It derives the same `wet`, `veil`, regional
rain/fog/storm and cloud coverage as `spatialClimate.sampleAt`; the sampled state
feeds the existing authored cloud formation/storm optics. Forced weather modes
retain their global envelope (zero regional weight) without snapping between
cloud geometries. Unknown distant weather fades to the base authored envelope
at the actual resident field edge; no invented remote weather. Near-horizon
haze still reflects the observer's local atmospheric fog, and direct sunlight,
hemisphere, local rain, water swell, gameplay and lightning remain the same
existing weather calculations. If an authored precipitation radiance grade
is present, directional sky color evaluates that grade on each layer's
actual sampled rain and storm, never the observer's local rain amplitude.

Sky and water reflection ray origins use the actual world camera and water
surface respectively; the two cloud planes have different angular parallax,
world-anchored detail and velocities. Broad cloud bodies use fixed world
metre frequencies and an oblique noise-volume slice; local weather adjusts
coverage, density and edge softness rather than warping noise coordinates.
The true ray intersection never clamps to a fixed-radius cylinder. At
grazing elevation the projected body fades into the actual atmospheric
haze while directional weather colors remain, preventing artificial
horizon streaks. The shared sky uniform texture follows
one region-owned lease, released exactly once with its scene. On a campaign
bridge the two authored clock envelopes blend against the same globally aligned
meteorological field, and the active regional field's origin keeps detail
phase continuous. No renderer/physics update advances the field.

Divina only: the ordinary campaign opts into 34m and 64m layers, speed 1/.55,
two cell edge blend. Existing free/custom worlds and nonspatial Studio/Titanic
keep their previous shader and no extra resource. Test HTML may request
`?spatialSky=original` for comparison, never a production switch. The new
shader has two extra small 2D field samples per sky ray and the same five
existing 3D texture samples (three at actual depths through the lower
12m slab, two through the upper 10m slab). It adds 4096 bytes per 32²
field on CPU and an approximately 4096-byte native texture per scene (no mipmaps),
only updated on the existing 4Hz field revision. Actual GPU frame timing and
artistic acceptance require browser/hardware measurement; CPU data parity is
not a visual approval.
