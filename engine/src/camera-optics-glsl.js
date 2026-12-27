// The existing exposure target carries focus (reciprocal view distance) in
// G. Actual visible world depth drives gaze; the reserved foreground depth
// band is excluded. No synchronous GPU readback or second scene depth draw.
export const opticsMeter=`
uniform vec4 optics;
uniform float manualFocus;
uniform vec2 semanticFocus; // exact hostile surface distance and tolerance
float focusSample(vec2 uv){
  float z=rawDepth(uv);
  if(z<divide)return -1.;
  return 1./clamp(distanceZ(z),.2,200.);
}
float gazeFocus(){
  float center=focusSample(vec2(.5));
  if(center>=0.)return center;
  float a=focusSample(vec2(.485,.5)),b=focusSample(vec2(.515,.5));
  float c=focusSample(vec2(.5,.485)),d=focusSample(vec2(.5,.515));
  return max(max(a,b),max(c,d));
}
float semanticConfidence(float gaze){
  // Real GPU visibility is the final authority. A nearer solid, other
  // entity, sky or terrain cannot activate a hidden registered target.
  if(manualFocus>0.||semanticFocus.x<=0.||gaze<=0.||optics.x<=0.)return 0.;
  return abs(1./gaze-semanticFocus.x)<=semanticFocus.y?1.:0.;
}
float adaptFocus(float previous,float gaze,float confidence){
  if(optics.x<=0.)return 0.;
  float f=manualFocus>0.?manualFocus:confidence>0.?1./semanticFocus.x:gaze;
  if(f<0.)f=previous>0.?previous:.04;
  if(reset||previous<=0.)return f;
  float delta=f-previous;
  if(abs(delta)<max(.002,previous*.075))return previous;
  return mix(previous,f,1.-exp(-dt*(delta>0.?5.8:3.1)));
}
`
// Use the *current resolved frame* only. Its alpha is linear view distance,
// -1 for foreground viewmodels. Never sample over a hand or a depth edge.
// Motion uses true camera reprojection, not previous colour, and deliberately
// does NOT claim independent object motion (no object velocity target).
export const opticsFinish=`
uniform vec4 optics; // aperture, max CoC pixels, shutter, max motion pixels
uniform mat4 reprojection;
uniform vec2 clip;
vec4 opticTap(ivec2 p){return texelFetch(frame,clamp(p,ivec2(0),textureSize(frame,0)-1),0);}
float opticWeight(float z,float d){return z>0.?1.-smoothstep(.06,.23,abs(z-d)/max(d,.2)):0.;}
vec3 opticalColor(vec2 uv){
  ivec2 ip=ivec2(gl_FragCoord.xy);
  vec4 c=opticTap(ip);
  if(c.a<=0.||(optics.x<=0.&&optics.z<=0.))return c.rgb;
  float d=c.a;
  vec2 size=vec2(textureSize(frame,0));
  vec2 focus=texelFetch(exposure,ivec2(0),0).gb;
  float coc=min(optics.y,optics.x*(1.+.18*focus.y)*size.y*.025*abs(1./max(d,.2)-focus.x));
  vec2 v=vec2(0.);
  if(optics.z>0.){
    float z=(1.-clip.x/d)/clip.y;
    vec4 prev=reprojection*vec4(uv*2.-1.,z*2.-1.,1.);
    if(prev.w>0.){
      v=(uv-(.5+.5*prev.xy/prev.w))*size*optics.z;
      v*=min(1.,optics.w/max(.001,length(v)));
    }
  }
  vec3 acc=c.rgb;float total=1.;
  if(coc>.65){
    for(int i=0;i<8;i++){
      float angle=float(i)*.78539816;
      vec4 s=opticTap(ip+ivec2(round(vec2(cos(angle),sin(angle))*coc)));
      float w=opticWeight(s.a,d);
      acc+=s.rgb*w;total+=w;
    }
  }
  if(length(v)>.65){
    for(int i=1;i<=4;i++){
      vec4 s=opticTap(ip+ivec2(round(v*(float(i)*.25-.625))));
      float w=opticWeight(s.a,d);
      acc+=s.rgb*w;total+=w;
    }
  }
  return acc/total;
}
`
