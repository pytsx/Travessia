import test from 'node:test'
import assert from 'node:assert/strict'
import {describe,rowPower} from '../tools/material-bench/metrics.js'

test('energy at 58 cycles is phase independent and rejects a neighboring frequency',()=>{
  const n=256,field=Float64Array.from({length:n*n},(_,i)=>3+Math.sin(i%n*2*Math.PI*58/n+Math.floor(i/n)))
  assert.ok(Math.abs(rowPower(field,n,58)-1)<1e-10)
  assert.ok(rowPower(field,n,57)<1e-10)
  assert.equal(describe(field,2,4).bins.reduce((a,b)=>a+b),n*n)
})
