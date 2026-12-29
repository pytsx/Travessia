import {vegetationProfiles,defineVegetationReactionProfile} from './vegetation-reaction.js'
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),finite=Number.isFinite,f=Math.fround
export const branchResponseMax=.20,branchGroupsMax=12
const massBins=[.25,1,4,16,64],flexBins=[.0625,.25,1,4,16]
const names=massBins.map((m,i)=>flexBins.map((g,j)=>'limb-'+i+'-'+j))
const profiles={...vegetationProfiles}
for(let i=0;i<massBins.length;i++)for(let j=0;j<flexBins.length;j++){const m=massBins[i],omega=Math.sqrt(240/(flexBins[j]*m)),slow=clamp(omega*.5,.2,35),fast=clamp(omega*2,slow+.05,95);profiles[names[i][j]]=Object.freeze({massKg:m,attackRate:fast,recoveryRate:slow,maxDeflectionM:branchResponseMax,pressureM:0,maxSpeedMps:1.6,maxImpulseNs:Math.max(.001,m*1.6)})}
export const vegetationBranchProfiles=Object.freeze(profiles)
const nearest=(x,bins)=>bins.reduce((best,v,i)=>Math.abs(Math.log(x/v))<Math.abs(Math.log(x/bins[best]))?i:best,0)
const linear=(m,p)=>[m[0]*p[0]+m[4]*p[1]+m[8]*p[2],m[1]*p[0]+m[5]*p[1]+m[9]*p[2],m[2]*p[0]+m[6]*p[1]+m[10]*p[2]]
const det=m=>m[0]*(m[5]*m[10]-m[9]*m[6])-m[4]*(m[1]*m[10]-m[9]*m[2])+m[8]*(m[1]*m[6]-m[5]*m[2])
export function branchResponseProfile(row,m){
 if(!row||![row.length,row.radius,row.gain].every(x=>finite(x)&&x>0)||row.axis?.length!==3||m?.length!==16||!Array.from(m).every(finite))throw TypeError('Invalid structural branch profile')
 const ax=linear(m,row.axis),scale=Math.hypot(...ax),volume=Math.abs(det(m));if(!(scale>1e-6&&volume>1e-6))throw TypeError('Degenerate branch transform')
 const length=row.length*scale,radius=row.radius*Math.sqrt(volume/scale),gain=row.gain*clamp(scale**5/(volume*volume),.25,4)
 // Effective tip mass for a tapered beam, common wood density and bounded
 // calibrated stiffness. Not a rigid body or a measured modulus.
 const mass=Math.max(.01,600*Math.PI*radius*radius*length*.40*.236)
 return Object.freeze({profile:names[nearest(mass,massBins)][nearest(gain,flexBins)],mass,gain})
}
export const structuralBranchResponseMax=.65,structuralRootResponseMax=.35
export const vegetationStructuralMaterial=Object.freeze({wood:Object.freeze({densityKgM3:600,youngModulusRelative:1,elasticStrain:.008,workingLengthFraction:.12})})
function materialProfile(material){if(!material||!finite(material.densityKgM3)||material.densityKgM3<100||material.densityKgM3>2000||!finite(material.youngModulusRelative)||material.youngModulusRelative<.1||material.youngModulusRelative>10||!finite(material.elasticStrain)||material.elasticStrain<.001||material.elasticStrain>.03||!finite(material.workingLengthFraction)||material.workingLengthFraction<.02||material.workingLengthFraction>.25)throw TypeError('Invalid structural material');return material}
function elasticEnvelope({length,radius,mass,gain,root=false,material=vegetationStructuralMaterial.wood}){
 const m=clamp(mass,.05,500),g=clamp(gain,.02,20),omega=Math.sqrt(240/(g*m)),slow=root?4:clamp(omega*.5,.2,35),fast=root?15:clamp(omega*2,slow+.05,95)
 const cap=root?structuralRootResponseMax:structuralBranchResponseMax,limit=Math.max(.001,Math.min(cap,material.workingLengthFraction*length,material.elasticStrain*length*length/(3*radius)))
 const peakTime=Math.log(fast/slow)/(fast-slow),peakFactor=(Math.exp(-slow*peakTime)-Math.exp(-fast*peakTime))/(fast-slow),speed=Math.max(.01,Math.min(10,limit/peakFactor,1000/m)),impactEnergyLimitJ=.5*m*speed*speed
 return defineVegetationReactionProfile({massKg:m,attackRate:fast,recoveryRate:slow,maxDeflectionM:limit,pressureM:root?Math.min(.04,limit):0,maxSpeedMps:speed,maxImpulseNs:Math.min(1000,m*speed),impactEnergyLimitJ})
}
export function structuralBranchProfile(row,m,material=vegetationStructuralMaterial.wood){
 if(!row||![row.length,row.radius].every(x=>finite(x)&&x>0)||row.axis?.length!==3||m?.length!==16||!Array.from(m).every(finite))throw TypeError('Invalid structural branch profile')
 materialProfile(material);const ax=linear(m,row.axis),scale=Math.hypot(...ax),volume=Math.abs(det(m));if(!(scale>1e-6&&volume>1e-6))throw TypeError('Degenerate branch transform')
 const length=row.length*scale,radius=row.radius*Math.sqrt(volume/scale),gain=clamp((length/1.5)**3*(.045/radius)**4/material.youngModulusRelative,.02,20),mass=material.densityKgM3*Math.PI*radius*radius*length*.40*.236
 return Object.freeze({length,radius,gain,mass,elasticStrain:material.elasticStrain,elasticLimitM:material.elasticStrain*length*length/(3*radius),response:elasticEnvelope({length,radius,mass,gain,material})})
}
export function structuralRootProfile({r:radius,h:length},material=vegetationStructuralMaterial.wood){
 if(![radius,length].every(x=>finite(x)&&x>0))throw TypeError('Invalid structural root')
 materialProfile(material);const gain=clamp((length/1.5)**3*(.045/radius)**4/material.youngModulusRelative,.02,20),mass=material.densityKgM3*Math.PI*radius*radius*length*.40*.236
 return Object.freeze({length,radius,gain,mass,elasticStrain:material.elasticStrain,elasticLimitM:material.elasticStrain*length*length/(3*radius),response:elasticEnvelope({length,radius,mass,gain,root:true,material})})
}

const buffer=new ArrayBuffer(4),float=new Float32Array(buffer),uint=new Uint32Array(buffer)
const bits=x=>{float[0]=x===0?0:f(x);return uint[0]}
export function branchOwnerHash(x,z,salt,mask){let h=(bits(x)^Math.imul(bits(z),0x9e3779b1)^salt)>>>0;h^=h>>>16;h=Math.imul(h,0x7feb352d)>>>0;h^=h>>>15;h=Math.imul(h,0x846ca68b)>>>0;h^=h>>>16;return h&mask}
// Static keyed owner table; only the existing active reaction slots produce values.
export function createVegetationBranchTable(input,{capacity=1024,maxProbes=8,maxGroups=branchGroupsMax,responseMax=branchResponseMax}={}){
 if(!Array.isArray(input)||input.length===0||!finite(responseMax)||responseMax<branchResponseMax||responseMax>structuralBranchResponseMax)return null
 if(!Number.isInteger(capacity)||capacity<32||capacity>4096||(capacity&(capacity-1))!==0||!Number.isInteger(maxProbes)||maxProbes<1||maxProbes>8||!Number.isInteger(maxGroups)||maxGroups<2||maxGroups>32||input.length>capacity/2)return null
 const rows=input.slice().sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0),keys=new Float32Array(capacity*4),values=new Float32Array(rows.length*maxGroups*4),owners=new Map(),offsets=new Map(),positions=new Set(),mask=capacity-1
 for(let slot=0;slot<rows.length;slot++){const r=rows[slot];if(typeof r.id!=='string'||owners.has(r.id)||!finite(f(r.x))||!finite(f(r.z))||!Array.isArray(r.groups))return null
  const x=f(r.x)===0?0:f(r.x),z=f(r.z)===0?0:f(r.z),key=x+'/'+z;if(positions.has(key))return null;positions.add(key)
  const groups=new Map(),offset=slot*maxGroups;for(const g of r.groups){if(!Number.isInteger(g.id)||g.id<=0||g.id>=maxGroups||groups.has(g.id)||typeof g.reactionId!=='string'||offsets.has(g.reactionId)||typeof g.profile!=='string'||!g.profile.startsWith('limb-')||!Object.hasOwn(vegetationBranchProfiles,g.profile))return null;groups.set(g.id,Object.freeze({...g}));offsets.set(g.reactionId,offset+g.id)}
  owners.set(r.id,Object.freeze({id:r.id,x,z,slot,groups,values:values.subarray(offset*4,(offset+maxGroups)*4)}))
 }
 let salt=0,success=false,peak=0
 for(const s of [0,0x9e3779b9,0x85ebca6b,0xc2b2ae35]){keys.fill(0);peak=0;success=true;for(const r of owners.values()){let found=false,h=branchOwnerHash(r.x,r.z,s,mask);for(let probe=0;probe<maxProbes;probe++){const at=((h+probe)&mask)*4;if(keys[at+3])continue;keys[at]=r.x;keys[at+1]=r.z;keys[at+2]=r.slot;keys[at+3]=1;peak=Math.max(peak,probe+1);found=true;break}if(!found){success=false;break}}if(success){salt=s>>>0;break}}
 if(!success)return null
 const touchedA=new Int32Array(256),touchedB=new Int32Array(256),marks=new Uint32Array(rows.length*maxGroups)
 let old=touchedA,next=touchedB,oldCount=0,nextCount=0,epoch=0,revision=0,tick=0,lastRevision=-1,changed=false
 function write(id,x,y,z){const offset=offsets.get(id);if(offset===undefined)return;if(nextCount>=next.length)throw Error('Branch pose capacity exceeded');const a=f(x),b=f(y),c=f(z);if(!finite(a)||!finite(b)||!finite(c)||Math.hypot(a,b,c)>responseMax+1e-6)throw Error('Invalid committed branch pose');if(!(a||b||c))return;const i=offset*4;marks[offset]=epoch;next[nextCount++]=offset;if(values[i]!==a||values[i+1]!==b||values[i+2]!==c){values[i]=a;values[i+1]=b;values[i+2]=c;changed=true}}
 function commit(state){if(!state||state.disposed||typeof state.forEachActive!=='function'||state.tick<tick)throw TypeError('Invalid branch pose commit');tick=state.tick;if(state.revision===lastRevision)return false;lastRevision=state.revision;epoch=(epoch+1)>>>0;if(!epoch){marks.fill(0);epoch=1}changed=false;nextCount=0;state.forEachActive(write);for(let k=0;k<oldCount;k++){const offset=old[k];if(marks[offset]!==epoch){values.fill(0,offset*4,offset*4+4);changed=true}}const swap=old;old=next;next=swap;oldCount=nextCount;if(changed)revision++;return changed}
 function lookup(x,z,group,out){if(!out||out.length<3)throw TypeError('Invalid branch pose output');out[0]=out[1]=out[2]=0;if(!Number.isInteger(group)||group<=0||group>=maxGroups)return false;x=f(x)===0?0:f(x);z=f(z)===0?0:f(z);const h=branchOwnerHash(x,z,salt,mask);for(let probe=0;probe<maxProbes;probe++){const at=((h+probe)&mask)*4;if(!keys[at+3])return false;if(keys[at]===x&&keys[at+1]===z){const i=(keys[at+2]*maxGroups+group)*4;out[0]=values[i];out[1]=values[i+1];out[2]=values[i+2];return true}}return false}
 return Object.freeze({keys,values,salt,mask,maxProbes,maxGroups,responseMax,peak,rows:rows.length,owner:id=>owners.get(id)??null,commit,lookup,get revision(){return revision},get tick(){return tick},get active(){return oldCount}})
}
export function projectedBranchImpact(direction,axis,lever){if(direction?.length!==3||axis?.length!==3||!direction.every(finite)||!axis.every(finite)||Math.abs(Math.hypot(...direction)-1)>1e-6||Math.abs(Math.hypot(...axis)-1)>1e-6||!finite(lever)||lever<0||lever>1)throw TypeError('Invalid branch impact projection');
 const dot=direction[0]*axis[0]+direction[1]*axis[1]+direction[2]*axis[2],x=direction[0]-axis[0]*dot,y=direction[1]-axis[1]*dot,z=direction[2]-axis[2]*dot,length=Math.hypot(x,y,z)
 return {fraction:clamp(length*length*lever*lever,0,1),direction:length>1e-8?[x/length,y/length,z/length]:direction}
}
