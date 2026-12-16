'use strict';
/* Geometry of the lake: terrain, forest, letters and everything built on the shore.
   Distances are in metres, +y is up, and the visitor arrives from +z.
   A vertex is five numbers: x, y, z, material, detail. */
const Scene=(()=>{
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const mix=(a,b,k)=>a+(b-a)*k;
const smooth=(a,b,v)=>{const t=clamp((v-a)/(b-a));return t*t*(3-2*t)};

let seed=489;
const random=()=>(seed=seed*16807%2147483647)/2147483647;
function hash(x,y){
  let h=Math.imul(x,374761393)+Math.imul(y,668265263)|0;
  h=Math.imul(h^h>>>13,1274126177);
  return ((h^h>>>16)>>>0)/4294967296;
}
function noise(x,y){
  const i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j;
  const a=u*u*(3-2*u),b=v*v*(3-2*v);
  return mix(mix(hash(i,j),hash(i+1,j),a),mix(hash(i,j+1),hash(i+1,j+1),a),b);
}
const fbm=(x,y)=>noise(x,y)*.5+noise(x*2.1+7,y*2.1)*.27+noise(x*4.3,y*4.3+3)*.15+noise(x*9,y*9)*.08;
const crest=(x,y)=>1-Math.abs(2*noise(x,y)-1);

/* Materials. Each one has three tones (shade, middle, light) for the day and for the night.
   Flags: s - snow settles on it, l - it glows, e - how strongly its edges are drawn. */
const materials={
  turf:{s:1,e:0,
    winter:['#8d84b8 #b3a3cd #e6cfdb','#383e76 #595d9c #8d90cb'],
    spring:['#3a5c57 #5e875b #b8c26b','#22335a #35507a #6f8da6'],
    summer:['#2d474b #446d59 #92a661','#1a2a4e #2a446a #50738f'],
    autumn:['#7b3b45 #ae5e4a #e9a056','#42264e #693a61 #aa6580']},
  shore:['#563852 #7f5366 #b98377','#191838 #302d5b #565088',{s:1,e:0}],
  rock:['#6a3f66 #a55d77 #ec9781','#25214f #463b7a #7d6aac',{s:1,e:0}],
  pine:{e:.35,
    winter:['#291a3a #39274d #64425f','#0c0c24 #17183c #333268'],
    spring:['#252a40 #334b4e #7a8a5c','#0c1230 #16264a #34536f'],
    summer:['#22283c #2e464a #6f8058','#0b112d #152447 #304d69'],
    autumn:['#2b2338 #463b47 #94704f','#0f1130 #1f254b #484971']},
  bush:{s:1,e:.5,
    winter:['#8d84b8 #b3a3cd #e6cfdb','#42488a #6266a6 #999cd6'],
    spring:['#8b5878 #e08fae #ffd3d8','#3b3470 #7a5f9c #b891c0'],
    summer:['#2c4f49 #4c7a57 #a2b364','#1a2d50 #2d4d70 #5a8299'],
    autumn:['#8a3b42 #cc6845 #ffbb55','#3f2450 #7c4262 #c27a83']},
  trunk:['#3a2340 #5d394b #a5665e','#12112c #262448 #4a4374',{e:.4}],
  plank:['#6b3a52 #ad6769 #eeae8a','#23204a #473c6b #8d749f',{s:1,e:.8}],
  log:['#6d354c #ac5a5b #ee9c79','#2a1f45 #523459 #8f6283',{e:.8}],
  roof:['#4d2b48 #74384e #b65e5e','#16162f #2a2a52 #4d4a80',{s:1,e:1}],
  door:['#331d39 #4f2a43 #824650','#110f27 #221d40 #3b325f',{e:1}],
  stone:['#5c4763 #8a6f86 #cda29e','#23234a #434377 #7373aa',{s:1,e:.7}],
  window:['#ffb05c #ffc67f #ffe6a6','#ff9a46 #ffb763 #ffe198',{l:1,e:.6}],
  screen:['#23415c #54cfc2 #c6ffee','#1b3550 #43c9be #bdfff0',{l:1,e:0}],
  letter:['#472650 #713f66 #d5837f','#4a4382 #8577b2 #d8cdee',{s:1,e:1}],
  white:['#b98496 #ecc3b3 #fff2da','#4f4b88 #857fba #d4cdee',{s:1,e:.8}],
  red:['#86324e #cb5056 #fb8b6b','#3d234f #78385a #b95a6b',{s:1,e:.8}],
  dark:['#2a1c3a #3d2a4c #6b4a63','#0d0d24 #1a1937 #34325f',{s:1,e:.6}],
  lamp:['#ffdb8c #ffefac #fffbe0','#ffcf78 #fff0ae #fffbe0',{l:1,e:0}],
  sail:['#e2b09f #ffe2bd #fff8ce','#7c76aa #a9a1cc #d6c6e4',{e:.5}],
  jib:['#c9606b #ec846c #f8a987','#565090 #7470ac #9a94c9',{e:.5}],
  hull:['#4c2747 #7d3b52 #c6625b','#17162f #2c2549 #5a4671',{e:.8}],
  crate:['#7a4453 #ba735f #f0b17c','#2b2550 #584679 #a084a8',{s:1,e:.9}],
  label:['#ffe6c4 #fff4dc #fffdf0','#e9d3c8 #ffeccb #fff8e4',{l:1,e:0}],
  ink:['#211531 #2d1d3e #4d3450','#0b0a1f #15142f #2b2950',{e:.6}],
  belly:['#d2b7c6 #fbe6d9 #fffaf0','#7f7eb5 #bfbfe6 #f0eefc',{e:.4}],
  beak:['#c65f3a #f08a45 #ffb765','#8d4a4c #d07a55 #ffab6a',{e:.3}],
  eye:['#ffe37a #ffe37a #fff3b4','#ffe37a #ffe37a #fff3b4',{l:1,e:0}],
  snow:['#a698ca #d4c4dc #fff1e1','#4f5396 #7b7dbc #bfc1ea',{e:.5}],
  ice:['#bfa5c4 #e6c8cf #ffe8db','#454a8a #696fae #9fa6dc',{s:1,e:.4}],
  icicle:['#b3afdb #dcd8ef #fff6f0','#5f69b0 #929cda #d6ddff',{e:.2}],
  rill:['#f3c9bd #ffe9dc #fffaf4','#7481c8 #aab7ec #eaf0ff',{e:0}],
  // Things that fall from the sky in the game
  star:['#f28a2a #ffc73f #fff7bd','#f28a2a #ffc73f #fff7bd',{l:1,e:.7}],
  heart:['#a52750 #f2506c #ffb9ab','#a52750 #f2506c #ffb9ab',{l:1,e:.7}],
  violet:['#5530a0 #9063e2 #decaff','#5530a0 #9063e2 #decaff',{l:1,e:.7}],
  aqua:['#157f9c #2fd0cc #d8fff7','#157f9c #2fd0cc #d8fff7',{l:1,e:.7}],
  steel:['#8a90b8 #cdd1e8 #ffffff','#8a90b8 #cdd1e8 #ffffff',{l:1,e:.7}],
  ember:['#2b1430 #5d2537 #b24a35','#2b1430 #5d2537 #b24a35',{e:.5}],
  flame:['#ec4a20 #ff8f30 #ffe681','#ec4a20 #ff8f30 #ffe681',{l:1,e:0}],
  ring:['#ffc94f #ffe694 #fffce2','#ffc94f #ffe694 #fffce2',{l:1,e:0}],
  alarm:['#ff4526 #ff7742 #ffc48f','#ff4526 #ff7742 #ffc48f',{l:1,e:0}]
};
const M=Object.fromEntries(Object.keys(materials).map((name,i)=>[name,i]));
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
// Three pixels per material; alpha carries the flags.
function palette(night,season,coats){
  const bytes=new Uint8Array(Object.keys(materials).length*12);
  Object.keys(materials).forEach((name,row)=>{
    const entry=coats?.[name]||materials[name],tones=Array.isArray(entry)?entry:entry[season];
    const {s=0,l=0,e=0}=Array.isArray(entry)?entry[2]:entry;
    const day=tones[0].split(' ').map(rgb),dark=tones[1].split(' ').map(rgb);
    [s,e,l].forEach((flag,i)=>{
      for(let k=0;k<3;k++)bytes[row*12+i*4+k]=Math.round(mix(day[i][k],dark[i][k],night));
      bytes[row*12+i*4+3]=Math.round(flag*255);
    });
  });
  return bytes;
}

// Where things stand. Yaw 0 faces the visitor's side of the lake.
const places={
  cabin:{x:-67.5,z:-50,y:1.7,yaw:1.5},
  light:{x:50.5,z:-18,y:2.1},
  pier:{x:49,z:30,y:1.15},
  mail:{x:-10.5,z:73,y:0,yaw:-.3},
  letters:{z:0,y:-.6,block:1.35,depth:2}
};

// Metres from the waterline: negative in the lake, positive on land.
function bank(x,z){
  const wobble=4.5*Math.sin(z*.045+x*.02+1.3)+2.6*Math.sin(z*.1-x*.045+2);
  if(z>0)return (Math.hypot(x/64,z/66)-1)*64+wobble;
  const half=34+30*smooth(-150,-10,z);
  return Math.abs(x)-half+90*smooth(-290,-400,z)+wobble;
}
function ground(x,z){
  const b=bank(x,z);
  let h;
  if(b<0)h=Math.max(-5,b*.3);
  else{
    const north=smooth(130,-20,z),n=fbm(x*.018+5,z*.018);
    const peaks=.62*crest(x*.0085+2,z*.0085+3)+.38*crest(x*.021,z*.021+8);
    h=1.15*(1-Math.exp(-b*.4))+b*.05+smooth(8,70,b)*(4+15*n)
      +smooth(40,200,b)*mix(10,26+78*peaks,north)+smooth(50,120,b)*9*fbm(x*.06,z*.06);
  }
  const {cabin,light}=places;
  const yard=1-smooth(9,17,Math.hypot(x-cabin.x,z-cabin.z));
  h=mix(h,cabin.y,yard);
  const meadow=(1-smooth(16,30,Math.abs(x)))*smooth(66,74,z);
  h=mix(h,Math.min(h,1.1+(z-70)*.035),meadow);
  const rock=light.y+.6-(Math.hypot(x-light.x,z-light.z)/7.4)**2*3.1+1.2*noise(x*.5,z*.5);
  return Math.max(h,Math.min(rock,light.y));
}
places.mail.y=ground(places.mail.x,places.mail.z);

// Grid lines crowd around the lake and spread out towards the mountains.
// The index is grouped into tiles, so the renderer can skip those out of sight.
function terrain(){
  const nx=176,nz=210,tx=16,tz=15,tiles=[];
  const points=new Float32Array((nx+1)*(nz+1)*3),index=new Uint32Array(nx*nz*6);
  let p=0;
  for(let j=0;j<=nz;j++){
    const v=2*j/nz-1,north=v<0;
    const z=8+(north?560:200)*((north?.17:.48)*v+(north?.83:.52)*v**3);
    for(let i=0;i<=nx;i++){
      const u=2*i/nx-1,x=440*(.25*u+.75*u**3);
      points[p++]=x;points[p++]=ground(x,z);points[p++]=z;
    }
  }
  p=0;
  for(let v=0;v<nz;v+=tz)for(let u=0;u<nx;u+=tx){
    const start=p,at=(i,j)=>(j*(nx+1)+i)*3,first=at(u,v),last=at(u+tx,v+tz);
    for(let j=v;j<v+tz;j++)for(let i=u;i<u+tx;i++){
      const a=j*(nx+1)+i,b=a+1,c=a+nx+1,d=c+1;
      // Alternate the diagonal to avoid visible stripes.
      index.set((i+j)%2?[a,c,b,b,c,d]:[a,c,d,a,d,b],p);
      p+=6;
    }
    const [x0,z0,x1,z1]=[points[first],points[first+2],points[last],points[last+2]];
    tiles.push({start,count:p-start,circle:[(x0+x1)/2,(z0+z1)/2,Math.hypot(x1-x0,z1-z0)/2]});
  }
  return {points,index,tiles};
}

function builder(){
  const data=[];
  let ox=0,oy=0,oz=0,cs=1,sn=0;
  const b={
    data,
    at(x=0,y=0,z=0,yaw=0){ox=x;oy=y;oz=z;cs=Math.cos(yaw);sn=Math.sin(yaw);return b},
    world:(x,y,z)=>[ox+x*cs+z*sn,oy+y,oz-x*sn+z*cs],
    point(p,m,detail=0){data.push(...b.world(...p),m,detail)},
    tri(p,q,r,m,detail=0){for(const v of [p,q,r])b.point(v,m,detail)},
    quad(p,q,r,s,m,detail=0){b.tri(p,q,r,m,detail);b.tri(p,r,s,m,detail)},
    // x and z are the centre, y is the base.
    box(x,y,z,w,h,d,m,detail=0){
      const [l,r,n,f]=[x-w/2,x+w/2,z+d/2,z-d/2],t=y+h;
      b.quad([l,y,n],[r,y,n],[r,t,n],[l,t,n],m,detail);
      b.quad([r,y,f],[l,y,f],[l,t,f],[r,t,f],m,detail);
      b.quad([r,y,n],[r,y,f],[r,t,f],[r,t,n],m,detail);
      b.quad([l,y,f],[l,y,n],[l,t,n],[l,t,f],m,detail);
      b.quad([l,t,n],[r,t,n],[r,t,f],[l,t,f],m,detail);
      b.quad([l,y,f],[r,y,f],[r,y,n],[l,y,n],m,detail);
    },
    tube(x,y,z,r0,r1,h,sides,m,{top=true,turn=0,detail=0}={}){
      const ring=(r,yy)=>Array.from({length:sides},(_,i)=>{
        const a=turn+i/sides*Math.PI*2;
        return [x+Math.sin(a)*r,yy,z+Math.cos(a)*r];
      });
      const lo=ring(r0,y),hi=ring(r1,y+h);
      for(let i=0;i<sides;i++){
        const j=(i+1)%sides;
        b.quad(lo[i],lo[j],hi[j],hi[i],m,detail);
        if(top&&r1>.01)b.tri(hi[i],hi[j],[x,y+h,z],m,detail);
      }
    },
    // A slanted board: four corners and a vertical thickness.
    slab(p,q,r,s,t,m){
      const up=([x,y,z])=>[x,y+t,z],c=[p,q,r,s];
      b.quad(...c.map(up),m);b.quad(s,r,q,p,m);
      c.forEach((v,i)=>{const w=c[(i+1)%4];b.quad(v,w,up(w),up(v),m)});
    },
    // Snow keeps its full depth in the detail slot, and the shader grows it with the weather.
    cap(p,q,r,s,depth){
      const c=[p,q,r,s].map(([x,y,z])=>[x,y-.05,z]);
      const put=(v,top)=>b.point(v,M.snow,top?depth:0);
      for(const i of [0,1,2,0,2,3])put(c[i],1);
      c.forEach((v,i)=>{
        const w=c[(i+1)%4];
        put(v,0);put(w,0);put(w,1);put(v,0);put(w,1);put(v,1);
      });
    },
    flatCap(x,y,z,w,d,depth){
      b.cap([x-w/2,y,z+d/2],[x+w/2,y,z+d/2],[x+w/2,y,z-d/2],[x-w/2,y,z-d/2],depth);
    },
    // Snow that has slid over an edge: the lower corners drop by the given depth.
    drip(x,y,z,w,depth,d=.22){
      const put=(xx,top,zz)=>b.point([xx,y-.03,zz],M.snow,top?.08:-depth);
      const [l,r]=[x-w/2,x+w/2];
      for(const [xx,t] of [[l,0],[r,0],[r,1],[l,0],[r,1],[l,1]])put(xx,t,z+d);
      for(const xx of [l,r])for(const [t,zz] of [[0,z],[0,z+d],[1,z+d],[0,z],[1,z+d],[1,z]])put(xx,t,zz);
      for(const [xx,zz] of [[l,z],[r,z],[r,z+d],[l,z],[r,z+d],[l,z+d]])put(xx,0,zz);
    }
  };
  return b;
}

// Trees are unit-sized here. Each instance brings its own width and height.
function pine(layers,sides,trunk){
  const b=builder();
  if(trunk)b.tube(0,-.06,0,.11,.08,.3,5,M.trunk,{top:false});
  for(let i=0;i<layers;i++){
    const k=i/layers,y=.1+.8*k,r=(1-k)**.85,h=i===layers-1?1-y:1.5*.8/layers;
    const tip=i===layers-1?0:.2*r,turn=i*.9;
    const at=(s,rim)=>{
      const a=turn+s/sides*Math.PI*2,jag=s%2?.7:1;
      return rim?[Math.sin(a)*r*jag,y+(s%2?.022:0),Math.cos(a)*r*jag]:[Math.sin(a)*tip,y+h,Math.cos(a)*tip];
    };
    for(let s=0;s<sides;s++){
      const p=at(s,true),q=at(s+1,true);
      b.point(p,M.pine,1);b.point(q,M.pine,1);b.point(at(s+1),M.pine,0);
      if(tip){b.point(p,M.pine,1);b.point(at(s+1),M.pine,0);b.point(at(s),M.pine,0)}
    }
  }
  return b.data;
}
function boulder(){
  const b=builder(),rows=[[1,0],[.94,.42],[.62,.8],[.0,1]],sides=7;
  const at=(i,j)=>{
    const [r,y]=rows[j],a=(i%sides)/sides*Math.PI*2+j*.3,k=r*(.82+.3*hash(i%sides,j*7+3));
    return [Math.sin(a)*k,y*(.9+.2*hash(i%sides,j)),Math.cos(a)*k];
  };
  for(let j=0;j<3;j++)for(let i=0;i<sides;i++){
    b.tri(at(i,j),at(i+1,j),at(i+1,j+1),M.bush);
    if(j<2)b.tri(at(i,j),at(i+1,j+1),at(i,j+1),M.bush);
  }
  return b.data;
}

// Keep the buildings, the camera and the view over the water clear of trees.
function open(x,z){
  const {cabin,light,pier,mail}=places;
  if(Math.hypot(x-cabin.x,z-cabin.z)<11)return false;
  if(Math.hypot(x-light.x,z-light.z)<14)return false;
  if(Math.hypot(x-pier.x-12,z-pier.z)<8)return false;
  if(Math.hypot(x-mail.x,z-mail.z)<7)return false;
  // A glade between the cabin and the water.
  const k=clamp(((x-cabin.x)*Math.sin(cabin.yaw)+(z-cabin.z)*Math.cos(cabin.yaw))/24)*24;
  if(Math.hypot(x-cabin.x-Math.sin(cabin.yaw)*k,z-cabin.z-Math.cos(cabin.yaw)*k)<10)return false;
  return !(z>55&&Math.abs(x)<17+(z-60)*.16);
}
function forest(){
  const near=[],far=[],bushes=[];
  const plant=(list,x,z,height,wide=.2)=>list.push(x,ground(x,z)-.25,z,random()*6.28,height*wide,height,random(),0);
  for(let z=-350;z<175;z+=5.2)for(let x=-250;x<250;x+=5.2){
    const px=x+random()*5,pz=z+random()*5,b=bank(px,pz);
    const dense=noise(px*.03,pz*.03)+.25*smooth(60,10,b);
    if(b<2.6||b>205||!open(px,pz)||random()>.35+dense*.85)continue;
    const y=ground(px,pz);
    if(y>54+18*noise(px*.1,pz*.1))continue;
    const slope=Math.abs(ground(px+2,pz)-y)+Math.abs(ground(px,pz+2)-y);
    if(slope>4.4)continue;
    const height=5+random()**1.6*9+(b<22?1.5:0);
    const close=Math.hypot(px,pz-10)<112;
    plant(close?near:far,px,pz,height,.17+random()*.07);
  }
  // Tall pines frame the first view the way they did in the flat picture.
  for(const [x,z,h] of [[-25,61,19],[-30.5,65,23],[-21.5,66.5,12],[-36,60,17],[27,61.5,18],[32,66,24],[23,67,11],[38,60,18],
    [-41,66,21],[43,66,20],[-24,72,14],[25.5,73,15],[-27,79,20],[29,80,19]])plant(near,x,z,h,.185);
  for(let i=0;i<900&&bushes.length<330*8;i++){
    const a=random()*6.28,r=40+random()*62,x=Math.sin(a)*r,z=Math.cos(a)*r-6,b=bank(x,z);
    if(b<.8||b>24||(z>64&&Math.abs(x)<26)||Math.hypot(x-places.cabin.x,z-places.cabin.z)<8||Math.hypot(x-places.mail.x,z-places.mail.z)<8)continue;
    const size=.35+random()**2*1.25;
    bushes.push(x,ground(x,z)-.18*size,z,random()*6.28,size,size*(.6+random()*.4),random(),0);
  }
  return {near:new Float32Array(near),far:new Float32Array(far),bushes:new Float32Array(bushes)};
}

// A letter of the name: blocks, drifts of snow on the ledges, icicles and rills of rain under them.
function letter(sign){
  const b=builder(),rows=Blocks.glyphs[sign],cols=rows[0].length,s=places.letters.block,d=places.letters.depth*s/2;
  const marks=Blocks.above[sign]||[],full=(i,j)=>(j<0?marks[j+marks.length]:rows[j])?.[i]==='#',code=sign.charCodeAt(0);
  for(let j=-marks.length;j<rows.length;j++){
    for(let i=0;i<cols;i++){
      if(!full(i,j))continue;
      const l=(i-cols/2)*s,r=l+s,y=(8-j)*s,t=y+s,tone=.15+.85*hash(i*3+code,j);
      b.quad([l,y,d],[r,y,d],[r,t,d],[l,t,d],M.letter,tone);
      b.quad([r,y,-d],[l,y,-d],[l,t,-d],[r,t,-d],M.letter,tone);
      if(!full(i+1,j))b.quad([r,y,d],[r,y,-d],[r,t,-d],[r,t,d],M.letter,tone);
      if(!full(i-1,j))b.quad([l,y,-d],[l,y,d],[l,t,d],[l,t,-d],M.letter,tone);
      if(!full(i,j-1))b.quad([l,t,d],[r,t,d],[r,t,-d],[l,t,-d],M.letter,tone);
      if(full(i,j+1))continue;
      b.quad([l,y,-d],[r,y,-d],[r,y,d],[l,y,d],M.letter,tone);
      if(j>7)continue;
      // Water falls from this edge to the next ledge or to the lake.
      let next=j+2;
      while(next<9&&!full(i,next))next++;
      const end=next<9?(9-next)*s:-places.letters.y;
      for(const side of [-1,1]){
        const z=side*(d+.06);
        for(let k=0;k<2;k++){
          if(random()<.42)continue;
          const x=l+s*(.1+.45*k+.3*random()),w=.06+.12*random()**2;
          b.quad([x,end,z],[x+w,end,z],[x+w,y+.1,z],[x,y+.1,z],M.rill,random());
        }
        for(let k=0;k<2;k++){
          const x=l+s*(.12+.5*k+.3*random()),q=side*(d-.12-.1*random()),r0=.07+.06*random(),len=.35+random()**2*1.1;
          const base=[[x-r0,y,q-r0],[x+r0,y,q-r0],[x+r0,y,q+r0],[x-r0,y,q+r0]];
          base.forEach((v,n)=>{b.point(v,M.icicle);b.point(base[(n+1)%4],M.icicle);b.point([x,y,q],M.icicle,-len)});
        }
      }
    }
  }
  // One drift of snow for every uninterrupted ledge.
  for(let j=-marks.length;j<8;j++)for(let i=0;i<cols;i++){
    const ledge=k=>full(k,j)&&!full(k,j-1);
    if(!ledge(i)||ledge(i-1))continue;
    let n=1;
    while(ledge(i+n))n++;
    const x=(i-cols/2+n/2)*s,y=(9-j)*s;
    b.flatCap(x,y,0,n*s+.16,2*d+.22,.42+.2*hash(i,j));
    for(let k=0;k<n*1.4;k++)b.drip(x-n*s/2+.35+random()*(n*s-.7),y,d,.28+random()*.4,.2+random()*.55,.1);
  }
  return b.data;
}
// Puts a word into the lake. A long word gets smaller letters, a short one slightly bigger.
function layout(word){
  const {block,depth,y,z}=places.letters,fit=55/Blocks.width(word),scale=Math.abs(fit-1)<.02?1:clamp(fit,.35,1.25),s=block*scale;
  let x=-Blocks.width(word)*s/2;
  const letters=[];
  for(const sign of word){
    const rows=Blocks.glyphs[sign],cols=rows[0].length,w=cols*s;
    if(sign!==' '){
      // Flat tops where a penguin can land
      const marks=Blocks.above[sign]||[],all=[...marks,...rows],first=all.findIndex(row=>row.includes('#')),top=first-marks.length,perches=[...all[first].matchAll(/#+/g)]
        .map(run=>({from:x+run.index*s,to:x+(run.index+run[0].length)*s,y:y+(9-top)*s}));
      letters.push({sign,x:x+w/2,y,z,w,h:(9-top)*s,d:depth*s,scale,perches});
    }
    x+=w+s;
  }
  return letters;
}

// Small flat signs built from cells, drawn like everything else out of blocks.
function badge(rows,m,size=.34,depth=.5,second=m,from=99){
  const b=builder(),w=rows[0].length,h=rows.length;
  rows.forEach((row,j)=>[...row].forEach((cell,i)=>{
    if(cell==='#')b.box((i-w/2+.5)*size,(h/2-j-1)*size,0,size,size,depth,j>=from?second:m,2);
  }));
  return b.data;
}
const props={
  star(){
    const b=builder(),rim=Array.from({length:10},(_,i)=>{
      const a=i/10*Math.PI*2,r=i%2?.56:1.25;
      return [Math.sin(a)*r,Math.cos(a)*r];
    });
    rim.forEach(([x,y],i)=>{
      const [u,v]=rim[(i+1)%10],z=.13;
      for(const side of [-1,1])b.tri([0,0,side*.46],[x,y,side*z],[u,v,side*z],M.star,2);
      b.quad([x,y,-z],[u,v,-z],[u,v,z],[x,y,z],M.star,2);
    });
    return b.data;
  },
  heart:()=>badge(['.##.##.','#######','#######','#######','.#####.','..###..','...#...'],M.heart,.3),
  magnet:()=>badge(['.#####.','#######','###.###','##...##','##...##','##...##','##...##'],M.violet,.3,.5,M.steel,5),
  shield:()=>badge(['#######','#######','#######','#######','.#####.','.#####.','..###..','...#...'],M.aqua,.28),
  calm:()=>badge(['#######','.#####.','..###..','...#...','..###..','.#####.','#######'],M.steel,.3),
  meteor(){
    const b=builder(),rows=[[0,-1],[.72,-.62],[1,0],[.7,.66],[0,1]],n=7;
    const at=(i,j)=>{
      const [r,y]=rows[j],a=(i%n)/n*6.283+j*.4,k=r*(.82+.34*hash(i%n,j*5+1));
      return [Math.sin(a)*k,y,Math.cos(a)*k];
    };
    for(let j=0;j<4;j++)for(let i=0;i<n;i++){
      const m=hash(i,j+20)>.62?M.flame:M.ember;
      b.tri(at(i,j),at(i+1,j),at(i+1,j+1),m,.6);
      b.tri(at(i,j),at(i+1,j+1),at(i,j+1),m,.6);
    }
    return b.data;
  },
  ring:()=>hoop(M.ring,.88),
  alarm:()=>hoop(M.alarm,.82),
  floe(){
    const b=builder(),n=8,rim=Array.from({length:n},(_,i)=>{
      const a=i/n*6.283,r=.78+.26*hash(i,7);
      return [Math.sin(a)*r,Math.cos(a)*r];
    });
    rim.forEach(([x,z],i)=>{
      const [u,v]=rim[(i+1)%n];
      b.tri([0,.17,0],[x,.16,z],[u,.16,v],M.snow);
      b.quad([x,-.3,z],[u,-.3,v],[u,.16,v],[x,.16,z],M.ice);
    });
    return b.data;
  }
};
function hoop(m,inner){
  const b=builder(),n=30,at=(i,r)=>[Math.sin(i/n*6.2832)*r,0,Math.cos(i/n*6.2832)*r];
  for(let i=0;i<n;i++)if(i%3)b.quad(at(i,inner),at(i+1,inner),at(i+1,1),at(i,1),m,1);
  return b.data;
}

function cabin(b){
  const {x,y,z,yaw}=places.cabin;
  b.at(x,y,z,yaw);
  b.box(0,-1.4,0,10.2,1.7,8,M.stone);
  b.box(0,.25,0,8.7,3.5,6.7,M.ink);
  for(let i=0;i<6;i++){
    const row=.3+i*.58;
    for(const side of [-1,1]){
      b.box(0,row,side*3.5,10,.52,.5,M.log,i/6);
      b.box(side*4.5,row+.27,0,.5,.52,8,M.log,i/6);
      b.box(0,3.75+i*.56,side*3.5,9.4*(1-(i+.4)/6.4),.54,.48,M.log,i/6);
    }
  }
  b.box(0,.3,3.76,1.55,2.6,.14,M.door);
  b.box(.45,1.5,3.86,.14,.14,.1,M.lamp);
  for(const side of [-1,1]){
    const wx=side*2.75;
    b.box(wx,1.15,3.76,2.2,1.95,.16,M.door);
    b.box(wx,1.33,3.8,1.84,1.58,.14,M.window,.5);
    if(side>0){ // Somebody has left the computer on.
      b.box(wx+.12,1.5,3.88,1.14,.78,.04,M.ink);
      b.box(wx+.12,1.57,3.9,.98,.63,.04,M.screen,.02);
      for(let i=0;i<4;i++)b.box(wx-.28+[.2,.3,.14,.24][i],2.03-i*.14,3.93,[.4,.6,.28,.48][i],.07,.02,M.screen,1);
    }else b.box(wx-.3,1.33,3.88,.5,.45,.04,M.ink);
    b.box(wx,1.33,3.93,.1,1.58,.06,M.door);
    b.box(wx,2.08,3.93,1.84,.1,.06,M.door);
    b.box(wx,1.0,3.95,2.4,.16,.4,M.plank);
    b.flatCap(wx,1.16,3.97,2.4,.4,.16);
    // Windows on the side walls.
    b.box(side*4.8,1.2,-.4,.16,1.7,1.9,M.door);
    b.box(side*4.86,1.35,-.4,.12,1.4,1.6,M.window,.3);
    b.box(side*4.93,1.35,-.4,.06,1.4,.1,M.door);
  }
  b.box(0,4.35,3.74,1.1,1.1,.14,M.door);
  b.box(0,4.5,3.8,.8,.8,.12,M.window,.8);
  b.box(0,4.5,3.87,.08,.8,.06,M.door);
  for(const side of [-1,1]){
    const eave=[side*5.9,3.1],ridge=[0,7.35];
    const a=[...eave,4.9],c=[...ridge,4.9],d=[...ridge,-4.7],e=[...eave,-4.7];
    b.slab(a,c,d,e,.28,M.roof);
    const up=([px,py,pz])=>[px,py+.28,pz];
    b.cap(up(a),up(c),up(d),up(e),.62);
  }
  b.box(2.6,4.3,-1.3,1.2,4.2,1.2,M.stone);
  b.box(2.6,8.4,-1.3,1.5,.3,1.5,M.dark);
  b.flatCap(2.6,8.7,-1.3,1.5,1.5,.3);
  places.smoke=b.world(2.6,9,-1.3);
  for(const side of [-1,1])for(let i=0;i<17;i++){
    const z=-4.5+i*.56+.3*random(),x=side*5.94,w=.06+.08*random();
    b.quad([x,-.1,z],[x,-.1,z+w],[x,3.2,z+w],[x,3.2,z],M.rill,random());
  }
  // Antenna
  b.box(-2.2,5.4,-2.4,.12,4.6,.12,M.dark);
  for(let i=0;i<3;i++)b.box(-2.2,8.2+i*.62,-2.4,1.9-i*.42,.1,.1,M.dark);
  // Porch, steps, firewood
  b.box(0,-.1,5.2,9.4,.34,2.9,M.plank);
  b.flatCap(-3,.24,5.5,3.2,2.2,.16);
  b.flatCap(3.2,.24,5.6,2.8,2,.16);
  b.box(0,-.45,7,2.6,.36,.8,M.plank);
  for(const side of [-1,1]){
    b.box(side*4.4,.2,6.4,.24,1.15,.24,M.log);
    b.box(side*2.9,1.2,6.4,3.2,.16,.2,M.log);
    b.box(side*1.5,.2,6.4,.24,1.15,.24,M.log);
    b.flatCap(side*2.9,1.36,6.4,3.2,.24,.14);
  }
  for(let r=0;r<4;r++)for(let i=0;i<6-r;i++)b.box(-5.5,r*.42,-2.9+(i+r/2)*.5,1.2,.4,.46,i%2?M.log:M.plank,i/6);
  b.flatCap(-5.5,1.68,-2,1.3,2,.3);
  places.windows=b.world(0,2.4,6.2);
  places.penguin=b.world(-2.6,-.02,9);
  // Jetty
  const [jx,,jz]=b.world(0,0,9.5);
  b.at(jx,0,jz,yaw);
  for(let i=0;i<17;i++)b.box(0,.95,i*.92,2.7,.16,.82,M.plank,hash(i,4));
  for(let i=0;i<5;i++)for(const side of [-1,1]){
    const [px,,pz]=b.world(side*1.3,0,.6+i*3.5);
    if(ground(px,pz)<.3)b.box(side*1.3,-3.5,.6+i*3.5,.26,5.1,.26,M.trunk);
  }
  b.flatCap(0,1.11,7.4,2.5,15.2,.16);
  b.box(1.3,1.1,14.8,.18,2.5,.18,M.trunk);
  b.box(1.3,3.5,14.8,.5,.6,.5,M.lamp);
  b.box(1.3,4.1,14.8,.66,.16,.66,M.dark);
  b.flatCap(1.3,4.26,14.8,.7,.7,.16);
  places.jetty=b.world(1.3,3.8,14.8);
}

function lighthouse(b){
  const {x,y,z}=places.light;
  b.at(x,y-.4,z,.35);
  for(let i=0;i<13;i++){
    const a=i/13*6.28,r=4.8+hash(i,1)*2.6,s=1.1+hash(i,2)*1.5;
    b.tube(Math.sin(a)*r,-2.6,Math.cos(a)*r,s*1.15,s*.6,1.5+hash(i,3)*1.7,6,M.stone,{turn:i});
  }
  b.tube(0,-1.5,0,4.4,3.9,2.1,10,M.stone);
  b.tube(0,.6,0,3.1,3,.5,12,M.white);
  const bands=[M.white,M.red,M.white,M.red,M.white];
  bands.forEach((m,i)=>b.tube(0,1.1+i*2.45,0,2.75-i*.2,2.55-i*.2,2.45,12,m,{top:false,turn:.13}));
  b.box(0,1,2.62,1.2,2.1,.3,M.door);
  b.box(.1,6.1,2.36,.6,1,.2,M.window,.2);
  b.box(-.05,10.4,1.98,.55,.9,.2,M.window,.7);
  b.box(-2.2,8.2,.2,.2,.9,.55,M.window,.5);
  b.tube(0,13.3,0,1.8,2.7,.5,12,M.dark);
  for(let i=0;i<12;i++){
    const a=i/12*6.28;
    b.box(Math.sin(a)*2.5,13.8,Math.cos(a)*2.5,.1,.9,.1,M.dark);
  }
  b.tube(0,14.62,0,2.58,2.58,.12,12,M.dark,{top:false});
  b.tube(0,13.8,0,1.35,1.35,2.1,8,M.lamp,{detail:1});
  for(let i=0;i<8;i++){
    const a=i/8*6.28;
    b.box(Math.sin(a)*1.37,13.8,Math.cos(a)*1.37,.14,2.1,.14,M.dark);
  }
  b.tube(0,15.85,0,1.95,.25,1.5,10,M.red);
  b.tube(0,17.3,0,.22,.22,.45,6,M.dark);
  b.box(0,17.7,0,.1,1.2,.1,M.dark);
  places.beacon=b.world(0,14.9,0);
  // Keeper's house
  b.box(-4.3,.2,.6,3.4,2.5,3.2,M.white);
  b.box(-4.5,.9,2.25,.9,1,.12,M.window,.4);
  b.box(-3.5,.35,2.25,.7,1.7,.12,M.door);
  for(const s of [-1,1]){
    const a=[-4.3+s*2.1,2.5,2.6],c=[-4.3,4.3,2.6],d=[-4.3,4.3,-1.4],e=[-4.3+s*2.1,2.5,-1.4];
    b.slab(a,c,d,e,.2,M.roof);
    b.cap(...[a,c,d,e].map(([px,py,pz])=>[px,py+.2,pz]),.4);
  }
  // Landing stage
  b.box(0,.2,6.6,1.8,.2,6,M.plank);
  for(const s of [-1,1])for(const k of [5.6,9])b.box(s*.8,-3,k,.22,3.6,.22,M.trunk);
  b.flatCap(0,.4,6.9,1.6,5,.14);
}

// Crates carry the stack. Labels face the water.
function pier(b){
  const {x,y,z}=places.pier;
  b.at(0,y,z);
  for(let i=0;i<27;i++)b.box(x-11.6+i*.96,-.12,0,.86,.2,6.4,M.plank,hash(i,9));
  for(let i=0;i<6;i++)for(const s of [-1,1]){
    const high=s<0&&i>0&&i<3?-.62:i%2?.45:0;
    b.box(x-11.4+i*4.6,-5,s*3.1,.42,5.9+high,.42,M.trunk);
    b.flatCap(x-11.4+i*4.6,.9+high,s*3.1,.5,.5,.18);
  }
  b.box(x-.2,-.62,-3,23.6,.3,.22,M.trunk);
  b.flatCap(x+1,.08,2,19,1.8,.15);
  b.flatCap(x+7,.08,-1.6,7,2.6,.15);
  const stack=[['JAVA',-9.4,0,2.35],['SQL',-6.6,0,2.35],['GIT',-3.8,0,2.35],['JS',-8.1,2.35,2.2],['PY',-5.3,2.35,2.2],['REACT',-6.7,4.55,2.1]];
  stack.forEach(([text,cx,cy,s],n)=>{
    const px=x+cx,pz=-.5+hash(n,5)*.5,f=pz-s/2,k=.2;
    b.box(px,.08+cy,pz,s,s,s,M.crate,hash(n,2));
    for(const [ax,ay,aw,ah] of [[0,0,s,k],[0,s-k,s,k],[-s/2+k/2,k,k,s-2*k],[s/2-k/2,k,k,s-2*k]]){
      b.box(px+ax,.08+cy+ay,f-.02,aw,ah,.12,M.plank,.2);
      b.box(px-s/2-.01,.08+cy+ay,pz+ax,.1,ah,aw,M.plank,.2);
    }
    const cols=text.length*4-1,cell=Math.min(.17,(s-.62)/cols);
    [...text].forEach((ch,i)=>{
      for(let q=0;q<15;q++)if(Blocks.tiny[ch][q]==='1'){
        // Mirrored on purpose: the face is seen from the lake side.
        b.box(px-((i*4+q%3)-cols/2+.5)*cell,.08+cy+s/2+(2-Math.floor(q/3)-.5)*cell,f-.09,cell*1.02,cell*1.02,.05,M.label,1);
      }
    });
    if(n>2||n===5)b.flatCap(px,.08+cy+s,pz,s*.94,s*.94,n===5?.34:.12);
  });
  // A barrel, a lamp and a hand crane.
  b.tube(x-1.5,.08,-1.4,.72,.72,1.5,9,M.log);
  for(const k of [.3,1.15])b.tube(x-1.5,.08+k,-1.4,.77,.77,.16,9,M.dark,{top:false});
  b.flatCap(x-1.5,1.58,-1.4,1,1,.16);
  b.tube(x-.2,.08,.7,.6,.6,1.25,9,M.plank);
  b.box(x-11.2,0,-2.6,.22,4,.22,M.trunk);
  b.box(x-10.8,3.8,-2.6,1,.16,.16,M.trunk);
  b.box(x-10.45,3.05,-2.6,.5,.6,.5,M.lamp);
  b.box(x-10.45,3.65,-2.6,.66,.15,.66,M.dark);
  places.pierLamp=b.world(x-10.45,3.3,-2.6);
  b.box(x+2.4,0,-1.2,.4,6.2,.4,M.trunk);
  b.slab([x+2.4,5.9,-1.4],[x+2.4,5.9,-1],[x-2.4,7.5,-1],[x-2.4,7.5,-1.4],.3,M.trunk);
  b.box(x-2.2,4.4,-1.2,.07,3.2,.07,M.dark);
  b.box(x-2.2,4.1,-1.2,.34,.4,.34,M.dark);
}

function mailbox(b){
  const {x,y,z,yaw}=places.mail;
  b.at(x,y,z,yaw);
  b.box(0,-.3,0,.22,1.65,.22,M.trunk);
  b.box(0,1.3,0,.34,.1,.8,M.plank);
  b.box(0,1.4,0,.78,.5,1.3,M.red);
  b.box(0,1.9,0,.62,.14,1.3,M.red);
  b.box(0,2.04,0,.36,.08,1.3,M.red);
  b.box(0,1.46,.66,.66,.48,.05,M.door);
  b.box(.04,1.55,.74,.5,.3,.3,M.belly);
  b.slab([-.39,1.38,.66],[.39,1.38,.66],[.39,.98,.98],[-.39,.98,.98],.06,M.red);
  b.flatCap(0,2.1,0,.5,1.32,.13);
  b.flatCap(0,2.0,0,.72,1.36,.08);
  b.drip(.39,2.04,-.3,.1,.16,.3);
  places.flag={at:b.world(.42,1.62,-.1),yaw};
  // Lantern and stepping stones
  b.box(1.15,-.1,-.5,.46,.2,.46,M.dark);
  b.box(1.15,.1,-.5,.34,.42,.34,M.lamp);
  b.box(1.15,.52,-.5,.46,.09,.46,M.dark);
  b.box(1.15,.61,-.5,.18,.16,.06,M.dark);
  places.mailLamp=b.world(1.15,.55,-.2);
  b.at();
  for(let i=0;i<7;i++){
    const px=x+1.8+i*1.15+Math.sin(i*2)*.3,pz=z+1.6+i*.75;
    b.tube(px,ground(px,pz)-.1,pz,.46,.4,.2,7,M.stone,{turn:i});
  }
}

function boat(){
  const b=builder();
  const deck=[[-2.5,.75],[.9,.98],[2.2,.62],[3.15,0],[2.2,-.62],[.9,-.98],[-2.5,-.75]];
  const ring=(k,y)=>deck.map(([x,z])=>[x*k,y,z*(k*1.1-.1)]);
  const hull=(lo,hi,m)=>lo.forEach((p,i)=>{const j=(i+1)%lo.length;b.quad(p,lo[j],hi[j],hi[i],m)});
  const keel=ring(.74,-.35),belt=ring(.96,.52),rim=ring(1.02,.8);
  hull(keel,belt,M.hull);hull(belt,rim,M.white);
  for(let i=1;i<6;i++)b.tri([-2.4,.62,0],ring(1,.62)[i-1],ring(1,.62)[i],M.plank);
  b.tri([-2.4,.62,0],ring(1,.62)[5],ring(1,.62)[6],M.plank);
  b.box(.25,.5,0,.15,6.5,.15,M.trunk);
  b.box(-1.2,1.5,0,2.9,.12,.12,M.trunk);
  const cloth=(p,q,r,m)=>{b.tri(p,q,r,m);b.tri(p.map((v,i)=>i===2?v+.05:v),q,r,m)};
  cloth([.12,1.75,0],[.12,6.75,0],[-2.6,1.75,.3],M.sail);
  cloth([.42,1.35,0],[.42,5.9,0],[2.75,1.15,-.22],M.jib);
  b.box(-.2,6.85,0,.8,.34,.05,M.red);
  b.box(2.75,.8,0,.1,.7,.1,M.trunk);
  b.box(2.75,1.5,0,.32,.36,.32,M.lamp);
  // The ship's cat
  b.box(-1.75,.62,.1,.62,.62,.46,M.ink);
  b.box(-1.5,1.16,.1,.52,.46,.5,M.ink);
  for(const s of [-1,1]){
    b.box(-1.46,1.6,.1+s*.16,.12,.16,.13,M.ink);
    b.box(-1.23,1.34,.1+s*.12,.03,.1,.09,M.eye);
  }
  b.box(-2.16,.7,.1,.3,.13,.13,M.ink);
  b.box(-2.28,.75,.1,.13,.5,.13,M.ink);
  return b.data;
}
function penguin(){
  const b=builder();
  b.tube(0,.06,0,.3,.32,.4,7,M.ink);
  b.tube(0,.46,0,.32,.2,.34,7,M.ink);
  b.tube(0,.8,0,.2,.17,.26,7,M.ink);
  b.tube(0,1.06,0,.17,.08,.08,7,M.ink);
  b.box(0,.12,.25,.38,.56,.18,M.belly);
  b.box(0,.84,.16,.24,.14,.1,M.belly);
  b.box(0,.85,.25,.1,.07,.16,M.beak);
  for(const s of [-1,1]){
    b.box(s*.13,0,.12,.17,.08,.3,M.beak);
    b.box(s*.34,.28,0,.08,.44,.2,M.ink);
    b.box(s*.075,.93,.21,.05,.05,.03,M.ink);
  }
  return b.data;
}
function buoy(){
  const b=builder();
  b.tube(0,-.5,0,.5,.95,.5,8,M.red,{top:false});
  b.tube(0,0,0,.95,.8,.45,8,M.red);
  b.tube(0,.45,0,.42,.3,1.1,6,M.white);
  b.box(0,1.55,0,.5,.1,.5,M.dark);
  b.box(0,1.65,0,.36,.42,.36,M.lamp);
  b.box(0,2.07,0,.5,.1,.5,M.dark);
  b.flatCap(0,.45,0,.9,.9,.12);
  return b.data;
}
function flag(){
  const b=builder();
  b.box(0,0,0,.06,.72,.08,M.white);
  b.box(0,.5,.2,.06,.3,.42,M.beak);
  return b.data;
}

function shore(){
  const b=builder();
  cabin(b);lighthouse(b);pier(b);mailbox(b);
  return b.data;
}

const letters=layout('OSPANOV');
// Buoys around the lighthouse form a small network. Pairs are cables between them.
const buoys=[[41,-29],[33.5,-24],[36,-15.5],[56,-27.5],[39.5,-8.5]].map(([x,z])=>({x,z}));
const links=[[-1,0],[-1,2],[-1,3],[0,1],[1,2],[0,3],[2,4]];

// Height of the lake bed (red) and closeness to anything standing in the water (green), for foam and ice.
const chart={x:-100,z:-140,w:200,d:240,size:320};
function soundings(){
  const {size}=chart,bytes=new Uint8Array(size*size*2);
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const x=chart.x+(i+.5)/size*chart.w,z=chart.z+(j+.5)/size*chart.d;
    // Only the strip along the shore and the lighthouse rock need an exact depth.
    const b=bank(x,z),rock=Math.hypot(x-places.light.x,z-places.light.z)<11;
    const h=rock||Math.abs(b+5)<9?ground(x,z):b>0?4:-4;
    bytes[(j*size+i)*2]=Math.round(255*clamp((h+4)/8));
  }
  foam(bytes,letters,-40);
  return bytes;
}
// Only the rows around the letters change when the word does.
function foam(bytes,letters,from=-7){
  const {size}=chart,row=z=>Math.floor((z-chart.z)/chart.d*size);
  const feet=letters.flatMap(l=>{
    const s=places.letters.block*l.scale,glyph=Blocks.glyphs[l.sign];
    return [...glyph[8]].flatMap((cell,k)=>cell==='#'?[[l.x+(k-glyph[0].length/2+.5)*s,s/2]]:[]);
  });
  for(let j=row(from);j<=row(7);j++)for(let i=0;i<size;i++){
    const x=chart.x+(i+.5)/size*chart.w,z=chart.z+(j+.5)/size*chart.d;
    let near=9;
    if(Math.abs(z)<6)for(const [fx,half] of feet)near=Math.min(near,Math.hypot(Math.max(0,Math.abs(x-fx)-half),Math.max(0,Math.abs(z)-letters[0].d/2)));
    for(const q of buoys)near=Math.min(near,Math.max(0,Math.hypot(x-q.x,z-q.z)-.7));
    bytes[(j*size+i)*2+1]=Math.round(255*clamp(1-near/3));
  }
}

return {M,materials,palette,places,ground,terrain,forest,pine,boulder,letter,letters,layout,shore,boat,penguin,buoy,flag,props,
  buoys,links,chart,soundings,foam,materialCount:Object.keys(materials).length};
})();
