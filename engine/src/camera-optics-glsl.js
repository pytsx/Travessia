// The existing exposure target carries focus (reciprocal view distance) in
// G. Actual visible world depth drives gaze; the reserved foreground depth
// band is excluded. No synchronous GPU readback or second scene depth draw.
export const opticsMeter=`
uniform vec4 optics;
uniform float manualFocus;
uniform vec4 semanticFocus; // surface distance, tolerance, validated ray UV
uniform float semanticHostile;
float focusSample(vec2 uv){
  float z=rawDepth(uv);
  if(z<divide)return -1.;
  return 1./clamp(distanceZ(z),.2,200.);
}
float gazeFocus(vec2 uv){
  float center=focusSample(uv);
  if(center>=0.)return center;
  float a=focusSample(uv+vec2(-.015,0.)),b=focusSample(uv+vec2(.015,0.));
  float c=focusSample(uv+vec2(0.,-.015)),d=focusSample(uv+vec2(0.,.015));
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
  float f=manualFocus>0.?manualFocus:confidence>0.?1./semanticFocus.x:previous;
  if(f<=0.)return 0.;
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
uniform float manualFocus;
uniform vec2 fixedFarFocus; // view metres, bounded strength
uniform sampler2D opticalSource; // existing current HDR world colour/alpha
uniform vec2 jitter;
float foregroundEffect(vec2 uv){return step(1.025,texture2D(opticalSource,clamp(uv+jitter,vec2(0.),vec2(1.))).a);}
vec4 opticTap(ivec2 p){return texelFetch(frame,clamp(p,ivec2(0),textureSize(frame,0)-1),0);}
float opticWeight(float z,float d){return z>0.?1.-smoothstep(.06,.23,abs(z-d)/max(d,.2)):0.;}
vec3 opticalColor(vec2 uv){
  ivec2 ip=ivec2(gl_FragCoord.xy);
  vec4 c=opticTap(ip);
  if(c.a<=0.||(optics.x<=0.&&optics.z<=0.))return c.rgb;
  float d=c.a;
  vec2 size=vec2(textureSize(frame,0));
  vec3 focus=texelFetch(exposure,ivec2(0),0).gba;
  // Gameplay only softens the farther plane; retain the whole subject and
  // nearer foreground. Explicit manual narrative focus can use both sides.
  float delta=manualFocus>0.?abs(1./max(d,.2)-focus.x):max(0.,focus.x*.80-1./max(d,.2));
  float activation=manualFocus>0.?1.:focus.y;
  float coc=fixedFarFocus.x>0.?min(optics.y,optics.y*fixedFarFocus.y*max(0.,1.-fixedFarFocus.x/max(d,.2))):min(optics.y,optics.x*activation*(1.+.18*focus.z)*size.y*.025*delta);
  // Native additive coverage raises linear HDR alpha above ordinary opaque
  // alpha. It is existing source metadata, not a second depth/presentation
  // pass; keep visible emissive spell coverage crisp under either optic.
  vec2 v=vec2(0.);
  if(optics.z>0.){
    float z=(1.-clip.x/d)/clip.y;
    vec4 prev=reprojection*vec4(uv*2.-1.,z*2.-1.,1.);
    if(prev.w>0.){
      v=(uv-(.5+.5*prev.xy/prev.w))*size*optics.z;
      v*=min(1.,optics.w/max(.001,length(v)));
    }
  }
  float movement=length(v);
  if(coc<=.65&&movement<=.65)return c.rgb;
  if(foregroundEffect(uv)>0.)return c.rgb;
  vec3 acc=c.rgb;float total=1.;
  if(coc>.65){
    vec3 dofAcc=vec3(0.);float dofTotal=0.;
    int taps=optics.y<=2.5?4:8;
    for(int i=0;i<8;i++){
      if(i>=taps)break;
      float angle=float(i)*6.2831853/float(taps);
      ivec2 samplePixel=ip+ivec2(round(vec2(cos(angle),sin(angle))*coc));
      vec4 s=opticTap(samplePixel);
      float w=opticWeight(s.a,d)*(1.-foregroundEffect((vec2(samplePixel)+.5)/size));
      dofAcc+=s.rgb*w;dofTotal+=w;
    }
    // At a mixed-depth silhouette the temporal colour may already contain
    // both subpixel surfaces while current depth selects only one. Fade the
    // fixed focus filter according to its own accepted depth samples, not
    // another depth pass. Fully agreeing far surfaces keep the old blur;
    // motion and emissive/foreground rejection are otherwise unchanged.
    float agreement=smoothstep(.35,.85,dofTotal/float(taps));
    acc+=dofAcc*agreement;total+=dofTotal*agreement;
  }
  if(movement>.65){
    for(int i=1;i<=4;i++){
      ivec2 samplePixel=ip+ivec2(round(v*(float(i)*.25-.625)));
      vec4 s=opticTap(samplePixel);
      float w=opticWeight(s.a,d)*(1.-foregroundEffect((vec2(samplePixel)+.5)/size));
      acc+=s.rgb*w;total+=w;
    }
  }
  return acc/total;
}
`
