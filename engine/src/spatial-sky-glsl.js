import {cumulusGLSL} from './cumulus-glsl.js'
// Only compiled by an explicitly spatial sky. Two 2D weather taps (one per
// actual cloud plane) and five existing 3D volume taps (3 low + 2 high).
// Same atlas/profile/solar palette, world anchored, no added pass/renderer.
export const spatialSkyGLSL=`
#ifdef SPATIAL_SKY
uniform sampler2D spatialSkyField;
uniform float spatialSkyEnabled,spatialSkyBlend,spatialSkyEnvelopeMix,spatialSkyTime,spatialSkyEdgeCells,spatialSkyNoiseOffset;
uniform vec3 spatialSkyBounds;
uniform vec4 spatialSkyEnvelopeA,spatialSkyEnvelopeB;
uniform vec2 spatialSkyAdvection,spatialSkyOrigin,spatialSkyHeights,spatialSkySpeeds;
uniform float spatialSkyRecipe,spatialSkyRecipeOvercast,spatialSkyCover;
uniform vec4 spatialSkyClear,spatialSkyFog,spatialSkyRain,spatialSkyStorm;
uniform vec3 spatialSkyBaseColors[5],spatialSkyWarmColors[5],spatialSkyGreyColors[5],spatialSkyLightning;
uniform vec4 spatialSkySolar; // day, twilight, star visibility, night sky radiance
uniform float spatialSkyStormLight;
uniform vec2 spatialSkyPrecipitationRain,spatialSkyPrecipitationStorm;
vec4 spatialWeather(vec2 raw,vec4 envelope,float edge){
 float weight=envelope.w*edge;
 float wet=smoothstep(.40,.68,raw.x),veil=smoothstep(.22,.77,raw.x);
 vec3 climate=envelope.xyz*mix(vec3(1.),vec3(wet,veil,wet),weight);
 float cloud=clamp(dot(climate,vec3(.69,.48,.15))+weight*.18*raw.y,0.,1.);
 return vec4(climate,cloud);
}
vec4 spatialFormation(vec4 climate){
 float baseCloud=min(1.,dot(climate.xyz,vec3(.69,.48,.15)));
 if(spatialSkyRecipe<.5)return vec4(spatialSkyCover+(1.-spatialSkyCover)*climate.w,0.,1.,climate.w);
 vec4 shape=mix(spatialSkyClear,spatialSkyFog,smoothstep(0.,1.,climate.y));
 shape=mix(shape,spatialSkyRain,smoothstep(0.,.58,climate.x));
 shape=mix(shape,spatialSkyStorm,smoothstep(0.,1.,climate.z));
 if(spatialSkyRecipeOvercast<.5)shape.w=baseCloud;
 float regional=max(0.,climate.w-baseCloud);
 shape.x=min(1.,shape.x+regional);shape.w=min(1.,shape.w+regional);
 return shape;
}
#ifdef SPATIAL_SKY_COMPOSITION
uniform float spatialSkyComposition;
// Presentation proxy for convective cloud morphology, not a second
// meteorological solver. Both local values and field edge authority use
// exactly the same weather image/envelope as the existing sky.
float spatialConvection(vec2 raw,vec4 weather,float edge){
 float humid=smoothstep(.25,.80,raw.x),cell=smoothstep(.18,.82,raw.y);
 float regional=mix(.38,.12+.70*humid*cell,edge);
 return clamp(regional+.48*weather.z+.20*weather.x,0.,1.);
}
float stratusShare(float convection,float rain,float storm){
 // Widespread stratiform cloud persists in a precipitating air mass,
 // while local convective cells grow above/below it without global fade.
 float scattered=1.-smoothstep(.20,.96,convection);
 return mix(.18+.68*scattered,.74,smoothstep(0.,1.,max(storm,rain*.72)));
}
#endif
struct CloudLayer {vec4 shape;float storm;float rain;vec3 detail;vec3 depthStep;float visibility;float convection;};
vec3 cloudCoordinates(vec3 p){
 return vec3(p.x*.866-p.z*.5,p.x*.25+p.z*.433+p.y*.4,p.x*.433+p.z*.75-p.y*.23);
}
CloudLayer spatialLayer(vec3 ray,vec3 origin,float height,float speed,float scale,float halfThickness){
 // Genuine ray-plane intersection within the resident field. Sample only
 // known weather; blend to authored envelope at/outside the field edge.
 float distance=max(0.,height-origin.y)/max(.006,ray.y);
 vec2 hit=origin.xz+ray.xz*distance;
 vec2 uv=(hit-spatialSkyBounds.x)*spatialSkyBounds.y+spatialSkyBounds.z;
 vec2 interior=min(uv-vec2(spatialSkyBounds.z),vec2(1.-spatialSkyBounds.z)-uv);
 float edge=smoothstep(0.,2.*spatialSkyBounds.z*spatialSkyEdgeCells,min(interior.x,interior.y));
 if(height<=origin.y||ray.y<=0.)edge=0.;
 vec4 packedWeather=textureLod(spatialSkyField,uv,0.);
 vec2 raw=mix(packedWeather.rg,packedWeather.ba,spatialSkyBlend);
 vec4 weather=spatialWeather(raw,spatialSkyEnvelopeA,edge);
 if(spatialSkyEnvelopeMix>0.)weather=mix(weather,spatialWeather(raw,spatialSkyEnvelopeB,edge),spatialSkyEnvelopeMix);
 // World metres, not camera-relative noise. Weather front and lower detail
 // advect with the authoritative field; upper detail has authored velocity.
 vec2 world=hit+spatialSkyOrigin-spatialSkyAdvection*spatialSkyTime*speed;
 // True plane intersection shared by weather and body. A clamp on ray
 // distance created an artificial cylindrical seam at the horizon; do
 // not bend the geometry. Instead fade the projected body naturally
 // into the existing atmospheric veil before the grazing gradient
 // becomes too compressed. Weather coloration remains directional.
 float visibility=smoothstep(.16,.34,ray.y);
 if(height<=origin.y)visibility=0.;
 // Broad, world-metre body noise. Fixed oblique basis avoids an
 // axis-aligned lattice slice; local weather changes coverage/density,
 // never rescales world coordinates (which warped the phase at fronts).
 vec3 detail=cloudCoordinates(vec3(world.x,height,world.y))*scale
   +vec3(spatialSkyNoiseOffset,.24,spatialSkyNoiseOffset*.4);
 // Fixed stratified samples within a thick world-space cloud slab.
 // Travel along the same real ray, not a zoomed/warped plane or random
 // screen offset. The layer midpoint is still the one weather-map tap.
 vec3 depthStep=cloudCoordinates(ray*(halfThickness/max(.006,ray.y)))*scale;
 float convection=0.;
 #ifdef SPATIAL_SKY_COMPOSITION
 if(spatialSkyComposition>.5)convection=spatialConvection(raw,weather,edge);
 #endif
 return CloudLayer(spatialFormation(weather),weather.z,weather.x,detail,depthStep,visibility,convection);
}
vec3 spatialColor(int index,float overcast,float storm,float rain){
 vec3 color=mix(spatialSkyBaseColors[index],spatialSkyWarmColors[index],spatialSkySolar.y*(1.-overcast)*.9);
 color=mix(color,spatialSkyGreyColors[index],overcast)*mix(1.,spatialSkyStormLight,smoothstep(0.,1.,storm));
 // Same authored day/night radiance response, but use the actual weather sampled
 // along this sky ray, not the observer's local precipitation.
 float wet=smoothstep(0.,.58,rain),severe=smoothstep(0.,1.,max(storm,(rain-.58)/.42));
 vec2 grade=mix(mix(vec2(1.),spatialSkyPrecipitationRain,wet),spatialSkyPrecipitationStorm,severe);
 color*=index==4?grade.y:grade.x;
 if(index!=4)color*=spatialSkySolar.w;
 color+=spatialSkyLightning;
 if(index==4)color*=spatialSkySolar.z*(1.-overcast*.93);
 return color;
}
// Exact previous stratus appearance, reused by both legacy and composite
// paths. Do not swap detail methods at a near-cloud silhouette.
vec4 spatialStratus(CloudLayer low,float path,float mu,vec3 glowColor){
 vec3 lo=low.detail;
 float lowSoftness=.14*low.shape.z,lowBias=low.shape.y+.26*low.shape.w;
  float lowBody=mistNoise(lo-low.depthStep*.50);
  float lowDetail=mistNoise(lo*2.13+vec3(.19,.07,.31));
  float lowEdge=mistNoise((lo+low.depthStep*.50)*4.5+vec3(.31,.23,.11));
  float lowStructure=lowBody*.58+lowDetail*.28+lowEdge*.14;
  float lowDensity=smoothstep(.49-lowSoftness,.49+lowSoftness,lowStructure+lowBias);
  float lowCover=1.-exp(-lowDensity*mix(1.6,3.0,low.shape.w)*path);
  float lowRim=smoothstep(.06,.35,lowDensity)*(1.-smoothstep(.35,.75,lowDensity));
  vec3 lowLight=mix(spatialColor(3,low.shape.w,low.storm,low.rain),spatialColor(2,low.shape.w,low.storm,low.rain),smoothstep(.30,.78,lowStructure+.08*low.shape.w));
  lowLight*=mix(.74,1.22,smoothstep(.23,.76,lowStructure));lowLight+=glowColor*lowRim*(.12+pow(mu,4.)*.83);
 return vec4(lowLight,lowCover);
}
${cumulusGLSL}
// Shared high-layer coverage for both visible and diffuse directional sky.
float spatialHighCoverage(CloudLayer low){
 float cover=.48;
 #ifdef SPATIAL_SKY_CUMULUS
 if(spatialSkyCumulus>.5)cover=mix(.25,.23,low.shape.w);
 #ifdef SPATIAL_SKY_COMPOSITION
 if(spatialSkyComposition>.5)cover=mix(.44,.28,low.convection);
 #endif
 #endif
 return cover;
}
vec3 spatialHeavens(vec3 d,vec3 origin,bool direct){
 if(d.y<=-.04)return horizon;
 float h=max(0.,d.y),mu=max(0.,dot(d,starDir));
 CloudLayer low=spatialLayer(d,origin,spatialSkyHeights.x,spatialSkySpeeds.x,.00205,6.);
 CloudLayer high=spatialLayer(d,origin,spatialSkyHeights.y,spatialSkySpeeds.y,.00140,5.);
 float overcast=max(low.shape.w,high.shape.w*.65),storm=max(low.storm,high.storm*.65),rain=max(low.rain,high.rain*.65);
 vec3 poleColor=spatialColor(0,overcast,storm,rain),horizonColor=spatialColor(1,overcast,storm,rain);
 // Near-ground fog still belongs to the observer's real local atmosphere.
 horizonColor=mix(horizon,horizonColor,smoothstep(.035,.22,h));
 vec3 glowColor=spatialColor(4,overcast,storm,rain);
 vec3 sky=mix(horizonColor,poleColor,1.-exp(-h*3.1));
 sky+=glowColor*(.28*pow(mu,7.)+(direct?.76*pow(mu,70.):0.));
 float disk=direct?smoothstep(.99855,.99883,mu):0.;
 float diskVisibility=1.;
 #ifdef SPATIAL_SKY_CUMULUS
 if(spatialSkyCumulus>.5)diskVisibility=1.-smoothstep(.28,.86,overcast);
 #endif
 if(disk>0.&&diskVisibility>0.)sky+=disk*diskVisibility*glowColor*(1.55+.7*mistNoise(d*2.9));
 // Multiscale body plus detail at distinct slab depths. Each layer's
 // broad density is world anchored; higher octaves restore irregular
 // cauliflower edges instead of contour ribbons from single-scale noise.
 // Five texture taps total, no loop or additional pass.
 vec3 lo=low.detail,hi=high.detail;
 float lowSoftness=.14*low.shape.z,highSoftness=.15*high.shape.z;
 float lowBias=low.shape.y+.26*low.shape.w,highBias=high.shape.y+.23*high.shape.w;
 float highBody=mistNoise(hi-high.depthStep*.45);
 float highEdge=mistNoise((hi+high.depthStep*.45)*3.26+vec3(.17,.29,.41));
 float highStructure=highBody*.71+highEdge*.29;
 float highDensity=smoothstep(.52-highSoftness,.52+highSoftness,highStructure+highBias);
 float path=min(2.2,1./max(h,.16));
 float highCover=1.-exp(-highDensity*1.15*path);
 float highRim=smoothstep(.04,.32,highDensity)*(1.-smoothstep(.32,.72,highDensity));
 vec3 highLight=mix(spatialColor(3,high.shape.w,high.storm,high.rain),spatialColor(2,high.shape.w,high.storm,high.rain),smoothstep(.30,.78,highStructure+.08*high.shape.w));
 highLight*=mix(.80,1.14,smoothstep(.23,.76,highStructure));
 highLight+=glowColor*highRim*(.12+pow(mu,4.)*.83);
 float lowCover=0.;vec3 lowLight=vec3(0.);
 #ifdef SPATIAL_SKY_CUMULUS
 if(spatialSkyCumulus>.5){
  if(low.visibility>0.){
   CumulusPair hit=cumulusFind(d,origin,spatialSkyHeights.x,spatialSkySpeeds.x);
   if(hit.front.interval.y>hit.front.interval.x){
    #ifdef SPATIAL_SKY_CUMULUS_REFLECT
    int budget=2;vec4 body=cumulusApproximation(hit.front,d,starDir,budget);
    #else
    int steps=spatialSkyCumulusDetail<2.5?4:8;
    int budget=steps;
    vec4 body=cumulusRender(hit.front,d,starDir,budget,steps);
    #endif
    CumulusGroup G=hit.front.group;
    vec3 frontColor=mix(spatialColor(2,G.shape.w,G.climate.z,G.climate.x),spatialColor(3,G.shape.w,G.climate.z,G.climate.x),body.y);
    frontColor+=glowColor*pow(mu,6.)*smoothstep(.02,.35,body.x)*(1.-smoothstep(.38,.85,body.x))*.18;
    vec3 premultiplied=frontColor*body.x;lowCover=body.x;
    // Two ordered intersections, one shared eight-tap optical budget.
    // Only reveal a farther mass where near material transmits light.
    if(body.x<.99&&budget>0&&hit.back.interval.y>hit.back.interval.x){
     #ifdef SPATIAL_SKY_CUMULUS_REFLECT
     vec4 back=cumulusApproximation(hit.back,d,starDir,budget);
     #else
     vec4 back=cumulusRender(hit.back,d,starDir,budget,steps);
     #endif
     CumulusGroup B=hit.back.group;
     vec3 backColor=mix(spatialColor(2,B.shape.w,B.climate.z,B.climate.x),spatialColor(3,B.shape.w,B.climate.z,B.climate.x),back.y);
     float weight=(1.-body.x)*back.x;premultiplied+=backColor*weight;lowCover+=weight;
    }
    lowLight=premultiplied/max(lowCover,.0001);
   }
  }
  #ifdef SPATIAL_SKY_COMPOSITION
  if(spatialSkyComposition>.5){
   float stratusWeight=stratusShare(low.convection,low.rain,low.storm)*low.shape.x;
   // No full old-deck sample when opaque volume hides it or its regional
   // weight is zero. Else identical stratus appearance; no quality switch
   // at a cloud tangent. Premultiplied transmission preserves both layers.
   if(lowCover<.995&&stratusWeight>0.&&low.visibility>0.){
    vec4 stratus=spatialStratus(low,path,mu,glowColor);
    float weight=(1.-lowCover)*stratus.a*stratusWeight;
    lowLight=(lowLight*lowCover+stratus.rgb*weight)/max(lowCover+weight,.0001);
    lowCover+=weight;
   }
  }
  #endif
 }else
 #endif
 {
  vec4 stratus=spatialStratus(low,path,mu,glowColor);
  lowLight=stratus.rgb;lowCover=stratus.a;
 }
 // High wisps behind the denser low deck; same five volume taps as before.
 float transmission=.95-.38*disk;
 float highCoverage=spatialHighCoverage(low);
 sky=mix(sky,highLight,high.shape.x*highCover*highCoverage*transmission*high.visibility);
 float lowCoverage=low.shape.x;
 #ifdef SPATIAL_SKY_CUMULUS
 if(spatialSkyCumulus>.5)lowCoverage=1.;
 #endif
 sky=mix(sky,lowLight,lowCoverage*lowCover*transmission*low.visibility);
 // The visible cloud colour is diffuse scattering, not stellar visibility.
 // Existing low volume/stratus and high slab alpha give two independent
 // clear-line-of-sight fractions; do not use the artistic high deck cap or
 // solar disk blend here. No additional cloud field/noise sample.
 float starTransmission=stellarCloudTransmission(lowCoverage*lowCover*low.visibility,high.shape.x*highCover*high.visibility);
 float stars=(1.-spatialSkySolar.x)*(1.-overcast)*starTransmission;
 if(!direct)stars=0.;
 if(stars>0.)sky+=vec3(.72,.88,1.)*smoothstep(.891,.994,mistNoise(d*3.7))*stars;
 return mix(horizonColor,sky,smoothstep(-.04,.23,d.y));
}
#endif
`
