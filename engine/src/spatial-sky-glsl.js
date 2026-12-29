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
struct CloudLayer {vec4 shape;float storm;float rain;vec3 detail;vec3 depthStep;float visibility;};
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
 vec4 packedWeather=texture2D(spatialSkyField,uv);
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
 return CloudLayer(spatialFormation(weather),weather.z,weather.x,detail,depthStep,visibility);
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
vec3 spatialHeavens(vec3 d,vec3 origin){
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
 sky+=glowColor*(.28*pow(mu,7.)+.76*pow(mu,70.));
 float disk=smoothstep(.99855,.99883,mu);
 if(disk>0.)sky+=disk*glowColor*(1.55+.7*mistNoise(d*2.9));
 // Multiscale body plus detail at distinct slab depths. Each layer's
 // broad density is world anchored; higher octaves restore irregular
 // cauliflower edges instead of contour ribbons from single-scale noise.
 // Five texture taps total, no loop or additional pass.
 vec3 lo=low.detail,hi=high.detail;
 float lowSoftness=.14*low.shape.z,highSoftness=.15*high.shape.z;
 float lowBias=low.shape.y+.26*low.shape.w,highBias=high.shape.y+.23*high.shape.w;
 float lowBody=mistNoise(lo-low.depthStep*.50);
 float lowDetail=mistNoise(lo*2.13+vec3(.19,.07,.31));
 float lowEdge=mistNoise((lo+low.depthStep*.50)*4.5+vec3(.31,.23,.11));
 float highBody=mistNoise(hi-high.depthStep*.45);
 float highEdge=mistNoise((hi+high.depthStep*.45)*3.26+vec3(.17,.29,.41));
 float lowStructure=lowBody*.58+lowDetail*.28+lowEdge*.14;
 float highStructure=highBody*.71+highEdge*.29;
 float lowDensity=smoothstep(.49-lowSoftness,.49+lowSoftness,lowStructure+lowBias);
 float highDensity=smoothstep(.52-highSoftness,.52+highSoftness,highStructure+highBias);
 // Beer-Lambert transmission along a bounded optical path. Dense cores
 // attenuate light, while edges retain backlit scattering. A physical
 // grazing plane cannot become infinitely opaque at the horizon.
 float path=min(2.2,1./max(h,.16));
 float lowCover=1.-exp(-lowDensity*mix(1.6,3.0,low.shape.w)*path),highCover=1.-exp(-highDensity*1.15*path);
 float lowRim=smoothstep(.06,.35,lowDensity)*(1.-smoothstep(.35,.75,lowDensity));
 float highRim=smoothstep(.04,.32,highDensity)*(1.-smoothstep(.32,.72,highDensity));
 vec3 lowLight=mix(spatialColor(3,low.shape.w,low.storm,low.rain),spatialColor(2,low.shape.w,low.storm,low.rain),smoothstep(.30,.78,lowStructure+.08*low.shape.w));
 vec3 highLight=mix(spatialColor(3,high.shape.w,high.storm,high.rain),spatialColor(2,high.shape.w,high.storm,high.rain),smoothstep(.30,.78,highStructure+.08*high.shape.w));
 // Extinction may saturate in a storm. Lighting structure must not;
 // the same multiscale density samples still modulate the cloudy surface
 // instead of turning a heavy rain front into a flat grey slab.
 lowLight*=mix(.74,1.22,smoothstep(.23,.76,lowStructure));
 highLight*=mix(.80,1.14,smoothstep(.23,.76,highStructure));
 lowLight+=glowColor*lowRim*(.12+pow(mu,4.)*.83);highLight+=glowColor*highRim*(.12+pow(mu,4.)*.83);
 float stars=(1.-spatialSkySolar.x)*(1.-overcast);
 if(stars>0.)sky+=vec3(.72,.88,1.)*smoothstep(.891,.994,mistNoise(d*3.7))*stars;
 // High wisps behind the denser low deck; same five volume taps as before.
 float transmission=.95-.38*disk;
 sky=mix(sky,highLight,high.shape.x*highCover*.48*transmission*high.visibility);
 sky=mix(sky,lowLight,low.shape.x*lowCover*transmission*low.visibility);
 return mix(horizonColor,sky,smoothstep(-.04,.23,d.y));
}
#endif
`
