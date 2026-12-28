// Game-owned visual policy. Selva uses the approved generated mineral
// surface; no other chapter opts in. An explicit fallback retains the
// original texture surface, and development photo-finish probes stay
// independent without changing the production default.
export function terrainPresentation(chapter,{procedural=null,photoDiagnostic=null}={}){
  const proof=['legacy','normal','rough','both'].includes(photoDiagnostic)?photoDiagnostic:null
  const generated=chapter===0&&procedural!=='0'&&(procedural==='1'||proof===null)
  return {generated,detail:!generated&&proof&&proof!=='legacy'?{
    normal:proof!=='rough',roughness:proof!=='normal'
  }:null}
}
