// Independent of Python and the private input. A new reviewed release must pin
// its own manifest, so rewriting both an artifact and its digest is insufficient.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {gzipSync} from 'node:zlib'

const root=new URL('../../',import.meta.url)
const read=name=>readFileSync(new URL(name,root))
const schema=JSON.parse(read('tools/anatomy/profile.schema.json'))
const digest=data=>createHash('sha256').update(data).digest('hex')
const release='b8421b49c84966c49308586318acb24977d015ba2bdb87f6692efd96c8df7317'

// Only the closed vocabulary used in profile.schema.json. Fail on new keywords.
function validate(value,s=schema){
  for(const [key,v] of Object.entries(s)){
    switch(key){
      case '$schema': case 'title': break
      case '$ref': validate(value,schema.$defs[v.split('/').pop()]);break
      case '$defs': break
      case 'const': assert.deepEqual(value,v);break
      case 'type':
        assert.ok(v==='integer'?Number.isInteger(value):v==='array'?Array.isArray(value):
          v==='number'?Number.isFinite(value):v==='object'&&value?.constructor===Object)
        break
      case 'minItems': assert.ok(value.length>=v);break
      case 'maxItems': assert.ok(value.length<=v);break
      case 'minimum': assert.ok(value>=v);break
      case 'exclusiveMinimum': assert.ok(value>v);break
      case 'maximum': assert.ok(value<=v);break
      case 'items': for(const item of value)validate(item,v);break
      case 'additionalProperties': assert.equal(v,false);assert.deepEqual(Object.keys(value).sort(),Object.keys(s.properties).sort());break
      case 'required': for(const name of v)assert.ok(Object.hasOwn(value,name));break
      case 'properties': for(const [name,property] of Object.entries(v))validate(value[name],property);break
      default: throw Error('Unsupported schema keyword '+key)
    }
  }
}

export function verifyProfile(p,e){
  validate(p)
  for(const [key,c] of Object.entries(p.anthropometry)){
    assert.equal(c.n,key==='male'?4082:1986)
    assert.ok(c.heightP01P99[0]<c.mean[0]&&c.mean[0]<c.heightP01P99[1])
    assert.equal(e.derived[key].profile,'ANSURII_'+key)
    assert.deepEqual(e.derived[key].dimensions,p.dimensions)
    // Positive definite principal submatrix, checked by Cholesky.
    const l=c.r.map(row=>row.slice())
    for(let i=0;i<l.length;i++){
      assert.equal(c.r[i][i],1)
      for(let j=0;j<=i;j++){
        assert.equal(c.r[i][j],c.r[j][i])
        let d=c.r[i][j]
        for(let k=0;k<j;k++)d-=l[i][k]*l[j][k]
        if(i===j)assert.ok(d>0,'invalid correlations')
        l[i][j]=i===j?Math.sqrt(d):d/l[j][j]
      }
    }
  }
  for(const side of ['lt','rt']){
    for(const [name,xyz] of Object.entries(p.surface[side])){
      const row=e.aggregate.find(r=>r.structure_id==='surface_'+side+'_'+name)
      assert.equal(row.source_id,'RUESCAS2025_LANDMARKS')
      assert.equal(row.coordinate_frame,p.surface.frame)
      assert.equal(row.unit,'mm')
      assert.ok(xyz[0]*(side==='lt'?-1:1)>0)
      xyz.forEach((v,i)=>assert.ok(Math.abs(v-row.value[i]/1000)<=5.01e-10))
    }
  }
  for(const [id,length] of Object.entries(p.fibers)){
    const row=e.model.find(r=>r.structure_id===id&&r.quantity==='optimal_fiber_length')
    assert.equal(row.source_id,'seth2019-table1')
    assert.equal(row.unit,'m')
    assert.equal(row.value,length)
  }
}

export function verify(load=read){
  const manifest=load('docs/anatomy/manifest.json')
  assert.equal(digest(manifest),release,'unreviewed manifest')
  const m=JSON.parse(manifest)
  const files={}
  for(const [name,out] of Object.entries(m.outputs)){
    const bytes=load(name)
    assert.equal(bytes.length,out.bytes,name)
    assert.equal(digest(bytes),out.sha256,name)
    files[name]=bytes
  }
  const bytes=files['engine/src/shoulder-v1.json'],e=JSON.parse(files['docs/anatomy/evidence.json'])
  const counts={},ids=new Set()
  for(const row of [...e.model,...e.aggregate]){
    const source=m.sources.find(s=>s.source_id===row.source_id)
    assert.ok(source.selected&&source.terms&&source.credit)
    assert.ok(!ids.has(row.observation_id))
    ids.add(row.observation_id)
    counts[row.source_id]=(counts[row.source_id]??0)+1
  }
  assert.deepEqual(counts,m.selectedRowsBySource)
  verifyProfile(JSON.parse(bytes),e)
  return {bytes:bytes.length,gzip:gzipSync(bytes).length,sha256:digest(bytes)}
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)console.log(verify())
