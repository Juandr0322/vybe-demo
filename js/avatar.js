/* Vybe avatar: body model and garments, moved out of index.html (engine-upgrade A0).
   Classic script, so it also works from file://. The legacy builder below is the original code,
   unchanged, bound to a context object instead of the page's closure. */
(function (G) {
  'use strict';
  const Vy = (G.Vybe = G.Vybe || {});

  // ctx: {V, TEX, getItem, CATS, shade, lum, EX, EZ, NL, skin, brandSize, profile, outfit, fit, ...}
  function legacy(ctx) {
    const { V, getItem, CATS, shade, lum, EX, EZ, NL, TEX } = ctx;
    const state = { skin: ctx.skin, brandSize: ctx.brandSize }; // the only state fields the builder reads
    /* ---- original code, moved verbatim ---- */
function clearRoot(){
  V.root.traverse(o=>{
    if(o.geometry)o.geometry.dispose();
    if(o.material)(Array.isArray(o.material)?o.material:[o.material]).forEach(m=>m.dispose());
  });
  V.root.clear();
}
function bodyModel(p){
  const T=V.T,s=p.height/178;
  const C=x=>x/100/(2*Math.PI)/s;
  const cr=C(p.chest),wr=C(p.waist),hr=C(p.hip);
  const pts=[[0.006,0.785],[hr*0.8,0.8],[hr*0.97,0.865],[hr,0.925],[(hr+wr)/2+0.004,0.995],[wr,1.06],[wr*1.02+0.002,1.125],[cr*0.96,1.195],[cr,1.255],[cr*0.97,1.32],[cr*0.82,1.378],[0.105,1.418],[0.062,1.446],[0.05,1.47]];
  const prof=new T.SplineCurve(pts.map(([r,y])=>new T.Vector2(r,y))).getPoints(72);
  const rAt=y=>{if(y<=prof[0].y)return prof[0].x;for(let i=1;i<prof.length;i++){if(prof[i].y>=y){const a=prof[i-1],b=prof[i];const t=(y-a.y)/((b.y-a.y)||1);return a.x+(b.x-a.x)*t}}return prof[prof.length-1].x};
  const sx=(p.shoulder/100/2)/s-0.024;
  const hx=hr*0.55*EX;
  return {s,cr,wr,hr,prof,rAt,sx,hx};
}
function buildAvatar(p,o){
  const T=V.T;clearRoot();
  const B=bodyModel(p);
  const v3=(x,y,z)=>new T.Vector3(x,y,z);
  const g=new T.Group();g.scale.setScalar(B.s);V.root.add(g);
  const std=(color,rough,extra)=>new T.MeshStandardMaterial(Object.assign({color:new T.Color(color),roughness:rough,metalness:0},extra||{}));
  const skin=std(state.skin,0.62);
  const ROUGH={cotton:0.9,denim:0.86,knit:0.97,fleece:0.98,leather:0.42,nylon:0.4,wool:0.92,polyester:0.6,linen:0.9};
  const fab=it=>std(it.color,ROUGH[it.material]??0.85,{side:T.DoubleSide});
  const up=new T.Vector3(0,1,0);
  const orient=(m,a,b)=>{const d=new T.Vector3().subVectors(b,a);m.position.copy(a).add(b).multiplyScalar(0.5);m.quaternion.setFromUnitVectors(up,d.normalize());return m};
  const limb=(a,b,r,mat)=>orient(new T.Mesh(new T.CapsuleGeometry(r,Math.max(0.001,a.distanceTo(b)),6,16),mat),a,b);
  const tube=(a,b,ra,rb,mat)=>orient(new T.Mesh(new T.CylinderGeometry(rb,ra,a.distanceTo(b),22,1,true),mat),a,b);
  const ball=(c,r,mat)=>{const m=new T.Mesh(new T.SphereGeometry(r,20,14),mat);m.position.copy(c);return m};
  const lathe=(pts,mat)=>{const m=new T.Mesh(new T.LatheGeometry(pts,56),mat);m.scale.set(EX,1,EZ);return m};
  const slice=(inf,y0,y1)=>{const pts=B.prof.filter(q=>q.y>=y0&&q.y<=y1).map(q=>new T.Vector2(q.x+inf,q.y));if(pts.length)pts[0]=new T.Vector2(pts[0].x+inf*0.25,pts[0].y);return pts};
  const ring=(r,y,tubeR,mat)=>{const m=new T.Mesh(new T.TorusGeometry(r,tubeR,8,64),mat);m.rotation.x=Math.PI/2;m.position.y=y;m.scale.set(EX,EZ,1);return m};
  const cuff=(a,b,r,mat,t)=>{const m=new T.Mesh(new T.TorusGeometry(r,t||0.009,8,28),mat);m.position.copy(b);m.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),new T.Vector3().subVectors(b,a).normalize());return m};
  const frontPt=(inf,x,y)=>{const r=B.rAt(y)+inf;const a=r*EX,b=r*EZ;const t=Math.min(0.98,Math.abs(x)/a);return v3(x,y,b*Math.sqrt(1-t*t)+0.004)};
  const frontLine=(inf,y0,y1,r,mat)=>{const pts=[];for(let y=y0;y<=y1;y+=0.02)pts.push(frontPt(inf,0,y));return new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts),48,r,6,false),mat)};
  const polyline=(points,r,mat)=>new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points),24,r,6,false),mat);
  const J={};
  for(const sd of [1,-1]){const k=sd>0?'r':'l';J[k]={S:v3(sd*B.sx,1.382,0),E:v3(sd*(B.sx+0.066),1.1,0),W:v3(sd*(B.sx+0.108),0.84,0.03),H:v3(sd*B.hx,0.865,0),K:v3(sd*(B.hx+0.006),0.475,0.012),A:v3(sd*(B.hx+0.01),0.09,0)}}

  /* body */
  g.add(lathe(B.prof,skin));
  g.add(limb(v3(0,1.44,0),v3(0,1.54,0),0.05,skin));
  const head=new T.Mesh(new T.SphereGeometry(0.105,32,24),skin);head.position.set(0,1.645,0.005);head.scale.set(0.9,1.1,0.98);g.add(head);
  const thighR=Math.max(0.058,B.hr*0.46);
  for(const k of ['l','r']){const j=J[k];
    g.add(ball(v3(j.S.x*0.92,1.392,0),0.058,skin));
    g.add(limb(j.S,j.E,0.047,skin));g.add(limb(j.E,j.W,0.04,skin));
    const dir=new T.Vector3().subVectors(j.W,j.E).normalize();
    const hand=new T.Mesh(new T.SphereGeometry(0.042,16,12),skin);hand.position.copy(j.W).addScaledVector(dir,0.06);hand.scale.set(0.75,1.3,0.55);g.add(hand);
    g.add(limb(j.H,j.K,thighR,skin));g.add(limb(j.K,j.A,0.05,skin));
    const foot=limb(v3(j.A.x,0.045,-0.035),v3(j.A.x*1.04,0.045,0.12),0.04,skin);foot.scale.set(1,1,0.7);g.add(foot);
  }
  const items={};CATS.forEach(c=>items[c]=getItem(o[c]));
  const isDress=!!(items.top&&items.top.sub==='dress');

  /* bottom */
  const bt=isDress?null:items.bottom;
  if(bt){const mat=fab(bt);const inf=0.009;
    g.add(lathe(slice(inf,0.785,1.0),mat));
    g.add(ring(B.rAt(1.0)+inf+0.001,1.0,0.009,std(shade(bt.color,0.8),0.8)));
    for(const k of ['l','r']){const j=J[k];const topP=j.H.clone().add(v3(0,0.055,0));
      if(bt.sub==='shorts'){const end=j.H.clone().lerp(j.K,0.58);g.add(tube(topP,end,thighR+0.022,thighR+0.026,mat));}
      else{const ank=j.A.clone().add(v3(0,0.04,0));const narrow=bt.sub==='joggers'?0.054:0.063;
        g.add(tube(topP,j.K,thighR+0.023,0.079,mat));g.add(ball(j.K,0.079,mat));g.add(tube(j.K,ank,0.078,narrow,mat));
        if(bt.sub==='joggers')g.add(cuff(j.K,ank,narrow,mat,0.012));}
    }
  }
  /* top */
  const tp=items.top;
  if(tp&&isDress){
  {const mat=fab(tp);const inf=0.014;
    /* bodice + neck, like the tee */
    g.add(lathe(slice(inf,0.95,1.448),mat));
    g.add(ring(0.066+inf*0.6,1.447,0.008,mat));
    /* short sleeves, like the tee */
    for(const k of ['l','r']){const j=J[k];
      g.add(ball(v3(j.S.x*0.95,1.398,0),0.064+inf*0.5,mat));
      const m=j.S.clone().lerp(j.E,0.42);g.add(tube(j.S,m,0.064,0.068,mat));
    }
    /* skirt: flares from the waist to just below the knee, wide enough to clear the legs */
    const skR=y=>Math.max(B.rAt(Math.max(y,0.79))+0.02,B.hr+0.03+(0.86-y)*0.22);
    const yTop=0.97,yHem=0.42,n=12,sk=[];
    for(let i=0;i<=n;i++){const y=yHem+(yTop-yHem)*i/n;sk.push(new T.Vector2(skR(y),y))}
    g.add(lathe(sk,mat));
    g.add(ring(skR(yHem),yHem,0.006,mat));
    /* waist tie */
    g.add(ring(Math.max(B.rAt(0.98)+inf,skR(0.98))+0.004,0.98,0.008,std(shade(tp.color,0.8),0.8)));
  }
  }else if(tp){const mat=fab(tp);const knit=['sweater','hoodie','sweatshirt'].includes(tp.sub);
    const inf=knit?0.02:0.014;const y0=knit?0.825:tp.sub==='shirt'?0.83:0.845;
    g.add(lathe(slice(inf,y0,1.448),mat));
    g.add(ring(B.rAt(y0)+inf+0.002,y0+0.004,knit?0.012:0.006,mat));
    g.add(ring(0.066+inf*0.6,1.447,tp.sub==='shirt'||tp.sub==='polo'?0.014:0.008,tp.sub==='shirt'?std(shade(tp.color,0.92),0.85):mat));
    const long=!['tee','polo','tank'].includes(tp.sub);
    for(const k of ['l','r']){const j=J[k];
      g.add(ball(v3(j.S.x*0.95,1.398,0),0.064+inf*0.5,mat));
      if(long){const w=j.W.clone().lerp(j.E,0.06);
        g.add(tube(j.S,j.E,0.064+inf*0.4,0.058+inf*0.3,mat));g.add(ball(j.E,0.058+inf*0.3,mat));g.add(tube(j.E,w,0.057+inf*0.3,0.05+inf*0.3,mat));
        if(knit)g.add(cuff(j.E,w,0.052+inf*0.3,mat,0.011));}
      else{const m=j.S.clone().lerp(j.E,0.42);g.add(tube(j.S,m,0.064,0.068,mat));}
    }
    if(tp.sub==='hoodie'){const hood=new T.Mesh(new T.SphereGeometry(0.13,24,16,Math.PI,Math.PI,0,Math.PI*0.7),mat);hood.position.set(0,1.5,-0.03);hood.scale.set(1,0.78,0.95);g.add(hood);
      const cord=std('#E9E7E2',0.8);for(const x of [-0.034,0.034])g.add(polyline([frontPt(inf,x,1.42),frontPt(inf,x*1.1,1.36),frontPt(inf,x*1.2,1.3)],0.004,cord));}
    if(tp.sub==='shirt'){g.add(frontLine(inf,y0+0.01,1.43,0.004,std(shade(tp.color,0.85),0.85)));}
    if(tp.pattern==='graphic'||tp.img)g.add(printDecal(B,inf,1.22,0.16,tp));
  }
  /* outerwear */
  const ow=items.outerwear;
  if(ow){const mat=fab(ow);const sub=ow.sub;
    let inf={coat:0.034,puffer:0.05,blazer:0.026}[sub]??0.031;let y0={coat:0.56,blazer:0.8,puffer:0.8}[sub]??0.815;let slv=0;
    if(ow.id===NL.id){const gz=NL.sizes[state.brandSize];inf=Math.max(0.014,(gz.chest-p.chest)/100/(2*Math.PI)/B.s+0.008);y0=0.815-(gz.length-p.height*0.40)/100/B.s;slv=(gz.sleeve-p.height*0.355)/100/B.s}
    const OPEN={jacket:0.62,blazer:0.8,coat:0.56}[sub]||0;
    let pts;
    if(y0<0.82){const topPts=slice(inf,0.82,1.452);const r82=B.rAt(0.82)+inf;const extra=[];const n=7;for(let i=0;i<n;i++){const y=y0+(0.82-y0)*i/n;const t=(0.82-y)/(0.82-y0);extra.push(new T.Vector2(r82*(1+0.1*t)+0.01*t,y))}pts=extra.concat(topPts)}
    else pts=slice(inf,y0,1.452);
    const dark=std(shade(ow.color,0.7),0.8,{side:T.DoubleSide});
    if(OPEN){
      const lm=new T.Mesh(new T.LatheGeometry(pts,56,OPEN/2,Math.PI*2-OPEN),mat);lm.scale.set(EX,1,EZ);g.add(lm);
      const edgeR=sub==='blazer'?0.007:0.006;
      for(const sd of [-1,1]){
        const ph=sd*OPEN/2;const ep=pts.filter((q,i)=>i%3===0||i===pts.length-1).map(q=>v3(Math.sin(ph)*q.x*EX,q.y,Math.cos(ph)*q.x*EZ));
        const lap=ep.filter(q=>q.y<1.452);lap.push(v3(sd*0.07,1.452,0.045));
        g.add(polyline(lap,edgeR,sub==='blazer'?dark:mat));
      }
      const back=new T.Mesh(new T.TorusGeometry(0.072+inf*0.7,0.016,8,40,Math.PI*1.3),mat);back.rotation.x=Math.PI/2;back.rotation.z=Math.PI*0.85;back.position.y=1.455;back.scale.set(EX,EZ,1);g.add(back);
    }else{
      g.add(lathe(pts,mat));
      g.add(ring(pts[0].x+0.002,y0+0.004,0.008,mat));
      g.add(ring(0.072+inf*0.7,1.455,0.016,mat));
    }
    for(const k of ['l','r']){const j=J[k];
      g.add(ball(v3(j.S.x*0.97,1.402,0),0.072+inf*0.4,mat));
      const dir=new T.Vector3().subVectors(j.W,j.E).normalize();
      const w=j.W.clone().lerp(j.E,0.05).addScaledVector(dir,slv);
      g.add(tube(j.S,j.E,0.072+inf*0.35,0.066+inf*0.3,mat));g.add(ball(j.E,0.066+inf*0.3,mat));g.add(tube(j.E,w,0.065+inf*0.3,0.059+inf*0.3,mat));
      if(sub==='rain_jacket'||sub==='puffer')g.add(cuff(j.E,w,0.058+inf*0.3,dark,0.01));
    }
    if(OPEN){
      if(sub==='jacket'){for(const sd of [-1,1]){const ph=sd*(OPEN/2+0.35);const y=1.2;const r=B.rAt(y)+inf;g.add(ball(v3(Math.sin(ph)*r*EX,y,Math.cos(ph)*r*EZ+0.002),0.008,dark))}}
    }else{
      const zip=new T.MeshStandardMaterial({color:0x2b2c30,metalness:0.6,roughness:0.35});
      g.add(frontLine(inf,Math.max(y0,0.82)+0.01,1.44,0.006,zip));
    }
    if(sub==='puffer'){[0.9,1.0,1.1,1.2,1.3].forEach(y=>g.add(ring(B.rAt(y)+inf+0.003,y,0.007,dark)))}
    if(sub==='rain_jacket'){const hood=new T.Mesh(new T.SphereGeometry(0.12,24,16,Math.PI,Math.PI,0,Math.PI*0.55),mat);hood.position.set(0,1.49,-0.04);hood.scale.set(1.05,0.6,0.9);g.add(hood)}
    if(ow.img)g.add(printDecal(B,inf,1.22,0.16,ow));
  }
  /* shoes */
  const sh=items.shoes;
  if(sh){const mat=fab(sh);const soleMat=std(sh.sub==='sneakers'?'#F2F2EF':'#1E1E20',0.75);
    for(const k of ['l','r']){const a=J[k].A;const heel=v3(a.x,0.05,-0.048),toe=v3(a.x*1.05,0.05,0.135);
      const r=sh.sub==='dress_shoes'?0.045:0.05;
      const s=limb(heel,toe,r,mat);s.scale.set(1,1,sh.sub==='dress_shoes'?0.66:0.8);g.add(s);
      const so=limb(heel.clone().add(v3(0,-0.028,0)),toe.clone().add(v3(0,-0.028,0)),r+0.004,soleMat);so.scale.set(1,1,0.3);g.add(so);
      if(sh.sub==='boots'){g.add(tube(v3(a.x,0.03,-0.01),v3(a.x,0.15,0),0.058,0.056,mat));g.add(ring(0.056,0.15,0.006,mat).translateX(0))}
    }
  }
  /* accessory */
  const ac=items.accessory;
  if(ac){const mat=fab(ac);const hc=v3(0,1.645,0.005);
    if(ac.sub==='beanie'){const dome=new T.Mesh(new T.SphereGeometry(0.113,32,16,0,Math.PI*2,0,Math.PI*0.55),mat);dome.position.copy(hc).add(v3(0,0.012,0));dome.scale.set(0.93,1.1,1.0);g.add(dome);
      const cf=new T.Mesh(new T.TorusGeometry(0.104,0.017,10,40),mat);cf.rotation.x=Math.PI/2;cf.position.copy(hc).add(v3(0,-0.003,0));cf.scale.set(0.93,1.0,1);g.add(cf);
      g.add(ball(hc.clone().add(v3(0,0.14,0)),0.03,mat));}
    else{const dome=new T.Mesh(new T.SphereGeometry(0.11,32,16,0,Math.PI*2,0,Math.PI*0.5),mat);dome.position.copy(hc).add(v3(0,0.022,0));dome.scale.set(0.93,1.0,1.0);g.add(dome);
      const brim=new T.Mesh(new T.CylinderGeometry(0.085,0.085,0.008,24,1,false,-Math.PI/2,Math.PI),mat);brim.position.copy(hc).add(v3(0,0.024,0.07));brim.scale.set(0.95,1,1.3);brim.rotation.x=-0.08;g.add(brim);}
  }
  function printDecal(B,inf,yC,size,it){
    const geo=new T.PlaneGeometry(size,size,18,6);const pos=geo.attributes.position;
    for(let i=0;i<pos.count;i++){const x=pos.getX(i),y=pos.getY(i);const r=B.rAt(yC+y)+inf;const a=r*EX,b=r*EZ;const t=Math.min(0.98,Math.abs(x)/a);pos.setZ(i,b*Math.sqrt(1-t*t)+0.003)}
    geo.computeVertexNormals();
    const m=new T.Mesh(geo,new T.MeshStandardMaterial({map:printTexture(it),transparent:true,roughness:0.85,polygonOffset:true,polygonOffsetFactor:-2}));
    m.position.y=yC;return m;
  }
}
function printTexture(it){
  const T=V.T;if(TEX[it.id])return TEX[it.id];
  const c=document.createElement('canvas');c.width=c.height=256;const x=c.getContext('2d');
  const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;
  if(it.img){const im=new Image();im.onload=()=>{const sw=im.width*0.5,shh=im.height*0.42;x.drawImage(im,im.width*0.25,im.height*0.22,sw,shh,0,0,256,256);tex.needsUpdate=true};im.src=it.img}
  else{const col=lum(it.color)>0.5?'#1A1A1D':'#F2F2EF';x.strokeStyle=col;x.fillStyle=col;x.lineWidth=16;x.beginPath();x.arc(128,104,52,0,Math.PI*2);x.stroke();x.fillRect(74,184,108,16);tex.needsUpdate=true}
  TEX[it.id]=tex;return tex;
}
    /* ---- end of original code ---- */
    return { clearRoot, bodyModel, buildAvatar, printTexture };
  }

  // Rebuild key: same fields as before, plus the size shown on the Fit screen.
  function key(ctx) {
    const o = ctx.outfit;
    const items = ctx.CATS.map((c) => ctx.getItem(o[c])).filter(Boolean);
    return JSON.stringify([
      ctx.profile, ctx.skin, ctx.brandSize,
      items.map((i) => [i.id, i.sub, i.color, i.material, i.pattern]),
      ctx.fit ? [ctx.fit.product.id, ctx.fit.size] : null,
    ]);
  }

  // Returns true when it rebuilt.
  function sync(ctx) {
    const k = key(ctx);
    if (k === ctx.V.key) return false;
    ctx.V.key = k;
    legacy(ctx).buildAvatar(ctx.profile, ctx.outfit);
    return true;
  }

  Vy.avatar = { legacy, key, sync };
})(typeof window !== 'undefined' ? window : globalThis);
