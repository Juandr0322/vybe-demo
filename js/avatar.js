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

  /* ================= Engine path (workstreams A + E): fit physics and realism for the charted Fit product =================
     Only runs when ctx.fit is set and the outfit slot holds ctx.fit.product.id. Everything else uses legacy().
     V.root holds three groups: body (cached by profile+skin+hair+quality), companions (the other outfit items, built by
     the legacy code, merged per material), and the physics garment (rebuilt on a size switch). V.key==='' drops everything.
     Draw calls stay low: every group is merged into one mesh per material. UVs are in real cm (u around, v up), so a
     texture with repeat = 1/cmPerTile has the same weave size on every size. Cached textures/materials (userData.vyCached)
     are never disposed here. */
  const WAIST_Y = { pants: 1.0, skirt: 1.0, upper: 1.06, dress: 1.06 };
  const DIM_Y = { chest: 1.255, waist: 1.06, hip: 0.925 };
  const EMPTY = { top: null, outerwear: null, bottom: null, shoes: null, accessory: null };
  const HAIR_STYLES = ['short', 'medium', 'long', 'bun'];
  const HAIR_COLORS = [['#2B2118', 'Dark brown'], ['#0F0D0C', 'Black'], ['#6B4A2E', 'Brown'], ['#B88A4A', 'Blonde'], ['#8C3B22', 'Auburn']];
  const DEFAULT_HAIR = { style: 'short', color: '#2B2118' };
  const ROUGH = { cotton: 0.9, denim: 0.86, stretch_denim: 0.86, knit: 0.97, fleece: 0.98, leather: 0.42, nylon: 0.4, wool: 0.92,
    polyester: 0.6, linen: 0.9, jersey: 0.9, satin: 0.35, silk: 0.35, puffer: 0.45 };
  // Mesh resolution per quality. 'low' also drops ambient occlusion and asks for small textures.
  const RES = {
    high: { torso: 96, leg: 48, body: 96, limb: 24, head: 48, rib: 4, ao: true },
    low: { torso: 48, leg: 28, body: 48, limb: 14, head: 28, rib: 3, ao: false },
  };
  const ONE3 = [1, 1, 1];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const now = () => (G.performance && G.performance.now ? G.performance.now() : Date.now());
  // ?engine=off and ?engine=classic both force the legacy avatar.
  const engineOff = () => {
    try { return /(?:^|[?&])engine=(?:off|classic)(?:&|$)/.test((G.location && G.location.search) || ''); } catch (e) { return false; }
  };
  const quality = (ctx) => {
    const q = (ctx && ctx.quality) || (Vy.quality && Vy.quality.level);
    return q === 'low' ? 'low' : 'high';
  };
  const apiState = () => (Vy.api && Vy.api.state) || {};
  const unitsOf = (ctx) => ((ctx.units || apiState().units) === 'metric' ? 'metric' : 'us');
  const tapeOf = (ctx) => !!(ctx.tapeLines != null ? ctx.tapeLines : apiState().tapeLines);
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

  /* ---------- garment lengths from the size chart (pure; tested) ----------
     p.lengths[size] = {rise, sleeve, body, inseam} in cm wins; otherwise these defaults (middle size, cm, graded per
     size step). Defaults are calibrated so a middle size on a 178 cm body matches the original avatar proportions. */
  const NECK_Y = 1.448, NECK_Y_OUTER = 1.452, HEM_FREE_Y = 0.115, SHOE_TOP_Y = 0.1, CROTCH_Y = 0.785;
  const ARM_LEN = Math.hypot(0.066, 0.282) + Math.hypot(0.042, 0.26, 0.03); // shoulder -> elbow -> wrist, group units
  const LEN_DEFAULT = {
    tee: { body: 60, sleeve: 12, grade: 2 }, polo: { body: 61, sleeve: 13, grade: 2 }, tank: { body: 60, sleeve: 0, grade: 2 },
    shirt: { body: 62, sleeve: 54, grade: 2 }, long_sleeve: { body: 60, sleeve: 54, grade: 2 },
    sweater: { body: 62, sleeve: 54, grade: 2 }, sweatshirt: { body: 62, sleeve: 54, grade: 2 }, hoodie: { body: 62, sleeve: 54, grade: 2 },
    dress: { body: 103, sleeve: 12, grade: 1.5 },
    jacket: { body: 64, sleeve: 54, grade: 2 }, rain_jacket: { body: 66, sleeve: 55, grade: 2 }, coat: { body: 89, sleeve: 55, grade: 2.5 },
    blazer: { body: 65, sleeve: 54, grade: 2 }, puffer: { body: 65, sleeve: 54, grade: 2 },
  };
  // Fit-type defaults: sleeve length offset (cm) and dropped shoulder (cm down the arm).
  const FIT_LEN = { slim: { sleeve: -1, drop: 0 }, regular: { sleeve: 0, drop: 0 }, relaxed: { sleeve: -1, drop: 4.5 } };
  function lengths(p, size, prof) {
    const h = prof && prof.height > 0 ? prof.height : 178, s = h / 178;
    const fit = Vy.fabric ? Vy.fabric.fabricFor(p).fit : (p.fit || 'regular');
    const L = (p && p.lengths && p.lengths[size]) || {};
    const sizes = (p && p.sizes) || [];
    const idx = sizes.indexOf(size), step = idx < 0 ? 0 : idx - (sizes.length - 1) / 2;
    const r1 = (x) => (x == null ? null : Math.round(x * 10) / 10);
    if (p.cat === 'bottom') {
      const chart = (p.chart && p.chart[size]) || {};
      const inseamCm = typeof chart.inseam === 'number' ? chart.inseam * 2.54 : (L.inseam > 0 ? L.inseam : null);
      // the shopper's inseam rounded to 0.1 in, exactly as the fit rows compare it
      const bodyCm = prof && prof.inseam > 0 ? (Math.round((prof.inseam / 2.54) * 10) / 10) * 2.54 : null;
      const diffCm = inseamCm != null && bodyCm != null ? inseamCm - bodyCm : 0;
      const free = HEM_FREE_Y - diffCm / 100 / s; // where the hem would hang if nothing stopped it
      const hemFreeCm = free * s * 100, shoeCm = SHOE_TOP_Y * s * 100;
      const stackCm = Math.max(0, shoeCm + 1 - hemFreeCm); // cloth that lands on the shoe and stacks
      const breakType = stackCm <= 0 ? 'none' : stackCm <= 2.5 ? 'slight' : 'pooling';
      const hemY = clamp(free, SHOE_TOP_Y - 0.012, 0.32);
      const riseCm = L.rise > 0 ? L.rise : null;
      const waistY = riseCm ? clamp(CROTCH_Y + riseCm / 100 / s, 0.95, 1.08) : WAIST_Y.pants;
      return { kind: 'bottom', fit, inseamCm: r1(inseamCm), bodyInseamCm: r1(bodyCm), diffCm: r1(diffCm), hemY, hemCm: r1(hemY * s * 100),
        breakType, stackCm: r1(stackCm), riseCm, waistY,
        source: { inseam: typeof chart.inseam === 'number' ? 'chart' : L.inseam > 0 ? 'lengths' : 'none', rise: riseCm ? 'lengths' : 'default' } };
    }
    const outer = p.cat === 'outerwear';
    const D = LEN_DEFAULT[p.sub] || (outer ? LEN_DEFAULT.jacket : LEN_DEFAULT.tee);
    const FL = FIT_LEN[fit] || FIT_LEN.regular;
    const neck = outer ? NECK_Y_OUTER : NECK_Y;
    const bodyLen = L.body > 0 ? L.body : D.body + D.grade * step;
    const shortSleeve = D.sleeve < 30 && !(L.sleeve > 30);
    const sleeveCm = L.sleeve > 0 ? L.sleeve : shortSleeve ? D.sleeve + 0.5 * step : D.sleeve + step + FL.sleeve;
    const dropCm = FL.drop;
    const armCm = ARM_LEN * s * 100;
    const sleeveEndCm = dropCm + sleeveCm; // cuff position along the arm from the shoulder point
    const pastWristCm = shortSleeve ? null : sleeveEndCm - armCm;
    const cuff = shortSleeve ? 'short' : pastWristCm > 2 ? 'bunched' : pastWristCm < -3 ? 'above wrist' : 'at wrist';
    const hemY = clamp(neck - bodyLen / 100 / s, 0.3, 1.2);
    return { kind: p.sub === 'dress' ? 'dress' : 'upper', fit, bodyCm: r1(bodyLen), hemY, hemCm: r1(hemY * s * 100), sleeveCm: r1(sleeveCm),
      dropCm, armCm: r1(armCm), sleeveEndCm: r1(sleeveEndCm), pastWristCm: r1(pastWristCm), cuff, shortSleeve,
      source: { body: L.body > 0 ? 'lengths' : 'default', sleeve: L.sleeve > 0 ? 'lengths' : 'default' } };
  }

  function engineKeys(ctx, tgt) {
    const o = ctx.outfit;
    const items = ctx.CATS.map((c) => { const i = ctx.getItem(o[c]); return i ? [c, i.id, i.sub, i.color, i.material, i.pattern, !!i.img] : null; });
    const q = quality(ctx);
    const L = tgt.kind === 'pants' || tgt.kind === 'skirt' ? lengths(ctx.fit.product, ctx.fit.size, ctx.profile) : null;
    const bodyKey = JSON.stringify([ctx.profile, ctx.skin, hairOf(ctx), q]);
    const compKey = JSON.stringify([items.filter((x) => x && x[0] !== tgt.slot), ctx.brandSize, ctx.profile, tgt.slot, tgt.kind, L && L.waistY, q]);
    const garmentKey = JSON.stringify([items, ctx.brandSize, [ctx.fit.product.id, ctx.fit.size], !!ctx.fitMap, ctx.profile, q,
      tapeOf(ctx) ? unitsOf(ctx) : 0, ctx.fit.product.lengths ? ctx.fit.product.lengths[ctx.fit.size] : null]);
    return { bodyKey, compKey, garmentKey, full: 'E|' + bodyKey + '|' + garmentKey };
  }

  /* ---------- disposal that never touches cached textures/materials ---------- */
  const cached = (x) => !!(x && x.userData && x.userData.vyCached);
  function disposeMaterial(m) {
    if (!m || cached(m)) return;
    if (m.map && m.map.userData && m.map.userData.vyOwn) m.map.dispose(); // our label textures only
    m.dispose();
  }
  function disposeNode(o) {
    if (o.geometry) o.geometry.dispose();
    if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(disposeMaterial);
  }
  function dispose(obj) {
    if (!obj) return;
    obj.traverse(disposeNode);
    if (obj.parent) obj.parent.remove(obj);
  }
  function clearAll(V) {
    V.root.traverse(disposeNode);
    V.root.clear();
  }
  // Tell the texture/material caches which entries are still in use.
  function retainCaches(V) {
    const mk = new Set();
    V.root.traverse((o) => {
      (Array.isArray(o.material) ? o.material : o.material ? [o.material] : []).forEach((m) => {
        if (m.userData && m.userData.vyKey) mk.add(m.userData.vyKey);
      });
    });
    // materials.retain also retains exactly the textures those materials use. Without Vybe.materials there is
    // nothing cached to release (shared maps have no per-set key, so never call textures.retain directly).
    try { if (Vy.materials && Vy.materials.retain) Vy.materials.retain(Array.from(mk)); } catch (e) { console.warn('[vybe] retain', e); }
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

  /* ---------- geometry helpers ---------- */
  // Merges geometries (already in group space) into one indexed geometry with position, normal, uv and color.
  // col: [r,g,b] multiplier, or fn(x,y,z) -> [r,g,b]. An existing color attribute is multiplied in.
  function mergeGeos(T, list) {
    let nv = 0, ni = 0;
    for (const it of list) {
      const g = it.geo;
      if (!g.attributes.normal) g.computeVertexNormals();
      nv += g.attributes.position.count;
      ni += g.index ? g.index.count : g.attributes.position.count;
    }
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), col = new Float32Array(nv * 3);
    const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
    let vo = 0, io = 0;
    for (const it of list) {
      const g = it.geo, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, C = g.attributes.color;
      const fn = typeof it.col === 'function' ? it.col : null, c0 = fn ? null : it.col || ONE3;
      for (let i = 0; i < P.count; i++) {
        const k = (vo + i) * 3, x = P.getX(i), y = P.getY(i), z = P.getZ(i);
        pos[k] = x; pos[k + 1] = y; pos[k + 2] = z;
        nor[k] = N.getX(i); nor[k + 1] = N.getY(i); nor[k + 2] = N.getZ(i);
        if (U) { uv[(vo + i) * 2] = U.getX(i); uv[(vo + i) * 2 + 1] = U.getY(i); }
        const c = fn ? fn(x, y, z) : c0;
        col[k] = c[0] * (C ? C.getX(i) : 1); col[k + 1] = c[1] * (C ? C.getY(i) : 1); col[k + 2] = c[2] * (C ? C.getZ(i) : 1);
      }
      if (g.index) { const I = g.index.array; for (let i = 0; i < I.length; i++) idx[io + i] = I[i] + vo; io += I.length; }
      else { for (let i = 0; i < P.count; i++) idx[io + i] = vo + i; io += P.count; }
      vo += P.count;
      g.dispose();
    }
    const out = new T.BufferGeometry();
    out.setAttribute('position', new T.BufferAttribute(pos, 3));
    out.setAttribute('normal', new T.BufferAttribute(nor, 3));
    out.setAttribute('uv', new T.BufferAttribute(uv, 2));
    out.setAttribute('color', new T.BufferAttribute(col, 3));
    out.setIndex(new T.BufferAttribute(idx, 1));
    return out;
  }
  // Merges the meshes of a group into one mesh per material (keeps clipping planes, maps, everything on the material).
  function mergeByMaterial(T, group) {
    const by = new Map(), keep = [];
    group.updateMatrixWorld(true);
    group.children.slice().forEach((m) => {
      if (!m.isMesh || Array.isArray(m.material) || m.children.length) { keep.push(m); return; }
      m.updateMatrix();
      const geo = m.geometry.index || m.geometry.attributes.position.count < 65535 ? m.geometry.clone() : m.geometry.clone();
      geo.applyMatrix4(m.matrix);
      m.geometry.dispose();
      if (!by.has(m.material)) by.set(m.material, []);
      by.get(m.material).push({ geo, col: ONE3 });
      group.remove(m);
    });
    by.forEach((list, mat) => { const mesh = new T.Mesh(mergeGeos(T, list), mat); mesh.name = 'vy-merged'; group.add(mesh); });
    return group;
  }
  const uvScale = (geo, su, sv) => {
    const uv = geo.attributes.uv; if (!uv) return geo;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
    return geo;
  };

  /* ---------- body + hair (engine path only; the legacy body stays byte-identical) ---------- */
  function skinMaterial(T, hex, Q, ao) {
    const M = Vy.materials;
    let m = null;
    if (M && M.skin) { try { m = M.skin(T, hex, Q); } catch (e) { console.warn('[vybe] materials.skin', e); } }
    if (m && ao && !m.vertexColors) { m = m.clone(); m.userData = {}; m.vertexColors = true; }
    if (!m) m = new T.MeshStandardMaterial({ color: new T.Color(hex), roughness: 0.6, metalness: 0, vertexColors: true });
    return m;
  }
  function hairMaterial(T, hex, Q) {
    const M = Vy.materials;
    if (M && M.hair) { try { const m = M.hair(T, hex, Q); if (m) return m; } catch (e) { console.warn('[vybe] materials.hair', e); } }
    return new T.MeshStandardMaterial({ color: new T.Color(hex), roughness: 0.72, metalness: 0, side: T.DoubleSide });
  }
  function hairGeos(T, hair, R) {
    const hc = new T.Vector3(0, 1.645, 0.005), out = [];
    const add = (geo, pos, sc, rotX) => {
      const m = new T.Matrix4().compose(hc.clone().add(pos), new T.Quaternion().setFromEuler(new T.Euler(rotX || 0, 0, 0)), new T.Vector3(sc[0], sc[1], sc[2]));
      geo.applyMatrix4(m); out.push({ geo, col: ONE3 });
    };
    const seg = R.head;
    add(new T.SphereGeometry(0.113, seg, Math.round(seg * 0.3), 0, Math.PI * 2, 0, Math.PI * 0.52), new T.Vector3(0, 0.006, -0.008), [0.93, 1.12, 1.0], -0.32);
    if (hair.style === 'medium' || hair.style === 'long') add(new T.SphereGeometry(0.116, seg, Math.round(seg * 0.33), Math.PI, Math.PI, 0, Math.PI * 0.8), new T.Vector3(0, 0, -0.006), [0.95, 1.12, 1.02]);
    if (hair.style === 'long') add(new T.CylinderGeometry(0.098, 0.118, 0.26, Math.round(seg * 0.6), 1, true, Math.PI * 0.55, Math.PI * 0.9), new T.Vector3(0, -0.15, -0.02), [0.98, 1, 0.82]);
    if (hair.style === 'bun') add(new T.SphereGeometry(0.046, 18, 12), new T.Vector3(0, 0.105, -0.075), [1, 0.9, 1]);
    return out;
  }
  // A tapered limb from a to b: profile [[t, r], ...] (t 0..1 along the bone), rounded ends.
  function limbGeo(T, a, b, prof, segs, open) {
    const len = a.distanceTo(b);
    const rAt = (t) => {
      for (let i = 1; i < prof.length; i++) if (t <= prof[i][0]) { const [t0, r0] = prof[i - 1], [t1, r1] = prof[i]; return lerp(r0, r1, smooth((t - t0) / ((t1 - t0) || 1))); }
      return prof[prof.length - 1][1];
    };
    const pts = [], r0 = prof[0][1], r1 = prof[prof.length - 1][1];
    if (open) { for (let i = 0; i <= 16; i++) { const t = i / 16; pts.push(new T.Vector2(rAt(t), t * len)); } }
    else {
      for (let i = 0; i <= 5; i++) { const a2 = (-Math.PI / 2) * (1 - i / 5); pts.push(new T.Vector2(Math.max(0.0005, r0 * Math.cos(a2)), r0 * Math.sin(a2))); }
      for (let i = 1; i < 14; i++) { const t = i / 14; pts.push(new T.Vector2(rAt(t), t * len)); }
      for (let i = 0; i <= 5; i++) { const a2 = (Math.PI / 2) * (i / 5); pts.push(new T.Vector2(Math.max(0.0005, r1 * Math.cos(a2)), len + r1 * Math.sin(a2))); }
    }
    const geo = new T.LatheGeometry(pts, segs);
    const q = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3().subVectors(b, a).normalize());
    geo.applyMatrix4(new T.Matrix4().compose(a, q, new T.Vector3(1, 1, 1)));
    return geo;
  }
  function ellipsoid(T, c, r, sc, segs, q) {
    const geo = new T.SphereGeometry(r, segs, Math.max(6, Math.round(segs * 0.7)));
    geo.applyMatrix4(new T.Matrix4().compose(c, q || new T.Quaternion(), new T.Vector3(sc[0], sc[1], sc[2])));
    return geo;
  }
  function buildBodyGroup(ctx, E) {
    const T = ctx.V.T, { EX, EZ } = ctx, Q = E.quality, R = RES[Q];
    const L = legacy(Object.assign({}, ctx, { V: { T, root: new T.Group(), key: '' } }));
    const B = (E.B = L.bodyModel(ctx.profile));
    const v3 = (x, y, z) => new T.Vector3(x, y, z);
    const geos = [];
    const push = (geo) => geos.push({ geo, col: ONE3 });
    // torso: the same lathe profile the garment physics uses, with more segments
    const tor = new T.LatheGeometry(B.prof, R.body); tor.scale(EX, 1, EZ); push(tor);
    push(limbGeo(T, v3(0, 1.43, 0), v3(0, 1.55, 0), [[0, 0.052], [0.5, 0.047], [1, 0.046]], R.limb));
    // head: smooth egg, soft jaw, a subtle nose and brow, small ears (a premium mannequin)
    push(ellipsoid(T, v3(0, 1.645, 0.005), 0.105, [0.9, 1.1, 0.98], R.head));
    push(ellipsoid(T, v3(0, 1.592, 0.028), 0.068, [0.86, 0.72, 0.92], Math.round(R.head * 0.6)));
    push(ellipsoid(T, v3(0, 1.634, 0.098), 0.013, [0.72, 1.45, 1.0], 14, new T.Quaternion().setFromEuler(new T.Euler(-0.25, 0, 0))));
    for (const sd of [-1, 1]) push(ellipsoid(T, v3(sd * 0.093, 1.64, -0.004), 0.022, [0.42, 1, 0.75], 12));
    const thighR = Math.max(0.058, B.hr * 0.46);
    for (const sd of [1, -1]) {
      const S = v3(sd * B.sx, 1.382, 0), Ev = v3(sd * (B.sx + 0.066), 1.1, 0), W = v3(sd * (B.sx + 0.108), 0.84, 0.03);
      const H = v3(sd * B.hx, 0.865, 0), K = v3(sd * (B.hx + 0.006), 0.475, 0.012), A = v3(sd * (B.hx + 0.01), 0.09, 0);
      push(ellipsoid(T, v3(S.x * 0.92, 1.392, 0), 0.058, [1, 1, 1], R.limb));
      // arms: deltoid into biceps, forearm muscle tapering to the wrist (never wider than the legacy arm the sleeves fit)
      push(limbGeo(T, S, Ev, [[0, 0.047], [0.3, 0.045], [0.6, 0.042], [1, 0.037]], R.limb));
      push(limbGeo(T, Ev, W, [[0, 0.037], [0.22, 0.039], [0.65, 0.032], [1, 0.026]], R.limb));
      // hand: palm and fingers as one soft mitten, plus a thumb
      const dir = new T.Vector3().subVectors(W, Ev).normalize();
      const qd = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), dir);
      push(ellipsoid(T, W.clone().addScaledVector(dir, 0.055), 0.042, [0.7, 1.32, 0.42], R.limb, qd));
      push(ellipsoid(T, W.clone().addScaledVector(dir, 0.035).add(v3(-sd * 0.012, 0, 0.022)), 0.012, [1, 2.3, 1], 10, qd));
      // legs: thigh tapering to the knee, calf bulge, slim ankle (all inside the legacy capsules the garments are fitted to)
      push(limbGeo(T, H, K, [[0, thighR], [0.3, thighR * 0.97], [0.75, thighR * 0.8], [1, Math.max(0.048, thighR * 0.66)]], R.limb));
      push(limbGeo(T, K, A, [[0, Math.max(0.046, thighR * 0.62)], [0.28, 0.05], [0.72, 0.036], [1, 0.031]], R.limb));
      const foot = limbGeo(T, v3(A.x, 0.042, -0.04), v3(A.x * 1.04, 0.036, 0.125), [[0, 0.036], [0.4, 0.04], [1, 0.03]], R.limb);
      foot.applyMatrix4(new T.Matrix4().makeTranslation(-A.x, -0.04, 0)).applyMatrix4(new T.Matrix4().makeScale(1, 0.75, 1)).applyMatrix4(new T.Matrix4().makeTranslation(A.x, 0.04, 0));
      push(foot);
    }
    // fake ambient occlusion in vertex colours: armpits, crotch, under the chin
    const ao = R.ao ? (x, y, z) => {
      let a = 1;
      const ax = Math.abs(x) - (B.sx - 0.03), ay = y - 1.3;
      a *= 1 - 0.32 * Math.exp(-(ax * ax + ay * ay * 0.5 + z * z * 0.6) / 0.0011);
      if (y < 0.88) a *= 1 - 0.28 * Math.exp(-(x * x) / 0.0025) * smooth((0.88 - y) / 0.09);
      if (y > 1.45 && y < 1.6 && z > 0) a *= 1 - 0.22 * Math.exp(-((y - 1.535) * (y - 1.535)) / 0.0005);
      return [a, a, a];
    } : null;
    geos.forEach((it) => { if (ao) it.col = ao; });
    const g = new T.Group(); g.scale.setScalar(B.s); g.name = 'vy-body';
    const skin = new T.Mesh(mergeGeos(T, geos), skinMaterial(T, ctx.skin, Q, !!ao)); skin.name = 'vy-skin'; g.add(skin);
    const hair = hairOf(ctx);
    const hm = new T.Mesh(mergeGeos(T, hairGeos(T, hair, R)), hairMaterial(T, hair.color, Q)); hm.name = 'vy-hair'; g.add(hm);
    return g;
  }

  /* ---------- companions: the other outfit items, unchanged legacy geometry, merged per material ---------- */
  function buildCompanions(ctx, E, tgt, waistY) {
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
      const smoothLegs = c === 'bottom' && it.sub !== 'shorts';
      let legMat = null;
      g.children.slice().forEach((m) => {
        const gt = m.geometry && m.geometry.type;
        if (m.material === skin) { if (m.geometry) m.geometry.dispose(); }
        else if (smoothLegs && (gt === 'CylinderGeometry' || gt === 'SphereGeometry')) { legMat = m.material; m.geometry.dispose(); g.remove(m); }
        else { g.remove(m); out.add(m); moved.push(m); }
      });
      if (smoothLegs && legMat) {
        const B = E.B, thighR = Math.max(0.058, B.hr * 0.46), narrow = it.sub === 'joggers' ? 0.054 : 0.063;
        for (const sd of [1, -1]) {
          const top = new T.Vector3(sd * B.hx, 0.92, 0), ank = new T.Vector3(sd * (B.hx + 0.01), 0.13, 0);
          const kt = (0.92 - 0.475) / (0.92 - 0.13);
          const geo = limbGeo(T, ank, top, [[0, narrow], [1 - kt, 0.0785], [1, thighR + 0.023]], quality(ctx) === 'low' ? 16 : 28, true);
          const lm = new T.Mesh(geo, legMat); out.add(lm); moved.push(lm);
        }
      }
      if (skin) skin.dispose();
      if (c === 'top' && it.sub !== 'dress') info.top = { it, inf: KNIT.includes(it.sub) ? 0.02 : 0.014, y0: KNIT.includes(it.sub) ? 0.825 : it.sub === 'shirt' ? 0.83 : 0.845 };
      if (c === 'bottom') info.bottom = { it };
      if (c === 'shoes' && it.sub === 'boots') {
        // The classic builder puts each boot's top ring at x = 0 (between the feet), where it pokes out under a
        // trouser hem. Move each ring onto its own boot shaft (left first, like the classic loop).
        const rings = moved.filter((m) => m.geometry && m.geometry.type === 'TorusGeometry' && Math.abs(m.position.x) < 1e-9);
        rings.forEach((m, k) => { m.position.x = (k ? 1 : -1) * (E.B.hx + 0.01); m.scale.set(1, 1, 1); });
        info.boots = { top: 0.157, r: 0.064 }; // shaft + ring, group units
      }
      // Tuck the top into physics trousers/skirts: clip it at the waistband (world space).
      if (c === 'top' && (tgt.kind === 'pants' || tgt.kind === 'skirt')) {
        const plane = new T.Plane(new T.Vector3(0, 1, 0), -((waistY || WAIST_Y.pants) - 0.004) * E.B.s);
        const mats = new Set();
        moved.forEach((m) => (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => mats.add(x)));
        mats.forEach((x) => { x.clippingPlanes = [plane]; x.needsUpdate = true; });
        if (ctx.V.renderer) ctx.V.renderer.localClippingEnabled = true;
        info.tucked = true;
      }
    }
    mergeByMaterial(T, out);
    E.comp = info;
    return out;
  }

  /* ---------- a ring-by-ring surface (rows ascending in y) with cm UVs ----------
     u = cm around the ring (from the back seam), v = cm of height. Strained rows divide u by uvK(row) (the weave
     opens up with the cloth). row.maxR records the outermost radius actually built (for details sitting on top). */
  function ringMesh(T, rows, N, ex, ez, mat, vfn, cm, uvK) {
    const P = rows.length, V = (N + 1) * P;
    const pos = new Float32Array(V * 3), col = new Float32Array(V * 3), uv = new Float32Array(V * 2), idx = [];
    const out = { r: 0, c: ONE3 };
    const uAcc = new Float64Array(P), px0 = new Float64Array(P), pz0 = new Float64Array(P);
    rows.forEach((row) => { row.maxR = 0; });
    for (let i = 0; i <= N; i++) {
      const th = Math.PI + (2 * Math.PI * i) / N, sn = Math.sin(th), cs = Math.cos(th);
      for (let j = 0; j < P; j++) {
        const row = rows[j];
        vfn(row, th, out);
        const r = Math.max(row.minR, Number.isFinite(out.r) ? out.r : row.minR);
        if (r > row.maxR) row.maxR = r;
        const k = (i * P + j) * 3;
        let px = row.cx + r * sn * (row.ex || ex), pz = row.cz + r * cs * (row.ez || ez);
        if (row.bx != null) { // never inside the body limb (centre bx,bz), even where the surface centre is shifted
          const dx = px - row.bx, dz = pz - row.bz, d = Math.hypot(dx, dz);
          if (d < row.minR) { const f = row.minR / (d || 1); px = row.bx + (d ? dx * f : row.minR); pz = row.bz + dz * f; }
        }
        pos[k] = px; pos[k + 1] = row.y; pos[k + 2] = pz;
        col[k] = out.c[0]; col[k + 1] = out.c[1]; col[k + 2] = out.c[2];
        if (i > 0) uAcc[j] += Math.hypot(px - px0[j], pz - pz0[j]) * cm / (uvK ? uvK(row) : 1);
        px0[j] = px; pz0[j] = pz;
        uv[(i * P + j) * 2] = uAcc[j]; uv[(i * P + j) * 2 + 1] = row.y * cm;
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
    geo.setAttribute('uv', new T.BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    const nr = geo.attributes.normal;
    for (let j = 0; j < P; j++) { // close the seam
      const a = j, b = N * P + j;
      const x = nr.getX(a) + nr.getX(b), y = nr.getY(a) + nr.getY(b), z = nr.getZ(a) + nr.getZ(b);
      const l = Math.hypot(x, y, z) || 1;
      nr.setXYZ(a, x / l, y / l, z / l); nr.setXYZ(b, x / l, y / l, z / l);
    }
    return new T.Mesh(geo, mat);
  }
  // Ascending sample heights from y0 to y1, step dy, with the given exact heights inserted.
  function heights(y0, y1, dy, extra) {
    const s = new Set();
    const n = Math.max(2, Math.ceil((y1 - y0) / dy));
    for (let i = 0; i <= n; i++) s.add(+(y0 + ((y1 - y0) * i) / n).toFixed(5));
    (extra || []).forEach((y) => { if (y > y0 && y < y1) s.add(+y.toFixed(5)); });
    return Array.from(s).sort((a, b) => a - b);
  }
  // Interpolated row fields at height y (rows ascending).
  function rowAt(rows, y) {
    if (y <= rows[0].y) return rows[0];
    for (let i = 1; i < rows.length; i++) if (rows[i].y >= y) {
      const a = rows[i - 1], b = rows[i], t = (y - a.y) / ((b.y - a.y) || 1);
      return { y, cx: lerp(a.cx, b.cx, t), cz: lerp(a.cz, b.cz, t), ex: lerp(a.ex || 1, b.ex || 1, t), ez: lerp(a.ez || 1, b.ez || 1, t),
        r: lerp(a.r, b.r, t), maxR: lerp(a.maxR || a.r, b.maxR || b.r, t) };
    }
    return rows[rows.length - 1];
  }
  // Text label as a camera-facing sprite (canvas texture, generated in the browser; no image files).
  // Two short lines ("● waist 30.3" / "29.5–30.5 in") so the label fits beside the arms on a phone.
  function labelSprite(T, text, ring) {
    const doc = G.document;
    if (!doc || !doc.createElement) return null;
    const c = doc.createElement('canvas'), x = c.getContext && c.getContext('2d');
    if (!x) return null;
    const lines = String(text).split(' · '), FS = 28, LH = 36, PAD = 14, H = PAD * 2 + LH * lines.length - (LH - FS);
    const font = '600 ' + FS + 'px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    x.font = font;
    const wOf = (t) => { const m = x.measureText ? x.measureText(t) : null; return (m && m.width) || t.length * 17; };
    const W = Math.ceil(Math.max.apply(null, lines.map((t, k) => wOf(t) + (k ? 0 : 26))) + PAD * 2 + 4);
    c.width = W; c.height = H;
    x.font = font; x.textBaseline = 'middle';
    x.fillStyle = 'rgba(255,255,255,0.95)'; x.strokeStyle = ring; x.lineWidth = 4;
    x.beginPath();
    if (x.roundRect) x.roundRect(2, 2, W - 4, H - 4, 18); else x.rect(2, 2, W - 4, H - 4);
    x.fill(); x.stroke();
    x.fillStyle = ring; x.beginPath(); x.arc(PAD + 9, PAD + FS / 2, 8, 0, Math.PI * 2); x.fill();
    lines.forEach((t, k) => { x.fillStyle = k ? '#3d3d3d' : '#121212'; x.fillText(t, PAD + 2 + (k ? 0 : 26), PAD + FS / 2 + k * LH + 1); });
    const tex = new T.CanvasTexture(c);
    tex.colorSpace = T.SRGBColorSpace; tex.userData.vyOwn = true;
    const sp = new T.Sprite(new T.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, transparent: true, sizeAttenuation: false, toneMapped: false }));
    sp.renderOrder = 20;
    sp.frustumCulled = false;
    sp.userData.aspect = W / H;
    sp.userData.textFrac = FS / H;
    return sp;
  }
  // Keeps a label a fixed size on screen (text 12-14 CSS px), beside the body on the
  // camera's left or right (outside the arms), and slides it back inside the stage when it would overflow.
  function placeLabel(T, sp, y, side, dist, up) {
    const q = new T.Quaternion(), sc = new T.Vector3(), r = new T.Vector3(), v = new T.Vector3();
    sp.onBeforeRender = function (renderer, scene, camera) {
      const el = renderer.domElement, Hc = el.clientHeight || el.height || 600, Wc = el.clientWidth || el.width || 800;
      const P = camera.projectionMatrix.elements, hpx = clamp(Hc * 0.036, 12, 14) / (this.userData.textFrac || 0.5);
      const sy = (2 * hpx) / (P[5] * Hc), sx = sy * this.userData.aspect;
      const par = this.parent;
      if (!par) return;
      par.getWorldQuaternion(q); par.getWorldScale(sc);
      r.setFromMatrixColumn(camera.matrixWorld, 0).applyQuaternion(q.invert()).setY(0);
      if (r.lengthSq() < 1e-8) r.set(1, 0, 0);
      r.normalize();
      this.position.set(r.x * dist * side, y, r.z * dist * side);
      this.scale.set(sx / sc.x, sy / sc.y, 1);
      this.updateMatrixWorld();
      v.setFromMatrixPosition(this.matrixWorld).project(camera);
      const w = sx * P[0], m = 16 / Wc * 2; // label width and a 8 px margin, in NDC
      const lo = 1 - (1 - m - v.x) / w, hi = (v.x + 1 - m) / w;
      const cx = lo > hi ? (lo + hi) / 2 : clamp(side > 0 ? 0 : 1, lo, hi);
      this.center.set(cx, up ? -0.05 : 1.05); // above or below its tape line, so stacked labels never overlap
    };
  }
  // Short label: "waist 30.3 · 29.5–30.5 in" (the shopper's number, then the size's range), the same
  // numbers as the fit rows; metric uses the same conversion as the fit rows.
  function tapeText(row, size, metric) {
    const f = metric && Vy.units && Vy.units.fmtCm ? Vy.units.fmtCm : (x) => String(x);
    const u = metric ? 'cm' : 'in', dim = String(row.dim || row.label || '').toLowerCase();
    return row.body == null ? `${dim} · ${f(row.min)}–${f(row.max)} ${u}` : `${dim} ${f(row.body)} · ${f(row.min)}–${f(row.max)} ${u}`;
  }

  /* ---------- the physics garment ---------- */
  function garmentMaterial(T, fab, color, Q) {
    const M = Vy.materials;
    if (M && M.garment) {
      try {
        let m = M.garment(T, { fabric: fab.key, color, quality: Q });
        if (m) { if (!m.vertexColors) { m = m.clone(); m.userData = {}; m.vertexColors = true; } return m; }
      } catch (e) { console.warn('[vybe] materials.garment', e); }
    }
    return new T.MeshStandardMaterial({ color: new T.Color(color), vertexColors: true, roughness: Math.max(0.25, (ROUGH[fab.key] ?? 0.85) - (fab.sheen || 0) * 0.3),
      metalness: 0, side: T.DoubleSide });
  }
  // Weave scale under strain (>= 1: the weave opens up, so u is divided by it). Vybe.materials.strainUVScale when present.
  function uvScaleFor(st) {
    if (!(st > 0)) return 1;
    const M = Vy.materials;
    let k = null;
    try { if (M && M.strainUVScale) k = M.strainUVScale(st); } catch (e) { k = null; }
    if (k && typeof k === 'object') k = k.u != null ? k.u : k.x;
    return typeof k === 'number' && Number.isFinite(k) && k > 0 ? k : 1 + 0.06 * clamp(st, 0, 1);
  }
  // Colour multiplier under strain. strainTint may return [r,g,b], {r,g,b}, a multiplier (>0.5) or a lightening amount.
  function tintFor(fabKey, st) {
    if (!(st > 0)) return ONE3;
    const M = Vy.materials;
    let t = null;
    try { if (M && M.strainTint) t = M.strainTint(fabKey, st); } catch (e) { t = null; }
    if (Array.isArray(t) && t.length >= 3) return t;
    if (t && typeof t === 'object' && t.r != null) return [t.r, t.g, t.b];
    if (typeof t === 'number' && Number.isFinite(t)) { const m = t > 0.5 ? t : 1 + t; return [m, m, m]; }
    const denim = fabKey === 'denim' || fabKey === 'stretch_denim';
    return denim ? [1 + 0.22 * st, 1 + 0.22 * st, 1 + 0.16 * st] : ONE3;
  }

  function buildGarment(ctx, E, tgt) {
    const T = ctx.V.T, F = Vy.fabric, B = E.B, s = B.s, cm = s * 100;
    const Q = E.quality, R = RES[Q];
    const { EX, EZ } = ctx;
    const p = ctx.fit.product, size = ctx.fit.size, prof = ctx.profile;
    const fab = F.fabricFor(p);
    const denim = fab.key === 'denim' || fab.key === 'stretch_denim';
    const LEN = lengths(p, size, prof);
    const thick = Math.max(0.0001, fab.thickMm) / 1000 / s;
    const statusMap = F.fitMapStatus(ctx.fit.rows || []);
    const fitMap = !!ctx.fitMap;
    const base = new T.Color(p.color || '#777777');
    const baseRGB = [base.r, base.g, base.b];
    // worn-in fade of the same cloth (whiskers), as a multiplier on the base colour
    const fadeMul = baseRGB.map((v) => Math.min(4, Math.min(1, v * 2.4 + 0.03) / Math.max(0.004, v)));
    const statusRGB = {};
    Object.keys(F.STATUS_COLOR).forEach((k) => { const c = new T.Color(F.STATUS_COLOR[k]); statusRGB[k] = [c.r, c.g, c.b]; });
    const waistY = tgt.kind === 'pants' || tgt.kind === 'skirt' ? LEN.waistY : WAIST_Y[tgt.kind];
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
    // Fit map: a plain white material so the vertex colours are exactly the status colours.
    const mat = fitMap ? new T.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.8, metalness: 0, side: T.DoubleSide })
      : garmentMaterial(T, fab, p.color || '#777777', Q);
    const g = new T.Group(); g.scale.setScalar(s); g.name = 'vy-garment';
    const info = { product: p.id, size, fab, thick, rings: [], surfaces: [], lengths: LEN, cmPerUnit: cm, quality: Q, tape: [] };
    g.userData.vy = info;
    const comp = E.comp || {};
    const parts = { cloth: [], stitch: [], metal: [], cord: [], tape: [] };
    const put = (bucket, geo, col) => { parts[bucket].push({ geo, col: col || ONE3 }); };
    const clothCol = (status, mul) => (fitMap ? statusRGB[status] || statusRGB.info : [mul == null ? 1 : mul, mul == null ? 1 : mul, mul == null ? 1 : mul]);
    const uvK = (row) => uvScaleFor(row.strain);
    const v3 = (x, y, z) => new T.Vector3(x, y, z);
    const UP = new T.Vector3(0, 1, 0);
    // primitives, placed in group space, with UVs in cm
    const along = (geo, a, b) => { const q = new T.Quaternion().setFromUnitVectors(UP, new T.Vector3().subVectors(b, a).normalize()); geo.applyMatrix4(new T.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, v3(1, 1, 1))); return geo; };
    const tubeG = (a, b, ra, rb, segs) => along(uvScale(new T.CylinderGeometry(rb, ra, a.distanceTo(b), segs || 22, 1, true), Math.PI * (ra + rb) * cm, a.distanceTo(b) * cm), a, b);
    const ballG = (c, r) => { const geo = uvScale(new T.SphereGeometry(r, 20, 14), 2 * Math.PI * r * cm, Math.PI * r * cm); geo.translate(c.x, c.y, c.z); return geo; };
    const ringG = (r, y, tubeR, segs) => {
      const geo = uvScale(new T.TorusGeometry(r, tubeR, 8, segs || 72), 2 * Math.PI * r * cm, 2 * Math.PI * tubeR * cm);
      geo.rotateX(Math.PI / 2); geo.scale(EX, 1, EZ); geo.translate(0, y, 0); return geo;
    };
    const curveG = (pts, r, closed, radial) => {
      const curve = new T.CatmullRomCurve3(pts, !!closed);
      const geo = new T.TubeGeometry(curve, Math.max(8, pts.length * 4), r, radial || (Q === 'low' ? 3 : 5), !!closed);
      return uvScale(geo, curve.getLength() * cm, 2 * Math.PI * r * cm);
    };
    // thread: gold topstitch on denim, tone-on-tone elsewhere
    const STITCH_R = 0.0011, RIB_H = 0.05;
    const stitch = (pts, closed) => { if (pts.length < 2 || fitMap) return; const geo = curveG(pts, STITCH_R, closed, Q === 'low' ? 3 : 4); if (denim) put('stitch', geo); else put('cloth', geo, [0.72, 0.72, 0.72]); };
    const ribbedTube = (a, b, r, ribs, amp, col) => {
      const geo = new T.CylinderGeometry(r, r, a.distanceTo(b), ribs * R.rib, 2, true);
      const P = geo.attributes.position;
      for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i), ph = Math.atan2(x, z); const k = 1 + (amp / r) * (0.5 + 0.5 * Math.cos(ribs * ph)); P.setX(i, x * k); P.setZ(i, z * k); }
      geo.computeVertexNormals();
      uvScale(geo, 2 * Math.PI * r * cm, a.distanceTo(b) * cm);
      put('cloth', along(geo, a, b), col);
    };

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
    const angDist = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

    // Builds one torso surface from y0 to y1. under(y): extra radius from layers underneath.
    function torso(rings, y0, y1, opts) {
      const o = opts || {};
      const ribK = (y) => smooth((y0 + RIB_H + 0.03 - y) / 0.03); // 1 inside the rib band, easing to 0 above it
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
      const STEP = 0.004, runMax = [];
      for (let y = y1, k = 0; y >= y0 - STEP; y -= STEP, k++) runMax.push(Math.max(k ? runMax[k - 1] : 0, raw(y)));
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
        if (o.rib) r = lerp(r, minAt(y) + 0.005, ribK(y));
        return Math.max(r, minAt(y));
      };
      const ys = heights(y0, y1, 0.008, rings.map((r) => r.y).concat(o.rib ? [y0 + RIB_H, y0 + RIB_H + 0.015] : []));
      const rows = ys.map((y) => {
        const reg = regionAt(y), st = strainAt(y);
        return { y, cx: 0, cz: 0, minR: minAt(y), bodyR: B.rAt(y), thick, r: nominal(y), region: reg.name, status: reg.status, strain: st.st, ringY: st.ry,
          foldK: o.rib ? 1 - ribK(y) : 1 };
      });
      // Skirts: soften the change of slope where the cloth leaves the hip (no hard crease).
      if (skirtTop > 0) {
        for (let pass = 0; pass < 6; pass++) {
          const r0 = rows.map((w) => w.r);
          for (let i = 1; i < rows.length - 1; i++) if (rows[i].y < skirtTop + 0.06 && rows[i].y > y0 + 0.02) rows[i].r = Math.max(rows[i].minR, (r0[i - 1] + 2 * r0[i] + r0[i + 1]) / 4);
        }
      }
      const m = ringMesh(T, rows, R.torso, EX, EZ, mat, surfaceShader(o), cm, uvK);
      m.name = 'vy-torso';
      m.userData.vy = { kind: 'torso', ex: EX, ez: EZ, rows, y0, y1, thick, at: (y) => ({ r: nominal(y), bodyR: B.rAt(y), min: minAt(y), thick }) };
      info.surfaces.push(m.userData.vy);
      g.add(m);
      // a point on the outside of the built surface (details sit here)
      const pt = (th, y, off) => { const rr = rowAt(rows, clamp(y, y0, y1)).maxR + (off || 0); return v3(rr * Math.sin(th) * EX, y, rr * Math.cos(th) * EZ); };
      return { nominal, minAt, rows, pt, y0, y1 };
    }

    // Per-vertex radius and colour: folds where cloth stands off, pull lines where it is strained, fake AO, seams.
    function surfaceShader(o) {
      const noFolds = !!o.noFolds, shade = R.ao && o.shade ? o.shade : null, light = o.light || null, bulge = o.bulge || null;
      return (row, th, out) => {
        let r = row.r;
        const gap = row.r - row.minR;
        let mul = 1, strainLocal = 0;
        if (gap > 0.0015 && !noFolds) {
          const fp = F.foldParams(gap * s * 100 * 2 * Math.PI, fab);
          const amp = Math.min(fp.amp / 100 / s, gap * 0.9, row.r * 0.12) * (row.foldK == null ? 1 : row.foldK);
          const w = Math.sin(fp.count * th + 0.7);
          r += amp * w;
          mul *= 1 - (R.ao ? 0.2 : 0.12) * Math.max(0, -w) * clamp(amp / 0.01, 0, 1); // inside of a fold is darker
        }
        if (row.strain > 0 && row.ringY != null) {
          const pp = F.pullParams(row.strain);
          const phase = ((row.y - row.ringY) * s * 100 / pp.spacingCm) * 2 * Math.PI;
          const band = Math.pow(Math.max(0, Math.cos(phase)), 6);
          const front = 0.35 + 0.65 * Math.max(0, Math.cos(th));
          r += (pp.amp / 100 / s) * band * front;
          mul *= 1 - pp.darken * band * front;
          strainLocal = row.strain * front;
        }
        if (bulge) r += bulge(row, th);
        if (shade) mul *= shade(row, th);
        out.r = r;
        if (fitMap) { out.c = statusRGB[row.status] || statusRGB.info; return; }
        const tint = strainLocal > 0 ? tintFor(fab.key, strainLocal) : ONE3;
        const l = light ? light(row, th) : 0;
        out.c = [mul * tint[0] * lerp(1, fadeMul[0], l), mul * tint[1] * lerp(1, fadeMul[1], l), mul * tint[2] * lerp(1, fadeMul[2], l)];
      };
    }
    const J = {};
    for (const sd of [1, -1]) {
      const k = sd > 0 ? 'r' : 'l';
      J[k] = { sd, S: v3(sd * B.sx, 1.382, 0), E: v3(sd * (B.sx + 0.066), 1.1, 0), W: v3(sd * (B.sx + 0.108), 0.84, 0.03),
        H: v3(sd * B.hx, 0.865, 0), K: v3(sd * (B.hx + 0.006), 0.475, 0.012), A: v3(sd * (B.hx + 0.01), 0.09, 0) };
    }
    const underBottom = (y) => (comp.bottom ? (y <= 1.0 ? 0.019 : y < 1.035 ? 0.019 * (1 - (y - 1.0) / 0.035) : 0) : 0);
    // AO for upper garments: armpits and under the collar
    const upperAO = (yTop) => (row, th) => {
      let a = 1;
      const side = Math.abs(Math.sin(th));
      a *= 1 - 0.3 * smooth((side - 0.72) / 0.28) * Math.exp(-Math.pow((row.y - 1.315) / 0.035, 2));
      a *= 1 - 0.22 * smooth((row.y - (yTop - 0.035)) / 0.035);
      return a;
    };

    // Sleeves from the size chart: dropped shoulder, cuff at / short of / past the wrist (bunched).
    function buildSleeves(o) {
      const st = statusFor('chest'), col = clothCol(st);
      const dropU = (LEN.dropCm || 0) / 100 / s, endU = (LEN.sleeveEndCm || 0) / 100 / s;
      const segs = Q === 'low' ? 14 : 24;
      for (const k of ['l', 'r']) {
        const j = J[k];
        const SE = new T.Vector3().subVectors(j.E, j.S), lSE = SE.length(), dSE = SE.clone().normalize();
        const EW = new T.Vector3().subVectors(j.W, j.E), lEW = EW.length(), dEW = EW.clone().normalize();
        const S1 = j.S.clone().addScaledVector(dSE, Math.min(dropU, lSE * 0.4));
        const capR = o.base0 + o.inf * 0.5 + dropU * 0.25;
        put('cloth', ballG(v3(lerp(j.S.x * 0.95, S1.x, 0.5), lerp(1.398, S1.y + 0.012, 0.5), 0), capR), col);
        if (LEN.shortSleeve) {
          const end = j.S.clone().addScaledVector(dSE, clamp(endU, 0.05, lSE * 0.9));
          put('cloth', tubeG(S1, end, o.base0 + o.inf * 0.2 + dropU * 0.2, o.base0 + 0.004 + o.inf * 0.2, segs), col);
          stitch(ringPts(S1, end, o.base0 + 0.004 + o.inf * 0.2 + 0.001, 0.012), true);
          continue;
        }
        const past = endU - (lSE + lEW);
        const rS = o.base0 + o.inf * 0.4 + dropU * 0.2, rE = o.base0 - 0.006 + o.inf * 0.3, rW = o.base0 - 0.014 + o.inf * 0.3 + (past > 0.02 ? 0.004 : 0);
        put('cloth', tubeG(S1, j.E, rS, rE, segs), col);
        put('cloth', ballG(j.E, rE), col);
        const end = j.E.clone().addScaledVector(dEW, lEW + clamp(past, -lEW * 0.5, 0.03));
        if (o.rib) {
          // knit sleeve: blouses over the cuff (more when it is long), gathers, then a snug ribbed cuff to the wrist
          const rC = 0.034 + thick + 0.003, cuffTop = end.clone().addScaledVector(dEW, -0.055), gTop = end.clone().addScaledVector(dEW, -0.075);
          put('cloth', tubeG(j.E, gTop, rE - 0.001, rW, segs), col);
          put('cloth', tubeG(gTop, cuffTop.clone().addScaledVector(dEW, 0.004), rW, rC + 0.001, segs), clothCol(st, 0.9));
          ribbedTube(cuffTop, end, rC, 24, 0.001, clothCol(st, 0.95));
        } else {
          put('cloth', tubeG(j.E, end, rE - 0.001, rW, segs), col);
          stitch(ringPts(end.clone().addScaledVector(dEW, -0.012), end, rW + 0.001, 0), true);
        }
      }
    }
    // a ring of points around an axis (for cuff/hem stitches); off = distance back from b along the axis
    function ringPts(a, b, r, off) {
      const d = new T.Vector3().subVectors(b, a).normalize();
      const c = b.clone().addScaledVector(d, -off);
      const u = new T.Vector3(1, 0, 0).cross(d).normalize(), w = d.clone().cross(u).normalize();
      const pts = [];
      for (let i = 0; i < 16; i++) { const t = (i / 16) * Math.PI * 2; pts.push(c.clone().addScaledVector(u, Math.cos(t) * r).addScaledVector(w, Math.sin(t) * r)); }
      return pts;
    }
    function torusAt(c, dir, r, t) {
      const geo = uvScale(new T.TorusGeometry(r, t, 6, 28), 2 * Math.PI * r * cm, 2 * Math.PI * t * cm);
      geo.applyMatrix4(new T.Matrix4().compose(c, new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 0, 1), dir), v3(1, 1, 1)));
      return geo;
    }

    let surf = null; // the main torso surface, for tape lines
    if (tgt.kind === 'pants' || tgt.kind === 'skirt') {
      const tuck = (y) => (comp.tucked ? 0.004 * clamp((y - 0.9) / 0.1, 0, 1) : 0);
      const rings = [torsoRing('waist', waistY), torsoRing('hip', DIM_Y.hip)];
      // AO under the waistband and in the crotch; side seams as a soft line
      const pantsShade = (row, th) => {
        let a = 1;
        a *= 1 - 0.18 * smooth((row.y - (waistY - 0.03)) / 0.03);
        if (row.y < 0.83) a *= 1 - 0.35 * smooth((0.83 - row.y) / 0.06);
        a *= 1 - 0.2 * Math.exp(-Math.pow(angDist(th, Math.PI / 2) / 0.05, 2)) - 0.2 * Math.exp(-Math.pow(angDist(th, -Math.PI / 2) / 0.05, 2));
        return a;
      };
      if (tgt.kind === 'skirt') {
        const hipE = rings[1];
        surf = torso(rings.concat([torsoRing('hem', 0.5)]), 0.5, waistY, { under: tuck, skirtTop: 0.97, flare: 0.2 + F.hemFlare(hipE.easeCm, fab) * 2, hangFrom: DIM_Y.hip, shade: pantsShade });
      } else {
        const CAP_Y = 0.765, CAP_TOP = 0.83;
        const capR = B.rAt(CAP_TOP) + tuck(CAP_TOP) + thick + rings[1].d;
        surf = torso(rings, CAP_Y, waistY, { under: tuck, noFolds: true, cap: { top: CAP_TOP, r: capR }, shade: pantsShade });
        buildLegs(tgt);
      }
      // waistband, sitting over the tucked top's edge
      const topR = comp.top ? B.rAt(waistY) + comp.top.inf - 0.004 : 0;
      const Rw = Math.max(surf.nominal(waistY), topR) + 0.002;
      const wst = statusFor('waist');
      put('cloth', ringG(Rw, waistY - 0.004, 0.009), clothCol(wst, 0.82));
      if (tgt.kind === 'pants' && tgt.legEnd !== 'cuff') pantsDetails(surf, Rw, wst);
    } else if (tgt.kind === 'dress') {
      const hemY = LEN.hemY;
      const rings = [torsoRing('chest', DIM_Y.chest), torsoRing('waist', DIM_Y.waist), torsoRing('hip', DIM_Y.hip), torsoRing('hem', hemY)];
      const hipE = rings[2];
      // wrap dress: the overlap edge runs from the left neckline to the right waist; shadow just under it
      const wrapTh = (y) => lerp(0.95, -0.38, clamp((y - 0.99) / (1.43 - 0.99), 0, 1));
      const ao = upperAO(1.448);
      const dressShade = (row, th) => {
        let a = ao(row, th);
        if (row.y > 0.985 && row.y < 1.435) { const d = wrapTh(row.y) - th; if (d > 0 && d < 0.12 && Math.cos(th) > 0) a *= 1 - 0.28 * (1 - d / 0.12); }
        if (row.y < 0.98 && row.y > 0.93) a *= 1 - 0.15 * smooth((row.y - 0.93) / 0.05); // under the tie
        return a;
      };
      surf = torso(rings, hemY, 1.448, { skirtTop: 0.97, flare: 0.25 + F.hemFlare(hipE.easeCm, fab) * 2, hangFrom: DIM_Y.hip, shade: dressShade });
      const chestSt = statusFor('chest'), cc = clothCol(chestSt);
      const inf = thick + rings[0].d + 0.006;
      put('cloth', ringG(0.066 + inf * 0.6, 1.447, 0.008), cc);
      buildSleeves({ base0: 0.064, inf, rib: false });
      put('cloth', ringG(surf.nominal(hemY) + 0.001, hemY, 0.006), clothCol(statusFor('hem', hemY)));
      const wst = statusFor('waist');
      put('cloth', ringG(rowAt(surf.rows, 0.98).maxR + 0.003, 0.98, 0.008), clothCol(wst, 0.9));
      // wrap edge (a soft raised fold) and the tie bow at the right hip
      const edge = [];
      for (let y = 0.99; y <= 1.43; y += 0.04) edge.push(surf.pt(wrapTh(y), y, 0.002));
      put('cloth', curveG(edge, 0.0032, false, 5), cc);
      const bt = 1.05, bc = surf.pt(bt, 0.98, 0.012), q = new T.Quaternion().setFromEuler(new T.Euler(0, bt, 0));
      for (const sd of [-1, 1]) {
        const loop = uvScale(new T.TorusGeometry(0.02, 0.0055, 6, 18), 0.13 * cm, 0.035 * cm);
        loop.applyMatrix4(new T.Matrix4().compose(bc.clone().add(v3(0, 0.004, 0)), q.clone().multiply(new T.Quaternion().setFromEuler(new T.Euler(0, 0, sd * 0.55))), v3(1.25, 0.75, 0.6)));
        loop.translate(Math.cos(bt) * sd * 0.018, 0, -Math.sin(bt) * sd * 0.018);
        put('cloth', loop, clothCol(wst, 0.92));
        const tail = uvScale(new T.BoxGeometry(0.014, 0.13, 0.003), 0.014 * cm, 0.13 * cm);
        tail.applyMatrix4(new T.Matrix4().compose(bc.clone().add(v3(0, -0.065, 0)), q.clone().multiply(new T.Quaternion().setFromEuler(new T.Euler(0, 0, sd * 0.12))), v3(1, 1, 1)));
        tail.translate(Math.cos(bt) * sd * 0.008, 0, -Math.sin(bt) * sd * 0.008);
        put('cloth', tail, clothCol(wst, 0.92));
      }
      put('cloth', ballG(bc, 0.009), clothCol(wst, 0.88));
    } else {
      // tops and outerwear; the hem comes from the size chart (or the fit-type default length)
      const y0 = Math.min(LEN.hemY, 1.0), y1 = tgt.neck;
      const rings = [torsoRing('chest', DIM_Y.chest), torsoRing('waist', DIM_Y.waist)];
      if (y0 < 0.95) rings.push(torsoRing('hip', DIM_Y.hip));
      rings.push(torsoRing('hem', y0 + 0.012));
      const topLayer = tgt.outer && comp.top ? comp.top : null;
      const under = (y) => Math.max(underBottom(y), topLayer && y >= topLayer.y0 - 0.015 ? topLayer.inf + 0.014 : 0) + (tgt.outer ? 0.006 : 0);
      surf = torso(rings, y0, y1, { under, rib: tgt.rib, skirtTop: y0 < 0.8 ? 0.82 : -1, flare: 0.08, shade: upperAO(y1) });
      const chestSt = statusFor('chest'), cc = clothCol(chestSt), hemSt = statusFor('hem', y0);
      const inf = thick + rings[0].d + (tgt.outer ? 0.026 : 0.008);
      if (tgt.outer) put('cloth', ringG(0.072 + inf * 0.7, 1.455, 0.016), cc);
      else put('cloth', ringG(0.066 + inf * 0.6, 1.447, 0.008), cc);
      if (tgt.rib) {
        // ribbed waistband: fine vertical ridges (1 cm apart) on a band over the hem
        const ribRows = heights(y0 - 0.001, y0 + RIB_H, 0.005).map((y) => ({ y, cx: 0, cz: 0, minR: surf.minAt(y), r: rowAt(surf.rows, Math.max(y, y0)).r + 0.0012 - (y < y0 + 0.003 ? 0.0015 : 0), strain: 0 }));
        const circCm = 2 * Math.PI * ribRows[0].r * ((EX + EZ) / 2) * cm, ribs = Math.max(24, Math.round(circCm / 1.0));
        const rm = ringMesh(T, ribRows, ribs * R.rib, EX, EZ, mat, (row, th, out) => {
          const w = 0.5 + 0.5 * Math.cos(ribs * th);
          out.r = row.r + 0.001 * w;
          out.c = fitMap ? statusRGB[hemSt] || statusRGB.info : [0.9 + 0.1 * w, 0.9 + 0.1 * w, 0.9 + 0.1 * w];
        }, cm, null);
        put('cloth', rm.geometry);
      } else {
        put('cloth', ringG(surf.nominal(y0) + 0.001, y0 + 0.003, 0.005), clothCol(hemSt));
        stitch(Array.from({ length: 24 }, (_, i) => surf.pt((i / 24) * Math.PI * 2, y0 + 0.012, 0.0008)), true);
      }
      buildSleeves({ base0: tgt.outer ? 0.072 : 0.064, inf, rib: tgt.rib && !tgt.puffer });
      if (tgt.hood) {
        foldedHood(chestSt);
        // drawcords with aglets
        if (!fitMap) {
          for (const x of [-0.034, 0.034]) {
            const th = (y) => Math.asin(clamp(x / (rowAt(surf.rows, y).maxR * EX), -1, 1));
            const pts = [surf.pt(th(1.42), 1.42, 0.004), surf.pt(th(1.36) * 1.1, 1.36, 0.004), surf.pt(th(1.3) * 1.2, 1.3, 0.004)];
            put('cord', curveG(pts, 0.004, false, 6));
            const tip = pts[2], dir = new T.Vector3().subVectors(pts[2], pts[1]).normalize();
            put('metal', tubeG(tip, tip.clone().addScaledVector(dir, 0.02), 0.0045, 0.0045, 10));
          }
        }
        // kangaroo pocket: a patch on the belly with slanted hand openings, topstitched
        const pyB = y0 + 0.035, pyT = Math.min(y0 + 0.15, 1.08);
        if (pyT > pyB + 0.05) kangaroo(pyB, pyT, chestSt);
      }
      if (tgt.outer) {
        const pts = []; for (let y = Math.max(y0, 0.82) + 0.01; y <= 1.44; y += 0.02) pts.push(surf.pt(0, y, 0.004));
        if (pts.length > 1 && !fitMap) put('metal', curveG(pts, 0.006, false, 6));
      }
      if (tgt.puffer) [0.9, 1.0, 1.1, 1.2, 1.3].filter((y) => y > y0).forEach((y) => put('cloth', ringG(surf.nominal(y) + 0.003, y, 0.007), clothCol(statusFor('chest', y), 0.8)));
    }

    function foldedHood(st) {
      const nu = Q === 'low' ? 20 : 32, nv = Q === 'low' ? 8 : 12, half = 1.3, yTop = 1.425;
      const yBot = (u) => 1.235 + 0.12 * u * u; // the hood's point sits low at the centre back
      const offAt = (u, t) => 0.003 + 0.017 * Math.pow(Math.max(0, 1 - u * u), 0.5) * (0.3 + 0.7 * smooth(t * 1.3));
      const pos = [], uv = [], col = [], idx = [], E2 = (EX + EZ) / 2;
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
        const u = (i / nu) * 2 - 1, t = j / nv, th = Math.PI + u * half, y = lerp(yBot(u), yTop, t);
        const rr = rowAt(surf.rows, y).maxR + offAt(u, t);
        pos.push(rr * Math.sin(th) * EX, y, rr * Math.cos(th) * EZ);
        uv.push(th * rr * E2 * cm, y * cm);
        const a = fitMap ? 1 : 1 - 0.25 * (1 - smooth(t / 0.25)) - 0.15 * smooth((Math.abs(u) - 0.8) / 0.2);
        col.push(a, a, a);
      }
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
      geo.setAttribute('color', new T.Float32BufferAttribute(col, 3));
      geo.setIndex(idx); geo.computeVertexNormals();
      put('cloth', geo, clothCol(st, 0.97));
      // the rolled opening edge: over the shoulders from the front neckline and around the back of the neck
      const rim = [];
      for (let k = 0; k <= 24; k++) {
        const th = lerp(0.42, 2 * Math.PI - 0.42, k / 24), u = (th - Math.PI) / half;
        const y = Math.abs(u) <= 1 ? yTop + 0.004 : lerp(yTop + 0.004, 1.438, smooth(Math.abs(u) - 1));
        rim.push(surf.pt(th, y, Math.abs(u) <= 1 ? offAt(u, 1) + 0.003 : 0.006));
      }
      put('cloth', curveG(rim, 0.0075, false, Q === 'low' ? 5 : 7), clothCol(st, 0.93));
    }

    function kangaroo(yB, yT, st) {
      const nu = 20, nv = 8, pos = [], uv = [], idx = [];
      const half = (y) => lerp(0.8, 0.5, (y - yB) / (yT - yB)); // trapezoid: wider at the bottom
      for (let j = 0; j <= nv; j++) {
        const y = lerp(yB, yT, j / nv), row = rowAt(surf.rows, y), rr = row.maxR + 0.0035, hw = half(y);
        for (let i = 0; i <= nu; i++) {
          const th = lerp(-hw, hw, i / nu);
          pos.push(rr * Math.sin(th) * EX, y, rr * Math.cos(th) * EZ);
          uv.push(th * rr * ((EX + EZ) / 2) * cm, y * cm);
        }
      }
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx); geo.computeVertexNormals();
      put('cloth', geo, clothCol(st, 0.97));
      // topstitch: bottom, top and the slanted openings
      const edge = (pts) => stitch(pts.map(([th, y]) => surf.pt(th, y, 0.0045)), false);
      edge(Array.from({ length: 13 }, (_, i) => [lerp(-0.78, 0.78, i / 12), yB + 0.004]));
      edge(Array.from({ length: 9 }, (_, i) => [lerp(-0.48, 0.48, i / 8), yT - 0.004]));
      for (const sd of [-1, 1]) edge([[sd * 0.78, yB + 0.004], [sd * 0.64, lerp(yB, yT, 0.5)], [sd * 0.5, yT - 0.004]]);
    }

    function pantsDetails(sf, Rw, wst) {
      const thAtX = (x, y) => Math.asin(clamp(x / (rowAt(sf.rows, y).maxR * EX), -1, 1));
      // belt loops on the waistband
      for (const th of [0.42, -0.42, 1.6, -1.6, Math.PI]) {
        const n = v3(Math.sin(th) / EX, 0, Math.cos(th) / EZ).normalize();
        const c = v3(Rw * Math.sin(th) * EX, waistY - 0.007, Rw * Math.cos(th) * EZ).addScaledVector(n, 0.0094);
        const box = uvScale(new T.BoxGeometry(0.01, 0.022, 0.003), 0.01 * cm, 0.022 * cm);
        box.applyMatrix4(new T.Matrix4().compose(c, new T.Quaternion().setFromAxisAngle(UP, Math.atan2(n.x, n.z)), v3(1, 1, 1)));
        put('cloth', box, clothCol(wst, 0.8));
      }
      if (fitMap) return;
      // button and fly J-stitch
      const front = v3(0, waistY - 0.004, Rw * EZ + 0.0085);
      put('metal', ballG(front, 0.0065));
      const fly = [[0.03, waistY - 0.02], [0.03, 0.9], [0.027, 0.868], [0.014, 0.852], [0.002, 0.848]];
      stitch(fly.map(([x, y]) => sf.pt(thAtX(x, y), y, 0.0012)), false);
      put('cloth', curveG(heights(0.856, waistY - 0.014, 0.02).map((y) => sf.pt(0, y, 0.0008)), 0.0016, false, 4), [0.6, 0.6, 0.6]);
      for (const sd of [-1, 1]) {
        // front pocket scoop with double stitch and rivets
        for (const off of [0, 0.006]) {
          stitch(Array.from({ length: 9 }, (_, i) => { const t = i / 8; return sf.pt(sd * (lerp(0.55, 1.3, t) + off), waistY - 0.016 - 0.074 * (1 - (1 - t) * (1 - t)) - off * 0.3, 0.0012); }), false);
        }
        const r1 = sf.pt(sd * 1.26, waistY - 0.022, 0.0018), r2 = sf.pt(sd * 1.32, waistY - 0.088, 0.0018);
        for (const rv of [r1, r2]) { const geo = ballG(rv, 0.0034); put('metal', geo); }
        // back pocket pentagon (double stitched) and its rivets
        const tc = Math.PI - sd * 0.62, yt = waistY - 0.075;
        const poly = [[-0.3, 0], [0.3, 0], [0.27, -0.078], [0, -0.1], [-0.27, -0.078]];
        for (const k of [1, 0.86]) stitch(poly.map(([dt, dy]) => sf.pt(tc + dt * k, yt + (dy + 0.05) * k - 0.05, 0.0014)), true);
        for (const dt of [-0.3, 0.3]) put('metal', ballG(sf.pt(tc + dt, yt, 0.0018), 0.003));
      }
      // back yoke: a V across the seat, double stitched
      for (const off of [0, 0.006]) stitch(Array.from({ length: 13 }, (_, i) => { const t = (i / 12) * 2 - 1; return sf.pt(Math.PI + 1.45 * t, waistY - 0.048 - 0.036 * (1 - Math.abs(t)) - off, 0.0012); }), false);
    }

    function buildLegs(spec) {
      const thighR = Math.max(0.058, B.hr * 0.46);
      const thighCm = 2 * Math.PI * thighR * s * 100;
      const te = ease('thigh', { bodyCm: thighCm });
      const he = ease('hem', { bodyCm: 2 * Math.PI * 0.05 * s * 100 });
      info.rings.push({ name: 'thigh', y: 0.8, d: Math.max(0, te.ratio) * thighR, strain: te.strain, mode: te.mode, easeCm: te.easeCm, from: te.from, status: statusFor('thigh', 0.8) });
      const dT = Math.max(0, te.ratio) * thighR, dH = Math.max(0, he.ratio) * 0.05;
      const hemY = spec.legEnd === 'short' ? 0.865 + (0.475 - 0.865) * 0.58 : LEN.hemY;
      const stackCm = spec.legEnd === 'straight' ? LEN.stackCm || 0 : 0;
      info.hemY = hemY; info.breakType = spec.legEnd === 'straight' ? LEN.breakType : null;
      info.rings.push({ name: 'hem', y: hemY, d: dH, strain: he.strain, mode: he.mode, easeCm: he.easeCm, from: he.from,
        status: statusMap.inseam || statusFor('hem', hemY) });
      const lowerSt = statusMap.inseam || statusFor('thigh', 0.8);
      const upperSt = statusFor('thigh', 0.8);
      // stacked folds where extra length lands on the shoe: 1 soft ring (slight break) or 3 (pooling)
      const nStack = stackCm <= 0 ? 0 : stackCm <= 2.5 ? 1 : 3;
      const stackH = 0.022 + stackCm * 0.004, stackAmp = Math.min(0.011, 0.0025 + stackCm * 0.0013);
      const stackW = (y) => { if (!nStack || y > hemY + stackH) return 0; const t = (y - hemY) / stackH; return Math.max(0, Math.sin(Math.PI * nStack * t)); };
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
        // A boot shaft must stay inside the trouser: never narrower than the boot (plus cloth and a little air) below its top.
        const bootR = comp.boots && spec.legEnd !== 'short' ? comp.boots.r + thick + 0.012 : 0;
        const nominal = (y) => {
          const mn = Math.max(legBody(y) + thick, y < (comp.boots ? comp.boots.top + 0.01 : 0) ? bootR : 0);
          if (y >= Ky || spec.legEnd === 'short') {
            if (spec.legEnd === 'short') { const t = clamp((j.H.y - y) / (j.H.y - hemY), 0, 1); return Math.max(mn + dT, lerp(Gk, hemTarget, t)); }
            return mn + dT;
          }
          const t = clamp((Ky - y) / Math.max(0.01, Ky - hemY), 0, 1);
          return Math.max(mn + dH, lerp(Gk, hemTarget, smooth(t))) + stackAmp * stackW(y);
        };
        const ys = heights(hemY, 0.92, 0.01, [0.8, Ky].concat(nStack ? heights(hemY, hemY + stackH, 0.004) : []));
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
            status: y >= Ky ? upperSt : lowerSt, strain: st.st, ringY: st.ry, stack: stackW(y),
            // no fold ripple at a straight hem: the edge is a clean, turned-up circle (no frayed look)
            foldK: spec.legEnd === 'straight' ? smooth((y - hemY - 0.015) / 0.03) : 1 };
        });
        // whiskers: faded streaks on the front of the upper thigh, rising toward the crotch (denim only)
        const whisk = denim && spec.legEnd === 'straight' ? (row, th) => {
          if (row.y < 0.62 || row.y > 0.765 || Math.cos(th) < 0.1) return 0;
          const inner = -sd * Math.sin(th);
          if (inner < -0.35) return 0;
          let w = 0;
          for (let q = 0; q < 4; q++) { const ly = 0.665 + 0.024 * q + 0.03 * inner; w += Math.exp(-Math.pow((row.y - ly) / 0.0035, 2)); }
          return 0.45 * Math.min(1, w) * Math.cos(th) * smooth((0.765 - row.y) / 0.02);
        } : null;
        // AO: inner thigh at the crotch, the valleys of stacked folds; outseam as a soft line
        const legShade = (row, th) => {
          let a = 1;
          const inner = -sd * Math.sin(th);
          if (row.y > 0.7) a *= 1 - 0.3 * smooth((row.y - 0.7) / 0.1) * smooth(inner);
          if (nStack && row.y < hemY + stackH) a *= 1 - 0.3 * (1 - row.stack) * smooth((hemY + stackH - row.y) / 0.006);
          a *= 1 - 0.2 * Math.exp(-Math.pow(angDist(th, sd * Math.PI / 2) / 0.08, 2));
          return a;
        };
        const m = ringMesh(T, rows, R.leg, 1, 1, mat, surfaceShader({ light: whisk, shade: legShade }), cm, uvK);
        m.name = 'vy-leg-' + k;
        m.userData.vy = { kind: 'leg', ex: 1, ez: 1, rows, y0: hemY, y1: 0.92, thick,
          at: (y) => { const [cx, cz] = center(y); return { r: nominal(y), bodyR: legBody(y), min: legBody(y) + thick, thick, cx, cz }; } };
        info.surfaces.push(m.userData.vy);
        g.add(m);
        const lp = (th, y, off) => { const rw = rowAt(rows, clamp(y, hemY, 0.92)); const rr = rw.maxR + off; return v3(rw.cx + rr * Math.sin(th) * rw.ex, y, rw.cz + rr * Math.cos(th) * rw.ez); };
        if (spec.legEnd === 'cuff') {
          const [cx, cz] = center(hemY);
          ribbedTube(v3(cx, hemY + 0.045, cz), v3(cx, hemY, cz), hemTarget + 0.001, 24, 0.0012, clothCol(lowerSt, 0.95));
        } else if (spec.legEnd === 'straight') {
          // double-stitched hem and the inseam topstitch
          // turned-up hem edge: gives the cloth thickness and hides the inside of the leg
          const h0 = rowAt(rows, hemY), band = uvScale(new T.TorusGeometry(h0.r + 0.0004, 0.0026, 6, Q === 'low' ? 28 : 48), 2 * Math.PI * h0.r * cm, 2 * Math.PI * 0.0026 * cm);
          band.rotateX(Math.PI / 2); band.scale(h0.ex || 1, 1, h0.ez || 1); band.translate(h0.cx, hemY + 0.0018, h0.cz);
          put('cloth', band, clothCol(lowerSt, 0.9));
          // denim: gold double-stitched hem; other cloth has a blind hem (no visible thread lines at the edge)
          if (denim) for (const dy of [0.01, 0.016]) stitch(Array.from({ length: 20 }, (_, i) => lp((i / 20) * Math.PI * 2, hemY + dy, 0.0009)), true);
          for (const off of [0, 0.05]) stitch(heights(hemY + 0.02, 0.76, 0.04).map((y) => lp(-sd * (Math.PI / 2 + off), y, 0.0009)), false);
        }
      }
    }

    // Tape lines: the shopper's own numbers and the size's range, exactly as the fit rows show them.
    if (tapeOf(ctx) && surf) {
      const rowsBy = Object.fromEntries((ctx.fit.rows || []).map((r) => [r.dim, r]));
      const metric = unitsOf(ctx) === 'metric';
      for (const rg of info.rings) {
        const row = rowsBy[rg.name];
        if (!row || !['chest', 'waist', 'hip'].includes(rg.name) || rg.y < surf.y0 || rg.y > surf.y1) continue;
        const y = tgt.kind === 'pants' && rg.name === 'waist' ? waistY - 0.024 : rg.y;
        const rad = rowAt(surf.rows, y).maxR + 0.003;
        put('tape', ringG(rad, y, 0.0017, 96));
        const text = tapeText(row, size, metric), ringCol = F.STATUS_COLOR[row.status] || F.STATUS_COLOR.info;
        info.tape.push({ dim: rg.name, y, text, status: row.status });
        const sp = labelSprite(T, text, ringCol);
        if (sp) {
          // chest right, waist left, hip right: neighbours never overlap
          const side = rg.name === 'waist' ? -1 : 1;
          const up = rg.name !== 'hip';
          const hgt = 0.05; sp.scale.set(hgt * sp.userData.aspect, hgt, 1); sp.center.set(side > 0 ? 0 : 1, up ? 0 : 1); sp.position.set(side * (B.sx + 0.17), y, 0);
          placeLabel(T, sp, y, side, B.sx + 0.16, up);
          sp.name = 'vy-tape-label'; g.add(sp);
        }
      }
    }

    // One mesh per material for everything that is not a measured surface.
    const own = (o) => new T.MeshStandardMaterial(Object.assign({ metalness: 0, roughness: 0.6 }, o));
    const bucketMat = {
      cloth: () => mat,
      stitch: () => own({ color: new T.Color('#C9A13B'), roughness: 0.55 }),
      metal: () => own({ color: new T.Color(denim ? '#B87333' : '#9AA0A6'), metalness: 0.85, roughness: 0.35 }),
      cord: () => own({ color: new T.Color('#E9E7E2'), roughness: 0.8 }),
      tape: () => own({ color: new T.Color('#E2B93B'), roughness: 0.5 }),
    };
    Object.keys(parts).forEach((b) => {
      if (!parts[b].length) return;
      const m = new T.Mesh(mergeGeos(T, parts[b]), bucketMat[b]());
      m.name = 'vy-' + b; g.add(m);
    });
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
      E = V._vy = { bodyKey: K.bodyKey, quality: quality(ctx) };
      E.bodyG = buildBodyGroup(ctx, E);
      V.root.add(E.bodyG);
    }
    if (full || E.compKey !== K.compKey || !E.compG) {
      dispose(E.compG);
      const L = tgt.kind === 'pants' || tgt.kind === 'skirt' ? lengths(ctx.fit.product, ctx.fit.size, ctx.profile) : null;
      E.compG = buildCompanions(ctx, E, tgt, L && L.waistY);
      E.compKey = K.compKey;
      V.root.add(E.compG);
    }
    dispose(E.garmentG);
    E.garmentG = buildGarment(ctx, E, tgt);
    V.root.add(E.garmentG);
    V.key = K.full;
    retainCaches(V);
    stats = { path: 'engine', ms: now() - t0, rebuilt: full ? 'all' : 'garment', kind: tgt.kind, quality: E.quality };
    return true;
  }

  // The first size switch pays one-off costs (JIT, lazily built tables): after a full build, build the
  // neighbouring size once off-screen and throw it away, so the shopper's first switch is as fast as later ones.
  function warmUp(ctx, E, tgt) {
    if (E.warm || typeof G.setTimeout !== 'function') return;
    E.warm = true;
    // both neighbours, with their own fit rows when the page provides them (tight and loose sizes take different paths)
    const sizes = ctx.fit.product.sizes || [], i = sizes.indexOf(ctx.fit.size);
    const todo = [sizes[i - 1], sizes[i + 1]].filter((x) => x != null);
    const step = () => {
      const size = todo.shift();
      if (size == null || ctx.V._vy !== E) return;
      try {
        const rows = Vy.api && Vy.api.fitRows ? Vy.api.fitRows(ctx.fit.product, ctx.profile, size) : ctx.fit.rows;
        const g2 = buildGarment(Object.assign({}, ctx, { fit: Object.assign({}, ctx.fit, { size, rows }) }), E, tgt);
        dispose(g2);
      } catch (e) { /* warm-up only */ }
      G.setTimeout(step, 30);
    };
    G.setTimeout(step, 30);
  }

  // If the engine path ever throws, fall back to the classic avatar for the rest of the session.
  let engineBroken = false;
  // Returns true when it rebuilt.
  function sync(ctx) {
    const tgt = engineBroken ? null : physicsTarget(ctx);
    if (tgt) {
      try {
        const r = syncEngine(ctx, tgt);
        if (r && stats.rebuilt === 'all') warmUp(ctx, ctx.V._vy, tgt);
        return r;
      } catch (e) {
        console.error('[vybe] engine avatar failed, using classic', e);
        engineBroken = true;
        try { clearAll(ctx.V); } catch (_) { /* already cleared */ }
        ctx.V._vy = null; ctx.V.key = '';
        try { injectFitControls(Vy.api); } catch (_) { /* no DOM */ }
      }
    }
    const k = key(ctx);
    if (k === ctx.V.key) return false;
    const t0 = now();
    // leaving the engine path: drop its groups with the cache-safe disposal before the legacy clearRoot runs
    if (ctx.V._vy && ctx.V.root) clearAll(ctx.V);
    ctx.V.key = k;
    ctx.V._vy = null;
    legacy(ctx).buildAvatar(ctx.profile, ctx.outfit);
    stats = { path: 'legacy', ms: now() - t0, rebuilt: 'all' };
    return true;
  }

  // Scene budget in Node or the browser: draw calls and triangles under a root.
  function budget(root) {
    let draws = 0, tris = 0;
    root.traverse((o) => {
      if (o.visible === false) return;
      if (o.isSprite) { draws++; tris += 2; return; }
      if (!o.isMesh || !o.geometry) return;
      draws++;
      const g = o.geometry;
      tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
    });
    return { draws, tris: Math.round(tris) };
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
        '<button type="button" class="vy-fitbtn" data-action="fit-map" aria-pressed="false" aria-label="Fit map: colour the garment by fit">Fit map</button>' +
        '<button type="button" class="vy-fitbtn" data-action="vy-tape" aria-pressed="false" aria-label="Tape lines: show your measurements and the size range on the model">Tape</button>';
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
    const tb = box.querySelector('[data-action="vy-tape"]');
    if (tb) tb.setAttribute('aria-pressed', String(!!(api.state && api.state.tapeLines)));
    // Classic avatar (?engine=off|classic, or the engine failed): Fit map, Tape and Look do nothing there, so hide them.
    const classic = engineOff() || engineBroken;
    box.querySelectorAll('[data-action="fit-map"],[data-action="vy-tape"],[data-action="vy-look"]').forEach((b) => { b.hidden = classic; });
    box.hidden = classic;
    legend.hidden = !on || classic;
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
      'vy-tape': () => { api.state.tapeLines = !api.state.tapeLines; api.queue3D(); api.renderAll(); },
      'vy-look': () => { if (api.openSheet) api.openSheet(lookSheet(api)); },
      'vy-hair': (el) => { const h = hairOf({ hair: api.state.hair }); h.style = el.dataset.style; api.state.hair = hairOf({ hair: h }); if (G.Vybe.qol) G.Vybe.qol.persist(api.state); api.queue3D(); if (api.refreshSheet) api.refreshSheet(); },
      'vy-hair-color': (el) => { const h = hairOf({ hair: api.state.hair }); h.color = el.dataset.color; api.state.hair = hairOf({ hair: h }); if (G.Vybe.qol) G.Vybe.qol.persist(api.state); api.queue3D(); if (api.refreshSheet) api.refreshSheet(); },
    });
  });
  // Quality changes (H key, auto) rebuild everything at the new resolution and texture size.
  if (Vy.onBoot) Vy.onBoot((api) => {
    if (Vy.quality && Vy.quality.onChange) Vy.quality.onChange(() => { if (api.V) api.V.key = ''; api.queue3D(); });
  });
  if (Vy.onRender) Vy.onRender(injectFitControls);

  Vy.avatar = {
    legacy, key, sync, physicsTarget, specFor, engineKeys, hairOf, HAIR_STYLES, HAIR_COLORS,
    lengths, budget, LEN_DEFAULT, FIT_LEN, RES, mergeGeos,
    get stats() { return stats; },
    get engineBroken() { return engineBroken; },
  };
})(typeof window !== 'undefined' ? window : globalThis);
