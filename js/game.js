'use strict';
// Поймай звезду. The game world is always 400 × 224 logical pixels.
// The same sky as over the lake, scaled to the horizon of the game.
function skyLighting(night){
  const arc=(astro.hour-12)*Math.PI/12;
  const high=Math.abs(Math.cos(arc));
  const offset=Math.sin(arc)*(night?-1:1);
  const tint=(from,to)=>'rgb('+from.map((v,i)=>Math.round(v+(to[i]-v)*high)).join(',')+')';
  const colors=night ? [tint([49,34,81],[12,17,46]),'#282358','#524486','#c87ba2'] :
    [tint([255,163,145],[145,203,244]),tint([255,209,175],[235,229,226]),'#ffe1ae','#ffad78'];
  return {high,offset,colors};
}
function paintDisc(box,disc,radius,light){
  // Project the illuminated hemisphere onto each horizontal chord of the disc.
  const litRight=astro.moon.growing !== (place?.lat<0);
  for(let y=-radius;y<=radius;y++){
    const dx=Math.floor(Math.sqrt(radius*radius-y*y));
    const length=2*dx+1,lit=Math.round(length*disc.light);
    if(lit<length)box(disc.x-dx,disc.y+y,length,1,'#37345b');
    box(disc.x-dx+(litRight?length-lit:0),disc.y+y,lit,1,light);
  }
}
const drops=Array.from({length:520},()=>[Math.random(),Math.random(),Math.random()]);
function clearNight(night){
  return night&&mode===0&&(!autoWeather||report?.weather_code===0);
}
function precipitation(pixel,w,h,clock){
  if(mode!==1&&mode!==2)return;
  const rain=mode===1,scale=h/360;
  if(rain)pixel(0,0,w,h,'#2e366040');
  for(let i=0;i<Math.min(drops.length,w*.85*scale);i++){
    const [a,b,s]=drops[i];
    const y=(360*b+clock*(s+.6)*(rain?145:22))%360*scale;
    const x=cycle(a*w+(rain?-y*.15:6*Math.sin(clock+s*31)),w);
    if(rain){
      const len=Math.round(4*scale);
      pixel(x,y,1,len,'#ebfaff75');
      pixel(x-1,y+len,1,Math.round(3*scale),'#ebfaff55');
    }else{
      const size=s>.86?2:1;
      pixel(x,y,size,size,'#fff9edcf');
    }
  }
}

const field=byId('field'),play=byId('play');
const pen=field.getContext('2d');
const notice=byId('notice'),combo=byId('combo'),hint=byId('hint');
const controls=hint.textContent,keys=new Set();
const limit=(v,min,max)=>Math.max(min,Math.min(max,v));
const sea=156,deck=191;
let round,gameFrame,previous,record=0;
try{record=Number(localStorage.getItem('ospanov-stars'))||0}catch{}
function rect(g,x,y,w,h,color){
  g.fillStyle=color;
  g.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h));
}
function halo(g,x,y,r,color){
  const glow=g.createRadialGradient(x,y,0,x,y,r);
  glow.addColorStop(0,color);
  glow.addColorStop(1,color.slice(0,7)+'00');
  rect(g,x-r,y-r,r*2,r*2,glow);
}

// Rebuild the game backdrop only when the site refreshes its sky or forecast.
function makeLake(){
  const night=document.body.classList.contains('night');
  const {high,offset,colors}=skyLighting(night);
  const choose=(day,dark)=>night?dark:day;
  const lit=night||mode===1||mode===4,winter=hasSnow();
  const bg=document.createElement('canvas');
  bg.width=400;bg.height=224;
  const g=bg.getContext('2d');
  let seed=522;
  const rand=()=>(seed=seed*16807%2147483647)/2147483647;
  function band(y,h,colors){
    const grad=g.createLinearGradient(0,y,0,y+h);
    colors.forEach((color,i)=>grad.addColorStop(i/(colors.length-1),color));
    rect(g,0,y,400,h,grad);
  }
  band(0,sea,[...colors,choose('#ffa57e','#ffc691')]);
  // Keep the terrain seed independent of the number of visible stars and clouds.
  for(let i=0;i<180;i++){
    const x=rand()*400,y=rand()*112,color=rand()>.6?'#ffefcd9f':'#ffd8ef52';
    if(clearNight(night))rect(g,x,y,1,1,color);
  }
  const disc={x:Math.round(200+108*offset),y:Math.round(73-36*high),light:orb.light};
  const radius=night?15:18;
  g.globalAlpha=(.15+.85*disc.light)*(mode===0?1:.58);
  halo(g,disc.x,disc.y,60,choose('#fff8bcf5','#ffc98d89'));
  g.globalAlpha=mode===0 ? 1 : mode===4 ? .55 : .68;
  paintDisc((...args)=>rect(g,...args),disc,radius,choose('#fffbd0','#fff1bf'));
  if(night){
    for(const [x,y,r] of [[-8,-5,3],[-5,-9,2],[8,1,2],[3,9,2]]){
      rect(g,disc.x+x-r,disc.y+y-r+1,2*r,2*r-2,'#b96a992c');
      rect(g,disc.x+x-r+1,disc.y+y-r,2*r-2,2*r,'#b96a992c');
    }
  }
  g.globalAlpha=1;
  for(let i=0;i<18;i++){
    const x=rand()*400,y=64+rand()*43,size=rand()*40+14;
    const color=choose('#fff7dc71','#ffafbe33');
    rect(g,x,y,size,2,color);
    rect(g,x+8,y-2,size*.52,2,color);
    rect(g,x-5,y+3,size*.7,1,choose('#fffadd85','#ffc3b951'));
  }
  function ridge(peaks,color,shade,snow){
    for(let i=1;i<peaks.length;i++){
      const [x0,y0]=peaks[i-1],[x1,y1]=peaks[i];
      for(let x=x0;x<x1;x++){
        const y=Math.round(y0+(y1-y0)*(x-x0)/(x1-x0)+Math.sin(x*.45)+rand()*2);
        rect(g,x,y,1,sea-y,color);
        if(y0>y1)rect(g,x,y,1,Math.max(1,(x1-x)*.52+rand()*3),shade);
        const ice=(winter?108:101)-y+Math.sin(x)*3;
        if(snow&&ice>0)rect(g,x,y,1,ice*.6,y0>y1?choose('#fff5de','#f5acc1'):choose('#f9d5cb','#ac81b1'));
      }
    }
  }
  ridge([[0,87],[43,118],[91,85],[105,100],[116,94],[172,134],[207,110],[221,115],[259,83],[309,124],[344,93],[400,109]],choose('#e89084','#624c89'),choose('#ffae8e','#90548e'),true);
  ridge([[0,89],[60,116],[90,107],[146,140],[188,124],[239,145],[261,130],[282,134],[350,107],[400,110]],choose('#b86578','#413777'),choose('#d77779','#554381'));
  ridge([[0,111],[42,127],[62,124],[137,151],[214,138],[272,152],[321,139],[382,116],[400,107]],choose('#804468','#2b2959'),choose('#995270','#363064'));
  const pineInk=choose('#4e3155','#171a3b'),snow=choose('#fff1df','#bbbce4');
  function pine(x,y,h){
    rect(g,x,y-h,1,h,pineInk);
    for(let j=2;j<h-2;j++){
      const w=Math.floor(j*.22*(.72+(j%5)/9));
      rect(g,x-w,y-h+j,w*2+1,1,pineInk);
      if(winter&&j%5===3&&w>0)rect(g,x-w,y-h+j,Math.max(1,w),1,snow);
    }
  }
  for(let x=0;x<400;x++){
    const d=Math.min(x,399-x);
    if(d>112)continue;
    const y=Math.floor(133+Math.sqrt(d)*2+Math.sin(x*.19)*1.8);
    rect(g,x,y,1,sea-y,choose('#563359','#191b40'));
    if(winter)rect(g,x,y,1,2,snow);
    if(d<90&&rand()<.21)pine(x,y+1,Math.round((1-d/96)*(19+rand()*27)));
  }
  // Wood cabin, pier, and a striped lighthouse.
  const roof=choose('#773949','#1b1937');
  rect(g,41,134,22,13,choose('#ac5353','#351d40'));
  for(let i=0;i<10;i++){
    rect(g,50-i,125+i,5+i*2,2,roof);
    if(winter){
      rect(g,49-i,124+i,4,2,choose('#dfc7cb','#8787be'));
      rect(g,52+i,124+i,4,2,snow);
    }
  }
  rect(g,58,125,3,8,roof);
  if(winter)rect(g,58,124,3,1,snow);
  rect(g,50,129,4,3,'#ffe093');
  rect(g,44,138,5,5,'#ffbe6e');
  rect(g,55,138,5,5,'#ffcc75');
  rect(g,46,138,1,5,'#87405a');
  rect(g,57,138,1,5,'#87405a');
  rect(g,57,150,47,2,choose('#59304e','#171539'));
  if(winter)rect(g,57,149,47,1,snow);
  for(let x=67;x<105;x+=12)rect(g,x,149,2,7,'#181633');
  for(let y=0;y<28;y++){
    const w=4+Math.floor(y/10);
    const stripe=y>=9&&y<16;
    rect(g,355-w,112+y,w*2,1,stripe?choose('#bf515a','#aa4857'):choose('#dcae9f','#b397b1'));
    rect(g,355-w,112+y,w-1,1,stripe?'#eb7261':'#ffe0bd');
  }
  rect(g,348,111,14,3,'#221d41');
  rect(g,350,103,10,8,'#371d41');
  rect(g,351,104,8,6,lit?'#fff7b1':'#9bd6e7');
  for(let j=0;j<6;j++)rect(g,354-j,98+j,j*2+2,1,choose('#a44653','#2a1f42'));
  rect(g,354,95,1,4,'#221d41');
  rect(g,354,130,2,5,'#ffb873');
  band(sea,224-sea,night?['#785591','#473b7c','#292d5d','#131935']:
    ['#ffb783','#ea8a81','#c36a7c','#79466b']);
  for(let i=0;i<260;i++){
    const x=rand()*400,y=sea+rand()*68;
    rect(g,x,y,rand()*17+1,1,rand()>.4?choose('#77345335','#14153940'):choose('#fff5c75a','#bfb2ff20'));
  }
  for(let i=0;i<32;i++){
    const y=sea+rand()*23;
    rect(g,0,y,(180-y)*rand()*4,1,choose('#84375365','#14153980'));
    rect(g,400-(180-y)*rand()*4,y,93,1,choose('#84375365','#14153980'));
  }
  if(mode===2||mode===3||mode===4)rect(g,0,0,400,224,choose('#536d9238','#73749536'));
  return {bg,night,lit,disc,weather:mode};
}
let lake;
const weatherIcons=[
  'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0',
  'M6 15a4 4 0 0 1 0-8 6 6 0 0 1 11.5 1A3.5 3.5 0 0 1 18 15M9 14l-2 5m6-4-2 6m6-5-2 4',
  'M12 2v20M4 7l16 10M4 17 20 7M9 4l3 3 3-3M9 20l3-3 3 3M4 11l4-1-1-4m10 12-1-4 4-1m0-2-4-1 1-4M7 18l1-4-4-1',
  'M6 18a4 4 0 0 1 0-8 6 6 0 0 1 11.5 0A4 4 0 0 1 18 18Z',
  'M5 6h14M2 10h16M6 14h16M4 18h13'
];
function refreshLake(opening=false){
  const next=makeLake();
  if(!opening&&lake&&!still.matches&&(lake.night!==next.night||lake.weather!==mode)&&
     (round.phase==='playing'||round.phase==='ready')){
    next.previous=lake.bg;
    next.changedAt=performance.now();
  }
  lake=next;
  const button=byId('gameSky'),time=byId('localTime').textContent;
  const label=time+' · '+(lake.night?'Ночь':'День')+' · '+weatherNames[mode]+' — настроить время и погоду';
  button.title=label;
  button.setAttribute('aria-label',label);
  button.querySelector('time').textContent=time;
  button.querySelector('path').setAttribute('d',lake.night&&mode===0?
    theme.querySelector('.moon path').getAttribute('d'):weatherIcons[mode]);
  renderGame();
}
function lakePixel(x,y,w,h,color){rect(pen,x,y,w,h,color)}
function drawLakeWeather(t,night){
  const fog=mode===4,cloudy=mode===1||mode===2||mode===3;
  const count=fog?23:cloudy?27:7;
  const haze=night?'#d6ccff':'#fffaf1';
  for(let i=0;i<count;i++){
    const x=cycle(i*179+t*(2+i%4),560)-116;
    const y=fog?119+i*23%56:12+i*43%75;
    const w=fog?126:cloudy?52+i*17%49:26+i*19%33;
    pen.globalAlpha=(fog ? .12 : cloudy ? .19 : .26)*(night ? .55 : 1);
    lakePixel(x,y,w,fog?6:4,haze);
    lakePixel(x+11,y-3,w-26,3,haze);
    if(!fog)lakePixel(x+18,y-6,w*.32,3,haze);
  }
  pen.globalAlpha=1;
  precipitation(lakePixel,400,224,t);
  if(mode===1){
    // Small ripples where the rain meets the water.
    for(let i=0;i<42;i++){
      const age=cycle(t*1.75+i*.383,1),x=i*113%400,y=sea+3+i*29%62;
      const width=Math.floor(age*6)+1;
      pen.globalAlpha=(1-age)*.68;
      lakePixel(x-width,y,2*width+1,1,'#e4f5ff');
      if(age<.3)lakePixel(x,y-2,1,1,'#fff');
    }
    pen.globalAlpha=1;
  }
}
function drawLake(t){
  const {night,lit,disc}=lake;
  pen.drawImage(lake.bg,0,0);
  if(lake.previous){
    const fade=limit((performance.now()-lake.changedAt)/700,0,1);
    pen.globalAlpha=1-fade;
    pen.drawImage(lake.previous,0,0);
    pen.globalAlpha=1;
    if(fade===1)lake.previous=null;
  }
  if(clearNight(night)){
    for(let i=0;i<38;i++){
      const x=i*139%399,y=i*59%94+6;
      const a=Math.sin(t*2+i*2.34);
      if(a<0||Math.hypot(x-disc.x,y-disc.y)<18)continue;
      pen.globalAlpha=a*.8;
      lakePixel(x-1,y,3,1,'#fff6ec');
      lakePixel(x,y-1,1,3,'#fff6ec');
    }
    const streak=cycle(t,7);
    if(streak<1){
      pen.globalAlpha=Math.sin(streak*Math.PI)*.7;
      for(let j=0;j<20;j++)lakePixel(338-streak*104+j,12+streak*65-j*.6,1,1,j<6?'#fff7d6':'#ffca9fa0');
    }
  }
  if(lit){
    const beam=105+Math.sin(t*.8)*24;
    pen.globalAlpha=.09+.06*Math.sin(t*.8);
    for(let i=0;i<100;i++){
      const f=i/100;
      lakePixel(351-i,106+(beam-106)*f-f*10,1,1+20*f,'#ffe29b');
    }
    pen.globalAlpha=1;
    halo(pen,355,107,16+Math.sin(t*2)*3,'#ffd886bf');
    halo(pen,52,140,19,'#ff94586a');
  }
  const lights=[disc.x,52,354];
  for(let i=0;i<96;i++){
    const y=i*31%67,side=lit?i%3:0;
    const x=lights[side]+Math.sin(i*109+t*1.5)*(6+y*.26);
    const strength=side?1:(.16+.84*disc.light)*(mode===0?1:.45);
    pen.globalAlpha=(.38+.2*Math.sin(t*3+i*21))*(1-y/82)*strength;
    lakePixel(x,sea+y,3+i*17%10,1,side===0?'#fff1c0':'#ff9268');
  }
  pen.globalAlpha=1;
  drawLakeWeather(t,night);
}

const loot={
  star:{colors:['#ffbc38','#ffed74','#fffcdc','#ff9040'],art:[
    '......1......','.....121.....','.....231.....','....23321....','1111233221111',
    '1223332222221','.12222222221.','..122222221..','...2222222...',
    '..122211221..','..1221.1221..','..114...411..','..4.......4..']},
  gem:{colors:['#279dce','#28e9d5','#cafffa','#7affed'],art:[
    '...4444444...','..433334442..','.43334444222.','4333444422222','3333333333334',
    '.24444222221.','..244422221..','...2442221...','....24221....','.....221.....','......1......']},
  fire:{colors:['#ff5548','#ff9845','#ffe073','#872e54','#491e47'],art:[
    '.........1...','.....1..11...','.....1.121...','....112221.1.','..1.12232111.',
    '..1123322211.','.12233233221.','.123244432221','1232444444321','1224455444421',
    '1244555544421','1244555554421','.12445554421.','..124444421..','...1222221...','.....111.....']}
};
function drawDrop(item,t){
  const {x,y,kind}=item;
  const {colors,art}=loot[kind];
  const glow=kind==='star'?'#ffb332':kind==='gem'?'#36ffdc':'#ff4928';
  if(!still.matches){
    for(let i=0;i<8;i++){
      const d=cycle(i*11+t*32,29);
      pen.globalAlpha=.85-d/36;
      rect(pen,x+Math.sin(i*7)*5,y-d-3,i%2+1,2,glow);
    }
    pen.globalAlpha=1;
  }
  halo(pen,x,y,17+2*Math.cos(t*5+x),glow+'80');
  const ox=Math.round(x)-6,oy=Math.round(y-art.length/2);
  // Keep pickups visible even against sunlit clouds and pale snow.
  if(!lake.night){
    art.forEach((row,j)=>{
      const first=row.search(/[^.]/),width=row.replace(/^\.+|\.+$/g,'').length;
      rect(pen,ox+first-1,oy+j-1,width+2,3,'#642f49');
    });
  }
  art.forEach((row,j)=>{
    for(let i=0;i<row.length;i++)if(row[i]!=='.')rect(pen,ox+i,oy+j,1,1,colors[row[i]-1]);
  });
  if(kind!=='fire'&&Math.sin(t*4+x)>.55){
    rect(pen,x-6,y-4,5,1,'#fff');
    rect(pen,x-4,y-6,1,5,'#fff');
  }
}
function drawBoat(t){
  const x=Math.round(round.x),y=deck+Math.round(Math.sin(t*3));
  const wood='#482044';
  for(let i=0;i<10;i++){
    const drift=cycle(i*37+t*18,21);
    pen.globalAlpha=.7-drift/30;
    rect(pen,x+(i%2?1:-1)*(16+drift),y+7+i%4,4+i%5,1,'#a3e8f4');
  }
  pen.globalAlpha=1;
  rect(pen,x-22,y+8,45,2,'#18173d');
  rect(pen,x-16,y+12,27,1,'#fb8c6380');
  if(round.shield>0&&!still.matches&&Math.sin(t*24)<0)pen.globalAlpha=.55;
  rect(pen,x-5,y-30,2,31,wood);
  for(let j=0;j<5;j++)rect(pen,x-13+j,y-30+j+Math.sin(t*6+j*.6),9-j,1,'#ff6660');
  for(let j=0;j<19;j++){
    const w=Math.floor(j*.8)+1;
    rect(pen,x-3,y-24+j,w,1,j>15?'#71c5c3':'#fef2c3');
    if(j>6)rect(pen,x-7-(j-6)*.8,y-24+j,Math.ceil((j-6)*.8),1,j>15?'#358eac':'#6ce6db');
  }
  // The ship's cat blinks and flicks its tail.
  rect(pen,x+9,y-9,9,10,'#241938');
  rect(pen,x+9,y-12,2,3,'#241938');
  rect(pen,x+16,y-12,2,3,'#241938');
  rect(pen,x+17,y-4,4,2,'#241938');
  rect(pen,x+20,y-7+Math.sin(t*5),2,4,'#241938');
  if(t%3.2<3)for(const i of [11,15])rect(pen,x+i,y-7,1,2,'#ffe37a');
  rect(pen,x+11,y-4,5,1,'#ff755c');
  rect(pen,x-24,y,48,3,wood);
  rect(pen,x-23,y,46,2,'#ffe194');
  for(let j=0;j<6;j++){
    rect(pen,x-22+j*1.5,y+3+j,44-j*3,1,j===0?'#823552':j<4?'#e96e50':wood);
  }
  for(let i=-12;i<=12;i+=6)rect(pen,x+i,y+4,2,2,'#ffc77b');
  rect(pen,x-22,y-7,4,7,wood);
  rect(pen,x-21,y-6,2,4,'#fff1a4');
  halo(pen,x-20,y-4,9,'#ffb141cc');
  pen.globalAlpha=1;
}
function renderGame(){
  const t=still.matches?0:round.time;
  drawLake(t);
  for(const item of round.items)drawDrop(item,t);
  drawBoat(t);
  for(const p of round.sparks){
    pen.globalAlpha=Math.min(1,p.life*3);
    if(p.text){
      pen.textAlign='center';pen.font='bold 11px Consolas, monospace';
      pen.fillStyle='#171330';pen.fillText(p.text,Math.round(p.x)+1,Math.round(p.y)+1);
      pen.fillStyle=p.color;pen.fillText(p.text,Math.round(p.x),Math.round(p.y));
    }else rect(pen,p.x,p.y,2,2,p.color);
  }
  pen.globalAlpha=1;
}

function boost(){
  return 1+Math.min(3,Math.floor(round.streak/3));
}
function updateStats(){
  const {points,level,lives,streak}=round;
  byId('score').textContent=points;
  byId('level').textContent=level;
  byId('best').textContent=record;
  const hearts=byId('lives');
  if(!hearts.firstChild){
    hearts.innerHTML='<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 2h4v2h4V2h4v2h2v5h-2v2h-2v2h-2v2H6v-2H4v-2H2V9H0V4h2z"/></svg>'.repeat(3);
  }
  hearts.setAttribute('aria-label','Осталось жизней: '+lives+' из 3');
  [...hearts.children].forEach((heart,i)=>heart.classList.toggle('empty',i>=lives));
  combo.hidden=streak<2;
  combo.textContent='Серия '+streak+(boost()>1?'  ×'+boost():'');
}
function resetRound(){
  round={time:0,phase:'ready',points:0,high:record,level:1,lives:3,streak:0,stars:0,
    x:200,target:200,prevX:200,shield:0,next:0,wave:0,items:[],sparks:[]};
  notice.hidden=true;
  hint.textContent=controls;
  updateStats();
}
function openArcade(from=launchGame){
  if(game.open||document.querySelector('dialog.exiting'))return;
  resetRound();
  play.textContent='Играть';
  round.items=[{kind:'star',x:90,y:58},{kind:'gem',x:154,y:101},
    {kind:'star',x:212,y:135},{kind:'fire',x:271,y:85},{kind:'star',x:356,y:54}];
  openPanel(game,from);
  if(live)World.pause();
  refreshLake(true);
  previous=performance.now();
  if(!still.matches)gameFrame=requestAnimationFrame(gameLoop);
}
byId('closeGame').onclick=()=>closePanel(game);
function stopRound(){
  cancelAnimationFrame(gameFrame);
  keys.clear();
  round.target=round.x;
}
function pauseGame(){
  if(!game.open||round.phase!=='playing'||game.matches('.exiting'))return;
  stopRound();
  round.phase='paused';
  play.textContent='Продолжить';
  hint.textContent=controls;
  showNotice('Пауза','Нажми «Продолжить» или пробел');
}
function showNotice(title,subtitle){
  notice.querySelector('b').textContent=title;
  notice.querySelector('span').textContent=subtitle;
  notice.hidden=false;
  if(!still.matches)notice.animate([{opacity:0},{opacity:1}],{duration:200});
}
function startRound(){
  if(game.matches('.exiting'))return;
  if(round.phase==='playing')return pauseGame();
  stopRound();
  if(round.phase!=='paused')resetRound();
  round.phase='playing';
  notice.hidden=true;
  play.textContent='Пауза';
  hint.textContent='Три звезды подряд дают множитель ×2';
  field.focus({preventScroll:true});
  previous=performance.now();
  gameFrame=requestAnimationFrame(gameLoop);
}
play.onclick=startRound;
function spawnWave(){
  const r=round;
  r.wave++;
  const stage=Math.min(10,r.level-1);
  const speed=68+stage*9;
  r.next=1.56-stage*.083;
  // Leave enough time to cross between waves even with keyboard controls.
  const reach=330*r.next*.73;
  const left=Math.max(26,r.prevX-reach),right=Math.min(374,r.prevX+reach);
  const x=left+Math.random()*(right-left);
  r.prevX=x;
  const bonus=r.wave%5===0;
  function drop(kind,base){
    r.items.push({kind,base,x:base,y:-10,speed,drift:Math.random()*Math.PI*2});
  }
  drop(bonus?'gem':'star',x);
  if(r.wave>=3){
    const hazards=[x];
    const count=stage>=3&&r.wave%2===0?2:1;
    for(let i=0;i<count;i++){
      const options=[];
      for(let p=22;p<380;p+=12)if(hazards.every(h=>Math.abs(p-h)>86))options.push(p);
      if(!options.length)break;
      const pos=options[Math.floor(Math.random()*options.length)];
      hazards.push(pos);drop('fire',pos);
    }
  }
  if(bonus)hint.textContent=r.lives<3?'Кристалл вернёт одну жизнь':'Все жизни на месте. Кристалл даст +5 очков';
  else if(r.wave===3)hint.textContent='Промах или столкновение стоят одной жизни';
  else if(r.wave>4)hint.textContent=matchMedia('(pointer:coarse)').matches?'Веди лодку пальцем по игровому полю':'Пауза и продолжение — пробел';
}
function burst(x,y,color,text){
  round.sparks.push({x:limit(x,27,373),y:y-12,vx:0,vy:-34,color,life:.8,text});
  if(still.matches)return;
  for(let i=0;i<15;i++){
    round.sparks.push({x,y,vx:Math.random()*110-55,vy:-Math.random()*72-16,
      color:i%3?color:'#fff3d2',life:.24+Math.random()*.45});
  }
}
function checkDrop(item,hit){
  const r=round,{kind,x}=item;
  if(hit&&kind!=='fire'){
    let gain=0;
    if(kind==='gem'){
      if(r.lives===3)gain=5;
      else r.lives++;
      burst(x,deck-8,'#85fff3',gain?'+5':'+1 ♥');
    }else{
      r.streak++;
      r.stars++;
      r.level=1+Math.floor(r.stars/6);
      gain=boost();
      burst(x,deck-8,'#ffeb84','+'+gain);
      if(r.stars%6===0)burst(200,83,'#ffeac4','Уровень '+r.level);
    }
    r.points+=gain;
    if(r.points>record){
      record=r.points;
      try{localStorage.setItem('ospanov-stars',String(record))}catch{}
    }
  }else if((kind==='star'||(hit&&kind==='fire'))&&r.shield<=0){
    r.lives--;
    r.streak=0;
    r.shield=.7;
    burst(x,deck-3,'#ff8870','−1 ♥');
    if(!r.lives){
      stopRound();
      r.phase='over';
      play.textContent='Ещё раз';
      hint.textContent='Звёзд поймано за раунд — '+r.stars;
      showNotice(r.points>r.high?'Новый рекорд!':'Игра окончена','Счёт '+r.points+'  ·  Уровень '+r.level);
    }
  }else return;
  updateStats();
}
function advance(dt){
  const r=round;
  const dir=Number(keys.has('ArrowRight')||keys.has('KeyD'))-Number(keys.has('ArrowLeft')||keys.has('KeyA'));
  if(dir)r.target=limit(r.x+dir*330*dt,24,376);
  r.x+=limit(r.target-r.x,-440*dt,440*dt);
  r.shield=Math.max(0,r.shield-dt);
  r.next-=dt;
  if(r.next<=0)spawnWave();
  for(const p of r.sparks){
    p.x+=p.vx*dt;p.y+=p.vy*dt;
    if(!p.text)p.vy+=168*dt;
    p.life-=dt;
  }
  r.sparks=r.sparks.filter(p=>p.life>0);
  for(const item of r.items){
    item.y+=item.speed*dt;
    item.x=item.base+Math.sin(item.y*.028+item.drift)*10;
    if(item.y>=deck-9){
      item.done=true;
      checkDrop(item,Math.abs(item.x-r.x)<=27);
      if(!r.lives)break;
    }
  }
  r.items=r.items.filter(item=>!item.done);
}
function gameLoop(now){
  const dt=limit((now-previous)/1000,0,.05);
  previous=now;
  round.time+=dt;
  if(round.phase==='playing')advance(dt);
  else if(round.phase==='ready')round.items.forEach((item,i)=>item.y+=Math.sin(round.time*2+i)*5*dt);
  renderGame();
  if(round.phase==='playing'||(round.phase==='ready'&&!still.matches))gameFrame=requestAnimationFrame(gameLoop);
}
function steer(e){
  if(round.phase!=='playing'||!e.isPrimary)return;
  const bounds=field.getBoundingClientRect();
  round.target=limit((e.clientX-bounds.left)*field.width/bounds.width,24,376);
}
field.onpointerdown=e=>{
  if(!e.isPrimary||e.button!==0)return;
  field.setPointerCapture(e.pointerId);
  if(round.phase!=='playing')startRound();
  steer(e);
};
field.onpointermove=steer;
window.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.altKey||e.metaKey)return;
  if(game.open&&!game.matches('.exiting,.under')){
    if(['ArrowLeft','ArrowRight','KeyA','KeyD'].includes(e.code)){
      e.preventDefault();
      if(round.phase==='playing')keys.add(e.code);
    }else if(e.code==='Space'&&(document.activeElement===field||document.activeElement===play)){
      e.preventDefault();
      if(!e.repeat)startRound();
    }
  }
});
window.addEventListener('keyup',e=>keys.delete(e.code));
window.addEventListener('blur',pauseGame);
document.addEventListener('visibilitychange',()=>{if(document.hidden)pauseGame()});
