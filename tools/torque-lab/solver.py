"""Offline lab. Real Pinocchio dynamics and the TSID HQP solver. No scene code."""
import os,sys,json,ctypes,time,subprocess
from pathlib import Path
import numpy as np
import pinocchio as pin

V=np.asarray
eye=np.eye(3)
norm=np.linalg.norm
def skew(r):
    x,y,z=r
    return np.array([[0,-z,y],[z,0,-x],[-y,x,0]])
def rotation(q):
    x,y,z,w=q
    return pin.Quaternion(w,x,y,z).normalized().matrix()
def clamp(x,a,b):
    return max(a,min(x,b))

class Dynamics:
    # Separate free flyers preserve *measured* poses, angular velocities,
    # inertias and small native joint drift. Project onto the instantaneous
    # joint tangent space below, instead of teleporting anchors together.
    def __init__(self,s):
        model=pin.Model()
        model.gravity.linear=V(s['g'],float)
        self.bodies=s['links']
        for a in self.bodies:
            j=model.addJoint(0,pin.JointModelFreeFlyer(),pin.SE3.Identity(),a['id'])
            axes=rotation(a['q']).T@rotation(a['iq'])
            I=axes@np.diag(a['I'])@axes.T
            model.appendBodyToJoint(j,pin.Inertia(a['m'],np.zeros(3),I),pin.SE3.Identity())
        self.model,self.data=model,model.createData()

    def read(self,s):
        m,d=self.model,self.data
        links=s['links']
        assert [a['id'] for a in self.bodies]==[a['id'] for a in links]
        R=[rotation(a['q']) for a in links]
        q=V([a['x']+a['q'] for a in links],float)
        q[:,3:]/=norm(q[:,3:],axis=1)[:,None]
        q=q.ravel()
        v=np.concatenate([np.r_[r.T@a['v'],r.T@a['w']] for a,r in zip(links,R)])
        pin.centerOfMass(m,d,q,v)
        hg=pin.computeCentroidalMomentum(m,d,q,v)
        self.check=[norm(d.com[0]-s['com']),norm(d.vcom[0]-s['velocity']),
                    norm(hg.angular-s['H']),abs(pin.computeKineticEnergy(m,d,q,v)-s['KE'])]
        assert max(self.check)<.002,self.check
        self.com=d.com[0].copy()
        self.v=d.vcom[0].copy()
        self.H=hg.angular.copy()
        B=pin.crba(m,d,q).copy()
        h=pin.nonLinearEffects(m,d,q,v).copy()
        axes=[u for a in links for u in a.get('axes',[])]
        D=6+len(axes)
        self.axes=axes
        self.mass=sum(a['m'] for a in links)
        J=np.zeros((len(links),6,D))
        J[0,:,:6]=np.eye(6)
        bias=np.zeros((len(links),6))
        T=np.zeros_like(J)
        b=np.zeros_like(bias)
        k=6
        self.idx={}
        for i,(a,r) in enumerate(zip(links,R)):
            self.idx[a['id']]=i
            w=V(a['w'])
            if i:
                p=a['parent']
                wp=V(links[p]['w'])
                rp=V(a['pivot'])-links[p]['x']
                rc=V(a['pivot'])-a['x']
                J[i,3:]=J[p,3:]
                for u in a['axes']:
                    J[i,3:,k]=u['axis']
                    k+=1
                J[i,:3]=J[p,:3]-skew(rp)@J[p,3:]+skew(rc)@J[i,3:]
                bias[i,3:]=bias[p,3:]+skew(wp)@w
                bias[i,:3]=(bias[p,:3]-skew(rp)@bias[p,3:]+skew(wp)@skew(wp)@rp
                            +skew(rc)@bias[i,3:]-skew(w)@skew(w)@rc)
            T[i,:3]=r.T@J[i,:3]
            T[i,3:]=r.T@J[i,3:]
            b[i,:3]=r.T@(bias[i,:3]-skew(w)@a['v'])
            b[i,3:]=r.T@bias[i,3:]
        self.J,self.bias=J,bias
        T=T.reshape(-1,D)
        self.M=T.T@B@T
        self.h=T.T@(h+B@b.ravel())
        self.links=links
        self.centroid=sum(a['m']*j[:3] for a,j in zip(links,J))/self.mass
        self.offset=sum(a['m']*f[:3] for a,f in zip(links,bias))/self.mass

    def point(self,c):
        i=self.idx[c['id']]
        a=self.links[i]
        r=V(c['p'])-a['x']
        w=skew(a['w'])
        return (self.J[i,:3]-skew(r)@self.J[i,3:],
                self.bias[i,:3]-skew(r)@self.bias[i,3:]+w@w@r,V(a['v'])+w@r)

def library():
    lib=ctypes.CDLL(str(Path(os.environ.get('HQ_LIB','dist/hq.dll')).resolve()))
    lib.solve.argtypes=[ctypes.c_int]*4+[np.ctypeslib.ndpointer(np.float64,flags='C_CONTIGUOUS')]*8
    lib.solve.restype=ctypes.c_int
    return lib

class Controller:
    def __init__(self):
        self.lib=library()
        self.swing=None
        self.model=None

    def step(self,s):
        start=time.perf_counter_ns()
        if self.model is None or s['tick']<=1:
            self.model=Dynamics(s)
            self.swing=None
            self.used=False
            self.descent=False
        d=self.model
        d.read(s)
        check=d.check
        dt=s['dt']
        links=s['links']
        g=norm(s['g'])
        mg=d.mass*g
        feet=[a for a in links if a['role']=='sole']
        support=[c for c in s['patches'] if c['n'][1]>.55 and
                 links[d.idx[c['id']]]['role'] in ('palm','sole','knee','elbow')]
        loads={a['id']:sum(c['ns']*c['n'][1]/dt for c in support if c['id']==a['id']) for a in feet}
        if not support:
            return dict(status='unloaded',check=check)
        if self.swing is not None:
            foot,goal,clear=self.swing
            if loads[foot]<.02*mg: clear=True
            if clear and loads[foot]>.08*mg:self.swing=None
            else:self.swing=(foot,goal,clear)
        if not self.used:
            options=[]
            for a in feet:
                c=a.get('candidate')
                other=sum(loads.values())-loads[a['id']]
                if not c or other<.24*mg or c['normal'][1]<.8:continue
                h=max(.1,d.com[1]-a['x'][1])
                drift=d.com+d.v*np.sqrt(h/g)-a['x']
                span=c['span']
                if abs(c['along'])<a['size'][2] or abs(c['along'])<.65*norm(drift[[0,2]]):continue
                goal=V(c['point'])+V(c['normal'])*a['size'][1]
                if abs(goal[1]-a['x'][1])>.2*span:continue
                options.append((other-loads[a['id']],a['id'],goal))
            if options:
                _,foot,goal=max(options,key=lambda x:x[0])
                self.normal=V(links[d.idx[foot]]['candidate']['normal'])
                self.swing=(foot,goal,False)
                self.used=True
        swing=self.swing[0] if self.swing else None
        supports=[c for c in support if c['id']!=swing]
        if not supports:return dict(status='no-stance',check=check)
        # Variables are generalized accelerations and world contact forces.
        # Six unactuated equations hard. Joint torques are eliminated by RNEA.
        D=len(d.h)
        N=D+3*len(supports)
        I=np.eye(N)
        acc=I[:D]
        E=d.M@acc
        limits=[]
        objectives=[]
        def task(A,b,w):
            objectives.append((w*A,w*V(b)))
        def bound(A,low,high):
            limits.append((np.atleast_2d(A),np.atleast_1d(low),np.atleast_1d(high)))
        W=np.zeros((3,N))
        for k,c in enumerate(supports):
            F=I[D+k*3:D+k*3+3]
            n=V(c['n'])
            u=skew(n)@eye[0]
            u/=norm(u)
            v=skew(n)@u
            J,b,vel=d.point(c)
            E-=J.T@F
            W+=skew(V(c['p'])-d.com)@F
            # Inscribed box in Coulomb cone. No tensile forces.
            bound(n@F,0.,3*mg)
            for t in (u,-u,v,-v):
                bound((t-n*(c['mu']/np.sqrt(2)))@F,-6*mg,0.)
            task(F,n*min(mg,c['ns']/dt),.002)
            task(J@acc,-np.clip(vel/dt,-9.,9.)-b,4.)
        tau=E[6:]
        h=d.h[6:]
        L=V([a['limit'] for a in d.axes])
        bound(tau,-L-h,L-h)
        # Limits are enforced by Rapier. Add a soft braking objective
        # for an axis approaching a stop, without relaxing the torque cap.
        angles=V([a['angle'] for a in d.axes])
        rates=V([a['rate'] for a in d.axes])
        low=V([a['min'] for a in d.axes])
        high=V([a['max'] for a in d.axes])
        forecast=angles+rates*dt
        posture=-130*angles-19*rates
        target=np.clip(posture,(low-forecast)/dt**2,(high-forecast)/dt**2)
        task(acc[6:],np.clip(target,-180.,180.),.044)
        task(tau,-h,.004)
        task(acc[3:6],-12*V(links[0]['w']),.28)
        # Damped recentering once a base has been established. The CoM
        # set point is a task, not a force applied at the floating base.
        accel=-d.v*(4 if swing else 6)
        if not swing:
            centers=[f['x'] for f in feet if loads[f['id']]>.05*mg]
            if centers:
                error=np.mean(centers,axis=0)-d.com
                accel[[0,2]]+=error[[0,2]]*8.0
        accel[1]+=35*(self.model.bodies[0]['x'][1]-links[0]['x'][1])
        task(d.centroid@acc,accel-d.offset,3. if swing else 6.)
        task(W,-5*d.H,.021)
        if swing:
            a=links[d.idx[swing]]
            j=d.idx[swing]
            error=self.swing[1]-a['x']
            # The ankle must touch down before lateral capture leaves the
            # reachable support strip. Replan descent from current velocity.
            normal=self.normal
            lateral=V(links[links[a['parent']]['parent']]['axes'][0]['axis'])
            direction=skew(lateral)@normal
            plane_height=(d.com-self.swing[1])@normal+a['size'][1]
            # The touchdown decision has a shorter horizon than choosing a
            # destination. Extrapolate to contact from the planned clearance,
            # never beyond the pendulum time of the supporting plane.
            clearance=max(a['size'][1],-float(normal@error))
            horizon=min(np.sqrt(max(.1,plane_height)/(g*normal[1])),np.sqrt(2*clearance/(g*normal[1])))
            capture=d.com+d.v*horizon
            ahead=(capture-a['x'])@direction
            outside=abs(lateral@(capture-a['x']))
            width=a['size'][0]
            reach=abs(direction@error)
            stop=abs(ahead)<a['size'][2]*.72 or outside<1.35*width
            if os.environ.get('SOLE_TASK')=='1':
                # Time for an unloaded foot to close the remaining vertical
                # gap in free fall, versus the closing time of the capture
                # projection in the enabled hinge plane.
                height=max(0.,-normal@error)
                vy=normal@V(a['v'])
                duration=(vy+np.sqrt(vy*vy+2*g*height))/g
                closing=(V(a['v'])-d.v)@direction
                self.descent=self.descent or ahead*closing>0 and abs(ahead)<=abs(closing)*duration
                stop=self.descent
            if stop:
                error[1]=min(error[1],0.)
            else:
                error[1]+=min(a['size'][1],reach*.18)
            if os.environ.get('SOLE_TASK')=='1' and not stop:
                # Soft vertical acceleration at the lowest corner, with
                # tangential velocity and the actual tilt of the whole box.
                R=rotation(a['soleFrame'])
                corner=V(a['x'])-R@(np.sign(normal@R)*V(a['size']))
                J,b,vel=d.point({'id':swing,'p':corner})
                gap=(corner-self.swing[1])@normal+a['size'][1]
                target=clamp(480*(min(a['size'][1],reach*.18)-gap)-30*vel@normal,-22.,22.)
                task(np.atleast_2d(normal@J@acc),[target-normal@b],1.7)
            # Clearance depends on remaining horizontal travel. No authored
            # time curve. A moving foot is never credited with support.
            task(d.J[j,:3]@acc,np.clip(np.array([230.,480.,315.])*error-30*V(a['v']),-22.,22.)-d.bias[j,:3],1.7)
            task(d.J[j,3:]@acc,-24*V(a['w'])-d.bias[j,3:],.36)
        A=E[:6]
        b=-d.h[:6]
        C,lo,hi=[np.concatenate(x) for x in zip(*limits)]
        T,r=[np.concatenate(x) for x in zip(*objectives)]
        x=np.zeros(N)
        arrays=[np.ascontiguousarray(y,dtype=float) for y in (A,b,C,lo,hi,T,r,x)]
        before=time.perf_counter_ns()
        status=self.lib.solve(N,len(b),len(lo),len(r),*arrays)
        end=time.perf_counter_ns()
        meta=dict(status=status,check=check,swing=swing,hqpMs=(end-before)*1e-6,modelMs=(before-start)*1e-6)
        if status:return meta
        residual=max(norm(A@x-b),np.max(lo-C@x),np.max(C@x-hi))
        if not np.all(np.isfinite(x)) or residual>1e-4:
            return dict(meta,status='invalid')
        return dict(meta,tau=(tau@x+h).tolist(),f=x[D:].reshape(-1,3).tolist(),
                    supports=[c['id'] for c in supports],residual=residual)

if __name__=='__main__':
    runs={}
    if len(sys.argv)>1:
        env=dict(os.environ,MODES='qp')
        child=subprocess.Popen(['node',*sys.argv[1:]],stdout=subprocess.PIPE,stdin=subprocess.PIPE,env=env)
        source,target=child.stdout,child.stdin
    else:source,target=sys.stdin.buffer,sys.stdout.buffer
    for raw in source:
        sample=json.loads(raw)
        key=sample.get('actor',1)
        if key not in runs:runs[key]=Controller()
        result=runs[key].step(sample)
        target.write((json.dumps(result,allow_nan=False)+'\n').encode())
        target.flush()
    if len(sys.argv)>1:sys.exit(child.wait())
