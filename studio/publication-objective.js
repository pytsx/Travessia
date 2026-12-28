// Pure output projection of the existing accepted operationTrace. Preserve
// objective and hold progress for all display modes; only raw technical
// accepted-event tick traces are omitted by explicit clean publication.
export function publicationObjectiveText(trace,{diagnostics=true,fixedStep=1/60}={}){
  if(typeof diagnostics!=='boolean'||typeof fixedStep!=='number'||!Number.isFinite(fixedStep)||fixedStep<=0)
    throw TypeError('Invalid objective presentation options')
  const hold=trace.hold?' · '+(trace.hold.elapsedTicks*fixedStep).toFixed(1)+' / '+(trace.hold.durationTicks*fixedStep).toFixed(1)+' s':''
  const recent=diagnostics&&trace.trace.length?trace.trace.at(-1):null
  const text=trace.title+(trace.progress?' · '+trace.progress:'')+hold+
    (recent?' · '+recent.text+' (tick '+recent.tick+')':'')
  const title=diagnostics?trace.trace.map(e=>'Tick '+e.tick+' · '+e.text).join('\n'):''
  return Object.freeze({text,title})
}
