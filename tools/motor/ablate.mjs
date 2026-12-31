// Silence contact-derived readouts only. Never remove a collider, feedback
// from the analytical controller, or change the policy activation schedule.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {initialMotor} from '@travessia/engine/motor-learning'
import {readMotorPolicy} from '@travessia/engine/articulated-body'
const dir=process.env.OUT??'dist/final'
mkdirSync(dir,{recursive:true})
const p=readMotorPolicy(JSON.parse(readFileSync('docs/articulated/neural/candidate.json')))
const x=p.contract.input.split(' ')
const weights=p.weights.map((v,i)=>{
  if(i>=p.contract.hidden*(x.length+1))return v
  const name=x[i%(x.length+1)-1]??''
  return /pressure|capture|penetration|^own$|Load|friction|ground/.test(name)?0:v
})
writeFileSync(dir+'/no-load.json',JSON.stringify(readMotorPolicy({...p,weights})))
writeFileSync(dir+'/zero.json',JSON.stringify(initialMotor()))
