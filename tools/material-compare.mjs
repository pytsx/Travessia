// Compare the outer contours of actual shaded renders at equal topology.
// The first pixel is the known empty background at 1 m. Exclude pole rows
// where even one pixel of vertical movement can span many horizontal pixels.
import {chromium} from 'playwright-core'
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
const directory=process.argv[2]??'dist/material-proof'
const file=path=>readFileSync(join(directory,path))
const reports=['A','B','D'].map(k=>JSON.parse(file(k+'/report.json')))
const [a,b,d]=reports
const data={carrier:reports.slice(0,2).map(r=>r.micro.spectrum.p58),cases:{}}
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN})
const pct=(arr,p)=>arr.toSorted((x,y)=>x-y)[Math.ceil(p*arr.length)-1]
try{
  const page=await browser.newPage({offline:true})
  for(const [id,candidate] of Object.entries(b.results)){
    const baseline=a.results[id]
    const {morphology,...same}=candidate.recipe
    assert.deepEqual(same,baseline.recipe,id+' changed a feature outside morphology')
    assert.equal(candidate.n,baseline.n)
    const out=data.cases[id]={seed:same.seed,n:candidate.n}
    if(!(id in d.results))continue
    const times=[],rows=[]
    for(const mode of ['full','displaced']){
      const key='sphere-diffuse-1-'+mode,view=d.results[id].views[key]
      assert.equal(view.calls,1);assert.equal(view.triangles,101760)
      const pixels=file('D/'+id+'-'+key+'.png')
      rows.push(await page.evaluate(async url=>{
        const img=new Image();img.src=url;await img.decode()
        const c=document.createElement('canvas'),n=c.width=c.height=img.width
        const ctx=c.getContext('2d')
        ctx.drawImage(img,0,0)
        const pixels=ctx.getImageData(0,0,n,n).data
        const empty=k=>Math.abs(pixels[k]-pixels[0])+Math.abs(pixels[k+1]-pixels[1])+Math.abs(pixels[k+2]-pixels[2])<4
        const edges=[]
        for(let y=Math.ceil(.14*n);y<.86*n;y++){
          let l=0,r=n-1
          while(l<r&&empty((y*n+l)*4))l++
          while(r>l&&empty((y*n+r)*4))r--
          if(r<=l)throw Error('No silhouette')
          edges.push(l,r)
        }
        return edges
      },'data:image/png;base64,'+pixels.toString('base64')))
      times.push([.5,.95,.99].map(p=>pct(view.times,p)))
    }
    const shifts=rows[0].map((x,i)=>Math.abs(x-rows[1][i]))
    out.displacement={times,meanAbsPx:shifts.reduce((s,x)=>s+x,0)/shifts.length,p95AbsPx:pct(shifts,.95)}
  }
  writeFileSync(join(directory,'comparison.json'),JSON.stringify(data,null,2))
}finally{await browser.close()}
