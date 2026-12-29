# Native terrain surface deposits (pilot)

The native heightfield can optionally describe an authored alluvial material
through the validated `valley.surfaceDeposit` V1 profile. It references a
material that already exists in both the physical and procedural PBR catalogues.
The initial host is the native Selva (normal and free-play native terrain),
with `river-sand`; the editable voxel campaign and Studio V1 terrain profile
retain their existing palettes and authoring contracts.

`terrainSurfaceDepositSteps` runs after the native macro material relief. It
samples actual native vertices and incident triangle slopes, distance from the
bank, static dry clearance above the mean water surface, reservations for the
route, center/crop, rim, and authored quest region, and suppresses exposed rock.
A deterministic broad patch noise varies the deposit. The normalized vertex
byte is the only mask authority, shared by the terrain render, bounded sector
meshes, and barycentrically interpolated `surfaceMaterialAt` contact identity.
A value of at least 0.5 selects the actual canonical physical material identity.
The 192-cell source/render grid is distinct from the existing 288-resolution
Rapier collider resampling: the surface identity is queried at the actual
resolved KCC foot coordinates, not assigned as a per-triangle native collider
material or friction coefficient;
water, bridge, and ice retain their existing contact priority. Wet sand remains
sand. The native `environment` mark and `acoustics` paths consume the identity.

The optional procedural terrain material uses the actual catalogue maps, with
one additional immutable pooled lease. Existing PBR and climate-driven moisture
response are retained; the sand texture samples are restricted to pixels with
nonzero deposit weight with explicit gradients. The verified native shader has
16 linked fragment samplers with regional moisture and 15 without; a smaller
reported budget uses the original terrain shader with an explicit diagnostic
(`terrainDepositUnavailable`) while physical identity remains authoritative. The underlying heightfield,
water depth, bridges, movement rules, navigation, terrain streaming, and saved
voxel source remain unchanged. Explicit legacy terrain art can still render the
original material without the new PBR overlay; no fake sand identity is assigned
to the original trail-gravel layer. Native KCC material-specific friction and
additional sand settlement are **not** included. Neither are terrain excavation
on the immutable heightfield or a new physical clock.

The native material-contact test checks identical heights and water across four
seeds, deterministic masks and sector edge bytes, actual KCC walking through
sand and the real environment footprint; a separate browser fixture exercises
the standard campaign renderer, no query overrides, matched instrumented camera,
and the actual linked GL sampler set at all three quality tiers. Actual device
performance is not inferred from SwiftShader measurements.
