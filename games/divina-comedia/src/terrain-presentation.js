// Game-owned visual policy. Selva uses the approved generated mineral
// surface; other chapters are available only by explicit preview. An explicit fallback retains the
// original texture surface, and development photo-finish probes stay
// independent without changing the production default.
export function terrainPresentation(chapter,{procedural=null,photoDiagnostic=null}={}){
  const proof=['legacy','normal','rough','both'].includes(photoDiagnostic)?photoDiagnostic:null
  const generated=Number.isInteger(chapter)&&chapter>=0&&chapter<8&&procedural!=='0'&&(procedural==='1'||(chapter===0&&proof===null))
  return {generated,detail:!generated&&proof&&proof!=='legacy'?{
    normal:proof!=='rough',roughness:proof!=='normal'
  }:null}
}
