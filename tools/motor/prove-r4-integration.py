"""Actual A/B Studio episodes through the Max R4 HTTP trainer. Test votes only."""
import argparse
import copy
import json
import os
import subprocess
import threading
from pathlib import Path
from http.client import HTTPConnection

from trainer import server
from learning import CMU, predict, check_policy

parser=argparse.ArgumentParser()
parser.add_argument('--output',default='dist/r4-integration')
args=parser.parse_args()
out=Path(args.output);out.mkdir(parents=True,exist_ok=True)
policy=json.loads(Path('docs/articulated/neural/responsive.json').read_text())
check_policy(policy)

def fingerprint(p):
    # Use the exact browser identity, not Python's JSON number formatting.
    code="import {trainingFingerprint} from '@travessia/engine/training-domain';let s='';for await(const c of process.stdin)s+=c;console.log(trainingFingerprint(JSON.parse(s)))"
    return subprocess.check_output(['node','--input-type=module','-e',code],input=json.dumps(p).encode()).decode().strip()

def save(name,data):
    (out/name).write_text(json.dumps(data,ensure_ascii=False,allow_nan=False,indent=2),encoding='utf-8')

class Episodes:
    def __enter__(self):
        self.proc=subprocess.Popen(['node','tools/motor/rollouts.mjs'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,
            text=True,bufsize=1,env={**os.environ,'JOBS':'1','OUT':str(out/'rapier')})
        return self
    def call(self,request):
        self.proc.stdin.write(json.dumps(request,separators=(',',':'))+'\n');self.proc.stdin.flush()
        line=self.proc.stdout.readline()
        if not line: raise RuntimeError('Rapier worker exited')
        return json.loads(line)
    def __exit__(self,*_):
        self.proc.stdin.close();self.proc.wait(timeout=60)

with Episodes() as episodes:
    pair=episodes.call(dict(split='train',indices=[42000],policies=[None,policy],trace=True))
    cases=pair['scenarios'];a,b=pair['results'][0][0],pair['results'][1][0]
    assert a['ticks']==b['ticks']==900 and b['finite'] and not b['fallback']
    assert b['active']>0 and b['strideTicks']>0 and len(b['samples'])>0
    samples=b['samples'];indices=[int(i*len(samples)/min(24,len(samples))) for i in range(min(24,len(samples)))]
    examples=[dict(t=samples[i]['t'],x=samples[i]['x'],action=samples[i]['action'],reference=0) for i in indices]
    vote=dict(id='automated-fixture-r4',authorized=True,split='train',seed=cases[0]['seed'],vote='B',
              reason='Fixture contrafactual de supervisão',features=dict(A=a['features'],B=b['features']),
              examples=examples,to=899)
    vote['from']=0
    data=dict(policy=policy,scenarios=cases,episodes=[b],references=CMU,reviews=[vote],
              seed=307,objective='control',parent=fingerprint(policy))
    html=out/'empty-studio.html';html.write_text('<head></head>',encoding='utf-8')
    with server(html,out/'rounds') as http:
        thread=threading.Thread(target=http.serve_forever,daemon=True);thread.start()
        def send(path,payload=None,headers=None,method='POST'):
            con=HTTPConnection(http.host,timeout=60)
            auth={'Origin':http.url,'X-Travessia':http.token,'Content-Type':'application/json'}
            if headers:auth.update(headers)
            body=json.dumps(payload or {},allow_nan=False).encode() if method=='POST' else None
            con.request(method,path,body=body,headers=auth)
            response=con.getresponse();status=response.status;raw=response.read();con.close()
            return status,raw
        try:
            status,raw=send('/',method='GET');assert status==200 and http.token.encode() in raw
            assert send('/studio.html',method='GET')[0]==404
            assert send('/',headers={'Host':'foreign'},method='GET')[0]==404
            assert send('/motor/history',headers={'Origin':'null'})[0]==403
            assert send('/motor/history',headers={'X-Travessia':'wrong'})[0]==403
            assert send('/motor/history',headers={'Content-Type':'text/plain'})[0]==403
            def start(payload):
                status,body=send('/motor/start',payload)
                if status!=200:raise RuntimeError((status,body.decode()))
                return json.loads(body)
            preferred=start(data)
            reverse=copy.deepcopy(data);reverse['reviews'][0]['vote']='A'
            opposed=start(reverse)
            no_vote=copy.deepcopy(data);no_vote['reviews']=[]
            neutral=start(no_vote)
            differences=lambda x,y:sum(a!=b for a,b in zip(x,y))
            altered=differences(preferred['options'][1]['weights'],opposed['options'][1]['weights'])
            removed=differences(preferred['options'][1]['weights'],neutral['options'][1]['weights'])
            assert altered>0 and removed>0
            candidate_rows=episodes.call(dict(cases=cases,policies=preferred['options'][1:],trace=False))['results']
            results=[[{k:v for k,v in b.items() if k!='samples'}],*candidate_rows]
            status,raw=send('/motor/finish',dict(ticket=preferred['ticket'],results=results))
            if status!=200:raise RuntimeError((status,raw.decode()))
            result=json.loads(raw)
            assert result['policy']==preferred['options'][result['best']] and result['results']==results
            assert result['preference']['ids']==[vote['id']] and result['preference']['labels']>0
            assert result['parent']==data['parent']
            assert send('/motor/finish',dict(ticket=preferred['ticket'],results=results))[0]==400
            status,raw=send('/motor/history');assert status==200 and json.loads(raw)['versions'][0]['policy']==result['policy']
            save('result.json',result);save('policy.json',result['policy'])
            save('plan.json',preferred)
        finally:
            http.shutdown();thread.join()
    # No HTTP trainer exists during this independent validation. Both policies
    # are ordinary exported JSON and execute through the same JS/Rapier runner.
    validation=episodes.call(dict(split='validation',indices=[24,25,26,27],policies=[None,result['policy']],trace=False))
    assert all(r['split']=='validation' and r['finite'] and not r['fallback'] for rows in validation['results'] for r in rows)
    save('validation.json',validation)
    receipt=dict(source='automated-test-only',seed=cases[0]['seed'],policy=fingerprint(policy),
        selected=fingerprint(result['policy']),generation=result['policy']['generation'],samples=len(samples),
        active=b['active'],strideTicks=b['strideTicks'],labels=result['preference']['labels'],
        changedProposalByVote=altered,changedProposalByRemoval=removed,
        chosen=result['best'],changedChosen=result['change'],scores=result['scores'],tiers=result['tiers'],
        validation=[dict(rise=sum(r['pass'] for r in rows),integral=sum(r['strict'] for r in rows),n=len(rows)) for rows in validation['results']],
        secureOrigin=True,trainerStoppedForValidation=True)
    save('receipt.json',receipt);print(json.dumps(receipt,ensure_ascii=False))
