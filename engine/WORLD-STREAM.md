# Bounded spatial residency scheduler (optional)
`worldStream` historically uses `dimensions:2` (default, XZ coordinates, 2-value sector keys); existing consumers are unchanged. The optional `dimensions:3` uses the SAME desired set, active/pending maps, load budget, abort controller, state map, LOD replacement and retirement/revision mechanisms; no second scheduler or physics/render ownership.
```js
import {worldStream} from '@travessia/engine'
const stream=worldStream({dimensions:3,size:8,radius:1,budget:2,seed:123,lodFor:()=>0,
  loadSector(key,{x,y,z,seed,signal,state,lod}) { return hostPrepare(key,{x,y,z,seed,signal,state,lod}) },
  unloadSector(key,resource) { hostRelease(key,resource) }
})
stream.update({x:0,y:8,z:0},['0,0,0','0,1,0']) // exact bounded pins, optional
stream.dispose()
```
Implicit windows use ordered global integer cell coordinates x,y,z, Chebyshev distance, nearest first, deterministic tie ordering. 3D observer and coordinates must be safe integers after cell conversion; Y-only movement changes desired residency. 3D seed adds Y hash to unchanged legacy X/Z seed. Explicit canonical strings, unique, maximum64. Spatial implicit radius0–2 (max125 keys), in-flight budget1–16; each host `update` advances only available slots. Old pending abort continues occupying a slot until its promise settles; late obtained resource is retired once, never made active. Old active LOD retained until replacement ready. Source state remains keyed independently of residency. New spatial mode validates full desired LOD set before mutating active/pending leases or observer signature. No background tick, no render/collider attach logic in scheduler.

Tests: 5 existing stream test bodies run against candidate implementation (only import substitutions in local runner; repository existing tests untouched), plus 7 focused spatial/default-parity cases. Exact XZ load order, seed, LOD and descriptor shape; implicit27 3D window, 125 maximum, vertical movement/revisit, explicit pins/order/signature, stale completion and dispose, LOD replacement, validated coordinates/budget, failed load retry only next host update. 12/12 CPU. No actual voxel 3D scene, native KCC/render residency or LOD seam claim yet; those need separate adapter/physical proof and host footprint readiness. No changes to games, Studio or current voxel pilots.
