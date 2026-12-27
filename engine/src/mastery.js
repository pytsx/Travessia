// Optional defeat-directed proficiency. Major rank selects existing ability
// effects; a sublevel is a separate permanent presentation/proficiency axis.
const bounded=(x,max)=>Number.isInteger(x)&&x>=0?Math.min(x,max):0
export function validateDefeatMastery(spec){
  const m=spec.mastery
  if(m==null)return
  if(!Number.isSafeInteger(m.stepsPerRank)||m.stepsPerRank<2||m.stepsPerRank>12||
     !Array.isArray(m.thresholds)||m.thresholds.length!==spec.ranks.length*m.stepsPerRank-1||
     m.thresholds.some(n=>!Number.isSafeInteger(n)||n<1||n>100000)||
     !Number.isFinite(m.window)||m.window<=0||m.window>120)throw new TypeError('Invalid defeat mastery profile')
}
export class DefeatMastery {
  constructor(definitions,profile,rank){
    this.definitions=definitions;this.profile=profile;this.rank=rank
    this.seen=new WeakSet();this.latest=null
    if(!profile.mastery||typeof profile.mastery!=='object'||Array.isArray(profile.mastery))profile.mastery={}
    if(!Array.isArray(profile.masteryDefeats))profile.masteryDefeats=[]
    this.persisted=new Set(profile.masteryDefeats.filter(key=>typeof key==='string'))
  }
  state(id){
    const spec=this.definitions[id],rank=this.rank(id),m=spec?.mastery
    if(!rank||!m)return {rank,sublevel:rank?1:0,need:0,earned:0,defeats:0,legacyCredit:0}
    let record=Object.hasOwn(this.profile.mastery,id)?this.profile.mastery[id]:null
    if(!record||record.rank!==rank){
      // The old useful-action credit is preserved and explicitly distinguished
      // from genuine defeats. Existing major ranks never get reduced.
      const old=bounded(this.profile.practice?.[id],(spec.practice?.[rank-1]??1)-1)
      record={rank,sublevel:1,defeats:0,legacyCredit:record?0:old};this.profile.mastery[id]=record
    }
    const sublevel=Math.max(1,bounded(record.sublevel,m.stepsPerRank)),index=(rank-1)*m.stepsPerRank+sublevel-1
    const need=m.thresholds[index]??0,legacyCredit=need?bounded(record.legacyCredit,need-1):0
    const defeats=need?bounded(record.defeats,need-1-legacyCredit):0
    return {rank,sublevel,need,earned:defeats+legacyCredit,defeats,legacyCredit}
  }
  useful(id,now){
    if(!this.definitions[id]?.mastery||!this.rank(id)||!Number.isFinite(now))return false
    this.latest={id,now};return true
  }
  // Host calls only upon actual authorized alive→dead transition; a token is
  // tied to the actor object, and fixed/resumable actors can supply a durable
  // defeat key. Dynamic encounter actors need no saved per-spawn history.
  defeat(actor,now,durableKey=null){
    if(!actor||typeof actor!=='object'||this.seen.has(actor)||!Number.isFinite(now))return null
    if(durableKey!==null&&(typeof durableKey!=='string'||!durableKey.length||durableKey.length>160))throw new TypeError('Invalid defeat identity')
    this.seen.add(actor)
    if(durableKey!==null){if(this.persisted.has(durableKey))return null;this.persisted.add(durableKey);this.profile.masteryDefeats.push(durableKey)}
    const latest=this.latest,m=latest&&this.definitions[latest.id]?.mastery
    if(!m||now<latest.now||now-latest.now>m.window)return null
    const id=latest.id,old=this.state(id)
    if(!old.need)return null
    const record=this.profile.mastery[id]
    if(old.earned+1<old.need){record.defeats=old.defeats+1;return {id,...this.state(id)}}
    const sublevel=old.sublevel===m.stepsPerRank?1:old.sublevel+1,rank=old.sublevel===m.stepsPerRank?old.rank+1:old.rank
    Object.assign(record,{rank,sublevel,defeats:0,legacyCredit:0})
    this.profile.ranks[id]=rank
    return {id,...this.state(id),advanced:true,fromSublevel:old.sublevel,...(rank!==old.rank?{from:old.rank,to:rank}:{})}
  }
  resetVisit(){this.latest=null;this.seen=new WeakSet()}
}
