# Regional physical moisture projected onto existing procedural terrain

The existing regional material state is the sole physical authority. An optional
`regionalWetness` projection in `proceduralTerrainMaterial` reads committed
10 m cells from that store. It does not calculate weather or wetness, modify
terrain height, collision, friction, material resistance, or persistence.

Each scene owns one R8 texture, one texel per canonical physical cell covering
the visual geometry, plus a one-cell sampling halo. An active cell belonging
to an adjacent region or bridge is sampled from the same shared store; only
unknown cells use the authored .12 baseline. Linear filtering interpolates
presentation at cell centers, not the physics; quantization error is at most
1/510. Outside the texture envelope the shader uses the authored baseline.

The actual normal campaign provides world bounds and a stable per-scene region
descriptor. Native terrain UV = (local X/5, local Z/5); the river continuation
keeps that same edge basis (float32 extrapolation roundoff <0.16 mm across the
60 m strip), and mineral PBR maps force identity UV transforms. The shader
maps these coordinates into global cells via the scene's immutable region
origin, regardless of camera or bridge render rebase. Source and prepared
destination scenes retain their own coordinate frame; the destination's port
is rebound to the live coordinator at actual bridge activation. Both point
light material variants and the continuation reuse one texture.

Uploads happen only on a new committed physical clock/revision or actual
source owner rebind, and only when quantized bytes differ. The texture and
both CPU buffers are allocated once. Same-tick restores invalidate through a
read-only, nonpersistent revision. Invalid/missing ports keep the existing
scalar wetness response; no regional texture is constructed for ordinary
legacy/free/Studio hosts. Regional unknown cells never use player-local rain.

One additional texture lookup in the existing PBR ground fragment shader
supplies the same value to the existing diffuse darkening and roughness
response. No new pass, geometry, rendering target or independent effect.
Normal Selva with visual river continuation uses 30×18 = 540 bytes R8
(1,080 bytes of CPU data + staging). Disposal follows the existing exclusive
procedural terrain scene lease. The material's original scalar variant,
recipe, maps and cache key remain unchanged when the option is absent.
