import * as T from "./vendor/three.module.min.js";
import {RoundedBoxGeometry} from "./vendor/RoundedBoxGeometry.mjs";
const {sin,cos,PI}=Math;
const tau=PI*2;
const dark=0x172130,steel=0x8292a5,white=0xe6eef8,gold=0xd89034,black=0x090f17;
function place(parent,o,x=0,y=0,z=0){
  parent.add(o);o.position.set(x,y,z);return o;
}
const group=(p,...pos)=>place(p,new T.Group(),...pos);
const finish=(color,metalness=.32,roughness=.31)=>new T.MeshStandardMaterial({color,metalness,roughness});
const lit=color=>new T.MeshBasicMaterial({color});
const mesh=(p,g,m,...pos)=>place(p,new T.Mesh(g,m.isMaterial?m:finish(m)),...pos);
const box=(p,m,x,y,z,w,h,d,r=0)=>mesh(p,r?new RoundedBoxGeometry(w,h,d,2,r):new T.BoxGeometry(w,h,d),m,x,y,z);
function drum(p,m,x,y,z,r,h,axis="y",base=r){
  const o=mesh(p,new T.CylinderGeometry(r,base,h,48),m,x,y,z);
  if(axis==="x")o.rotation.z=-PI/2;
  if(axis==="z")o.rotation.x=PI/2;
  return o;
}
const orb=(p,m,x,y,z,r)=>mesh(p,new T.SphereGeometry(r,24,16),m,x,y,z);
const ring=(p,m,x,y,z,r,d)=>mesh(p,new T.TorusGeometry(r,d,12,64),m,x,y,z);
function tube(p,m,points,r){
  const path=new T.CatmullRomCurve3(points.map(pt=>new T.Vector3(...pt)));
  return mesh(p,new T.TubeGeometry(path,112,r,10,false),m);
}
function panel(p,x,y,z,w,h,paint){
  const cv=document.createElement("canvas");cv.width=1024;cv.height=Math.round(1024*h/w);
  const ctx=cv.getContext("2d");
  paint(ctx,cv.width,cv.height);
  const map=new T.CanvasTexture(cv);
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  const mat=new T.MeshBasicMaterial({map,transparent:true});
  const plane=mesh(p,new T.PlaneGeometry(w,h),mat,x,y,z);
  return {plane,update(t){paint(ctx,cv.width,cv.height,t);map.needsUpdate=true}};
}
function type(p,text,x,y,z,w,h,color="#fff"){
  return panel(p,x,y,z,w,h,(c,W,H)=>{
    c.fillStyle=color;c.textAlign="center";c.textBaseline="middle";c.font="bold "+H*.78+"px Arial";c.fillText(text,W/2,H/2,W);
  });
}
function network(root){
  const chassis=finish(0x354861,.78,.28),al=finish(steel,.78,.19);
  const decks=[],lights=[lit(0x5dffe6),lit(0x20abff),lit(0xb4fe75)];
  for(let j=-1;j<=1;j++){
    const p=group(root,0,j*.73,0);decks.push(p);
    box(p,chassis,0,0,0,4.34,.63,2.48,.055);
    box(p,finish(0x192636,.55),0,0,1.23,4.27,.58,.085,.035);
    box(p,al,0,.276,1.267,4.21,.018,.015);
    for(const s of [-1,1]){
      box(p,chassis,s*2.2,0,1.16,.145,.595,.095,.015);
      for(const y of [-.17,.17])drum(p,black,s*2.2,y,1.214,.045,.01,"z");
      for(let i=0;i<13;i++)box(p,black,s*2.172,0,-1.07+i*.067,.01,.36,.033);
    }
    const port=group(p);
    for(let i=0;i<16;i++){
      const x=-1.50+(.186*i)+Math.floor(i/4)*.052;
      box(port,al,x,0,1.29,.184,.398,.045);
      for(let v of [-1,1]){
        box(port,black,x,v*.081,1.318,.147,.132,.018);
        box(port,lights[(i+v+4)%3],x,v*.175,1.316,.045,.015,.012);
      }
    }
    for(let i=0;i<4;i++)box(p,black,1.65+i%2*.24,-.115+Math.floor(i/2)*.23,.0+1.29,.205,.2,.058);
    for(let i=0;i<6;i++)box(p,lights[i%3],-1.986+i%3*.107,.08-Math.floor(i/3)*.14,1.301,.041,.044,.03);
    for(let r=0;r<3;r++)box(p,black,-1.35+r*.22,.318,-.25,.10,.008,1.38);
    const top=panel(p,0,.325,0,4.25,2.4,(c,w,h)=>{
      const g=c.createLinearGradient(0,0,w,h);g.addColorStop(0,"#8b9db4");g.addColorStop(.36,"#4b5a71");g.addColorStop(1,"#182538");
      if(j!==1){c.fillStyle="rgba(1,2,6,0.66)";c.fillRect(0,0,w,h);return}
      c.fillStyle=g;c.fillRect(0,0,w,h);
      c.fillStyle="#1e3047";
      for(let row=0;row<24;row++)for(let col=0;col<6;col++)c.fillRect(35+col*40,58+row*12,31,5);
      for(const x of [15,w-15])for(const y of [18,h-18]){c.beginPath();c.arc(x,y,5,0,tau);c.fill()}
      c.fillStyle="#c0c9d5";c.fillRect(813,65,156,68);c.fillStyle="#283544";
      for(let k=0;k<40;k++)c.fillRect(822+k*3.4,76,k%4?1.8:2.7,32);
      c.font="bold 13px Arial";c.fillText("NETWORK SWITCH",824,125);
    });
    top.plane.rotation.x=-PI/2;
    panel(p,0,0,1.332,4.22,.55,(c,w,h)=>{
      c.fillStyle="#adbdce";c.font="bold 11px Arial";c.fillText("LINK",19,30);c.fillText("ACT",19,h-21);
      for(let i=0;i<16;i++){
        const x=(-1.50+.186*i+Math.floor(i/4)*.052)*w/4.22+w/2;
        for(const s of [-1,1]){
          const y=h/2+s*.081*w/4.22;
          c.fillStyle="#151d2a";c.fillRect(x-16,y-14,32,28);
          c.fillStyle="#03070e";c.fillRect(x-13,y-11,26,18);c.fillRect(x-7,y+6,14,7);
          c.fillStyle="#ad8046";for(let t=-10;t<=11;t+=3)c.fillRect(x+t,y-10,1.22,7);
          c.fillStyle="#ccd7e2";c.fillText(String(i*2+(s===1?1:2)),x-5,s===1?13:h-4);
        }
      }
    });
  }
  const signals=[];
  for(let i=0;i<5;i++){
    const p=decks[Math.floor(i/2)],x=1.65+i%2*.24;
    const wire=tube(p,finish(i%2?0x58dbff:0x0078fd,.53,.18),[[x,-.1,1.34],[x,-.1,1.98],[x+.43,-.09,2.56],[x+1.45,.14+i*.075,2.65],[x+2.74,.41,2.44],[x+4.5,.42+i*.23,2.23],[x+9.2,1.2+i*.48,2.02],[x+16,2,1.87]],.035);
    box(p,al,x,-.1,1.5,.15,.135,.37,.014);
    drum(p,0x166bc8,x,-.1,1.78,.075,.235,"z");
    for(let n=0;n<3;n++)signals.push([wire.geometry.parameters.path,orb(p,lit(0xaafcff),0,0,0,.043),i*.128+n/3]);
  }
  return {angle:-.41,turn:.27,tilt:.27,span:6.35,height:5.14,tick(a,t){
    for(let i=0;i<3;i++)decks[i].position.y=(i-1)*(.72+.13*(1-cos(a)));
    lights.forEach((m,i)=>m.color.setHSL(.45+.08*i,.97,.33+.34*(.5+.5*sin(a*14+i*5))));
    for(const [curve,dot,k] of signals){const v=(t*5+k)%1;dot.position.copy(curve.getPointAt(v));dot.scale.x=dot.scale.y=dot.scale.z=1+sin(v*PI)*.6}
  }};
}
function monitor(root){
  const body=group(root,0,.25,0);
  box(body,white,0,0,-.1,4.02,2.74,.89,.16);
  box(body,0x142838,0,.09,.34,3.9,2.44,.16,.12);
  box(body,black,-.13,.1,.432,3.43,2.12,.04,.06);
  for(let j=0;j<3;j++)box(body,j?0xaccfe0:0x42d7db,-1.42+j*.33,-1.23,.36,.24,.102,.055,.04);
  drum(body,0x4c779d,1.71,-1.2,.39,.138,.17,"z");
  box(root,steel,0,-1.16,0,1.1,.67,.63,.06);box(root,white,0,-1.52,0,2.8,.18,1.39,.08);
  const screen=panel(body,-.13,.1,.46,3.32,2.04,(c,w,h,t=0)=>{
    c.fillStyle="#03111d";c.fillRect(0,0,w,h);
    c.fillStyle="#93a2b3";c.font="24px Arial";c.fillText("MONITOR     /     DEMO",23,42);
    for(let i=0;i<3;i++){
      const y=160+i*178;
      c.strokeStyle=c.fillStyle=["#72ff98","#53d8ff","#ffcb59"][i];c.lineWidth=4;
      c.beginPath();
      for(let x=15;x<789;x++){
        const v=((x/196+t*8)%1);
        const q=(r,b)=>Math.exp(-(((v-r)/b)**2));
        const dy=[.18*q(.24,.045)-.21*q(.38,.02)+q(.413,.014)-.35*q(.45,.016)+.24*q(.66,.068),1.1*q(.35,.11)+.35*q(.56,.09)-.36,sin(v*tau)*.53][i];
        c.lineTo(x,y-73*dy);
      }
      c.stroke();c.font="30px Arial";c.fillText(["ECG","SpO₂","RESP"][i],835,y-44);c.font="bold 92px Arial";c.fillText(["72","98","16"][i],825,y+47);
    }
  });
  let frame=-1;
  return {tilt:.09,turn:.38,tick(a,t){if(Math.floor(t*140)!==frame){screen.update(t);frame=Math.floor(t*140)}}};
}
function energy(root){
  const wind=group(root,.68,.55,-.6);
  drum(wind,white,0,-.94,0,.075,2.17,"y",.14);
  const rotor=group(wind,0,.02,.18);
  orb(rotor,white,0,0,0,.16);
  for(let i=0;i<3;i++){
    const b=group(rotor);b.rotation.z=i*tau/3;
    const blade=drum(b,white,.045,.707,0,.012,1.32,"y",.128);blade.scale.z=.36;blade.rotation.z=-.12;
  }
  const solar=group(root,-.55,-.72,.34);
  box(solar,steel,0,0,0,3.46,1.64,.1,.045);
  for(let i=0;i<10;i++)for(let j=0;j<5;j++)
    box(solar,finish(0x103f91,.58,.22),-1.50+i*.334,-.62+j*.31,.063,.321,.299,.028,.025);
  for(let j=-1;j<=1;j++)drum(root,steel,j-.53,-1.34,.29,.064,1);
  return {angle:.07,turn:.39,tilt:.10,span:5.8,height:4.65,tick(a){rotor.rotation.z=-a*2;solar.rotation.x=-.54+.25*sin(a)}};
}
function speakers(root){
  const cones=[];
  for(const side of [-1,1]){
    const p=group(root,side*1.03,0,0);
    p.rotation.y=-.18*side;
    box(p,finish(0x17212e,.4),0,0,0,1.84,3.15,1.32,.13);
    for(const [y,r] of [[-.48,.74],[.85,.396]]){
      drum(p,black,0,y,.675,r,.1,"z");
      ring(p,steel,0,y,.723,r-.04,.035);
      ring(p,0x202532,0,y,.741,r*.79,.069);
      const c=group(p,0,y,.745);cones.push(c);
      drum(c,finish(0x364252,.68),0,0,0,r*.70,.16,"z",.12);
      orb(c,0x11161d,0,0,.05,r*.32);
      ring(c,gold,0,0,.077,r*.69,.012);
    }
    box(p,gold,0,-1.41,.66,.39,.061,.03);
  }
  return {angle:-.18,tilt:.12,tick(a){cones.forEach(o=>o.position.z=.743+.04*(1+sin(a*12)))}};
}
function digital(root){
  const bars=[];
  box(root,finish(0x1d3051,.64),0,0,0,4.35,2.89,.29,.14);
  box(root,0x09122c,0,0,.15,4.12,2.65,.11,.085);
  for(let i=0;i<5;i++)box(root,0x2c507d,-.05,-.98+.44*i,.22,3.63,.012,.01);
  for(let i=0;i<7;i++)bars.push(box(root,finish([0x516cff,0x02aed1,0x774cff][i%3]),-1.53+i*.5,-.95,.35,.33,1,.27,.05));
  tube(root,lit(0x85fff4),[[-1.8,-.31,.73],[-1.15,.2,.73],[-.7,.09,.73],[.02,.66,.73],[.54,.51,.73],[1.44,1.35,.73]],.033);
  const tip=drum(root,0x62eded,1.48,1.4,.73,0,.46,"y",.16);tip.rotation.z=-.82;
  return {angle:.29,tilt:.12,tick(a){bars.forEach((b,i)=>{b.scale.y=.35+i*.22+.23*sin(a*2-i);b.position.y=-1+b.scale.y*.5})}};
}
function fragrance(root){
  const shiny=finish(0xf8b746,.85,.18);
  for(const i of [-1,1,0]){
    const p=group(root,i*1.26,0,i?-.48:.55);
    p.rotation.y=-i*.35;
    if(i)p.scale.setScalar(.86);
    box(p,finish([0x102a78,0x572608,0x881215][i+1],.68,.12),0,-.41,0,1.24,2.09,.87,.19);
    box(p,shiny,0,-.33,.433,.92,1.19,.059,.045);
    box(p,black,0,-.33,.469,.854,1.10,.022,.04);
    for(const r of [.22,.16])ring(p,shiny,0,-.12,.488,r,.011);
    type(p,"AL ATTARA",0,-.60,.49,.71,.11,"#ffce71");
    drum(p,shiny,0,.67,0,.36,.21);
    drum(p,finish(black,.6,.17),0,1.04,0,.396,.65);
    for(const h of [.76,1.31,1.37])drum(p,shiny,0,h,0,.399,.037);
  }
  return {tilt:.12,angle:0,turn:.53,tick(a){root.children.forEach((p,i)=>p.position.y=(i===2?.01:-.2)+.069*cos(a+i))}};
}
function fabrics(root){
  drum(root,steel,0,1.48,0,.052,4.8,"x");
  const colors=[0xab7d63,0xe9e3cf,0x335879,0x6d988e,0x87555c];
  for(let i=0;i<5;i++){
    const g=group(root,(i-2)*.82,1.48,0);
    tube(g,steel,[[.1,-.06,0],[.092,.053,0],[0,.101,0],[-.1,.01,0],[0,-.19,0],[0,-.32,0]],.023);
    tube(g,gold,[[-.7,-.59,0],[0,-.27,0],[.7,-.59,0]],.039);
    const surface=new T.PlaneGeometry(1.28,2.26,54,36),attr=surface.attributes.position;
    for(let n=0;n<attr.count;n++){
      const x=attr.getX(n),y=attr.getY(n);
      attr.setXYZ(n,x,y-.23*Math.abs(x)+.04*cos(x*10+i),.13*cos(12*x+y*.18)+.028*cos(29*x-y)+.17*sin(y*1.38));
    }
    surface.computeVertexNormals();
    const cloth=finish(colors[i],.03,.8);cloth.side=T.DoubleSide;
    mesh(g,surface,cloth,0,-1.53,0);
  }
  return {tilt:.12,angle:-.15,turn:.26,height:4.1,span:5.8,tick(a){root.children.slice(1).forEach((o,i)=>{o.rotation.y=-.97+.16*cos(a+i*.6);o.rotation.x=.091*sin(a+i)})}};
}
function trainer(root){
  const base=group(root,0,-.91,.13);
  box(base,0x26487a,0,0,0,3.99,.56,2.42,.09);
  box(base,steel,0,.31,0,3.98,.071,2.4);
  box(base,0x197464,0,.35,0,3.72,.1,2.15);
  const lid=group(base,0,.32,-1.22);
  box(lid,0x28447c,0,1.19,0,3.97,2.39,.23,.09);
  box(lid,white,0,1.19,.13,3.73,2.17,.06,.04);
  box(lid,0x101d30,-.61,1.17,.192,2.19,1.86,.07,.04);
  for(let i=0;i<3;i++){
    tube(lid,lit([0x7cffe5,0x667eff,0xffd064][i]),Array.from({length:45},(_,j)=>[-1.62+j*.045,.66+.51*i+.146*sin(j*.56+i),.24]),.014);
    for(let k=0;k<4;k++)drum(lid,[0x345a74,0xea6054,black][i],.78+k*.243,.72+i*.47,.22,.09,.147,"z");
    for(let k=0;k<7;k++)box(base,black,-1.48+k*.49,.465,.66-.59*i,.36,.17,.23);
  }
  for(const side of [-1,1])box(base,steel,side*1.4,.18,1.21,.4,.26,.054);
  tube(base,black,[[-.6,0,1.21],[-.54,0,1.54],[.54,0,1.54],[.6,0,1.21]],.054);
  return {tilt:.34,angle:.28,turn:.33,height:4.98,tick(a){lid.rotation.x=.13+.5*sin(a)}};
}
function robot(root){
  const orange=finish(0xf6650b,.37,.27),alloy=finish(0x8291a1,.87,.22),rubber=finish(0x171b1d,.5);
  const base=group(root,1,-1.38,0);
  drum(base,rubber,0,-.13,0,.713,.27,"y",.8);
  drum(base,orange,0,.114,0,.548,.32,"y",.68);
  for(let i=0;i<10;i++)drum(base,alloy,.647*cos(i*tau/10),.023,.647*sin(i*tau/10),.042,.073);
  const turret=group(base,0,.27,0);
  drum(turret,rubber,0,.061,0,.57,.125);
  box(turret,orange,0,.28,0,.85,.54,.9,.12);
  function joint(p,x,y,z,length,r){
    const g=group(p,x,y,z);
    box(g,orange,0,length/2,0,1.62*r,length,r*1.62,.122);
    drum(g,orange,0,0,0,r,2*r,"z");
    for(let s of [-1,1]){
      drum(g,rubber,0,0,s*r,.78*r,.106,"z");
      drum(g,alloy,0,0,s*(r+.062),.56*r,.047,"z");
      drum(g,rubber,0,0,s*(r+.09),.39*r,.022,"z");
      box(g,alloy,0,length*.56,s*r*.803,.44*r,.3*length,.026,.009);
      for(let n=0;n<6;n++)drum(g,alloy,r*.671*cos(tau*n/6),r*.671*sin(tau*n/6),s*(r+.06),r*.067,.025,"z");
    }
    tube(g,rubber,[[0,-.11,-r],[r+.14,.04,-r],[r+.086,length*.77,-r],[.03,length+.06,-r]],.047);
    return g;
  }
  const upper=joint(turret,0,.36,.26,1.46,.422);
  const elbow=joint(upper,0,1.46,-.25,1.72,.34);
  const wrist=joint(elbow,0,1.72,.11,.49,.237);
  const hand=group(wrist,0,.508,0);
  drum(hand,rubber,0,.025,0,.224,.22);
  drum(hand,alloy,0,.16,0,.23,.085);
  box(hand,rubber,0,.28,0,.54,.195,.29,.035);
  const fingers=[-1,1].map(s=>{
    const f=group(hand,s*.17,.37,0);
    box(f,alloy,0,.15,0,.092,.35,.2,.025);
    box(f,rubber,-s*.036,.391,0,.096,.18,.177,.025);
    return f;
  });
  return {tilt:.11,angle:.26,turn:.32,span:5.65,height:4.23,tick(a){
    turret.rotation.y=.21*sin(a);
    upper.rotation.z=.44-.167*sin(a);
    elbow.rotation.z=1.24+.22*sin(a+.9);
    wrist.rotation.z=PI-upper.rotation.z-elbow.rotation.z;
    fingers.forEach((f,i)=>f.rotation.z=(i?1:-1)*(.13+.31*cos(2*a)));
  }};
}
function bearings(root){
  const outer=finish(0xbbc9d5,.91,.182),ball=finish(0xddeaff,.91,.142);
  const units=[];
  for(let j=0;j<2;j++){
    const p=group(root,j?.99:-.78,j?-.412:.12,j?.53:-.6);
    p.scale.setScalar(j?.81:1.04);
    units.push(p);
    for(const radius of [.57,1.26]){
      const shape=new T.Shape();shape.absarc(0,0,radius+.088,0,tau,false);
      const hole=new T.Path();hole.absarc(0,0,radius-.092,0,tau,true);
      shape.holes.push(hole);
      mesh(p,new T.ExtrudeGeometry(shape,{depth:.54,bevelThickness:.028,bevelSize:.026,bevelSegments:3,curveSegments:64}),outer,0,0,-.27);
      ring(p,outer,0,0,.306,radius,.01);
    }
    const race=group(p);
    for(let i=0;i<12;i++)orb(race,ball,.91*cos(i*tau/12),.91*sin(i*tau/12),0,.218);
    ring(race,finish(gold,.86,.24),0,0,-.151,.91,.046);
  }
  return {tilt:.17,angle:-.26,turn:.46,span:5.85,height:4.21,tick(a){units.forEach((p,i)=>{p.rotation.y=i?-.79:.31;p.rotation.x=.2*sin(a+i)-.17;p.children.at(-1).rotation.z=a*(i?1:-1)})}};
}
function chip(root){
  const plate=group(root,0,-.48,0),lead=finish(0xf6bb52,.78,.205),cpu=group(root);
  box(plate,finish(0x0e3451,.6),0,0,0,3.69,.117,3.69,.09);
  box(cpu,black,0,0,0,2.16,.334,2.16,.099);
  const label=type(cpu,"IC",0,.183,0,1.31,.47);label.plane.rotation.x=-PI/2;
  drum(cpu,steel,-.832,.169,.824,.059,.006);
  const glint=lit(0x43bcff);
  for(let side=0;side<4;side++){
    const pads=group(plate),legs=group(cpu);pads.rotation.y=legs.rotation.y=side*PI/2;
    for(let i=0;i<12;i++){
      const x=(i-5.5)*.16;
      box(legs,lead,x,-.08,1.147,.071,.061,.235);
      box(legs,lead,x,-.218,1.231,.071,.289,.064);
      box(legs,lead,x,-.344,1.325,.071,.046,.196);
      box(pads,glint,x,.063,1.365,.108,.012,.197);
      box(pads,steel,x,.062,1.636,.026,.012,.366);
    }
  }
  return {angle:.62,turn:.52,tilt:.7,height:4.86,span:6,tick(a){
    cpu.position.y=.68-.616*cos(a);
    glint.color.setHSL(.56,1,.56+.21*sin(a*3));
  }};
}
function parcel(root,name){
  const tape=finish(0xc0a275,.16);
  box(root,0xbb8552,0,0,0,3.11,2.23,2.44,.045);
  box(root,tape,0,0,0,.59,2.25,2.45);
  for(let i of [-1,1])box(root,0x264467,1.08*i,0,0,.13,2.27,2.5);
  box(root,white,0,0,1.24,1.9,1.23,.021);
  type(root,"WAQIA",0,.33,1.254,1.26,.244,"#102233");
  type(root,name,0,.03,1.254,1.62,.17,"#102233");
  for(let i=0;i<25;i++)box(root,black,-.677+i*.056,-.247,1.26,i%3?.022:.043,.23,.012);
  return {angle:.13,tilt:.27,turn:.82,height:4.39,tick(a){root.rotation.z=.064*sin(a)}};
}
const factories=new Map(Object.entries({
  networking:network,"medical-equipment":monitor,energy,"commercial-equipment":speakers,
  "digital-services":digital,fragrances:fragrance,garments:fabrics,"government-public-sector":trainer,
  "industrial-automation":robot,"industrial-components":bearings,semiconductors:chip
}));
export function model(category){
  const root=new T.Group();
  return {root,...(factories.get(category.model || category.slug)||parcel)(root,category.name)};
}
