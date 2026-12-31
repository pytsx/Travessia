import {spatialSkyGLSL} from './spatial-sky-glsl.js'
export const atmosphere = `
uniform highp sampler3D clouds;
uniform vec3 pole,horizon,glow,cloudLight,cloudDark,starDir;
uniform float drift,night,cloudCover,overcast,cloudDensityBias,cloudFormationScale;
float mistNoise(vec3 x){return textureLod(clouds,x,0.).r;}
// Direct stellar radiance is extinguished through the actual cloud column.
// The diffuse colour blend intentionally stays soft; it is not the clear
// line-of-sight fraction for distant point sources. Reuse its optical alpha
// before artistic layer/disk multipliers, with bounded optical extinction.
float stellarCloudTransmission(float lowOpacity,float highOpacity){
 float t=(1.-clamp(lowOpacity,0.,1.))*(1.-clamp(highOpacity,0.,1.));
 t*=t;t*=t;return t*t;
}
${spatialSkyGLSL}
vec3 heavensRadiance(vec3 d,vec3 origin,bool direct){
 #ifdef SPATIAL_SKY
 if(spatialSkyEnabled>.5)return spatialHeavens(d,origin,direct);
 #endif
 if(d.y<=-.04)return horizon;
 float h=max(0.,d.y);
 float mu=max(0.,dot(d,starDir));
 vec3 sky=mix(horizon,pole,1.-exp(-h*3.1));
 sky+=glow*(.28*pow(mu,7.)+(direct?.76*pow(mu,70.):0.));
 float disk=direct?smoothstep(.99855,.99883,mu):0.;
 if(disk>0.)sky+=disk*glow*(1.55+.7*mistNoise(d*2.9));
 // Scale changes the angular formation, not the fixed-clock wind offset.
 // Fallback 1 supports older sky uniform consumers with no cloud profile.
 float formation=cloudFormationScale>0.?cloudFormationScale:1.;
 vec3 p=d*vec3(.091,.052,.091)/(h+.27)*formation+vec3(drift,.24,drift*.4);
 float layer=mistNoise(p)*.52+mistNoise(p*2.13)*.255+mistNoise(p*4.5)*.13+mistNoise(p*9.8)*.065+mistNoise(p*21.)*.03;
 layer+=cloudDensityBias;
 float cover=smoothstep(.37,.67,layer+.23*overcast);
 float rim=smoothstep(.34,.56,layer)*(1.-smoothstep(.5,.77,layer));
 vec3 color=mix(cloudLight,cloudDark,smoothstep(.36,.74,layer));
 color+=glow*rim*(.12+pow(mu,4.)*.83);
 sky=mix(sky,color,cloudCover*cover*(.95-.38*disk));
 float stars=night*stellarCloudTransmission(cloudCover*cover,0.);
 if(!direct)stars=0.;
 if(stars>0.){
 float dots=mistNoise(d*3.7);
 sky+=vec3(.72,.88,1.)*smoothstep(.891,.994,dots)*stars;
 }
 return mix(horizon,sky,smoothstep(-.04,.23,d.y));
}
vec3 heavens(vec3 d,vec3 origin){return heavensRadiance(d,origin,true);}
vec3 heavensDiffuse(vec3 d,vec3 origin){return heavensRadiance(d,origin,false);}
`
