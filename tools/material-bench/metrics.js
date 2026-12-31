// Frequency power per row (phase-independent). Normalized by the row's
// total AC power, so a pure horizontal-frequency sinusoid returns one.
export function rowPower(data,n,k,step=1){
  const cos=[],sin=[]
  for(let x=0;x<n;x++){
    cos.push(Math.cos(2*Math.PI*k*x/n))
    sin.push(Math.sin(2*Math.PI*k*x/n))
  }
  let energy=0,total=0
  for(let y=0;y<n;y+=step){
    let a=0,b=0,sum=0,squares=0
    for(let x=0;x<n;x++){
      const v=data[y*n+x]
      a+=cos[x]*v;b+=sin[x]*v;sum+=v;squares+=v*v
    }
    energy+=2*(a*a+b*b)/n
    total+=squares-sum*sum/n
  }
  return total>1e-10?energy/total:0
}
export function describe(data,min=0,max=1){
  const bins=Array(32).fill(0)
  let lo=Infinity,hi=-Infinity,s=0,ss=0
  for(const v of data){
    bins[Math.min(31,Math.max(0,Math.floor((v-min)/(max-min)*32)))]++
    lo=Math.min(lo,v);hi=Math.max(hi,v);s+=v;ss+=v*v
  }
  const mean=s/data.length
  return {min,max,bins,lo,hi,mean,sd:Math.sqrt(Math.max(0,ss/data.length-mean*mean))}
}
export function spectrum(data,n){
  const peaks=[]
  for(let k=8;k<=Math.min(n/2-1,140);k++)peaks.push({k,power:rowPower(data,n,k,4)})
  return {p58:rowPower(data,n,58),peaks:peaks.sort((a,b)=>b.power-a.power).slice(0,5)}
}
export function programStats(gl,p){
  let samplers=0
  for(let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i++){
    const u=gl.getActiveUniform(p,i)
    if(Object.keys(WebGL2RenderingContext).some(key=>key.includes('SAMPLER_')&&gl[key]===u.type))samplers+=u.size
  }
  let attributes=0
  for(let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_ATTRIBUTES);i++){
    const u=gl.getActiveAttrib(p,i)
    if(gl.getAttribLocation(p,u.name)>=0)attributes+=u.size*(u.type===gl.FLOAT_MAT4?4:u.type===gl.FLOAT_MAT3?3:1)
  }
  return {samplers,attributes}
}
