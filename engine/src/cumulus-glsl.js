// Discrete connected cumulus masses. The field and wind already owned by
// spatialSkyGLSL determine a cluster's weather at its actual center.
// A bounded grid traversal selects the nearest group with real ellipsoid
// intersections; samples integrate only inside that group, not a deck.
export const cumulusGLSL=`
#ifdef SPATIAL_SKY_CUMULUS
uniform float spatialSkyCumulus,spatialSkyCumulusDetail;
const float cumulusCell=34.;
const float cumulusHeight=16.;
// Pure world-cell hash (no screen or frame coordinates).
float cumulusHash(vec2 v){
 vec3 p=fract(vec3(v.xyx)*.1031);
 p+=dot(p,p.yzx+33.33);
 return fract((p.x+p.y)*p.z);
}
vec2 cumulusRandom(vec2 cell,float salt){
 return vec2(cumulusHash(cell+vec2(salt,17.)),cumulusHash(cell+vec2(31.,salt)));
}
struct CumulusGroup {
 vec3 center;
 vec3 offset;
 vec3 baseSize;
 float variation;
 vec4 climate;
 vec4 shape;
 float presence;
};
vec4 cumulusClimate(vec2 local,out float convection){
 vec2 uv=(local-spatialSkyBounds.x)*spatialSkyBounds.y+spatialSkyBounds.z;
 vec2 interior=min(uv-vec2(spatialSkyBounds.z),vec2(1.-spatialSkyBounds.z)-uv);
 float edge=smoothstep(0.,2.*spatialSkyBounds.z*spatialSkyEdgeCells,min(interior.x,interior.y));
 vec4 packedWeather=textureLod(spatialSkyField,uv,0.);
 vec2 raw=mix(packedWeather.rg,packedWeather.ba,spatialSkyBlend);
 vec4 weather=spatialWeather(raw,spatialSkyEnvelopeA,edge);
 if(spatialSkyEnvelopeMix>0.)weather=mix(weather,spatialWeather(raw,spatialSkyEnvelopeB,edge),spatialSkyEnvelopeMix);
 convection=0.;
 #ifdef SPATIAL_SKY_COMPOSITION
 if(spatialSkyComposition>.5)convection=spatialConvection(raw,weather,edge);
 #endif
 return weather;
}
CumulusGroup cumulusGroup(vec2 cell,vec2 displacement,float height){
 vec2 rand=cumulusRandom(cell,1.3);
 vec2 center=(cell+.5)*cumulusCell+(rand-.5)*.9;
 float v=cumulusHash(cell+vec2(2.4,19.7));
 float convection;vec4 climate=cumulusClimate(center-displacement,convection);
 vec4 shape=spatialFormation(climate);
 float storm=shape.w;
 // Keep every ellipsoid inside its cell, including broad storm bodies.
 // Connected offset lobes produce irregular outlines rather than spheres.
 vec3 size=vec3(mix(12.0,15.7,storm),mix(7.1,8.4,storm),mix(10.5,15.5,storm))*mix(.75+.25*v,.91+.09*v,storm);
 float theta=v*6.2831853;vec3 offset=vec3(cos(theta),0.,sin(theta));
 float presence=1.;
 #ifdef SPATIAL_SKY_COMPOSITION
 if(spatialSkyComposition>.5){
  float choice=cumulusHash(cell+vec2(61.,-13.));
  float occupancy=shape.x*mix(.58,1.,convection);
  // Grow/dissolve individual world-anchored masses across the field
  // continuously; never switch an entire screen between recipes.
  presence=smoothstep(choice-.12,choice+.12,occupancy);
  size*=mix(.76,1.,presence);
 }
 #endif
 return CumulusGroup(vec3(center.x,height+mix(-1.8,1.8,v),center.y),offset,size,v,climate,shape,presence);
}
void cumulusLobe(CumulusGroup g,int i,out vec3 center,out vec3 size){
 vec3 r=g.baseSize;vec3 local=vec3(0.);
 if(i==0){local=vec3(0.,-r.y*.18,0.);size=r*vec3(1.,.80,mix(.92,1.,g.shape.w));}
 else if(i==1){local=vec3(-r.x*.36,r.y*.62,r.z*.12);size=r*vec3(.62,.83,.68);}
 else if(i==2){local=vec3(r.x*.37,r.y*.25,-r.z*.23);size=r*vec3(.61,.77,.63);}
 else if(i==3){local=vec3(r.x*.11,r.y*.72,r.z*.37);size=r*vec3(.54,.74,.57);}
 else if(i==4){local=vec3(-r.x*.11,-r.y*.37,-r.z*.45);size=r*vec3(.53,.53,.51);}
 else if(i==5){local=vec3(r.x*.49,-r.y*.13,r.z*.25);size=r*vec3(.45,.58,.47);}
 else{local=vec3(-r.x*.29,r.y*.99,-r.z*.19);size=r*vec3(.36,.48,.39);}
 // Vary orientation and lobe height per cell while retaining a connected
 // base and conservative horizontal bounds. A group has nested small
 // rounded lobes rather than repeated detached white spheres.
 if(i>0){
  vec2 corner=vec2((i==1||i==4||i==6)?-1.:1.,(i==1||i==3||i==5)?1.:-1.);
  local.xz=mix(local.xz,corner*r.xz*.32,g.shape.w*.85);
 }
 float cs=g.offset.x,sn=g.offset.z;
 vec2 rotated=mat2(cs,-sn,sn,cs)*local.xz;
 size.xz=min(size.xz,(vec2(16.4)-abs(rotated))/1.04);
 center=g.center+vec3(rotated.x,local.y*(.85+.24*g.variation),rotated.y);
}
vec2 ellipsoidInterval(vec3 ray,vec3 origin,vec3 center,vec3 radii){
 vec3 p=(origin-center)/radii,d=ray/radii;
 float a=dot(d,d),b=dot(p,d),c=dot(p,p)-1.;
 float discriminant=b*b-a*c;
 if(discriminant<0.)return vec2(1e5,-1.);
 float root=sqrt(discriminant);
 return vec2((-b-root)/a,(-b+root)/a);
}
vec2 cumulusBound(CumulusGroup g,vec3 ray,vec3 origin){
 vec3 extent=vec3(16.8,16.,16.8);
 vec3 inv=mix(vec3(-1.),vec3(1.),step(vec3(0.),ray))/max(abs(ray),vec3(.00001));
 vec3 tA=(g.center-extent-origin)*inv,tB=(g.center+extent-origin)*inv;
 vec3 enter=min(tA,tB),leave=max(tA,tB);
 return vec2(max(max(enter.x,enter.y),enter.z),min(min(leave.x,leave.y),leave.z));

}
vec2 cumulusInterval(CumulusGroup g,vec3 ray,vec3 origin){
 vec2 bound=cumulusBound(g,ray,origin); if(bound.y<=max(0.,bound.x))return vec2(1e5,-1.);
 vec2 result=vec2(1e5,-1.);
 for(int i=0;i<7;i++){
  vec3 center,size;cumulusLobe(g,i,center,size);
  vec2 interval=ellipsoidInterval(ray,origin,center,size*1.04);
  if(interval.y>max(0.,interval.x)){
   result.x=min(result.x,max(0.,interval.x));result.y=max(result.y,interval.y);
  }
 }
 return result;
}
struct CumulusHit { CumulusGroup group; vec2 interval; vec3 origin; };
struct CumulusPair {CumulusHit front;CumulusHit back;};
CumulusPair cumulusFind(vec3 ray,vec3 origin,float height,float speed){
 vec2 displacement=spatialSkyOrigin-spatialSkyAdvection*spatialSkyTime*speed;
 vec3 worldOrigin=origin+vec3(displacement.x,0.,displacement.y);
 float t0=max(0.,(height-cumulusHeight-origin.y)/max(.006,ray.y));
 float t1=(height+cumulusHeight-origin.y)/max(.006,ray.y);
 vec2 start=worldOrigin.xz+ray.xz*t0;
 vec2 cell=floor(start/cumulusCell);
 vec2 dir=sign(ray.xz);
 vec2 inv=1./max(abs(ray.xz),vec2(.00001));
 vec2 next=(cell+max(dir,vec2(0.)))*cumulusCell;
 vec2 crossing=t0+abs(next-start)*inv;
 vec2 delta=cumulusCell*inv;
 CumulusGroup best,behind;
 vec2 nearest=vec2(1e5,-1.),second=vec2(1e5,-1.);
 // World-cell traversal, bounded at grazing angles. The existing horizon
 // haze fades away this deck before rays can traverse many cells.
 for(int i=0;i<7;i++){
  CumulusGroup group=cumulusGroup(cell,displacement,height);
  float occupancy=mix(.94,1.,group.shape.w)*group.shape.x;
  bool hasMass=cumulusHash(cell+vec2(61.,-13.))<occupancy;
  #ifdef SPATIAL_SKY_COMPOSITION
  if(spatialSkyComposition>.5)hasMass=group.presence>0.;
  #endif
  if(hasMass){
   vec2 interval=cumulusInterval(group,ray,worldOrigin);
   if(interval.y>interval.x){
    if(interval.x<nearest.x){behind=best;second=nearest;best=group;nearest=interval;}
    else if(interval.x<second.x){behind=group;second=interval;}
   }
  }
  float crossed=min(crossing.x,crossing.y);
  if(crossed>t1||crossed>second.x)break;
  if(crossing.x<crossing.y){cell.x+=dir.x;crossing.x+=delta.x;}
  else{cell.y+=dir.y;crossing.y+=delta.y;}
 }
 return CumulusPair(CumulusHit(best,nearest,worldOrigin),CumulusHit(behind,second,worldOrigin));
}
// Density gradient from the actual ellipsoid union, not a planar normal.
// Nested procedural detail is world anchored and evaluated only in matter.
vec4 cumulusDistance(CumulusGroup g,vec3 point){
 float distance=1e4;vec3 gradient=vec3(0.);
 for(int i=0;i<7;i++){
  vec3 center,size;cumulusLobe(g,i,center,size);
  vec3 q=(point-center)/size;float d=length(q);
  vec3 outward=q/size/max(d,.0001);
  // Polynomial smooth union of normalized ellipsoid distance; the same
  // blend weights its analytic gradient. This removes stacked-lobe seams.
  float h=clamp(.5+.5*(distance-d)/.15,0.,1.);
  distance=mix(distance,d,h)-.15*h*(1.-h);
  gradient=mix(gradient,outward,h);
 }
 return vec4(gradient,distance);
}
float cumulusOpticalDensity(float distance){return 1.-smoothstep(.48,1.,distance);}
vec4 cumulusRender(CumulusHit hit,vec3 ray,vec3 lightDir,inout int budget,int steps){
 CumulusGroup g=hit.group;
 // The true lobe intersections select this group, but sample positions
 // follow its continuous conservative interval. Tangency with another
 // lobe must not change the entire sample lattice abruptly.
 vec2 sampleInterval=cumulusBound(g,ray,hit.origin);
 sampleInterval.x=max(0.,sampleInterval.x);
 float lengthRay=sampleInterval.y-sampleInterval.x;
 float integral=0.,shade=0.,weightedT=0.,transmit=1.;
 // Fixed stratified positions in exact ray interval; zero-density skips
 // and optical saturation terminate early without sample-count popping.
 float stepLength=lengthRay/float(steps);
 for(int i=0;i<8;i++){
  if(i>=steps||budget<=0||transmit<.025)break;
  float t=sampleInterval.x+(float(i)+.5)*stepLength;
  vec3 p=hit.origin+ray*t;
  vec4 distance=cumulusDistance(g,p);
  if(distance.a>=1.)continue;
  float detail=.5;
  if(g.presence*cumulusOpticalDensity(distance.a)*stepLength>.006){detail=mistNoise(cloudCoordinates(p)*.024);budget--;}
  // Erode the smooth geometric silhouette with world-space detail instead
  // of merely painting opacity variations over a perfect sphere.
  float rho=cumulusOpticalDensity(distance.a+.17*(1.-detail))*g.presence;
  float opacity=1.-exp(-rho*stepLength*mix(.38,.49,g.shape.w));
  float w=transmit*opacity;
  vec3 normal=distance.xyz/max(length(distance.xyz),.001);
  vec3 broad=(p-g.center)/g.baseSize;
  broad=broad/max(length(broad),.01);
  // Cloud volume is not a hard surface: give the large body a continuous
  // light side and use fine lobe normals only weakly in the outer shell.
  float macroFace=smoothstep(-.8,.95,dot(broad,lightDir));
  float fineFace=smoothstep(-.8,.95,dot(normal,lightDir));
  float lightSide=(.14+.86*mix(macroFace,fineFace,.22*(1.-rho)))*mix(1.055,.88,smoothstep(.2,.8,detail));
  shade+=w*lightSide;weightedT+=w*t;
  integral+=w;transmit*=1.-opacity;
 }
 if(integral>.0001&&spatialSkyCumulusDetail<1.5){
  // Economical direct sky uses the same density integration and order,
  // but omits source-side probes. Broad underside lighting remains.
  shade=integral*.08+shade*.68;
 }else if(integral>.0001){
  vec3 p=hit.origin+ray*(weightedT/integral);
  // Smooth bounded optical probes toward the sun/moon at the visible
  // centroid; avoid jumping light-exit distances between adjacent lobes.
  vec3 side=normalize(cross(lightDir,abs(lightDir.z)<.9?vec3(0.,0.,1.):vec3(1.,0.,0.)));
  float a=cumulusOpticalDensity(cumulusDistance(g,p+lightDir*4.).a);
  float b=cumulusOpticalDensity(cumulusDistance(g,p+lightDir*8.+side*3.).a);
  float c=cumulusOpticalDensity(cumulusDistance(g,p+lightDir*8.-side*3.).a);
  // Diffuse irradiance survives indirect scattering; broad source-area
  // probes soften abrupt self-shadow transitions between neighboring lobes.
  float shadow=mix(.53,1.,exp(-mix(.11,.18,g.shape.w)*(a*4.+(b+c)*2.)));
  shade=integral*.06+shade*.94*shadow;
 }
 return vec4(integral,shade/max(integral,.0001),0.,0.);
}
// Reflected rays retain the very same groups, order, field and world
// projection. Water roughness tolerates cheaper continuous chord opacity
// and broad illumination; both front and back use identical approximation.
vec4 cumulusApproximation(CumulusHit hit,vec3 ray,vec3 lightDir,inout int budget){
 CumulusGroup g=hit.group;
 float chord=0.,moment=0.;
 for(int i=0;i<7;i++){
  vec3 center,size;cumulusLobe(g,i,center,size);
  vec2 interval=ellipsoidInterval(ray,hit.origin,center,size);
  float a=max(0.,interval.x),b=interval.y,ell=max(0.,b-a);
  chord+=ell;moment+=ell*.5*(a+b);
 }
 if(chord<=.0001||budget<=0)return vec4(0.);
 vec3 p=hit.origin+ray*(moment/chord);
 float detail=mistNoise(cloudCoordinates(p)*.024);budget--;
 float alpha=1.-exp(-chord*mix(.075,.12,g.shape.w)*mix(.94,1.06,detail)*g.presence);
 vec3 broad=(p-g.center)/g.baseSize;
 broad=broad/max(length(broad),.01);
 float side=.08+.75*smoothstep(-.8,.95,dot(broad,lightDir));
 return vec4(alpha,side,0.,0.);
}
#endif
`
