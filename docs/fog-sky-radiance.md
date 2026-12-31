# Angular atmospheric airlight — C6 candidate (not production)

The V9/B camera-space diffuse target eliminated the old negative sky/fog
palette discrepancy but projected actual clouds onto opaque distant geometry.
C1/C2 mean-noise estimates removed projected detail but underestimated the
requirements of nonlinear radiance and produced washed-out silhouettes.

C3/C4/C6 retain the existing sky/weather models. The existing render scope
renders a 1×1 HDR diffuse source by evaluating the *actual* cloud and
sky response (post nonlinear density/coverage, exclude disks/stars) at
32 deterministic equal-solid-angle upper-hemisphere directions. The
isotropic broad scattering approximation makes this source independent
of where the camera is looking. No cloud shader is embedded in world
receivers; one small source fetch replaces the V9 camera-sized MRT.
The visible sky directly uses the same sky shader and retains its
original detailed clouds, stars and sun/moon. Distinct scopes own one
source for main and mirror, respect physical source origin, prevent
feedback/nested overwrite, and restore target/context state.

The authoring contract retains the existing exponential-squared
empirical fog-distance transfer (not a strictly homogeneous
Beer–Lambert extinction coefficient). The finite and infinite rays
share its monotone optical column, integrated analytically through a
ground-referenced exponential density with constant density below the
ground reference. Both background sky and finite solid use
\(I=T L + (1-T) A\), same integrated source A in linear radiance.
Water reflection fallback applies an independent outgoing column and
then the ordinary viewing column. Existing solar shadow integration
is reused at the actual finite path, not injected again via the
infinite endpoint. The old local display-space composition is preserved
only when the new source is unavailable; unsupported or incomplete
source uses native fallback. Borrowed terrain color/normal packing remains private and preserves original PBR channels and linked portable sampler limits. A dynamic scene lease enumerates newly allocated private packed views before disposal, so the late-derived active material map is not freed separately from its lease. Material program capability can upgrade or downgrade with actual scene ownership; an absent or retired sky owner restores the legacy optical model for that render scope.

Boundary-layer authoring: existing layer.height=36 m denotes saturated
mist thickness; optional dryHeight=12 m in Divina is globally applied
across scenes with explicit optics:'column-v1', driven smoothly by the *actual* existing normalized
weather fog amount. Other hosts without dryHeight keep the same
authored height. This value is an artistic, physical-scale parameter
calibrated against actual city and nearby ground rays, not a measured
meteorological quantity. The narrower dry column leaves elevated
opaque architecture and overhead clouds legible, and saturated mist
restores intended dense horizontal + vertical attenuation. No
castle, chapter, clock, map, camera-direction or special pigment rule.

Limitations: the upper-hemisphere isotropic approximation omits lower
ground multiple scattering and a strongly directional aerosol phase;
the angular integral is fixed quadrature, not a full physical sky
transport simulation. Existing empirical Exp2 transfer is intentionally
retained rather than silently changing distant ground visibility by
switching to a different extinction law. The physical column omits the old moving midpoint density noise to keep its finite/infinite transfer consistent. Explicit authored local volumes retain the original legacy near/far cutoff, variation, frequency, drift, and world-rebase contract unchanged. Rank and river-loop use legacy opacity and the same angular source when inside an opted-in scene; a temporary bridge envelope smoothly crossfades to the original local opacity at full strength. Hosts without explicit column-v1 are legacy by default, and unavailable angular buffers safely fall back to legacy optical mode. Underlying live regional sky and fog intensity remain real. Spatial fog extinction is
a local atmospheric column, not fully sampled heterogeneous density
along every world ray. Current clear/rain/storm tests use actual
ordinary Divina/Economy settings, and must not be described as
physical Intel Arc timing. No production adoption before exact
composition, full tests and owner visual decision.

## Proofs

- `tests/atmosphere-angular-c3.test.mjs` deterministic upper hemisphere,
  nonlinear sample averaging, finite/infinite limit, monotonic transfer,
  source lifecycle, invalid input, climate layer height and scope.
- Existing `fog-sky-*.test.mjs` adapted from V9 MRT expectations to true
  angular source and finite solar accounting, retaining sampler,
  lease, fallback and nested camera tests.
- `games/divina-comedia/tests/fog-castle-opaque-browser.mjs`: actual
  ordinary campaign, matched camera/seed/time/weather, opaque
  native city mask controls, raw/HDR and GL0, actual 1x1 readback.
- `games/divina-comedia/tests/fog-angular-cost-browser.mjs`: matched
  software renderer A/B/C6 with warmed real scene, actual sky
  drift invalidation and ABCCBA order; no claims until executed.

Prior approved B release and rejected C1/C2/C3 archives remain unchanged.
