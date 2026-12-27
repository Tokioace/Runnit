import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {comicModel} from '../src/street/motion/studio/comicModel.ts'
import {stadiumContacts} from '../src/street/motion/introTrack.ts'
import {exhibitionFrame} from '../src/street/ui/ghostTrial.ts'
import {teamStride,teamWeights,teamPaletteSize,teamBindings} from '../src/street/motion/studio/teamStride.ts'

function smooth(a,b,x){
  const t=Math.max(0,Math.min(1,(x-a)/(b-a)))
  return t*t*(3-2*t)
}

// CPU mirror of the GPU skinning for measurement, including folded knees.
// Do not infer motion or distance from the runner's illustrated anatomy.
function project(points,palette,center,contact){
  let low=Infinity
  for(const [px,y,pz,i,j,weight,panel,model=0] of points){
    const dot=palette[i]*palette[j]+palette[i+1]*palette[j+1]+palette[i+2]*palette[j+2]+palette[i+3]*palette[j+3]
    // Same angle-driven correction as comic.vert, using the uploaded
    // signed byte. A non-hip point has no panel data.
    const angle=1-Math.abs(dot)
    const fold=panel?smooth(.04,.4,angle)*(1-smooth(.41,.70,Math.abs(palette[i])))*panel/127:0
    const t=panel?weight*(1-.4*fold*smooth(.716,.825,y)):weight
    const x=px*(1-.11*fold),z=pz*(1-.23*fold)
    const b=dot<0?-t:t
    const q=n=>palette[i+n]*(1-t)+palette[j+n]*b
    const a=q(0),d=q(1),c=q(2),w=q(3)
    const dy=(a*d+c*w)*x-(a*a+c*c)*y+(d*c-a*w)*z+w*q(5)-d*q(7)+c*q(4)-a*q(6)
    const scale=2/(a*a+d*d+c*c+w*w)
    const height=.89-center+y+scale*dy+.026*model*fold
    if(height>=low)continue
    low=height
    if(contact){
      const dz=(a*c-d*w)*x+(d*c+a*w)*y-(a*a+d*d)*z+w*q(6)-c*q(7)+a*q(5)-d*q(4)
      contact.x=x+scale*((a*d-c*w)*y+(a*c+d*w)*z-(d*d+c*c)*x+w*q(4)-a*q(7)+d*q(6)-c*q(5))
      contact.z=z+scale*dz
      contact.point=[x,y,z,i,j,t]
    }
  }
  return low
}

for(const [id,name] of ['zak','zoe'].entries()){
  const data=readFileSync(new URL('../public/street/athletes/'+name+'-comic.bin',import.meta.url))
  const {vertices}=comicModel(Uint8Array.from(data).buffer,id)
  const weights=teamWeights(vertices,id)
  const bytes=readFileSync(new URL('../src/street/motion/studio/'+name+'-support.bin',import.meta.url))
  const run=readFileSync(new URL('../src/street/motion/studio/'+name+'-run.bin',import.meta.url))
  const bound=new Int8Array(teamBindings(vertices,id,bytes,run).buffer)
  const view=new DataView(vertices.buffer,vertices.byteOffset,vertices.length)
  const xyz=i=>view.getInt16(i,true)/14500
  const collar=[],hem=[],thigh=[],jersey=[]
  const innerThighs=[[],[]],hands=[[],[]],soles=[[],[]],knee=[],chest=[],shorts=[]
  for(let i=0,k=0;i<vertices.length;i+=14,k+=3){
    const x=xyz(i),y=xyz(i+2),z=xyz(i+4),side=Number(x>0)
    const point=[x,y,z,8*weights[k],8*weights[k+1],weights[k+2]/255]
    if(weights[k]===0&&bound[5*k+3]){
      assert.ok([3,8].includes(weights[k+1])&&z<0&&y>.615&&y<.91)
      assert.ok([1,2].includes(vertices[i+12]))
      assert.ok(bound.subarray(5*k+4,5*k+15).every(v=>v===0))
      assert.ok(bound[5*k+3]>0)
      point.push(bound[5*k+3],id)
    }
    const tag=vertices[i+12]
    if(tag===3&&x>0&&z<-.04&&y>.14)collar.push(point)
    if(tag===2&&x>0&&y<.75&&z<-.05)hem.push(point)
    if(tag===1&&x<0&&y>.56&&y<.72&&z>0)thigh.push(point)
    if(tag===2&&y>.945&&y<1.14&&z>.07)jersey.push(point)
    if(vertices[i+12]===2&&Math.abs(x)<.025&&y>1.17&&y<1.24&&z>.04)chest.push(point)
    if(vertices[i+12]===2&&y>.7&&y<.84&&z<-.07)shorts.push(point)
    if(vertices[i+12]===1&&y>.39&&y<.72&&Math.abs(x)<.095)innerThighs[side].push(point)
    if(vertices[i+12]===3&&y<.098)soles[side].push(point)
    if(weights[k]===7||weights[k]>=12){
      const neutral=point.slice(0,3)
      for(let j=0;j<3;j++)point[j]+=.0002*bound[5*k+3+j]
      point.rest=neutral
      point.index=5*k
      hands[side].push(point)
    }
    if(weights[k]===8&&weights[k+1]===9)knee.push(point)
  }

  for(const [side,hand] of hands.entries())test(name+' supports the start across the '+(side?'near':'far')+' fingertips',()=>{
    // Distal cap centres in the RCB2 bind pose (mm), little finger to thumb.
    // Sample a patch on each digit so a contact can roll to an adjacent vertex.
    const tips=id
      ? [[227,713,41],[229,702,74],[239,696,94],[244,714,116],[230,789,132]]
      : [[277,690,79],[277,684,118],[288,681,140],[286,702,159],[263,774,175]]
    const caps=tips.map(([a,b,c])=>hand.filter(({rest:[x,y,z]})=>
      (1000*Math.abs(x)-a)**2+(1000*y-b)**2+(1000*z-c)**2<11**2))
    assert.ok(caps.every(points=>points.length>3),'missing fingertip')
    const palette=new Float32Array(teamPaletteSize)
    for(let i=0;i<=24;i++){
      const frame=teamStride(id,0,100,palette,i/24)
      const contacts=caps.map(points=>{
        const hit={}
        hit.y=project(points,palette,frame.center,hit)
        return hit
      })
      const fingers=contacts.slice(0,4)
      const span=k=>Math.max(...fingers.map(p=>p[k]))-Math.min(...fingers.map(p=>p[k]))
      const detail='at '+i+'/24, finger span '+span('x')+' x '+span('z')+', heights '+contacts.map(p=>p.y)
      assert.ok(span('z')>.055&&span('x')<.040,detail)
      assert.ok((side?1:-1)*(fingers[2].x-contacts[4].x)>.15,detail)
      assert.ok(contacts.every(p=>p.y>=-.001),detail)
      assert.ok(contacts.every(p=>p.y<.002),detail)
    }
  })

  for(const [side,hand] of hands.entries())test(name+' keeps the '+(side?'near':'far')+' running fingers extended and close',()=>{
    // Once released all five digits share the forearm transform. Measure
    // in that frame, independent of the camera and of arm pitch.
    const wrist=id?[231,849,23]:[274,841,69]
    const elbow=id?[211,1035,-33]:[256,1032,-11]
    const axis=wrist.map((v,i)=>v-elbow[i])
    const length=Math.hypot(...axis)
    const palm=side?13:19
    const plane=Math.hypot(axis[0],axis[1])
    const surface=hand.map(p=>{
      const v=p.rest.map((x,i)=>(1000*x+.25*bound[p.index+9+i])*(i===0&&!side?-1:1)-wrist[i])
      const reach=v.reduce((t,x,i)=>t+x*axis[i],0)/length
      return {reach,across:(v[2]*length-reach*axis[2])/plane,
        height:(v[1]*axis[0]-v[0]*axis[1])/plane,digit:p[4]/8-palm,weight:p[5]}
    })
    const tips=[1,2,3,4,5].map(digit=>surface.filter(p=>p.digit===digit&&p.weight>.84)
      .reduce((a,b)=>a.reach>b.reach?a:b))
    const [little,ring,middle,index,thumb]=tips
    assert.ok(middle.reach>ring.reach&&middle.reach>index.reach)
    assert.ok(Math.min(ring.reach,index.reach)>little.reach+14)
    assert.ok(thumb.across>index.across+22&&thumb.reach<little.reach)
    for(let i=1;i<4;i++){
      const gap=tips[i].across-tips[i-1].across
      assert.ok(gap>11&&gap<23,'adjacent tip spacing '+gap+' mm')
    }

    // Include the thumb web at the proximal end. Checking only the
    // fingertip would miss a sideways bend at the first joint.
    const contour=[9,19,29,39,49,59].map(depth=>{
      const band=surface.filter(p=>Math.abs(index.reach-depth-p.reach)<4&&
        p.across>(id?22:10)&&p.across<(id?50:40)&&p.height>0)
      assert.ok(band.length>5)
      return Math.max(...band.map(p=>p.across))
    })
    assert.ok(Math.max(...contour)-Math.min(...contour)<2.5,'index contour in mm '+contour)
  })

  test(name+' holds the track with both hands and shoes while lifting the hips',()=>{
    const palette=new Float32Array(teamPaletteSize)
    let height=0
    for(let i=0;i<=24;i++){
      const {center}=teamStride(id,0,100,palette,i/24)
      if(!i)assert.ok(Math.abs(project(knee,palette,center))<.003,String(project(knee,palette,center)))
      for(const group of [...hands,...soles]){
        const ground=project(group,palette,center)
        assert.ok(ground>=-.001&&ground<.006,group.length+' vertices, y='+ground)
      }
      assert.ok(.89-center>=height)
      height=.89-center
    }
    assert.ok(height>.72&&project(knee,palette,.89-height)>.21)
  })

  test(name+' plants hands and feet throughout the set',()=>{
    const palette=new Float32Array(teamPaletteSize)
    const initial=new Map()
    const previous=new Float32Array(teamPaletteSize),mid=new Float32Array(teamPaletteSize)
    const slip=[0,0]
    for(let i=0;i<=48;i++){
      const {center}=teamStride(id,0,100,palette,i/48)
      for(const group of hands){
        const contact={}
        project(group,palette,center,contact)
        if(!i)initial.set(group,contact.z)
        // The lowest point can move to the adjacent vertex on a fingertip.
        assert.ok(Math.abs(contact.z-initial.get(group))<.003)
      }
      if(i){
        // A rolling shoe can move from one supporting vertex to another.
        // Track the same vertex at both ends and sum all travel, even
        // when it reverses or moves sideways.
        const middle=teamStride(id,0,100,mid,(i-.5)/48)
        for(const [side,sole] of soles.entries()){
          const support={},a={},b={}
          const h=project(sole,mid,middle.center,support)
          assert.ok(h>=-.001&&h<.006)
          project([support.point],previous,0,a)
          project([support.point],palette,0,b)
          slip[side]+=Math.hypot(a.x-b.x,a.z-b.z)
        }
      }
      previous.set(palette)
    }
    for(const distance of slip)assert.ok(distance<.003,'sole slip '+distance)
  })

  test(name+' keeps the shoe collar and first driving thigh clear of the kit',()=>{
    const palette=new Float32Array(teamPaletteSize)
    // Mesh samples at the observed pinch points, alongside the independent
    // triangle intersection check. All distances are in model metres.
    function clearance(m,ready,limb,fabric){
      assert.ok(limb.length&&fabric.length)
      const {center}=teamStride(id,m,100,palette,ready)
      function world(point){
        const hit={}
        hit.y=project([point],palette,center,hit)
        return hit
      }
      const cloth=fabric.map(world)
      for(const a of limb.map(world))for(const b of cloth){
        const d=(a.x-b.x)**2+(a.y-b.y)**2+(a.z-b.z)**2
        if(d<.005**2)assert.fail('kit clearance at '+m+' m: '+Math.sqrt(d))
      }
    }
    for(const ready of [0,.12,.18])clearance(0,ready,collar,hem)
    for(const m of [.68,.7,.75,.76,.8,.84])clearance(m,1,thigh,jersey)
  })

  test(name+' releases the fingertips without sliding along the start line',()=>{
    const palette=new Float32Array(teamPaletteSize)
    // Follow the same support point during release, including the
    // start of the open-hand correction in comic.vert.
    function open(point,grip){
      const u=Math.min(1,Math.max(0,(grip-.04)/.61))
      const mix=u*u*(3-2*u)
      return point.map((v,k)=>k<3?v+.00025*mix*bound[point.index+9+k]:v)
    }
    for(const [side,hand] of hands.entries())for(let digit=1;digit<=5;digit++){
      const group=hand.filter(p=>p[4]===8*((side?13:19)+digit))
      const tip={}
      const {center}=teamStride(id,0,100,palette)
      project(group,palette,center,tip)
      const anchor=group.find(p=>tip.point.every((v,k)=>p[k]===v))
      assert.ok(anchor.rest[1]<(digit===5?.81:.75))
      const path=[]
      for(let mm=0;mm<=100;mm++){
        const m=mm/1000
        const frame=teamStride(id,m,100,palette)
        const contact={}
        const height=project([open(anchor,frame.grip)],palette,frame.center,contact)
        assert.ok(height>-.001,'hand below surface at '+m)
        if(height<=.001)assert.ok(Math.abs(contact.z+m-tip.z)<.002,'finger slip at '+m)
        path.push(height)
      }
      assert.ok(path[25]>.003&&path[100]>.03,'hand release '+[side,digit,path[25],path[100]])
    }
  })

  test(name+' clears the inner thighs as the rear knee comes through',()=>{
    const palette=new Float32Array(teamPaletteSize)
    for(const points of innerThighs)assert.ok(points.length)
    // A separating plane for the inner thigh surfaces during the crossover.
    for(let mm=320;mm<=485;mm+=4){
      const {center}=teamStride(id,mm/1000,100,palette)
      const edges=innerThighs.map((points,side)=>{
        let edge=Infinity
        for(const point of points){
          const contact={}
          project([point],palette,center,contact)
          edge=Math.min(edge,side?contact.x:-contact.x)
        }
        return edge
      })
      assert.ok(edges[0]+edges[1]>.002,'thigh clearance at '+mm)
    }
  })

  test(name+' transfers support without a jump in shoulder speed',()=>{
    const palette=new Float32Array(teamPaletteSize)
    const socket=id?[.176,1.286,-.007]:[.211,1.321,-.012]
    for(const side of [-1,1]){
      const joint=8*(side>0?6:11)
      const point=[socket[0]*side,socket[1],socket[2],joint,joint,0]
      let last=0,slope=0
      for(let mm=340;mm<=550;mm++){
        const {center}=teamStride(id,mm/1000,100,palette)
        const y=project([point],palette,center)
        if(mm>341)assert.ok(Math.abs(y-last-slope)<.000025,'shoulder at '+mm)
        slope=y-last
        last=y
      }
    }
  })

  test(name+' eases the fingers to rest at full grip',()=>{
    const palette=new Float32Array(teamPaletteSize)
    let last=0,slope=0
    for(let mm=0;mm<=650;mm++){
      const {grip}=teamStride(id,mm/1000,100,palette)
      if(mm<=420)assert.ok(Math.abs(grip-.73*(mm/1000)/.63)<1e-9)
      if(mm>=630)assert.equal(grip,.73)
      assert.ok(grip>=last)
      if(mm>1)assert.ok(Math.abs(grip-last-slope)<.00003,'finger speed at '+mm)
      slope=grip-last
      last=grip
    }
  })

  test(name+' extends the rear arm and drives the other hand toward the face',()=>{
    const palette=new Float32Array(teamPaletteSize)
    // Bind-space landmarks in metres, tracked via the actual arm palette.
    const arm=id?[[.176,1.286,-.007],[.211,1.035,-.033],[.231,.849,.023]]:
      [[.211,1.321,-.012],[.256,1.032,-.011],[.274,.841,.069]]
    function reach(side){
      const [shoulder,elbow,wrist]=arm.map(([x,y,z],index)=>{
        const joint=8*((side>0?6:11)+Number(index===2))
        const contact={}
        const height=project([[x*side,y,z,joint,joint,0]],palette,0,contact)
        return {height,x:contact.x,z:contact.z}
      })
      return {lift:wrist.height-shoulder.height,sweep:elbow.z-wrist.z,lateral:side*wrist.x}
    }
    teamStride(id,.62,100,palette)
    assert.ok(reach(-1).sweep>.13)
    assert.ok(Math.abs(reach(1).lift)<.035)
    // Guard the narrow passes identified in the separate triangle check.
    // This wrist envelope is a regression check, not a collision solver.
    if(id===1)for(const [m,side] of [[.41,-1],[43.64,1],[45.6,-1]]){
      teamStride(id,m,100,palette)
      assert.ok(reach(side).lateral>.24,'wrist too close to shorts at '+m)
    }
    for(const side of [-1,1]){
      const cycle=[]
      for(let i=0;i<96;i++){
        teamStride(id,40+i*3.8/96,100,palette)
        cycle.push(reach(side))
      }
      const back=Math.max(...cycle.map(p=>p.sweep))
      const high=Math.max(...cycle.map(p=>p.lift))
      assert.ok(back>.035&&back<.095,'backswing '+back)
      assert.ok(high>-.03&&high<.035,'forward wrist '+high)
    }
  })

  test(name+' anchors both stadium shadows to the rendered soles when the lead changes',()=>{
    const palette=new Float32Array(teamPaletteSize)
    const joints=new Float32Array(42*4)
    const contacts=[stadiumContacts(joints,1),stadiumContacts(joints,2)]
    for(const distance of [50,60,100]){
      const duration=1250+distance*114
      const samples=Array.from({length:97},(_,i)=>i/96)
      // Seek back from the finish to the same frames as the browser.
      if(distance===100)samples.push(4920/duration,12460/duration,12590/duration)
      const ground=[0,0],air=[0,0]
      for(const t of samples){
        const {progress,lead}=exhibitionFrame(t,duration)
        joints.fill(NaN)
        for(const lane of [0,1]){
          const root=56*(lane+1),offset=lane*distance*lead
          joints[root]=offset*190
          const {center}=teamStride(id,progress*distance+offset,distance,palette,1,'none',contacts[lane])
          assert.equal(joints[root],Math.fround(offset*190))
          for(const side of [0,1]){
            const foot={}
            const height=project(soles[side],palette,center,foot)
            const slot=root+(side?20:40)
            // Undo the floor shader's ankle offset. Test against the
            // lowest skinned shoe vertex, independently of the rig solver.
            const gap=(joints[slot+1]-18)/190
            assert.ok(Math.abs(gap-height)<.003,'sole height at '+distance+' m, '+t)
            if(height>.28)air[lane]++
            if(height<.003){
              ground[lane]++
              const dx=joints[slot]+12-190*(offset+foot.z)
              const dz=joints[slot+2]-(lane*172-190*foot.x)
              // The touching vertex must be inside the contact ellipse.
              assert.ok(Math.hypot(dx*3.2*.006,dz*2.1*.021)<.7,'patch misses sole at '+t)
            }
          }
        }
        assert.ok(Number.isNaN(joints[41*4]),'floor joint overwritten')
      }
      assert.ok([...air,...ground].every(n=>n>10))
    }
  })

  test(name+' pushes off the back foot first and keeps the lead toe planted during drive',()=>{
    const palette=new Float32Array(teamPaletteSize)
    let previous
    const toes=[]
    for(let i=0;i<=800;i++){
      const m=i/1000
      const {center}=teamStride(id,m,100,palette)
      if(i%10===0){
        for(const side of [0,1]){
          const contact={}
          const ground=project(soles[side],palette,center,contact)
          if(!i)toes[side]=contact
          if(i<=(side?500:100)){
            assert.ok(Math.abs(ground)<.003,'missing support at '+m)
            assert.ok(Math.abs(contact.x-toes[side].x)<.001,'lateral slip at '+m)
            assert.ok(Math.abs(contact.z+m-toes[side].z)<.003,'slipping at '+m)
          }
          if(!side&&i===300)assert.ok(ground>.025)
        }
      }
      // A hard inverse cosine clamp produces a visible snap at extension.
      if(previous)for(let k=0;k<palette.length;k+=8){
        const delta=Math.hypot(...palette.slice(k,k+4).map((v,n)=>v-previous[k+n]))
        assert.ok(delta<.004,'rotation jump at '+m+' on joint '+k/8)
      }
      previous=palette.slice()
    }
  })

  test(name+' keeps the same body at rest, on repeat seeks and through the first flight',()=>{
    const palette=new Float32Array(teamPaletteSize)
    const middle=teamStride(id,15,60,palette)
    const snapshot=palette.slice()
    let last
    for(let n=0;n<=4000;n++){
      const m=n*.025
      const {center,shadows}=teamStride(id,m,100,palette)
      if(n)assert.ok(Math.abs(center-last)<.016,'pelvis discontinuity at '+m)
      last=center
      for(let j=0;j<palette.length;j+=8){
        const q=Math.hypot(palette[j],palette[j+1],palette[j+2],palette[j+3])
        assert.ok(Math.abs(q-1)<1e-6)
      }
      assert.equal(shadows.length,3)
      assert.ok(shadows.every(s=>s.opacity>0&&s.width>0&&s.height>0&&Object.values(s).every(Number.isFinite)))
      if(m===.9)assert.ok(shouldClear(shadows))
    }
    assert.deepEqual(teamStride(id,15,60,palette),middle)
    assert.deepEqual(palette,snapshot)
    function shouldClear(shadows){return shadows.slice(1).every(s=>s.opacity<.65)}
  })

  test(name+' rises and settles once between the first push and landing',()=>{
    const palette=new Float32Array(teamPaletteSize)
    const heights=[]
    for(let mm=540;mm<=1210;mm+=5){
      const {center}=teamStride(id,mm/1000,100,palette)
      heights.push(.89-center)
      if(mm<=1140&&mm%20===0)for(const shoe of soles){
        assert.ok(project(shoe,palette,center)>.002,'early contact at '+mm)
      }
      if(mm===1170)assert.ok(Math.abs(project(soles[0],palette,center))<.002)
    }
    const top=Math.max(...heights)
    const peak=heights.indexOf(top)
    assert.ok(top-heights[0]>.015&&top-heights[0]<.035,'first flight lift')
    assert.ok(540+5*peak>750&&540+5*peak<960,'late or early peak')
    for(let i=1;i<heights.length;i++){
      const step=heights[i]-heights[i-1]
      assert.ok(i<=peak?step>0:step<0,'unexpected flat spot or reversal')
      // Bound changes in slope against distance, independently of playback rate.
      if(i>1&&540+5*i>=1080){
        const previous=heights[i-1]-heights[i-2]
        assert.ok(Math.abs(step-previous)<.7*.005**2,'sharp landing')
      }
    }
  })

  test(name+' extends the knee before toe-off on both first contacts',()=>{
    const palette=new Float32Array(teamPaletteSize)
    const leg=id?[[.094,.833,.009],[.105,.438,-.003],[.1224,.077,-.038]]:
      [[.093,.838,.006],[.132,.448,-.007],[.1736,.069,-.0533]]
    for(const [side,start] of [[0,1],[1,2.4]]){
      const stance=[]
      for(let i=0;i<100;i++){
        const m=start+i*.01
        const {center}=teamStride(id,m,100,palette)
        if(project(soles[side],palette,center)>=.002)continue
        // Track the hip, knee and ankle in the same frame as the sole.
        const [hip,knee,ankle]=leg.map(([x,y,z],index)=>{
          const joint=8*((side?3:8)+Number(index===2))
          const contact={}
          const height=project([[side?x:-x,y,z,joint,joint,0]],palette,center,contact)
          return [contact.x,height,contact.z]
        })
        const a=hip.map((v,n)=>v-knee[n]),b=ankle.map((v,n)=>v-knee[n])
        const dot=a.reduce((sum,v,n)=>sum+v*b[n],0)
        const angle=Math.acos(dot/(Math.hypot(...a)*Math.hypot(...b)))*180/Math.PI
        stance.push({angle,behind:hip[2]-knee[2]})
      }
      assert.ok(stance.length>48)
      const push=stance.at(-1)
      assert.ok(push.angle>145&&push.angle<175,'toe-off angle '+push.angle)
      assert.ok(push.angle>stance[0].angle+12&&push.behind>.08,'missing extension')
    }
  })

  test(name+' rolls over the forefoot without dragging the shoe in acceleration or at speed',()=>{
    const palette=new Float32Array(teamPaletteSize)
    function world(m,point){
      const {center}=teamStride(id,m,100,palette)
      const contact={}
      project([point],palette,center,contact)
      return contact.z+m
    }
    // A rolling sole changes the supporting vertex. Measure the same
    // vertex on both sides of each sample, in track coordinates.
    for(const start of [1,41]){
      let contacts=0,previous=-1
      const active=[null,null]
      const dx=.008
      for(let i=0;i<500;i++){
        const m=start+i*dx
        for(const side of [0,1]){
          const {center}=teamStride(id,m,100,palette)
          const contact={}
          const h=project(soles[side],palette,center,contact)
          if(h<.002){
            if(!active[side]){
              assert.notEqual(side,previous)
              previous=side
              active[side]={m,slip:0}
            }
            const dz=world(m+.0005,contact.point)-world(m-.0005,contact.point)
            active[side].slip+=Math.abs(dz)*dx/.001
          }else if(active[side]){
            const stance=active[side]
            assert.ok(stance.slip<.01,'sole slid '+stance.slip+' at '+stance.m)
            assert.ok(m-stance.m>.49&&m-stance.m<.84,'stance at '+stance.m)
            active[side]=null
            contacts++
          }
        }
      }
      assert.ok(contacts>=2)
    }
  })

  test(name+' carries the shoe with the folded shin in flight',()=>{
    const palette=new Float32Array(teamPaletteSize)
    const leg=id?[[.105,.438,-.003],[.1224,.077,-.038]]:[[.132,.448,-.007],[.1736,.069,-.0533]]
    for(const side of [0,1]){
      const flat=soles[side].filter(p=>p[1]<.011).sort((a,b)=>a[2]-b[2])
      const joint=8*(side?4:9)
      for(const m of [43.25,43.42,43.6,43.75]){
        const {center}=teamStride(id,m-side*1.9,100,palette)
        const [knee,ankle,heel,toe]=[
          ...leg.map(([x,y,z])=>[side?x:-x,y,z,joint,joint,0]),flat[0],flat.at(-1)
        ].map(p=>{
          const hit={}
          return [project([p],palette,center,hit),hit.z]
        })
        // Sagittal angle between ankle-to-knee and the actual sole.
        const angle=([y,z],[a,b])=>Math.atan2(y-a,z-b)
        const bend=(angle(knee,ankle)-angle(toe,heel))*180/Math.PI
        assert.ok(bend>65&&bend<95,'folded ankle '+bend)
      }
    }
  })

  test(name+' limits rear panel drop on both knee drives without pinching the start',()=>{
    const palette=new Float32Array(teamPaletteSize)
    const {progress,lead}=exhibitionFrame(12590/12650,12650)
    for(const side of [-1,1]){
      const panel=shorts.filter(([x,y])=>y>.79&&x*side>.055&&x*side<.15)
      assert.ok(panel.length>=8&&panel.every(p=>p[6]>0))
      // Measure against the same cloth attached to the pelvis. This
      // removes stride height, lane and camera from the comparison.
      const drop=meters=>{
        const {center}=teamStride(id,meters,100,palette)
        return Math.max(...panel.map(p=>{
          const rigid=[p[0],p[1],p[2],0,0,0]
          return project([rigid],palette,center)-project([p],palette,center)
        }))
      }
      const stride=Array.from({length:96},(_,n)=>drop(42+3.8*n/96))
      assert.ok(Math.max(...stride)<(id?.12:.085),'rear panel during a stride')
      for(const m of [progress*100,(progress+lead)*100]){
        assert.ok(drop(m)<(id?.14:.10),'rear panel just before the line')
      }
      const {center}=teamStride(id,0,100,palette)
      for(const p of panel)assert.equal(project([p],palette,center),project([p.slice(0,6)],palette,center))
    }
  })

  test(name+' fits the lower hem to each raised leg without lifting it at the start',()=>{
    const palette=new Float32Array(teamPaletteSize)
    const {progress,lead}=exhibitionFrame(12590/12650,12650)
    for(const side of [-1,1]){
      const panel=shorts.filter(([x,y])=>y>=.74&&y<.79&&x*side>.055&&x*side<.15)
      assert.ok(panel.length>=8)
      // Keep the original hip compression to isolate the vertical displacement.
      const unlifted=panel.map(p=>p.slice(0,7))
      const lift=meters=>{
        const {center}=teamStride(id,meters,100,palette)
        return project(panel,palette,center)-project(unlifted,palette,center)
      }
      assert.equal(lift(0),0)
      const correction=lift((side<0?progress+lead:progress)*100)
      if(name==='zoe')assert.ok(correction>.015&&correction<=.026001)
      else assert.equal(correction,0)
    }
  })

  test(name+' keeps both heels clear of the shorts on recovery',()=>{
    const palette=new Float32Array(teamPaletteSize)
    for(const side of [0,1]){
      const heel=soles[side].filter(p=>p[1]>.05&&p[2]<-.07)
      assert.ok(heel.length&&shorts.length)
      for(const m of [43.78,43.86,43.9,43.98,44.02]){
        const {center}=teamStride(id,m-side*1.9,100,palette)
        const world=p=>{
          const hit={}
          hit.y=project([p],palette,center,hit)
          return hit
        }
        // Sample mesh clearance at the observed contact, not a triangle solver.
        const seat=shorts.map(world)
        for(const a of heel.map(world))for(const b of seat){
          const d=(a.x-b.x)**2+(a.y-b.y)**2+(a.z-b.z)**2
          assert.ok(d>.01**2,'heel within 1 cm of shorts')
        }
      }
    }
  })

  test(name+' dips the chest into the finish without changing the last stride',()=>{
    assert.ok(chest.length)
    const marker=chest.reduce((a,b)=>a[2]>b[2]?a:b)
    const race=new Float32Array(teamPaletteSize),through=new Float32Array(teamPaletteSize)
    for(const distance of [50,60,75,100]){
      let previous
      for(let i=0;i<=36;i++){
        const m=distance-3+i/12
        const frame=teamStride(id,m,distance,race)
        const normal=teamStride(id,m,distance+10,through)
        assert.equal(frame.center,normal.center)
        for(const limb of [3,8])assert.deepEqual(race.slice(8*limb,8*(limb+3)),through.slice(8*limb,8*(limb+3)))
        if(i===0)assert.deepEqual(race,through)
        if(previous)for(const j of [0,1,2,6,7,11,12]){
          const q=race.slice(j*8,j*8+4)
          const chord=Math.hypot(...q.map((v,k)=>v-previous[j*8+k]))
          assert.ok(chord<.105,'abrupt finish motion at '+m+' on joint '+j)
        }
        previous=race.slice()
      }
      const dip={},upright={}
      project([marker],race,0,dip)
      project([marker],through,0,upright)
      const reach=dip.z-upright.z
      assert.ok(reach>.08&&reach<.20,'chest motion '+reach+' at '+distance)
      teamStride(id,distance-2, distance,race)
      teamStride(id,distance,distance,race)
      assert.deepEqual(race,previous)
    }
  })

  test(name+' alternates support and recovery without planting a shoe below the surface',()=>{
    const palette=new Float32Array(teamPaletteSize)
    const maximum=[0,0],minimum=[1,1]
    for(let i=0;i<60;i++){
      const {center}=teamStride(id,43+3.8*i/60,50,palette)
      for(const side of [0,1]){
        const y=project(soles[side],palette,center)
        minimum[side]=Math.min(y,minimum[side])
        maximum[side]=Math.max(y,maximum[side])
      }
    }
    for(const side of [0,1]){
      assert.ok(minimum[side]>=-.001&&minimum[side]<.002,JSON.stringify(minimum))
      assert.ok(maximum[side]>.37)
    }
  })
}

test('metre marks share the camera projection of a planted shoe through turns and seeks',()=>{
  const palette=new Float32Array(teamPaletteSize)
  for(const distance of [50,60,75,100]){
    for(const m of [0,.3,.99999,1,1.00001,distance*.3,distance,distance-.6,1.24]){
      const frame=teamStride(1,m,distance,palette)
      const [a,b,c,d,e,f]=frame.marks
      const cos=Math.cos(frame.yaw),sin=Math.sin(frame.yaw)
      for(const x of [-.048,.048]){
        for(const n of [-1,0,1]){
          const z=Math.floor(m)+n-m-frame.lead
          const depth=1-(cos*z-sin*x)/frame.distance
          const X=(cos*x+sin*z)/(frame.height*depth)
          const Y=.89/(frame.height*depth)
          assert.ok(Math.abs((a*n+c)*Y+e-X)<1e-6,'track and shoe diverged at '+m)
          assert.ok(Math.abs((b*n+d)*Y+f-Y)<1e-6)
        }
      }
    }
  }
})

test('omitting hidden projections preserves both profile poses and the full-screen shadows',()=>{
  for(const id of [0,1])for(const distance of [50,60,100]){
    for(const [m,ready] of [[0,0],[0,.5],[0,1],[.01,1],[.61,1],[1.5,1],[distance/2,1],[distance,1]]){
      const baseline=new Float32Array(teamPaletteSize)
      const frame=teamStride(id,m,distance,baseline,ready)
      assert.equal(frame.marks.length,6)
      assert.equal(frame.shadows.length,3)
      for(const layers of ['shadows','none']){
        const palette=new Float32Array(teamPaletteSize)
        const result=teamStride(id,m,distance,palette,ready,layers)
        assert.deepEqual(palette,baseline)
        assert.deepEqual(result,{...frame,marks:[],shadows:layers==='none'?[]:frame.shadows})
      }
    }
  }
})
