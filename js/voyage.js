'use strict';
/* Поймай звезду, played on the lake itself. The visitor steers the boat with the cat,
   every caught star lights one letter of the name, and a lit name opens the next stage.
   The old arcade (game.js) is still there for browsers without WebGL and for `game classic`. */
const Voyage=(()=>{
const el=id=>byId(id),hud=el('voyage'),panel=el('vPanel'),speech=el('vSpeech');
const key='ospanov-voyage';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const random=(a,b)=>a+Math.random()*(b-a);

const STAGES=[
  {name:'Закат',sky:{night:0},hint:'Круг на воде — место, куда упадёт звезда'},
  {name:'Сумерки',sky:{night:1},hint:'Красный круг — метеор. Обходи его стороной'},
  {name:'Ливень',sky:{night:1,cloud:.85,rain:1,mist:.1},wind:true,hint:'Ветер сносит лодку, держи курс'},
  {name:'Туман',sky:{night:0,cloud:.5,mist:1},hint:'Ищи круги на воде, звёзд в тумане почти не видно'},
  {name:'Снегопад',sky:{night:0,cloud:.7,flakes:1,snow:1},ice:true,hint:'Льдины сбивают серию'},
  {name:'Звездопад',sky:{night:1,aurora:1},shower:true,hint:'Метеоров нет. Лови всё подряд!'}
];
const CALM={night:0,cloud:0,rain:0,flakes:0,mist:0,aurora:0,gust:0};
const GIFTS={
  heart:{text:'+1 ♥',ink:[1,.5,.5]},magnet:{text:'Магнит',ink:[.75,.55,1]},
  shield:{text:'Щит',ink:[.45,.95,.9]},calm:{text:'Штиль',ink:[.85,.88,1]}
};
const SAILS={
  classic:{title:'обычный',open:()=>true},
  scarlet:{title:'алый',need:'рекорд 800',open:()=>record>=800,
    sail:['#a53048 #ea5560 #ffa08c','#5b2450 #a43c64 #e47a84',{e:.5}],jib:['#8c2444 #c83e56 #f5806f','#4a1e48 #84305a #c25f78',{e:.5}]},
  gold:{title:'золотой',need:'рекорд 4000',open:()=>record>=4000,
    sail:['#c98a2e #ffcb57 #fff2ae','#8a6858 #d8a85e #ffe49c',{e:.5}],jib:['#b3702a #f0a83e #ffd97c','#775648 #bd8a52 #f0c584',{e:.5}]},
  pirate:{title:'пиратский',need:'все флаги в терминале',open:()=>typeof Console!=='undefined'&&Console.rooted,
    sail:['#14121f #24203a #4b4570','#0b0a18 #1b1830 #3d3862',{e:.6}],jib:['#8f8bab #cfcbe0 #ffffff','#5d5a82 #9a97c0 #e0def5',{e:.6}]}
};
let record=0,sail='classic';
try{
  record=Number(localStorage.getItem(key))||0;
  sail=localStorage.getItem(key+'-sail')||'classic';
}catch{}

let phase='off',opener=null,director=null;
let stage=0,loop=0,score=0,combo=0,longest=0,lives=3,lit=0,time=0,clock=0,fresh=false;
let next={},items=[],floes=[],sparks=[],notes=[],powers={},rest=0,shower=0,slow=0,quake=0,safe=0,gust=0,gustWait=6;
const boat={x:0,z:34,vx:0,vz:0,yaw:0,roll:0,y:0},keys=new Set();
let aim=null;

/* ---------- Field ---------- */
// The visible water is a trapezoid: narrow near the camera, wide at the letters.
const wide=()=>World.aspect>1.05;
const DEEP=[11,41];
const reach=z=>Math.min(wide()?27:11.5,(66-z)*Math.max(.4,.4245*World.aspect)*.74+1);
let rise=0; // the last stage looks higher, at the northern lights
function shot(){
  const x=boat.x;
  return wide()?{eye:[x*.3,16,67],to:[x*.42,3.6+rise*3.4,23],lens:46,span:.62,shift:[0,0]}
    :{eye:[x*.5,23,69],to:[x*.58,3+rise*5,24],lens:52,span:.4,shift:[0,.02]};
}
function setSky(index){
  const base={...CALM,snow:Number(hasSnow()),...STAGES[index].sky};
  World.sky({season:astro.season,hour:base.night?22:17,fraction:.82,litSide:1,goal:base});
}

/* ---------- Things in the air ---------- */
const hard=()=>stage+loop*5;
const away=(x,z)=>Math.hypot(x-boat.x,z-boat.z);
function place(near,far,attempts=14){
  for(let i=0;i<attempts;i++){
    const a=Math.random()*6.28,r=random(near,far),z=clamp(boat.z+Math.cos(a)*r,...DEEP),side=reach(z);
    const x=clamp(boat.x+Math.sin(a)*r,-side,side);
    if(away(x,z)>near*.7&&!items.some(q=>q.kind==='meteor'&&Math.hypot(q.x-x,q.z-z)<7.5))return {x,z};
  }
  return {x:random(-8,8),z:random(20,38)};
}
function drop(kind,spot){
  const meteor=kind==='meteor',speed=Math.max(1.9,3.5-.17*hard())*(meteor?.92:1)*(STAGES[stage].shower?.9:1);
  let at=spot;
  if(!at&&meteor){
    // Meteors aim at where the boat is heading, more or less.
    const near=Math.max(3,7-.35*hard()),z=clamp(boat.z+boat.vz*.6+random(-near,near),...DEEP),side=reach(z);
    at={x:clamp(boat.x+boat.vx*.6+random(-near,near),-side,side),z};
  }
  at??=place(5,Math.min(24,17*speed*.52));
  items.push({kind,...at,time:speed,age:0,y:34,turn:Math.random()*6});
}
function burst(x,y,z,ink,count=16,power=6){
  for(let i=0;i<count;i++){
    const a=Math.random()*6.28,r=random(.3,1)*power;
    sparks.push({x,y,z,vx:Math.sin(a)*r,vy:random(2,power*1.5),vz:Math.cos(a)*r,ink:i%3?ink:[1,1,.94],life:random(.4,.9),size:random(.16,.36)});
  }
}
function note(text,x,y,z,ink,size=.3){notes.push({text,x,y,z,ink,size,age:0})}
let quiet=0;
function say(text,seconds=1.1){
  speech.textContent=text;
  speech.hidden=false;
  quiet=seconds;
}

function caught(q){
  const ink=[1,.85,.42];
  if(q.kind!=='star')return gift(q);
  combo++;
  longest=Math.max(longest,combo);
  const times=1+Math.min(4,Math.floor(combo/4)),gain=10*times;
  score+=gain;
  burst(q.x,2.4,q.z,ink);
  World.splash(q.x,q.z,.9);
  note('+'+gain,boat.x,7.5,boat.z,times>2?[1,.62,.4]:[1,.95,.7],times>2?.38:.3);
  Sound.play('star',combo-1);
  if(combo%8===0)say(['Мур','Мрр!','Мяу!'][Math.floor(combo/8)%3]);
  if(STAGES[stage].shower)World.hop(Math.floor(Math.random()*World.size),6);
  else if(lit<World.size){
    World.light(lit,1);
    World.hop(lit,7);
    lit++;
    if(lit===World.size)finish();
  }
  refresh();
}
function gift(q){
  const {text,ink}=GIFTS[q.kind];
  burst(q.x,2.6,q.z,ink,22,7);
  Sound.play('gift');
  if(q.kind==='heart')lives=Math.min(3,lives+1);
  else if(q.kind==='calm')slow=6;
  else powers[q.kind]=q.kind==='magnet'?9:1;
  say(text);
  refresh();
}
function missed(q){
  World.splash(q.x,q.z,1);
  Sound.play('miss');
  if(combo>3)say('Эх…');
  combo=0;
  refresh();
}
function struck(q){
  World.splash(q.x,q.z,2.4);
  World.splash(q.x,q.z,3.6);
  burst(q.x,.5,q.z,[1,.5,.25],30,9);
  if(away(q.x,q.z)<4.7)hurt();
  else Sound.play('splash');
}
function hurt(){
  if(safe>0||phase!=='playing')return;
  safe=1.9;
  if(powers.shield){
    delete powers.shield;
    Sound.play('shield');
    burst(boat.x,2,boat.z,GIFTS.shield.ink,26,8);
    say('Щит спас');
    return refresh();
  }
  lives--;
  combo=0;
  quake=1;
  Sound.play('hit');
  hud.classList.remove('hurt');
  void hud.offsetWidth; // restart the red flash
  hud.classList.add('hurt');
  if(lit>0&&!STAGES[stage].shower){
    lit--;
    World.light(lit,0);
  }
  say('Мяу!!');
  refresh();
  if(lives<=0)over();
}
function finish(){
  const bonus=50*(1+hard());
  score+=bonus;
  rest=3;
  items=items.filter(q=>q.kind!=='meteor');
  World.fireworks(5+stage);
  for(let i=0;i<World.size;i++)setTimeout(()=>{if(phase!=='off')World.hop(i,10)},i*110);
  note('+'+bonus,0,17,6,[1,.9,.55],.62);
  Sound.play('stage');
}
function advance(){
  stage=(stage+1)%STAGES.length;
  if(!stage)loop++;
  enter();
}
function enter(){
  const s=STAGES[stage];
  lit=0;
  for(let i=0;i<World.size;i++)World.light(i,s.shower?1:0);
  items=items.filter(q=>q.kind==='star');
  next={star:.6,meteor:stage||loop?2.2:7,gift:random(5,9)};
  shower=s.shower?15:0;
  gustWait=4;gust=0;
  floes=s.ice?Array.from({length:wide()?5:3},(_,i)=>({x:random(-24,24),z:DEEP[0]+4+i*(wide()?6.4:9),speed:random(1.4,2.8)*(i%2?1:-1),size:random(1.7,2.7),turn:Math.random()*6})):[];
  setSky(stage);
  banner(s.name,s.hint);
  refresh();
}

/* ---------- Frame ---------- */
function steer(dt){
  let wx=0,wz=0;
  const ix=Number(keys.has('ArrowRight')||keys.has('KeyD'))-Number(keys.has('ArrowLeft')||keys.has('KeyA'));
  const iz=Number(keys.has('ArrowDown')||keys.has('KeyS'))-Number(keys.has('ArrowUp')||keys.has('KeyW'));
  const top=18.5;
  if(ix||iz){
    const l=Math.hypot(ix,iz);
    wx=ix/l*top;wz=iz/l*top;
    aim=null;
  }else if(aim){
    wx=(aim.x-boat.x)*4.6;wz=(aim.z-boat.z)*4.6;
    const l=Math.hypot(wx,wz);
    if(l>top){wx*=top/l;wz*=top/l}
  }
  if(phase!=='playing')[wx,wz]=[(0-boat.x)*1.2,(33-boat.z)*1.2].map(v=>clamp(v,-9,9));
  const push=52*dt,dx=wx-boat.vx,dz=wz-boat.vz,l=Math.hypot(dx,dz)||1,k=Math.min(1,push/l);
  boat.vx+=dx*k+gust*dt*21;
  boat.vz+=dz*k;
  boat.x+=boat.vx*dt;boat.z+=boat.vz*dt;
  const z=clamp(boat.z,...DEEP),side=reach(z),x=clamp(boat.x,-side,side);
  if(z!==boat.z){boat.z=z;boat.vz=0}
  if(x!==boat.x){boat.x=x;boat.vx=0}
  const speed=Math.hypot(boat.vx,boat.vz);
  if(speed>1.5){
    const turn=Math.atan2(-boat.vz,boat.vx)-boat.yaw;
    boat.yaw+=Math.atan2(Math.sin(turn),Math.cos(turn))*(1-Math.exp(-dt*7));
  }
  boat.roll+=(clamp(-dx*.02,-.24,.24)-boat.roll)*(1-Math.exp(-dt*6));
  if(speed>7&&Math.random()<dt*speed*1.6)sparks.push({x:boat.x-Math.cos(boat.yaw)*2,y:.2,z:boat.z+Math.sin(boat.yaw)*2,vx:random(-1,1),vy:random(1,2.4),vz:random(-1,1),ink:[1,.97,.94],life:.4,size:.2});
}
function play(dt){
  const s=STAGES[stage];
  time+=dt;
  safe=Math.max(0,safe-dt);
  for(const name of ['magnet'])if(powers[name]&&(powers[name]-=dt)<=0)delete powers[name];
  if(rest>0){
    if((rest-=dt)<=0)advance();
  }else if(s.shower){
    shower-=dt;
    if(shower>1.2&&(next.star-=dt)<0){drop('star');next.star=Math.max(.24,.42-.04*loop)}
    if(shower<=0&&!items.length){
      rest=1.6;
      World.fireworks(8);
      Sound.play('stage');
    }
  }else{
    const h=hard();
    if((next.star-=dt)<0){drop('star');next.star=Math.max(.85,2-.11*h)*random(.85,1.15)}
    if((next.meteor-=dt)<0){
      drop('meteor');
      // From the second half of the first round on, meteors sometimes come in pairs.
      if(h>=3&&Math.random()<Math.min(.75,.12*h-.14))next.pair=.26;
      next.meteor=Math.max(.85,3.3-.32*h)*random(.8,1.2);
    }
    if(next.pair&&(next.pair-=dt)<=0){
      next.pair=0;
      drop('meteor');
    }
    if((next.gift-=dt)<0){
      const kinds=['magnet','shield','calm'].filter(k=>!powers[k]);
      drop(lives<3&&Math.random()<.38?'heart':kinds[Math.floor(Math.random()*kinds.length)]);
      next.gift=random(12,18);
    }
  }
  // Wind comes in gusts
  if(s.wind&&(gustWait-=dt)<0){
    gust=gust?0:Math.random()<.5?-1:1;
    gustWait=gust?2.1:random(3.5,6);
    if(gust){
      Sound.play('wind');
      say(gust>0?'Ветер →':'← Ветер',1.6);
    }
    World.wind(gust);
  }
  for(const q of items){
    q.age+=dt;
    const k=Math.min(1,q.age/q.time);
    q.y=34*(1-k**1.12);
    q.left=1-k;
    if(powers.magnet&&q.kind!=='meteor'&&away(q.x,q.z)<15){
      const d=away(q.x,q.z)||1,pull=Math.min(d,11*dt);
      q.x+=(boat.x-q.x)/d*pull;q.z+=(boat.z-q.z)/d*pull;
    }
    if(q.y<4.2&&away(q.x,q.z)<(q.kind==='meteor'?2.6:3.7)){
      q.done=true;
      if(q.kind==='meteor')struck(q);
      else caught(q);
    }else if(k>=1){
      q.done=true;
      if(q.kind==='meteor')struck(q);
      else if(q.kind==='star')missed(q);
      else World.splash(q.x,q.z,1);
    }
    if(phase!=='playing')break;
  }
  items=items.filter(q=>!q.done);
  for(const f of floes){
    f.x+=f.speed*dt;f.turn+=dt*.12*Math.sign(f.speed);
    if(Math.abs(f.x)>34)f.x=-Math.sign(f.speed)*33.5;
    const d=away(f.x,f.z);
    if(d<f.size+1.5){
      const nx=(boat.x-f.x)/(d||1),nz=(boat.z-f.z)/(d||1);
      boat.vx=nx*13;boat.vz=nz*13;
      boat.x=f.x+nx*(f.size+1.6);boat.z=f.z+nz*(f.size+1.6);
      if(safe<=0){
        safe=.7;
        if(combo)say('Бум');
        combo=0;
        Sound.play('bump');
        burst(boat.x-nx*1.5,.6,boat.z-nz*1.5,[1,1,1],12,5);
        refresh();
      }
    }
  }
}
function tick(real){
  clock+=real;
  if(quiet>0&&(quiet-=real)<=0)speech.hidden=true;
  quake=Math.max(0,quake-real*2.4);
  if(phase==='paused')return;
  let dt=real;
  if(slow>0&&phase==='playing'){slow-=real;dt*=.5}
  steer(real);
  if(phase==='playing')for(let left=dt;left>0&&phase==='playing';left-=.034)play(Math.min(left,.034));
  for(const p of sparks){p.vy-=15*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.z+=p.vz*dt;p.life-=dt;if(p.y<0)p.life=0}
  sparks=sparks.filter(p=>p.life>0).slice(-260);
  for(const n of notes)n.age+=dt;
  notes=notes.filter(n=>n.age<1.3);
  rise+=((phase==='playing'&&STAGES[stage].shower?1:0)-rise)*(1-Math.exp(-real*1.2));
  compose();
}
function compose(){
  const actors=[];
  for(const q of items){
    const meteor=q.kind==='meteor',t=clock*3+q.turn;
    actors.push({mesh:q.kind,x:q.x,y:Math.max(.4,q.y),z:q.z,yaw:meteor?t:Math.sin(t)*.9,pitch:meteor?t*1.3:0,roll:meteor?0:.16*Math.sin(t*.8),size:meteor?1.7:q.kind==='star'?1.35:1.1});
    actors.push(meteor?{mesh:'alarm',x:q.x,y:.14,z:q.z,yaw:-clock*2,size:4.5*(.94+.08*Math.sin(clock*(9+14*(1-q.left))))}
      :{mesh:'ring',x:q.x,y:.13,z:q.z,yaw:clock*1.4,size:1.5+5*q.left});
  }
  for(const f of floes)actors.push({mesh:'floe',x:f.x,y:.04+.05*Math.sin(clock*1.3+f.z),z:f.z,yaw:f.turn,size:f.size});
  Object.assign(director,{actors,shot:shot(),shake:quake*quake*1.4,hidden:safe>0&&phase==='playing'&&clock%.2<.09});
  if(quiet>0){
    const p=World.project([boat.x,8.5,boat.z]);
    if(p)speech.style.transform=`translate(${Math.round(p.x)}px,${Math.round(p.y)}px) translate(-50%,-100%)`;
  }
}
function label(sprite,n){
  const cols=n.text.length*4-1,fade=Math.min(1,(1.3-n.age)*2.4),y=n.y+3*(1-Math.exp(-n.age*3));
  for(const [shift,ink] of [[.5,[.17,.08,.22]],[0,n.ink]])[...n.text].forEach((ch,i)=>{
    const cells=Blocks.tiny[ch];
    for(let q=0;cells&&q<15;q++)if(cells[q]==='1')sprite([n.x,y,n.z],(i*4+q%3-cols/2+.5+shift)*n.size,(2-Math.floor(q/3)-shift)*n.size,n.size,n.size,ink,fade);
  });
}
function paint(sprite){
  const t=clock;
  for(const q of items){
    const meteor=q.kind==='meteor',ink=meteor?[1,.42,.16]:q.kind==='star'?[1,.78,.34]:GIFTS[q.kind].ink,at=[q.x,Math.max(.5,q.y),q.z];
    sprite(at,0,0,meteor?8:6.5,meteor?8:6.5,ink,.55,1);
    for(let i=1;i<(meteor?11:8);i++){
      const s=(meteor?.95:.5)*(1-i/13);
      sprite(at,Math.sin(i*5+t*13)*.3*i*.35,.7+i*(meteor?.72:.62),s,s,i<3?[1,.95,.75]:ink,.85-i*.075);
    }
    // A dotted line shows where it will land.
    for(let y=1.2;y<at[1]-1.5;y+=1.7)sprite([q.x,y,q.z],0,0,.15,.5,ink,.34);
    sprite([q.x,.4,q.z],0,0,4+3*(1-q.left),2.4,ink,.3+.3*(1-q.left),1);
  }
  for(const p of sparks)sprite([p.x,p.y,p.z],0,0,p.size,p.size,p.ink,Math.min(1,p.life*3));
  for(const n of notes)label(sprite,n);
  const hull=[boat.x,2.4,boat.z];
  if(powers.shield){
    for(let i=0;i<22;i++){
      const a=i/22*6.28+t*1.2;
      sprite(hull,Math.sin(a)*4.4,1+Math.cos(a)*4.4,.34,.34,GIFTS.shield.ink,.75+.25*Math.sin(t*5+i));
    }
    sprite(hull,0,1,11,11,GIFTS.shield.ink,.28,1);
  }
  if(powers.magnet)for(let i=0;i<14;i++){
    const k=(t*.8+i/14)%1,a=i*2.4;
    sprite([boat.x+Math.sin(a)*12*(1-k),.5+2*k,boat.z+Math.cos(a)*12*(1-k)],0,0,.24,.24,GIFTS.magnet.ink,k);
  }
  if(slow>0)for(let i=0;i<10;i++)sprite([boat.x+Math.sin(i*.63+t)*5,3+Math.sin(i*2+t)*2,boat.z+Math.cos(i*.63+t)*5],0,0,.22,.22,[.9,.92,1],.6);
  if(gust)for(let i=0;i<26;i++){
    const x=((i*37.7+t*46*gust)%80+80)%80-40;
    sprite([x,2+i*13.3%17,10+i*7.7%38],0,0,4.5,.1,[1,1,1],.4);
  }
  // Where the pointer sends the boat
  if(aim&&phase==='playing'&&away(aim.x,aim.z)>2.4)for(let i=0;i<4;i++)sprite([aim.x+Math.sin(i*1.57+t*2)*.9,.2,aim.z+Math.cos(i*1.57+t*2)*.9],0,0,.3,.3,[1,.97,.9],.8);
}

/* ---------- Screen ---------- */
let shown='';
function refresh(){
  const times=1+Math.min(4,Math.floor(combo/4)),state=[score,times,combo,lives,lit,World.size,phase].join();
  if(state===shown)return;
  shown=state;
  el('vScore').innerHTML=Blocks.svg(String(score))+`<span class="sr">Счёт ${score}</span>`;
  el('vTimes').innerHTML=times>1?Blocks.svg('×'+times):'';
  el('vStreak').style.setProperty('--full',combo?(combo%4||(times>4?4:0))/4:0);
  const hearts=el('vLives');
  hearts.setAttribute('aria-label','Осталось жизней: '+lives+' из 3');
  [...hearts.children].forEach((heart,i)=>heart.classList.toggle('empty',i>=lives));
  // On a narrow screen the whole name does not fit, so it is repeated here.
  el('vWord').innerHTML=[...World.word].filter(ch=>ch!==' ').map((ch,i)=>`<span class="${i<lit||STAGES[stage].shower?'lit':''}">${Blocks.svg(ch)}</span>`).join('');
}
let bannerTimer;
function banner(title,hint){
  clearTimeout(bannerTimer);
  const box=el('vBanner');
  box.innerHTML=Blocks.svg(title)+'<p></p>';
  box.querySelector('p').textContent=hint;
  box.hidden=false;
  el('vLive').textContent=title+'. '+hint;
  if(!still.matches)box.animate([{opacity:0,transform:'translateY(-12px)'},{opacity:1,transform:'none'}],{duration:260,easing:'ease-out'});
  bannerTimer=setTimeout(()=>box.hidden=true,3600);
}
function sheet(title,lines,button){
  el('vTitle').innerHTML=`<span class="sr">${title}</span>${Blocks.svg(title)}`;
  el('vText').replaceChildren(...lines.map(text=>{
    const p=document.createElement('p');
    p.textContent=text;
    return p;
  }));
  el('vPlay').textContent=button;
  el('vBanner').hidden=true;
  panel.hidden=false;
  hud.classList.add('resting');
  el('vPlay').focus({preventScroll:true});
}
function dress(){
  const {sail:main,jib,open}=SAILS[sail]||SAILS.classic;
  World.dress(main&&open()?{sail:main,jib}:null);
}

/* ---------- Flow ---------- */
function open(from=document.activeElement){
  if(phase!=='off')return;
  if(!live)return openArcade();
  opener=from;
  phase='ready';
  Object.assign(boat,World.helm,{vx:0,vz:0,roll:0,y:0});
  items=[];floes=[];sparks=[];notes=[];powers={};
  score=combo=longest=lit=loop=stage=0;lives=3;slow=quake=safe=gust=0;aim=null;
  director={tick,paint,boat,actors:[],shot:shot(),shake:0};
  World.reduce(false);
  World.direct(director);
  document.body.classList.add('playing');
  shelter();
  hud.hidden=false;
  shown='';
  refresh();
  setSky(0);
  for(let i=0;i<World.size;i++)World.light(i,0);
  const touch=matchMedia('(pointer:coarse)').matches;
  sheet('Поймай звезду',[
    'Веди лодку к кругам на воде: туда упадут звёзды. Каждая зажигает одну букву.',
    'Зажжёшь все — начнётся новый этап. Красный круг — метеор, он отнимает жизнь и гасит букву.',
    touch?'Веди пальцем по воде.':'Мышь, стрелки или WASD. Пауза — пробел.'
  ],'Играть');
}
function start(){
  Sound.play('tick');
  panel.hidden=true;
  hud.classList.remove('resting');
  if(phase==='paused'){
    phase='playing';
    return hud.focus({preventScroll:true});
  }
  items=[];floes=[];powers={};
  score=combo=longest=loop=stage=0;lives=3;time=0;slow=safe=rest=0;fresh=false;aim=null;
  phase='playing';
  enter();
  // The first star is an easy one.
  drop('star',{x:clamp(boat.x+6,-9,9),z:30});
  next.star=2.4;
  hud.focus({preventScroll:true});
}
function pause(){
  if(phase!=='playing')return;
  phase='paused';
  keys.clear();
  sheet('Пауза',['Счёт '+score+' · этап «'+STAGES[stage].name+'»'],'Продолжить');
}
function over(){
  phase='over';
  keys.clear();
  fresh=score>record;
  const before=Object.keys(SAILS).filter(name=>SAILS[name].open());
  if(fresh){
    record=score;
    try{localStorage.setItem(key,String(record))}catch{}
  }
  const opened=Object.keys(SAILS).filter(name=>SAILS[name].open()&&!before.includes(name));
  World.wind(0);
  setTimeout(()=>{
    if(phase!=='over')return;
    Sound.play('over');
    const lines=['Счёт '+score+' · рекорд '+record,'Лучшая серия — '+longest+' · этап «'+STAGES[stage].name+'»'+(loop?', круг '+(loop+1):'')];
    if(opened.length){
      sail=opened.at(-1);
      try{localStorage.setItem(key+'-sail',sail)}catch{}
      dress();
      lines.push('Открыт '+SAILS[sail].title+' парус! Сменить его можно в терминале командой sail.');
    }
    sheet(fresh?'Рекорд!':'Конец игры',lines,'Ещё раз');
    el('vLive').textContent=lines.join('. ');
  },900);
}
function close(){
  if(phase==='off')return;
  phase='off';
  keys.clear();
  hud.hidden=speech.hidden=true;
  document.body.classList.remove('playing');
  for(let i=0;i<World.size;i++)World.light(i,null);
  World.wind(0);
  World.direct(null);
  World.reduce(still.matches);
  syncSky();
  shelter();
  // The header takes a moment to become visible again.
  setTimeout(()=>opener?.focus?.({preventScroll:true}),80);
}

/* ---------- Input ---------- */
function point(e){
  if(phase!=='playing'||!e.isPrimary)return;
  const touch=e.pointerType!=='mouse';
  // A finger covers the boat, so steer a little above it.
  aim=World.water(e.clientX/innerWidth*2-1,1-e.clientY/innerHeight*2+(touch?.16:0));
  if(!aim)return;
  aim.z=clamp(aim.z,...DEEP);
  aim.x=clamp(aim.x,-reach(aim.z),reach(aim.z));
}
hud.addEventListener('pointerdown',e=>{
  if(e.target.closest('button'))return;
  if(phase==='playing')point(e);
});
hud.addEventListener('pointermove',point);
for(const name of ['wheel','touchmove'])hud.addEventListener(name,e=>{if(!e.target.closest('.sheet'))e.preventDefault()},{passive:false});
const STEER=['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','KeyA','KeyD','KeyW','KeyS'];
addEventListener('keydown',e=>{
  if(phase==='off'||e.ctrlKey||e.altKey||e.metaKey)return;
  if(STEER.includes(e.code)){
    e.preventDefault();
    if(phase==='playing')keys.add(e.code);
  }else if(e.code==='Escape'||e.code==='KeyP'){
    e.preventDefault();
    if(phase==='playing')pause();
    else if(e.code==='Escape')close();
    else if(phase==='paused')start();
  }else if(e.code==='Space'&&phase==='playing'&&!e.target.closest?.('button')){
    e.preventDefault();
    pause();
  }else if(e.code==='KeyM')mute();
  else if(e.code==='Tab'){
    // Keep the focus inside the game.
    const stops=[...hud.querySelectorAll('button')].filter(b=>b.offsetParent),i=stops.indexOf(document.activeElement);
    e.preventDefault();
    stops[(i+(e.shiftKey?-1:1)+stops.length)%stops.length]?.focus();
  }else if(['PageUp','PageDown','Home','End'].includes(e.code))e.preventDefault();
});
addEventListener('keyup',e=>keys.delete(e.code));
addEventListener('blur',pause);
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
function mute(){
  const muted=Sound.toggle(),button=el('vSound');
  button.setAttribute('aria-pressed',String(!muted));
  button.title=muted?'Включить звук (M)':'Выключить звук (M)';
}
el('vSound').setAttribute('aria-pressed',String(!Sound.muted));
el('vSound').onclick=mute;
el('vPause').onclick=()=>phase==='playing'?pause():phase==='paused'&&start();
el('vPlay').onclick=start;
el('vExit').onclick=el('vLeave').onclick=close;

return {
  open,close,dress,
  get active(){return phase!=='off'},
  get record(){return record},
  // Sails for the terminal: what is open and what is hoisted
  sails:()=>Object.entries(SAILS).map(([name,s])=>({name,title:s.title,open:s.open(),need:s.need,current:name===sail})),
  hoist(name){
    if(!SAILS[name]?.open())return false;
    sail=name;
    try{localStorage.setItem(key+'-sail',name)}catch{}
    dress();
    return true;
  }
};
})();
