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

  /* ================= Engine path (workstream A): fit physics for the charted Fit product =================
     Only runs when ctx.fit is set and the outfit slot holds ctx.fit.product.id. Everything else uses legacy().
     V.root holds three groups: body (cached by profile+skin+hair), companions (the other outfit items, built by
     the legacy code), and the physics garment (rebuilt on a size switch). V.key==='' drops everything. */
  const N_TORSO = 64, N_LEG = 40;
  const WAIST_Y = { pants: 1.0, skirt: 1.0, upper: 1.06, dress: 1.06 };
  const DIM_Y = { chest: 1.255, waist: 1.06, hip: 0.925 };
  const EMPTY = { top: null, outerwear: null, bottom: null, shoes: null, accessory: null };
  const HAIR_STYLES = ['short', 'medium', 'long', 'bun'];
  const HAIR_COLORS = [['#2B2118', 'Dark brown'], ['#0F0D0C', 'Black'], ['#6B4A2E', 'Brown'], ['#B88A4A', 'Blonde'], ['#8C3B22', 'Auburn']];
  const DEFAULT_HAIR = { style: 'short', color: '#2B2118' };
  const ROUGH = { cotton: 0.9, denim: 0.86, stretch_denim: 0.86, knit: 0.97, fleece: 0.98, leather: 0.42, nylon: 0.4, wool: 0.92,
    polyester: 0.6, linen: 0.9, jersey: 0.9, satin: 0.35, silk: 0.35, puffer: 0.45 };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const now = () => (G.performance && G.performance.now ? G.performance.now() : Date.now());
  const engineOff = () => {
    try { return /(?:^|[?&])engine=off(?:&|$)/.test((G.location && G.location.search) || ''); } catch (e) { return false; }
  };
  const hairOf = (ctx) => {
    const h = ctx.hair || {};
    return { style: HAIR_STYLES.includes(h.style) ? h.style : DEFAULT_HAIR.style,
      color: /^#[0-9a-f]{6}$/i.test(h.color || '') ? h.color : DEFAULT_HAIR.color };
  };

  const KNIT = ['sweater', 'hoodie', 'sweatshirt'];
  function specFor(p, slot) {
    const sub = p.sub || '';
    if (slot === 'bottom') {
      if (sub === 'skirt') return { kind: 'skirt' };
      if (sub === 'shorts') return { kind: 'pants', legEnd: 'short' };
      return { kind: 'pants', legEnd: sub === 'joggers' ? 'cuff' : 'straight' };
    }
    if (slot === 'top') {
      if (sub === 'dress') return { kind: 'dress' };
      const knit = KNIT.includes(sub);
      return { kind: 'upper', y0: knit ? 0.825 : sub === 'shirt' ? 0.83 : 0.845, neck: 1.448,
        sleeve: ['tee', 'polo', 'tank'].includes(sub) ? 'short' : 'long', rib: knit, hood: sub === 'hoodie', outer: false };
    }
    if (slot === 'outerwear') {
      const y0 = { coat: 0.56, blazer: 0.8, puffer: 0.8 }[sub];
      return { kind: 'upper', y0: y0 == null ? 0.815 : y0, neck: 1.452, sleeve: 'long', rib: sub === 'puffer',
        hood: false, outer: true, puffer: sub === 'puffer' };
    }
    return null;
  }
  function physicsTarget(ctx) {
    const f = ctx.fit;
    if (!Vy.fabric || !f || !f.product || !f.product.chart || !f.product.chart[f.size] || engineOff()) return null;
    if (!ctx.V || !ctx.V.T) return null;
    const o = ctx.outfit || {};
    for (const slot of ['top', 'bottom', 'outerwear']) {
      if (o[slot] != null && o[slot] === f.product.id) {
        const spec = specFor(f.product, slot);
        if (spec) return Object.assign({ slot }, spec);
      }
    }
    return null;
  }
  function engineKeys(ctx, tgt) {
    const o = ctx.outfit;
    const items = ctx.CATS.map((c) => { const i = ctx.getItem(o[c]); return i ? [c, i.id, i.sub, i.color, i.material, i.pattern, !!i.img] : null; });
    const bodyKey = JSON.stringify([ctx.profile, ctx.skin, hairOf(ctx)]);
    const compKey = JSON.stringify([items.filter((x) => x && x[0] !== tgt.slot), ctx.brandSize, ctx.profile, tgt.slot, tgt.kind]);
    const garmentKey = JSON.stringify([items, ctx.brandSize, [ctx.fit.product.id, ctx.fit.size], !!ctx.fitMap, ctx.profile]);
    return { bodyKey, compKey, garmentKey, full: 'E|' + bodyKey + '|' + garmentKey };
  }
  function dispose(obj) {
    if (!obj) return;
    obj.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
    });
    if (obj.parent) obj.parent.remove(obj);
  }
  function clearAll(V) {
    V.root.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
    });
    V.root.clear();
  }
  // Runs the legacy builder into a scratch root and returns its group (scaled by B.s).
  function legacyBuild(ctx, outfit) {
    const fakeV = { T: ctx.V.T, root: new ctx.V.T.Group(), key: '' };
    const L = legacy(Object.assign({}, ctx, { V: fakeV }));
    L.buildAvatar(ctx.profile, outfit);
    const g = fakeV.root.children[0];
    fakeV.root.remove(g);
    return { g, L };
  }

  /* ---------- body + hair ---------- */
  function buildHair(T, g, hair) {
    const mat = new T.MeshStandardMaterial({ color: new T.Color(hair.color), roughness: 0.72, metalness: 0, side: T.DoubleSide });
    const hc = new T.Vector3(0, 1.645, 0.005);
    const add = (geo, pos, scale, rotX) => {
      const m = new T.Mesh(geo, mat); m.position.copy(hc).add(pos); m.scale.set(scale[0], scale[1], scale[2]);
      if (rotX) m.rotation.x = rotX; m.name = 'vy-hair'; g.add(m); return m;
    };
    // cap: upper hemisphere tilted back so the hairline sits high at the front and low at the back
    add(new T.SphereGeometry(0.113, 32, 14, 0, Math.PI * 2, 0, Math.PI * 0.52), new T.Vector3(0, 0.006, -0.008), [0.93, 1.12, 1.0], -0.32);
    if (hair.style === 'medium' || hair.style === 'long') {
      // back of the head, down past the ears
      add(new T.SphereGeometry(0.116, 32, 16, Math.PI, Math.PI, 0, Math.PI * 0.8), new T.Vector3(0, 0, -0.006), [0.95, 1.12, 1.02]);
    }
    if (hair.style === 'long') {
      add(new T.CylinderGeometry(0.098, 0.118, 0.26, 28, 1, true, Math.PI * 0.55, Math.PI * 0.9), new T.Vector3(0, -0.15, -0.02), [0.98, 1, 0.82]);
    }
    if (hair.style === 'bun') add(new T.SphereGeometry(0.046, 18, 12), new T.Vector3(0, 0.105, -0.075), [1, 0.9, 1]);
  }
  function buildBodyGroup(ctx, E) {
    const { g, L } = legacyBuild(ctx, EMPTY);
    E.B = L.bodyModel(ctx.profile);
    buildHair(ctx.V.T, g, hairOf(ctx));
    g.name = 'vy-body';
    return g;
  }

  /* ---------- companions: the other outfit items, unchanged legacy geometry ---------- */
  function buildCompanions(ctx, E, tgt) {
    const T = ctx.V.T, out = new T.Group();
    out.scale.setScalar(E.B.s); out.name = 'vy-companions';
    const info = { top: null, bottom: null };
    for (const c of ctx.CATS) {
      if (c === tgt.slot) continue;
      const it = ctx.getItem(ctx.outfit[c]);
      if (!it) continue;
      if (tgt.kind === 'dress' && c === 'bottom') continue; // a dress hides the bottom, like the legacy builder
      const o = Object.assign({}, EMPTY); o[c] = ctx.outfit[c];
      const { g } = legacyBuild(ctx, o);
      const skin = g.children[0] && g.children[0].material;
      const moved = [];
      g.children.slice().forEach((m) => {
        if (m.material === skin) { if (m.geometry) m.geometry.dispose(); }
        else { g.remove(m); out.add(m); moved.push(m); }
      });
      if (skin) skin.dispose();
      if (c === 'top' && it.sub !== 'dress') info.top = { it, inf: KNIT.includes(it.sub) ? 0.02 : 0.014, y0: KNIT.includes(it.sub) ? 0.825 : it.sub === 'shirt' ? 0.83 : 0.845 };
      if (c === 'bottom') info.bottom = { it };
      // Tuck the top into physics trousers/skirts: clip it at the waistband (world space).
      if (c === 'top' && (tgt.kind === 'pants' || tgt.kind === 'skirt')) {
        const plane = new T.Plane(new T.Vector3(0, 1, 0), -(WAIST_Y.pants - 0.004) * E.B.s);
        const mats = new Set();
        moved.forEach((m) => (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => mats.add(x)));
        mats.forEach((x) => { x.clippingPlanes = [plane]; x.needsUpdate = true; });
        if (ctx.V.renderer) ctx.V.renderer.localClippingEnabled = true;
        info.tucked = true;
      }
    }
    E.comp = info;
    return out;
  }

  /* ---------- geometry helper: a ring-by-ring surface (rows ascending in y) ---------- */
  function ringMesh(T, rows, N, ex, ez, mat, vfn) {
    const P = rows.length, V = (N + 1) * P;
    const pos = new Float32Array(V * 3), col = new Float32Array(V * 3), idx = [];
    const out = { r: 0, c: [1, 1, 1] };
    for (let i = 0; i <= N; i++) {
      const th = Math.PI + (2 * Math.PI * i) / N, sn = Math.sin(th), cs = Math.cos(th);
      for (let j = 0; j < P; j++) {
        const row = rows[j];
        vfn(row, th, out);
        const r = Math.max(row.minR, Number.isFinite(out.r) ? out.r : row.minR);
        const k = (i * P + j) * 3;
        let px = row.cx + r * sn * (row.ex || ex), pz = row.cz + r * cs * (row.ez || ez);
        if (row.bx != null) { // never inside the body limb (centre bx,bz), even where the surface centre is shifted
          const dx = px - row.bx, dz = pz - row.bz, d = Math.hypot(dx, dz);
          if (d < row.minR) { const f = row.minR / (d || 1); px = row.bx + (d ? dx * f : row.minR); pz = row.bz + dz * f; }
        }
        pos[k] = px; pos[k + 1] = row.y; pos[k + 2] = pz;
        col[k] = out.c[0]; col[k + 1] = out.c[1]; col[k + 2] = out.c[2];
      }
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < P - 1; j++) {
      const a = i * P + j, b = a + P, c = b + 1, d = a + 1;
      idx.push(a, b, d, c, d, b);
    }
    const geo = new T.BufferGeometry();
    geo.setIndex(idx);
    geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    geo.setAttribute('color', new T.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const nr = geo.attributes.normal;
    for (let j = 0; j < P; j++) { // close the seam
      const a = j, b = N * P + j;
      const x = nr.getX(a) + nr.getX(b), y = nr.getY(a) + nr.getY(b), z = nr.getZ(a) + nr.getZ(b);
      const l = Math.hypot(x, y, z) || 1;
      nr.setXYZ(a, x / l, y / l, z / l); nr.setXYZ(b, x / l, y / l, z / l);
    }
    const m = new T.Mesh(geo, mat);
    return m;
  }
  // Ascending sample heights from y0 to y1, step dy, with the given exact heights inserted.
  function heights(y0, y1, dy, extra) {
    const s = new Set();
    const n = Math.max(2, Math.ceil((y1 - y0) / dy));
    for (let i = 0; i <= n; i++) s.add(+(y0 + ((y1 - y0) * i) / n).toFixed(5));
    (extra || []).forEach((y) => { if (y > y0 && y < y1) s.add(+y.toFixed(5)); });
    return Array.from(s).sort((a, b) => a - b);
  }

  /* ---------- the physics garment ---------- */
  function buildGarment(ctx, E, tgt) {
    const T = ctx.V.T, F = Vy.fabric, B = E.B, s = B.s;
    const { EX, EZ } = ctx;
    const p = ctx.fit.product, size = ctx.fit.size, prof = ctx.profile;
    const fab = F.fabricFor(p);
    const thick = Math.max(0.0001, fab.thickMm) / 1000 / s;
    const statusMap = F.fitMapStatus(ctx.fit.rows || []);
    const fitMap = !!ctx.fitMap;
    const base = new T.Color(p.color || '#777777');
    const baseRGB = [base.r, base.g, base.b];
    const fadeRGB = baseRGB.map((v) => Math.min(1, v * 2.4 + 0.03)); // worn-in fade of the same cloth, not white
    const statusRGB = {};
    Object.keys(F.STATUS_COLOR).forEach((k) => { const c = new T.Color(F.STATUS_COLOR[k]); statusRGB[k] = [c.r, c.g, c.b]; });
    const waistY = WAIST_Y[tgt.kind];
    const dimY = Object.assign({}, DIM_Y, { waist: waistY });
    // Status for a garment region: its own row, else the nearest charted dim by height.
    const statusFor = (name, y) => {
      if (statusMap[name]) return statusMap[name];
      const yy = y != null ? y : dimY[name];
      let best = null, bd = Infinity;
      Object.keys(statusMap).forEach((d) => { if (dimY[d] == null) return; const dd = Math.abs(dimY[d] - yy); if (dd < bd) { bd = dd; best = d; } });
      return best ? statusMap[best] : 'info';
    };
    const ease = (ring, opts) => F.ringEase(p, size, prof, ring, Object.assign({ fab }, opts || {}));
    const mat = new T.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: Math.max(0.25, (ROUGH[fab.key] ?? 0.85) - fab.sheen * 0.3),
      metalness: 0, side: T.DoubleSide });
    const plainMat = (status) => new T.MeshStandardMaterial({ color: fitMap ? new T.Color(F.STATUS_COLOR[status] || F.STATUS_COLOR.info) : new T.Color(p.color || '#777777'),
      roughness: mat.roughness, metalness: 0, side: T.DoubleSide });
    const g = new T.Group(); g.scale.setScalar(s); g.name = 'vy-garment';
    const info = { product: p.id, size, fab, thick, rings: [], surfaces: [] };
    g.userData.vy = info;
    const comp = E.comp || {};

    // Ring list for the torso surface: {name, y, d (radius ease, group units), strain, mode, easeCm, status}
    const torsoRing = (name, y, opts) => {
      const e = ease(name, opts);
      const d = Math.max(0, e.easeCm) / 100 / (2 * Math.PI) / s;
      const r = { name, y, d, strain: e.strain, mode: e.mode, easeCm: e.easeCm, charted: e.charted, from: e.from, status: statusFor(name, y) };
      info.rings.push(r);
      return r;
    };
    const legClear = (B.hx + 0.006 + Math.max(0.058, B.hr * 0.46) + 0.03) / EX;
    const hang = fab.stiff < 0.6;

    // Builds one torso surface from y0 to y1. under(y): extra radius from layers underneath.
    function torso(rings, y0, y1, opts) {
      const o = opts || {};
      const under = o.under || (() => 0);
      const rs = rings.slice().sort((a, b) => b.y - a.y); // top first
      const dAt = (y) => {
        if (y >= rs[0].y) { const t = clamp((y - rs[0].y) / Math.max(0.001, y1 - rs[0].y), 0, 1); return rs[0].d * lerp(1, 0.25, t); }
        for (let i = 1; i < rs.length; i++) if (y >= rs[i].y) { const t = (y - rs[i].y) / (rs[i - 1].y - rs[i].y); return lerp(rs[i].d, rs[i - 1].d, t); }
        return rs[rs.length - 1].d;
      };
      const strainAt = (y) => { let st = 0, ry = null; rs.forEach((r) => { const w = clamp(1 - Math.abs(y - r.y) / 0.07, 0, 1); if (r.strain * w > st) { st = r.strain * w; ry = r.y; } }); return { st, ry }; };
      const regionAt = (y) => { let best = rs[0], bd = Infinity; rs.forEach((r) => { const dd = Math.abs(r.y - y); if (dd < bd) { bd = dd; best = r; } }); return best; };
      const minAt = (y) => B.rAt(y) + under(y) + thick;
      const raw = (y) => minAt(y) + dAt(y);
      // Free-hanging below a height: cloth rests on the high points above and falls straight.
      const STEP = 0.004, grid = [], runMax = [];
      for (let y = y1, k = 0; y >= y0 - STEP; y -= STEP, k++) { grid.push(y); runMax.push(Math.max(k ? runMax[k - 1] : 0, raw(y))); }
      const skirtTop = o.skirtTop != null ? o.skirtTop : -1;
      const flare = o.flare || 0;
      const nominal = (y) => {
        let r = raw(y);
        const k = clamp(Math.floor((y1 - y) / STEP), 0, runMax.length - 1);
        if (hang && y < (o.hangFrom != null ? o.hangFrom : DIM_Y.chest)) r = Math.max(r, runMax[k]);
        if (y < skirtTop) {
          // below the waist: hang from the hip high point, clear the legs, flare to the hem
          const hk = clamp(Math.floor((y1 - Math.min(y, DIM_Y.hip)) / STEP), 0, runMax.length - 1);
          const hangR = Math.max(r, y < DIM_Y.hip ? runMax[hk] : r);
          const w = smooth((skirtTop - y) / Math.max(0.01, skirtTop - 0.8));
          const t = clamp((skirtTop - y) / Math.max(0.01, skirtTop - y0), 0, 1);
          r = Math.max(hangR, lerp(hangR, legClear, w)) * (1 + flare * Math.pow(t, 1.3));
        }
        if (o.cap && y < o.cap.top) {
          // rounded crotch: the seat closes below the body's crotch point, between the leg tubes
          const ct = clamp((o.cap.top - y) / (o.cap.top - y0), 0, 1);
          r = Math.max(r, o.cap.r * Math.sqrt(Math.max(0, 1 - ct * ct)));
        }
        if (o.rib && y < y0 + 0.028) { const t = 1 - (y - y0) / 0.028; r = lerp(r, Math.max(minAt(y) + 0.002, r - 0.006), smooth(t)); }
        return Math.max(r, minAt(y));
      };
      const ys = heights(y0, y1, 0.008, rings.map((r) => r.y));
      const rows = ys.map((y) => {
        const reg = regionAt(y), st = strainAt(y);
        return { y, cx: 0, cz: 0, minR: minAt(y), bodyR: B.rAt(y), thick, r: nominal(y), region: reg.name, status: reg.status, strain: st.st, ringY: st.ry };
      });
      const vfn = surfaceShader(rows, null, !!o.noFolds);
      const m = ringMesh(T, rows, N_TORSO, EX, EZ, mat, vfn);
      m.name = 'vy-torso';
      m.userData.vy = { kind: 'torso', ex: EX, ez: EZ, rows, y0, y1, thick, at: (y) => ({ r: nominal(y), bodyR: B.rAt(y), min: minAt(y), thick }) };
      info.surfaces.push(m.userData.vy);
      g.add(m);
      return { nominal, minAt, rows };
    }

    // Per-vertex radius and colour: folds where cloth stands off, pull lines where it is strained.
    function surfaceShader(rows, extra, noFolds) {
      return (row, th, out) => {
        let r = row.r;
        const gap = row.r - row.minR;
        let shadeF = 1;
        if (gap > 0.0015 && !noFolds) {
          const fp = F.foldParams(gap * s * 100 * 2 * Math.PI, fab);
          const amp = Math.min(fp.amp / 100 / s, gap * 0.9, row.r * 0.12);
          const w = Math.sin(fp.count * th + 0.7);
          r += amp * w;
          shadeF *= 1 - 0.12 * Math.max(0, -w) * clamp(amp / 0.01, 0, 1);
        }
        if (row.strain > 0 && row.ringY != null) {
          const pp = F.pullParams(row.strain);
          const phase = ((row.y - row.ringY) * s * 100 / pp.spacingCm) * 2 * Math.PI;
          const band = Math.pow(Math.max(0, Math.cos(phase)), 6);
          const front = 0.35 + 0.65 * Math.max(0, Math.cos(th));
          r += (pp.amp / 100 / s) * band * front;
          shadeF *= 1 - pp.darken * band * front;
        }
        if (extra) shadeF *= extra(row, th);
        out.r = r;
        if (fitMap) out.c = statusRGB[row.status] || statusRGB.info;
        else {
          if (shadeF > 1) { const t = Math.min(1, shadeF - 1); out.c = [lerp(baseRGB[0], fadeRGB[0], t), lerp(baseRGB[1], fadeRGB[1], t), lerp(baseRGB[2], fadeRGB[2], t)]; }
          else out.c = [baseRGB[0] * shadeF, baseRGB[1] * shadeF, baseRGB[2] * shadeF];
        }
      };
    }
    const v3 = (x, y, z) => new T.Vector3(x, y, z);
    const up = new T.Vector3(0, 1, 0);
    const orient = (m, a, b) => { const d = new T.Vector3().subVectors(b, a); m.position.copy(a).add(b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(up, d.normalize()); return m; };
    const tube = (a, b, ra, rb, m) => orient(new T.Mesh(new T.CylinderGeometry(rb, ra, a.distanceTo(b), 22, 1, true), m), a, b);
    const ball = (c, r, m) => { const x = new T.Mesh(new T.SphereGeometry(r, 20, 14), m); x.position.copy(c); return x; };
    const ringT = (r, y, tubeR, m) => { const x = new T.Mesh(new T.TorusGeometry(r, tubeR, 8, 64), m); x.rotation.x = Math.PI / 2; x.position.y = y; x.scale.set(EX, EZ, 1); return x; };
    const cuff = (a, b, r, m, t) => { const x = new T.Mesh(new T.TorusGeometry(r, t || 0.009, 8, 28), m); x.position.copy(b); x.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), new T.Vector3().subVectors(b, a).normalize()); return x; };
    const J = {};
    for (const sd of [1, -1]) {
      const k = sd > 0 ? 'r' : 'l';
      J[k] = { sd, S: v3(sd * B.sx, 1.382, 0), E: v3(sd * (B.sx + 0.066), 1.1, 0), W: v3(sd * (B.sx + 0.108), 0.84, 0.03),
        H: v3(sd * B.hx, 0.865, 0), K: v3(sd * (B.hx + 0.006), 0.475, 0.012), A: v3(sd * (B.hx + 0.01), 0.09, 0) };
    }
    const darker = (st) => fitMap ? plainMat(st) : new T.MeshStandardMaterial({ color: new T.Color(ctx.shade(p.color || '#777777', 0.8)), roughness: 0.8, metalness: 0, side: T.DoubleSide });

    const underBottom = (y) => (comp.bottom ? (y <= 1.0 ? 0.019 : y < 1.035 ? 0.019 * (1 - (y - 1.0) / 0.035) : 0) : 0);

    if (tgt.kind === 'pants' || tgt.kind === 'skirt') {
      const tuck = (y) => (comp.tucked ? 0.004 * clamp((y - 0.9) / 0.1, 0, 1) : 0);
      const rings = [torsoRing('waist', waistY), torsoRing('hip', DIM_Y.hip)];
      let tor;
      if (tgt.kind === 'skirt') {
        const hipE = rings[1];
        tor = torso(rings.concat([torsoRing('hem', 0.5)]), 0.5, waistY, { under: tuck, skirtTop: 0.97, flare: 0.2 + F.hemFlare(hipE.easeCm, fab) * 2, hangFrom: DIM_Y.hip });
      } else {
        const CAP_Y = 0.765, CAP_TOP = 0.83;
        const capR = B.rAt(CAP_TOP) + tuck(CAP_TOP) + thick + rings[1].d;
        tor = torso(rings, CAP_Y, waistY, { under: tuck, noFolds: true, cap: { top: CAP_TOP, r: capR } });
        buildLegs(tgt);
      }
      // waistband, sitting over the tucked top's edge
      const topR = comp.top ? B.rAt(waistY) + comp.top.inf - 0.004 : 0;
      g.add(ringT(Math.max(tor.nominal(waistY), topR) + 0.002, waistY - 0.004, 0.009, darker(statusFor('waist'))));
      // fly stitch
      if (tgt.kind === 'pants' && tgt.legEnd !== 'cuff') {
        const pts = [];
        for (let y = 0.86; y <= waistY - 0.012; y += 0.02) pts.push(v3(0.004, y, tor.nominal(y) * EZ + 0.0015));
        if (pts.length > 1) g.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 16, 0.0022, 5, false), darker(statusFor('waist'))));
      }
    } else if (tgt.kind === 'dress') {
      const rings = [torsoRing('chest', DIM_Y.chest), torsoRing('waist', DIM_Y.waist), torsoRing('hip', DIM_Y.hip), torsoRing('hem', 0.42)];
      const hipE = rings[2];
      const tor = torso(rings, 0.42, 1.448, { skirtTop: 0.97, flare: 0.25 + F.hemFlare(hipE.easeCm, fab) * 2, hangFrom: DIM_Y.hip });
      const chestSt = statusFor('chest'), sm = plainMat(chestSt);
      const inf = thick + rings[0].d + 0.006;
      g.add(ringT(0.066 + inf * 0.6, 1.447, 0.008, sm));
      for (const k of ['l', 'r']) {
        const j = J[k];
        g.add(ball(v3(j.S.x * 0.95, 1.398, 0), 0.064 + inf * 0.5, sm));
        const m = j.S.clone().lerp(j.E, 0.42); g.add(tube(j.S, m, 0.064 + inf * 0.2, 0.068 + inf * 0.2, sm));
      }
      g.add(ringT(tor.nominal(0.42) + 0.001, 0.42, 0.006, plainMat(statusFor('hem', 0.42))));
      g.add(ringT(Math.max(tor.nominal(0.98)) + 0.004, 0.98, 0.008, darker(statusFor('waist'))));
    } else {
      // tops and outerwear
      const y0 = tgt.y0, y1 = tgt.neck;
      const rings = [torsoRing('chest', DIM_Y.chest), torsoRing('waist', DIM_Y.waist)];
      if (y0 < 0.95) rings.push(torsoRing('hip', DIM_Y.hip));
      rings.push(torsoRing('hem', y0 + 0.012));
      const topLayer = tgt.outer && comp.top ? comp.top : null;
      const under = (y) => Math.max(underBottom(y), topLayer && y >= topLayer.y0 - 0.015 ? topLayer.inf + 0.014 : 0) + (tgt.outer ? 0.006 : 0);
      const tor = torso(rings, y0, y1, { under, rib: tgt.rib, skirtTop: y0 < 0.8 ? 0.82 : -1, flare: 0.08 });
      const chestSt = statusFor('chest'), sm = plainMat(chestSt);
      const inf = thick + rings[0].d + (tgt.outer ? 0.026 : 0.008);
      if (tgt.outer) g.add(ringT(0.072 + inf * 0.7, 1.455, 0.016, sm));
      else g.add(ringT(0.066 + inf * 0.6, 1.447, 0.008, sm));
      if (tgt.rib) g.add(ringT(tor.nominal(y0 + 0.006) + 0.001, y0 + 0.006, 0.008, plainMat(statusFor('hem', y0))));
      else g.add(ringT(tor.nominal(y0) + 0.001, y0 + 0.003, 0.005, plainMat(statusFor('hem', y0))));
      const base0 = tgt.outer ? 0.072 : 0.064;
      for (const k of ['l', 'r']) {
        const j = J[k];
        g.add(ball(v3(j.S.x * 0.95, 1.398, 0), base0 + inf * 0.5, sm));
        if (tgt.sleeve === 'long') {
          const w = j.W.clone().lerp(j.E, 0.06);
          g.add(tube(j.S, j.E, base0 + inf * 0.4, base0 - 0.006 + inf * 0.3, sm)); g.add(ball(j.E, base0 - 0.006 + inf * 0.3, sm));
          g.add(tube(j.E, w, base0 - 0.007 + inf * 0.3, base0 - 0.014 + inf * 0.3, sm));
          if (tgt.rib) g.add(cuff(j.E, w, base0 - 0.012 + inf * 0.3, sm, 0.011));
        } else { const m = j.S.clone().lerp(j.E, 0.42); g.add(tube(j.S, m, 0.064 + inf * 0.2, 0.068 + inf * 0.2, sm)); }
      }
      if (tgt.hood) {
        const hood = new T.Mesh(new T.SphereGeometry(0.13 + inf * 0.3, 24, 16, Math.PI, Math.PI, 0, Math.PI * 0.7), sm);
        hood.position.set(0, 1.5, -0.03); hood.scale.set(1, 0.78, 0.95); g.add(hood);
        const cord = new T.MeshStandardMaterial({ color: new T.Color('#E9E7E2'), roughness: 0.8, metalness: 0 });
        const fp = (x, y) => { const r = tor.nominal(y); const a = r * EX, b = r * EZ; const t = Math.min(0.98, Math.abs(x) / a); return v3(x, y, b * Math.sqrt(1 - t * t) + 0.004); };
        for (const x of [-0.034, 0.034]) g.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3([fp(x, 1.42), fp(x * 1.1, 1.36), fp(x * 1.2, 1.3)]), 24, 0.004, 6, false), cord));
      }
      if (tgt.outer) {
        const zip = new T.MeshStandardMaterial({ color: 0x2b2c30, metalness: 0.6, roughness: 0.35 });
        const pts = []; for (let y = Math.max(y0, 0.82) + 0.01; y <= 1.44; y += 0.02) pts.push(v3(0, y, tor.nominal(y) * EZ + 0.004));
        if (pts.length > 1) g.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 48, 0.006, 6, false), zip));
      }
      if (tgt.puffer) [0.9, 1.0, 1.1, 1.2, 1.3].filter((y) => y > y0).forEach((y) => g.add(ringT(tor.nominal(y) + 0.003, y, 0.007, darker(statusFor('chest', y)))));
    }

    function buildLegs(spec) {
      const thighR = Math.max(0.058, B.hr * 0.46);
      const thighCm = 2 * Math.PI * thighR * s * 100;
      const te = ease('thigh', { bodyCm: thighCm });
      const he = ease('hem', { bodyCm: 2 * Math.PI * 0.05 * s * 100 });
      info.rings.push({ name: 'thigh', y: 0.8, d: Math.max(0, te.ratio) * thighR, strain: te.strain, mode: te.mode, easeCm: te.easeCm, from: te.from, status: statusFor('thigh', 0.8) });
      const dT = Math.max(0, te.ratio) * thighR, dH = Math.max(0, he.ratio) * 0.05;
      const chart = p.chart[size] || {};
      let hemY = 0.13;
      if (spec.legEnd === 'short') hemY = 0.865 + (0.475 - 0.865) * 0.58;
      else if (typeof chart.inseam === 'number' && prof && prof.inseam > 0) {
        const bodyIn = Math.round((prof.inseam / 2.54) * 10) / 10;
        hemY = clamp(0.13 - ((chart.inseam - bodyIn) * 2.54) / 100 / s, 0.06, 0.32);
      }
      info.hemY = hemY;
      info.rings.push({ name: 'hem', y: hemY, d: dH, strain: he.strain, mode: he.mode, easeCm: he.easeCm, from: he.from,
        status: statusMap.inseam || statusFor('hem', hemY) });
      const lowerSt = statusMap.inseam || statusFor('thigh', 0.8);
      const upperSt = statusFor('thigh', 0.8);
      for (const k of ['l', 'r']) {
        const j = J[k], sd = j.sd;
        const Ky = j.K.y;
        const center = (y) => {
          if (y >= j.H.y) return [j.H.x, j.H.z];
          if (y >= Ky) { const t = (j.H.y - y) / (j.H.y - Ky); return [lerp(j.H.x, j.K.x, t), lerp(j.H.z, j.K.z, t)]; }
          const t = clamp((Ky - y) / (Ky - j.A.y), 0, 1); return [lerp(j.K.x, j.A.x, t), lerp(j.K.z, j.A.z, t)];
        };
        const legBody = (y) => (y >= Ky ? thighR : Math.max(0.05, Math.sqrt(Math.max(0, thighR * thighR - (Ky - y) * (Ky - y)))));
        const Gk = thighR + thick + dT;
        const hemTarget = spec.legEnd === 'cuff' ? 0.05 + thick + 0.004 : spec.legEnd === 'short' ? Gk + 0.004 : Math.max(0.05 + thick + dH + 0.008, Gk * 0.84);
        const nominal = (y) => {
          const mn = legBody(y) + thick;
          if (y >= Ky || spec.legEnd === 'short') {
            if (spec.legEnd === 'short') { const t = clamp((j.H.y - y) / (j.H.y - hemY), 0, 1); return Math.max(mn + dT, lerp(Gk, hemTarget, t)); }
            return mn + dT;
          }
          const t = clamp((Ky - y) / Math.max(0.01, Ky - hemY), 0, 1);
          return Math.max(mn + dH, lerp(Gk, hemTarget, smooth(t)));
        };
        const ys = heights(hemY, 0.92, 0.01, [0.8, Ky]);
        // Upper leg deepens front-to-back so it meets the seat with no ledge (the seat is an ellipse, EZ deep).
        const seatZ = (y) => (B.rAt(Math.max(y, 0.8)) + thick + dT * 0.5) * EZ;
        const ezAt = (y) => { if (spec.legEnd === 'short' || y < 0.58) return 1; const need = Math.max(1, (seatZ(Math.min(y, 0.83)) * 0.97) / nominal(y)); return lerp(1, need, smooth((y - 0.58) / (0.8 - 0.58))); };
        const strainAt = (y) => {
          const a = te.strain * clamp(1 - Math.abs(y - 0.8) / 0.12, 0, 1);
          return a > 0 ? { st: a, ry: 0.8 } : { st: 0, ry: null };
        };
        const rows = ys.map((y) => {
          const [bx, bz] = center(y); const st = strainAt(y);
          // Near the crotch the two legs move in and widen so they meet at the midline (outer edge unchanged).
          const w = spec.legEnd === 'short' ? 0 : smooth((y - 0.7) / (0.79 - 0.7));
          const g0 = nominal(y), cIn = (Math.abs(bx) + g0 - 0.004) / 2;
          const cx = lerp(bx, sd * cIn, w), cz = bz;
          const ex = lerp(1, (Math.abs(bx) + g0 - cIn) / g0, w);
          return { y, cx, cz, bx, bz, ex, ez: ezAt(y), minR: legBody(y) + thick, bodyR: legBody(y), thick, r: nominal(y), region: y >= Ky ? 'thigh' : 'lower',
            status: y >= Ky ? upperSt : lowerSt, strain: st.st, ringY: st.ry };
        });
        // whiskers: faded streaks on the front of the upper thigh, rising toward the crotch (denim only)
        const denim = fab.key === 'denim' || fab.key === 'stretch_denim';
        const whisk = denim && spec.legEnd === 'straight' ? (row, th) => {
          if (row.y < 0.62 || row.y > 0.765 || Math.cos(th) < 0.1) return 1;
          const inner = -sd * Math.sin(th);
          if (inner < -0.35) return 1;
          let w = 0;
          for (let q = 0; q < 4; q++) { const ly = 0.665 + 0.024 * q + 0.03 * inner; w += Math.exp(-Math.pow((row.y - ly) / 0.0035, 2)); }
          return 1 + 0.45 * Math.min(1, w) * Math.cos(th) * smooth((0.765 - row.y) / 0.02);
        } : null;
        const m = ringMesh(T, rows, N_LEG, 1, 1, mat, surfaceShader(rows, whisk));
        m.name = 'vy-leg-' + k;
        m.userData.vy = { kind: 'leg', ex: 1, ez: 1, rows, y0: hemY, y1: 0.92, thick,
          at: (y) => { const [cx, cz] = center(y); return { r: nominal(y), bodyR: legBody(y), min: legBody(y) + thick, thick, cx, cz }; } };
        info.surfaces.push(m.userData.vy);
        g.add(m);
        if (spec.legEnd === 'cuff') {
          const [cx, cz] = center(hemY);
          const c = cuff(v3(cx, hemY + 0.05, cz), v3(cx, hemY, cz), hemTarget, plainMat(lowerSt), 0.012);
          g.add(c);
        }
      }
    }
    return g;
  }

  let stats = { path: null, ms: 0, rebuilt: null };
  function syncEngine(ctx, tgt) {
    const V = ctx.V;
    const K = engineKeys(ctx, tgt);
    if (K.full === V.key) return false;
    const t0 = now();
    let E = V._vy;
    const full = V.key === '' || !E || E.bodyKey !== K.bodyKey || !E.bodyG || E.bodyG.parent !== V.root;
    if (full) {
      clearAll(V);
      E = V._vy = { bodyKey: K.bodyKey };
      E.bodyG = buildBodyGroup(ctx, E);
      V.root.add(E.bodyG);
    }
    if (full || E.compKey !== K.compKey || !E.compG) {
      dispose(E.compG);
      E.compG = buildCompanions(ctx, E, tgt);
      E.compKey = K.compKey;
      V.root.add(E.compG);
    }
    dispose(E.garmentG);
    E.garmentG = buildGarment(ctx, E, tgt);
    V.root.add(E.garmentG);
    V.key = K.full;
    stats = { path: 'engine', ms: now() - t0, rebuilt: full ? 'all' : 'garment', kind: tgt.kind };
    return true;
  }

  // Returns true when it rebuilt.
  function sync(ctx) {
    const tgt = physicsTarget(ctx);
    if (tgt) return syncEngine(ctx, tgt);
    const k = key(ctx);
    if (k === ctx.V.key) return false;
    const t0 = now();
    ctx.V.key = k;
    ctx.V._vy = null;
    legacy(ctx).buildAvatar(ctx.profile, ctx.outfit);
    stats = { path: 'legacy', ms: now() - t0, rebuilt: 'all' };
    return true;
  }

  /* ---------- Fit screen controls: fit map toggle + legend, and the Look sheet (hair) ---------- */
  const LEGEND = [['good', 'Fits'], ['snug', 'Snug / length'], ['tight', 'Tight'], ['roomy', 'Roomy']];
  function injectFitControls(api) {
    const doc = G.document;
    if (!doc || !api) return;
    const stage = doc.querySelector((Vy.ANCHORS && Vy.ANCHORS.stageFit) || '#stageFit');
    if (!stage) return;
    // Controls live in a toolbar below the stage (shared with the camera buttons), never over the avatar.
    const bar = Vy.fitTools ? Vy.fitTools(doc, stage) : (() => {
      let t = doc.getElementById('vyFitTools');
      if (!t) { t = doc.createElement('div'); t.id = 'vyFitTools'; t.className = 'vy-tools'; t.innerHTML = '<div class="vy-tools-row"></div>'; stage.insertAdjacentElement('afterend', t); }
      return t;
    })();
    let box = bar.querySelector('.vy-fitctl');
    if (!box) {
      box = doc.createElement('div');
      box.className = 'vy-fitctl';
      box.innerHTML =
        '<button type="button" class="vy-fitbtn" data-action="vy-look" aria-label="Look: change hair style and colour">Look</button>' +
        '<button type="button" class="vy-fitbtn" data-action="fit-map" aria-pressed="false" aria-label="Fit map: colour the garment by fit">Fit map</button>';
      bar.querySelector('.vy-tools-row').appendChild(box);
    }
    let legend = bar.querySelector('.vy-legend');
    if (!legend) {
      const C = (Vy.fabric && Vy.fabric.STATUS_COLOR) || {};
      legend = doc.createElement('div');
      legend.className = 'vy-legend';
      legend.hidden = true;
      legend.setAttribute('role', 'list');
      legend.setAttribute('aria-label', 'Fit map legend');
      legend.innerHTML = LEGEND.map(([k, l]) => '<span class="vy-legend-i" role="listitem"><i style="background:' + (C[k] || '#999') + '"></i>' + l + '</span>').join('');
      bar.appendChild(legend);
    }
    const on = !!(api.state && api.state.fitMap);
    const btn = box.querySelector('[data-action="fit-map"]');
    btn.setAttribute('aria-pressed', String(on));
    legend.hidden = !on;
  }
  function lookSheet(api) {
    return () => {
      const h = hairOf({ hair: api.state.hair });
      const esc = api.esc || ((x) => String(x));
      return '<div class="vy-look"><h2 class="h2">Look</h2>' +
        '<p class="eyebrow">Hair</p><div class="chips vy-hairchips" role="group" aria-label="Hair style">' +
        HAIR_STYLES.map((st) => '<button class="chip" data-action="vy-hair" data-style="' + st + '" aria-pressed="' + (h.style === st) + '">' + esc(st.charAt(0).toUpperCase() + st.slice(1)) + '</button>').join('') +
        '</div><p class="eyebrow">Colour</p><div class="vy-swatches" role="group" aria-label="Hair colour">' +
        HAIR_COLORS.map(([c, n]) => '<button class="vy-swatch" data-action="vy-hair-color" data-color="' + c + '" aria-label="' + esc(n) + '" aria-pressed="' + (h.color.toLowerCase() === c.toLowerCase()) + '" style="background:' + c + '"></button>').join('') +
        '</div><button class="btn primary block" data-action="close-sheet">Done</button></div>';
    };
  }
  if (Vy.onBoot) Vy.onBoot((api) => {
    Object.assign(api.A, {
      'fit-map': () => { api.state.fitMap = !api.state.fitMap; api.queue3D(); api.renderAll(); },
      'vy-look': () => { if (api.openSheet) api.openSheet(lookSheet(api)); },
      'vy-hair': (el) => { const h = hairOf({ hair: api.state.hair }); h.style = el.dataset.style; api.state.hair = hairOf({ hair: h }); if (G.Vybe.qol) G.Vybe.qol.persist(api.state); api.queue3D(); if (api.refreshSheet) api.refreshSheet(); },
      'vy-hair-color': (el) => { const h = hairOf({ hair: api.state.hair }); h.color = el.dataset.color; api.state.hair = hairOf({ hair: h }); if (G.Vybe.qol) G.Vybe.qol.persist(api.state); api.queue3D(); if (api.refreshSheet) api.refreshSheet(); },
    });
  });
  if (Vy.onRender) Vy.onRender(injectFitControls);

  Vy.avatar = {
    legacy, key, sync, physicsTarget, specFor, engineKeys, hairOf, HAIR_STYLES, HAIR_COLORS,
    get stats() { return stats; },
  };
})(typeof window !== 'undefined' ? window : globalThis);
