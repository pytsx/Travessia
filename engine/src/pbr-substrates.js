import {fract,clamp,hash,mix,noise,ramp} from './pbr-fields.js'
import {barkMacroFields,sampleBarkPlateFields} from './bark-morphology.js'
import {fractureNetwork} from './pbr-structure.js'

const ridge=(x,w)=>1-ramp(.13*w,w,x)
const centered=(x,y,w,h,s)=>noise(x,y,w,h,s)-.5
// Independent, broken bundles running along the growth axis. This is
// also the close-up residual. No sinusoidal carrier or row replication.
export function fibreRelief(u,v,s){
  const u1=u+.029*centered(u,v,10,7,s)+.006*centered(u,v,38,19,s+1)
  const v1=v+.054*centered(u,v,11,14,s+2)
  const lead=centered(u1,v1,84,13,s+3)
  const split=centered(u1,v1,197,36,s+4)
  const fuzz=centered(u1,v1,373,117,s+5)
  const intact=noise(u,v,32,22,s+6)
  return (.63*lead+.51*split+.37*fuzz)*(.42+.84*intact)-.22*ramp(.23,.4,split-.32*lead)
}
function bark(r){
  const m=r.morphology,d=r.detail,s=r.seed,S=1000*d.meters
  const count=S/m.widthMm*m.density
  const rifts=fractureNetwork(count,.26*count,s+800)
  const flakes=fractureNetwork(2.8*count,1.64*count,s+817)
  const knots=fractureNetwork(S/326,S/373,s+878)
  const largeFields=[],plates=[],q={},k={},f={}
  return (u,v,p)=>{
    barkMacroFields(u,v,s,d,largeFields)
    const [large,mid,grain]=largeFields
    // The outer lip and detached geometry still use the canonical plate ID.
    sampleBarkPlateFields(u,v,s,d,large,mid,grain,plates)
    const [id,,crack,rim,rupture]=plates
    knots(u+.012*mid,v+.015*grain+.03*mid,k)
    const knotSize=.057+.093*k.value
    const dist=Math.sqrt(k.dx*k.dx*1.4+k.dy*k.dy*.86)/knotSize
    const knotWeight=ramp(.28,.61,k.value)
    const swell=ridge(dist,2.8)*knotWeight
    const heart=ridge(dist,.75)*knotWeight
    const ring=ridge(Math.abs(dist-1),.19)*knotWeight
    // Grain diverts around the knot, avoiding any radial repeat.
    const warpX=.09*large+.018*mid+.009*grain+.32*k.dx*swell-.075*k.dy*swell
    const x=u+warpX,y=v+.046*mid+.044*large+.014*grain
    const fibre=fibreRelief(x,y,s+887)*d.micro
    const grit=(.46*centered(x,y,245,179,s+855)+.39*centered(u,v,439,451,s+843)
      +.36*centered(u,v,831,727,s+848))*d.micro
    rifts(x+.003*grit,y,q)
    flakes(x+.011*fibre+.003*grit,y+.01*grit,f)
    const side=clamp(.25+.74*noise(x,y,11,9,s+821)+.45*mid)
    const opening=(.038+.104*side)*(.32+.94*m.fissility)
    const split=ridge(q.edge,opening)*ramp(-.17,.47,side+grain*.6-.12)*(1-.85*swell)
    const tear=ridge(f.edge,.10)*ramp(.23,.72,noise(x,y,27,18,s+831)+.34*fibre+.51*rim)
    const flake=hash(id,91,s+802)-.5
    const plate=clamp(.6*crack+.46*rim)
    const bristle=ramp(.14,.40,fibre+grit*.4)
    const pore=m.porosity*ramp(.16,.37,grit+.38*grain-.26*fibre)
    const fissure=clamp(plate+split*.83+tear*.49+ring*.51)
    const raised=(1-split)*(1-ramp(opening,.29,q.edge))*ramp(.36,.77,q.value+.25*grain)
    const furrow=m.strata*(fibre*.35+.11*grain-.13*bristle)
    const layer=(.23+.17*m.coarse)*flake+.26*large+.25*mid+.13*(q.value-.5)
    const peel=raised*.13+(.08+.07*m.coarse)*(f.value-.5)+.33*grit-.19*pore
    p.height=m.depthMm*((layer+furrow+peel)*(1-.61*fissure)+.21*swell-.29*heart-.19*ring
      -.52*crack-.29*rim-.49*split-.24*tear-.11*plate*rupture)*(1-.42*m.compaction)
    p.fracture=fissure;p.porosity=pore;p.grain=grit
    p.exposure=clamp(.53+.54*large+.55*flake-.54*fissure+.18*raised+.45*grain)
    p.mineral=clamp(.24+large+.87*mid+.9*grit+.43*flake)
    p.tone=.51+.36*flake+.21*(q.value-.5)+.53*mid+.35*large+.37*fibre+.74*grit+
      .16*raised-.31*fissure+.22*swell-.39*heart-.12*ring
    p.rough=.17*fissure+.17*pore+.14*grit+.09*flake-.12*p.exposure
  }
}
function stone(r){
  const m=r.morphology,d=r.detail,s=r.seed,count=1000*d.meters/m.widthMm*m.density
  const blocks=fractureNetwork(count,count*1.16,s+520)
  const splinters=fractureNetwork(count*3.1,count*7.7,s+521)
  const a={},b={}
  return (u,v,p)=>{
    const fold=centered(u,v,3,4,s)*d.macro,tilt=centered(u,v,9,8,s+1)*d.meso
    const grit=centered(u,v,133,147,s+2)*d.micro,crystal=(.77*centered(u,v,381,407,s+3)+.48*centered(u,v,781,871,s+6))*d.micro
    const x=u+.064*fold+.025*tilt+.005*grit
    const y=v+.19*fold+.066*tilt+.017*centered(u,v,34,39,s+5)+.003*grit
    blocks(x,y,a)
    // Each block offsets its own bedding. Large faults terminate veins.
    const bed=y+.052*a.value
    splinters(x+.002*crystal,bed,b)
    const strata=centered(x,bed,12,77,s+14)+.46*centered(x,bed,35,165,s+15)
    const flint=noise(x,bed,22,26,s+23)
    const width=.012+.087*m.fissility*(.42+flint)
    const crack=ridge(a.edge,width)*(.29+.71*ramp(-.36,.15,tilt+grit*.3))
    const seam=m.fissility*ridge(b.edge,.098)*ramp(.19,.74,flint+.5*tilt)
    const pore=m.porosity*ramp(.24,.47,crystal+.5*grit)
    const shelf=m.strata*(.23*strata+.12*ramp(-.15,.08,strata)-.058)
    const quartz=ramp(.12,.47,strata+.43*grit)*m.strata
    const exposure=clamp(.49+.59*tilt+.39*strata+.42*(a.value-.5)-crack)
    p.height=m.depthMm*((.29+.51*m.coarse)*(a.value-.5)+a.dx*.25+a.dy*(.28*a.value-.14)+
      .47*fold+.28*tilt+shelf+.24*(b.value-.5)+.15*grit+.20*crystal-.75*crack-.36*seam-.15*pore)*(1-.47*m.compaction)
    p.fracture=clamp(crack+seam);p.exposure=exposure;p.grain=crystal;p.porosity=pore
    p.mineral=clamp(.13+.46*flint+quartz+.3*grit)
    p.tone=.33+.32*(a.value-.5)+.34*tilt+.26*fold+.35*quartz+.32*strata+.31*grit+.49*crystal-.24*crack-.14*seam
    p.rough=.08*grit+.12*crystal+.13*crack+.18*pore-.23*quartz-.09*exposure
  }
}
// The coarse fraction is buried at the contact ring. Chips, core and
// mineral all use the same irregular footprint. Smaller grains occupy
// the unfilled area and become flush under compaction.
function soil(r){
  const m=r.morphology,d=r.detail,s=r.seed,count=1000*d.meters/m.widthMm*Math.sqrt(m.density)
  const stones=fractureNetwork(count*.78,count*.92,s+650)
  const grains=fractureNetwork(count*3.5,count*3.9,s+671)
  const crumbs=fractureNetwork(count*8.6,count*7.8,s+679)
  const a={},b={},c={}
  return (u,v,p)=>{
    const drift=centered(u,v,4,5,s)*d.macro,clay=centered(u,v,17,19,s+2)*d.meso
    const dust=centered(u,v,243,259,s+3)*d.micro,grit=(.86*centered(u,v,467,431,s+4)+.56*centered(u,v,893,795,s+7))*d.micro
    const x=u+.046*drift+.008*clay+.0021*dust
    const y=v+.033*centered(u,v,6,7,s+10)+.015*clay+.0023*grit
    stones(x,y,a);grains(x,y,b);crumbs(x,y,c)
    const packed=clamp(m.compaction+.68*drift+.43*clay)
    const coarse=clamp(.77*m.coarse+.23*(d.gravel??m.coarse))
    const chance=ramp(.69-coarse,.86-coarse,a.value+drift*.57-.35*packed)
    const radius=.115+.325*hash(a.id,1,s+91)
    const angle=hash(a.id,2,s+92)-.5
    const length=Math.sqrt((a.dx+angle*a.dy)**2+1.42*a.dy*a.dy)
    const rim=(mix(length,Math.max(Math.abs(a.dx),Math.abs(a.dy)),.74*a.value)+.063*dust+.027*grit)/radius
    const mask=chance*ridge(rim,1.18)*ramp(.002,.1,a.edge)
    const core=chance*(1-ramp(.67,1.05,rim))*ramp(.008,.064,a.edge)
    const ring=chance*ridge(Math.abs(rim-1.02),.24)
    const sand=(.16+.84*b.value)*ridge(b.radius,.44)*ramp(0,.06,b.edge)
    const crumb=(.12+.88*c.value)*ridge(c.radius,.54)
    const pores=m.porosity*ramp(.07,.44,-grit+.43*dust+.41*(.32-crumb))*(1-.63*packed)
    const seam=m.fissility*ridge(a.edge,.028)*ramp(.42,.74,packed-clay*.46)
    const voids=clamp((pores+.36*ring+seam)*(1-core))
    const bank=.28*drift+.31*clay+.14*m.strata*centered(x,y,16,61,s+104)
    const bed=(.28*sand+.16*crumb+.17*dust+.13*grit-.07)*(1-.73*packed)-.35*voids
    const cap=mask*(.41+radius*1.37+.14*dust+.17*angle+.36*a.dx)*(1-.43*packed)
    p.height=m.depthMm*(bank+bed*(1-.82*core)+cap+.038*grit)
    p.grain=grit;p.fracture=voids;p.porosity=pores*(1-core)
    p.exposure=clamp(.47+.43*drift+.5*clay+.33*core-.41*voids+.34*sand)
    p.mineral=clamp(core*(.3+.68*a.value)+.31*sand)
    p.tone=mix(.41+.39*drift+.39*clay+.33*sand+.34*crumb+.34*dust+.32*grit-.21*voids,
      .24+.54*hash(a.id,8,s+94)+.25*dust+.21*grit,core)
    p.rough=.08+.12*grit+.17*voids+.08*crumb-.24*packed-.21*core-.12*sand
  }
}
export function substrateSampler(recipe){
  const sample={bark,stone,soil}[recipe.morphology.substrate](recipe)
  return (u,v,p)=>sample(fract(u),fract(v),p)
}
