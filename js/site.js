'use strict';
const byId=id=>document.getElementById(id);
const game=byId('game'),launchGame=byId('launchGame');
const rad=Math.PI/180;
const cycle=(value,period)=>((value%period)+period)%period;
const still=matchMedia('(prefers-reduced-motion: reduce)');

// Solar coordinates, USNO: https://aa.usno.navy.mil/faq/sun_approx
// d is the number of UTC days since J2000. Longitudes are positive eastward.
function sunAt(d,lat,lon){
  const m=(357.529+.98560028*d)*rad;
  const lambda=(280.459+.98564736*d+1.915*Math.sin(m)+.020*Math.sin(2*m))*rad;
  const epsilon=(23.439-.00000036*d)*rad;
  const ra=Math.atan2(Math.cos(epsilon)*Math.sin(lambda),Math.cos(lambda));
  const dec=Math.asin(Math.sin(epsilon)*Math.sin(lambda));
  const angle=(280.46061837+360.98564736629*d+lon)*rad-ra;
  const height=Math.sin(lat*rad)*Math.sin(dec)+Math.cos(lat*rad)*Math.cos(dec)*Math.cos(angle);
  // Standard sunrise and sunset, including refraction and the solar radius.
  return {night:height<Math.sin(-.8333*rad),hour:cycle(12+angle*12/Math.PI,24)};
}

// Truncated lunar series (Meeus, Astronomical Algorithms, ch. 48).
function moonAt(d){
  const elongation=(297.8501921+12.190749117*d)*rad;
  const sun=(357.5291092+.98560028*d)*rad;
  const moon=(134.9633964+13.06499295*d)*rad;
  const correction=6.289*Math.sin(moon)-2.1*Math.sin(sun)
    +1.274*Math.sin(2*elongation-moon)+.658*Math.sin(2*elongation)
    +.214*Math.sin(2*moon)+.11*Math.sin(elongation);
  const angle=cycle(elongation+correction*rad,2*Math.PI);
  const fraction=(1-Math.cos(angle))/2;
  const growing=angle<Math.PI;
  const name=fraction<.01?'Новолуние':fraction>.99?'Полнолуние':
    Math.abs(fraction-.5)<.03?(growing?'Первая четверть':'Последняя четверть'):
    growing?'Растущая Луна':'Убывающая Луна';
  return {fraction,growing,name};
}
function seasonAt(month,latitude=0){
  const localMonth=(month+(latitude<0?6:0)+1)%12;
  return ['winter','spring','summer','autumn'][Math.floor(localMonth/3)];
}
function skyAt(date,place){
  const d=(date.getTime()-Date.UTC(2000,0,1,12))/86400000;
  const hour=date.getHours()+date.getMinutes()/60;
  const sun=place?sunAt(d,place.lat,place.lon):{hour,night:hour<6||hour>=18};
  return {...sun,moon:moonAt(d),season:seasonAt(date.getMonth(),place?.lat)};
}

/* ---------- Day, night and weather ---------- */
const theme=byId('theme'),settings=byId('settings'),locate=byId('locate');
const weatherNames=['Ясно','Дождь','Снег','Облачно','Туман'];
let skyMode='auto',place=null,mode=0,live=false;
let astro=skyAt(new Date(),place);
// Before the first paint, so that a night visit does not start with a light flash.
document.body.classList.toggle('night',astro.night);
const orb={light:1};
// What the visitor asked for in the terminal
const wish={season:null,aurora:0};
const seasonNow=()=>wish.season||astro.season;
function hasSnow(){return seasonNow()==='winter'||mode===2}
function syncSky(){
  const now=new Date();
  astro=skyAt(now,place);
  const night=skyMode==='auto'?astro.night:skyMode==='night';
  document.body.classList.toggle('night',night);
  document.querySelector('meta[name=theme-color]').content=night?'#0c112e':'#91cbf4';
  orb.light=night?astro.moon.fraction:1;
  theme.setAttribute('aria-pressed',night);
  theme.title=night?'Включить день':'Включить ночь';
  const time=now.toTimeString().slice(0,5);
  byId('localTime').textContent=time;
  byId('clock').setAttribute('aria-label',time+' · Время, местоположение и погода');
  byId('clock').classList.toggle('located',!!place);
  byId('skyModes').style.setProperty('--choice',['auto','day','night'].indexOf(skyMode));
  for(const button of byId('skyModes').children)button.setAttribute('aria-pressed',skyMode===button.dataset.mode);
  byId('source').textContent=skyMode!=='auto'?'Для смены дня и ночи по времени выберите «Авто»':
    place?'Дневная тема действует от восхода до заката':'День с 06:00 до 18:00 по часам устройства';
  locate.querySelector('span').textContent=locate.disabled?'Определяем местоположение…':place?'Отключить геолокацию':'Учесть местоположение';
  byId('moonInfo').textContent=astro.moon.name+' · освещено '+Math.round(100*astro.moon.fraction)+' % диска';
  if(live&&Voyage.active){/* the game has its own sky */}
  else if(live)World.sky({
    season:seasonNow(),hour:astro.hour,fraction:astro.moon.fraction,
    litSide:astro.moon.growing===(place?.lat<0)?-1:1,
    goal:{night:Number(night),snow:Number(hasSnow()),cloud:[0,.9,.75,.85,.5][mode],
      rain:Number(mode===1),flakes:Number(mode===2),mist:mode===4?1:mode===1?.12:0,aurora:wish.aurora,gust:0}
  });
  else showFlatLake();
  if(game.open&&!game.matches('.exiting'))refreshLake();
}
function changeTheme(value){
  skyMode=value;
  syncSky();
}
theme.onclick=()=>{
  const nextNight=!(skyMode==='auto'?astro.night:skyMode==='night');
  changeTheme(nextNight===astro.night?'auto':nextNight?'night':'day');
};
function scheduleSky(){
  syncSky();
  setTimeout(scheduleSky,60050-Date.now()%60000);
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncSky()});
// Without WebGL 2 the page keeps its content and shows the lake from the game as a picture.
function showFlatLake(){
  const canvas=document.createElement('canvas'),{bg}=makeLake();
  canvas.width=bg.width;canvas.height=bg.height;
  canvas.getContext('2d').drawImage(bg,0,0);
  byId('stage').replaceChildren(canvas);
}

/* ---------- Dialogs ---------- */
// A dialog stays modal through the last frame so Escape and focus work in a stack.
const panels=new WeakMap();
function openPanel(panel,trigger){
  if(panel.open||document.querySelector('dialog.exiting'))return;
  const parent=document.querySelector('dialog[open]:not(.under)');
  const origin=trigger.getBoundingClientRect();
  parent?.classList.add('under');
  panel.showModal();
  panel.scrollTop=0;
  const bounds=panel.getBoundingClientRect();
  const dx=(origin.left+origin.width/2-bounds.left-bounds.width/2)*.26;
  const dy=(origin.top+origin.height/2-bounds.top-bounds.height/2)*.26;
  const from='translate('+dx+'px,'+dy+'px) scale(.81)';
  const state={parent,from};
  panels.set(panel,state);
  if(still.matches)return;
  state.enter=panel.animate([
    {opacity:0,transform:from},
    {opacity:1,transform:'translate(0,0) scale(1.012)',offset:.76},
    {opacity:1,transform:'none'}
  ],{duration:385,easing:'cubic-bezier(.2,.72,.22,1)'});
  const sections=panel.querySelectorAll('.choices,.cert-links,#log,#shortcuts,#command,.stats,.playfield,.legend,.game-bottom');
  sections.forEach((el,i)=>el.animate([
    {opacity:0,transform:'translateY(9px)'},{opacity:1,transform:'none'}
  ],{duration:270,delay:48+i*35,easing:'cubic-bezier(.2,.75,.25,1)',fill:'backwards'}));
}
async function closePanel(panel){
  if(!panel.open||panel.matches('.exiting,.under'))return;
  const {parent,from,enter,time=190}=panels.get(panel);
  if(panel===game)stopRound();
  panel.classList.add('exiting');
  parent?.classList.remove('under');
  if(!still.matches){
    const style=getComputedStyle(panel);
    const current={transform:style.transform,opacity:style.opacity};
    enter?.cancel();
    const exit=panel.animate([current,{transform:from,opacity:0}],{
      duration:time,easing:'cubic-bezier(.48,0,.85,.44)',fill:'forwards'
    });
    await exit.finished.catch(()=>{});
    exit.cancel();
  }
  panel.close();
  panel.classList.remove('exiting');
  panels.delete(panel);
  if(panel===game&&live)World.play();
  if(panel===certificate&&live)World.signal(null);
  if(parent===game&&round.phase==='paused')play.focus({preventScroll:true});
}
byId('clock').onclick=e=>openPanel(settings,e.currentTarget);
byId('gameSky').onclick=e=>{
  pauseGame();
  openPanel(settings,e.currentTarget);
};
byId('hideSettings').onclick=()=>closePanel(settings);

// The certificate stays hidden until it is asked for. Then it flies out of the lighthouse and turns to the reader.
const certificate=byId('certificate'),certButton=byId('viewCert'),certImage=certificate.querySelector('img');
let fetching=false;
async function showCertificate(){
  if(certificate.open||fetching)return;
  fetching=true;
  if(live)World.signal(1);
  certImage.loading='eager';
  await Promise.race([certImage.decode().catch(()=>{}),new Promise(done=>setTimeout(done,900))]);
  fetching=false;
  const lamp=live&&!still.matches?World.project(World.lamp):null;
  if(!lamp)return openPanel(certificate,certButton);
  certificate.showModal();
  certificate.scrollTop=0;
  const box=certificate.getBoundingClientRect(),dx=lamp.x-box.left-box.width/2,dy=lamp.y-box.top-box.height/2;
  const turn=(x,y,ry,rz,k)=>`perspective(1400px) translate3d(${x}px,${y}px,0) rotateY(${ry}deg) rotateZ(${rz}deg) scale(${k})`;
  const from=turn(dx,dy,-540,-24,.03);
  panels.set(certificate,{parent:null,from,time:560,enter:certificate.animate([
    {opacity:.3,transform:from},
    {opacity:1,transform:turn(dx*.62,dy*.7-40,-330,-12,.3),offset:.38},
    {opacity:1,transform:turn(0,0,14,1,1.03),offset:.84},
    {opacity:1,transform:turn(0,0,0,0,1)}
  ],{duration:1250,easing:'cubic-bezier(.3,.5,.25,1)'})});
}
certButton.onclick=showCertificate;
// The lamp answers as soon as the pointer is on the button.
certButton.onpointerenter=()=>{if(live&&!certificate.open)World.signal(1)};
certButton.onpointerleave=()=>{if(live&&!certificate.open&&!fetching)World.signal(null)};
byId('closeCert').onclick=()=>closePanel(certificate);
for(const panel of document.querySelectorAll('dialog')){
  panel.oncancel=e=>{e.preventDefault();closePanel(panel)};
  panel.onclick=e=>{
    if(e.target!==panel)return;
    const rect=panel.getBoundingClientRect();
    if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)closePanel(panel);
  };
  // The page stays where it is while a dialog is open.
  const hold=e=>{
    if(e.ctrlKey||e.touches?.length>1)return;
    const area=e.target.closest('#log')||panel,rect=panel.getBoundingClientRect(),{clientX:x,clientY:y}=e.touches?.[0]||e;
    const outside=x<rect.left||x>rect.right||y<rect.top||y>rect.bottom;
    if(outside||area.scrollHeight<=area.clientHeight)e.preventDefault();
  };
  panel.addEventListener('wheel',hold,{passive:false});
  panel.addEventListener('touchmove',hold,{passive:false});
}
for(const button of byId('skyModes').children){
  button.onclick=()=>changeTheme(button.dataset.mode);
}

/* ---------- Location ---------- */
// Remember only the visitor's opt-in. Never put the coordinates in storage.
const geoKey='ospanov-use-location';
function rememberLocation(enabled){
  try{
    if(enabled)localStorage.setItem(geoKey,'yes');
    else localStorage.removeItem(geoKey);
  }catch{}
}
function useClock(reason=''){
  place=null;
  rememberLocation(false);
  locate.disabled=false;
  byId('locationStatus').textContent=reason;
  if(autoWeather)setManualWeather(0);
  else stopForecast();
  syncSky();
}
function findLocation(){
  if(locate.disabled)return;
  if(!isSecureContext||!navigator.geolocation){
    useClock('Геолокация недоступна. Откройте сайт через HTTPS или используйте часы устройства.');
    return;
  }
  locate.disabled=true;
  byId('locationStatus').textContent='';
  syncSky();
  const failed=error=>useClock(error.code===1?
    'Доступ закрыт. Для расчёта восхода разрешите геолокацию в настройках браузера.':
    'Местоположение не определено. Можно повторить попытку.');
  try{
    navigator.geolocation.getCurrentPosition(({coords})=>{
      place={lat:Math.round(coords.latitude*10)/10,lon:Math.round(coords.longitude*10)/10};
      rememberLocation(true);
      locate.disabled=false;
      syncSky();
      if(autoWeather)getForecast();
    },failed,{enableHighAccuracy:false,maximumAge:900000,timeout:10000});
  }catch(error){failed(error)}
}
locate.onclick=()=>{
  skyMode='auto';
  if(place)useClock();
  else findLocation();
};
let locationPermission;
async function resumeLocation(){
  try{
    if(!navigator.permissions)return;
    locationPermission=await navigator.permissions.query({name:'geolocation'});
    locationPermission.onchange=()=>{
      if(locationPermission.state!=='granted')useClock('Доступ к местоположению выключен.');
    };
    if(localStorage.getItem(geoKey)!=='yes')return;
    if(locationPermission.state==='granted'&&!locate.disabled&&!place){
      if(localStorage.getItem(weatherKey)==='yes')startForecast();
      else findLocation();
    }
    if(locationPermission.state==='denied')useClock();
  }catch{}
}

/* ---------- Weather ---------- */
const weatherKey='ospanov-nearby-weather';
let autoWeather=false,request=null,nextCheck=0,report=null;
function showWeather(status){
  byId('weatherCredit').hidden=!autoWeather||report===null;
  byId('weatherStatus').textContent=status;
  byId('weatherModes').style.setProperty('--choice',autoWeather?0:mode+1);
  for(const button of byId('weatherModes').children){
    button.setAttribute('aria-pressed',button.dataset.weather===(autoWeather?'auto':String(mode)));
  }
  syncSky();
}
function stopForecast(){
  request?.abort();
  request=null;
  report=null;
  nextCheck=0;
  try{localStorage.removeItem(weatherKey)}catch{}
}
function setManualWeather(value){
  stopForecast();
  autoWeather=false;
  mode=value;
  showWeather('Выбрано вручную');
}
// Open-Meteo WMO weather codes, with precipitation amounts as a fallback.
function weatherType(current){
  const {weather_code:code,rain,showers,snowfall}=current;
  if(!Number.isInteger(code)||code<0||code>99)throw Error('Missing weather code');
  if([71,73,75,77,85,86].includes(code)||snowfall>0)return 2;
  if((code>=51&&code<=67)||(code>=80&&code<=82)||code>=95||rain>0||showers>0)return 1;
  if(code===45||code===48)return 4;
  return code===0?0:3;
}
async function getForecast(){
  if(!autoWeather||!place||request||document.hidden||Date.now()<nextCheck)return;
  const controller=new AbortController();
  request=controller;
  const timeout=setTimeout(()=>controller.abort(),10000);
  const query=new URLSearchParams({
    latitude:place.lat,longitude:place.lon,
    current:'weather_code,temperature_2m,rain,showers,snowfall',forecast_days:'1'
  });
  try{
    const response=await fetch('https://api.open-meteo.com/v1/forecast?'+query,{
      signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store'
    });
    if(!response.ok)throw Error('Forecast unavailable');
    const {current}=await response.json();
    if(request!==controller)return;
    mode=weatherType(current);
    report=current;
    const temp=Number.isFinite(current.temperature_2m)?' · '+Math.round(current.temperature_2m)+' °C':'';
    nextCheck=Date.now()+900000;
    showWeather('Рядом с вами · '+weatherNames[mode]+temp+' · '+new Date().toTimeString().slice(0,5));
  }catch{
    if(request!==controller)return;
    nextCheck=Date.now()+300000;
    showWeather((report?'Показана последняя погода. ':'Данные недоступны. ')+'Повторим через 5 минут.');
  }finally{
    clearTimeout(timeout);
    if(request===controller)request=null;
  }
}
function startForecast(){
  autoWeather=true;
  nextCheck=0;
  try{localStorage.setItem(weatherKey,'yes')}catch{}
  showWeather(place?'Запрашиваем погоду…':'Ожидаем разрешения на геолокацию…');
  if(place)getForecast();
  else findLocation();
}
for(const button of byId('weatherModes').children){
  button.onclick=()=>button.dataset.weather==='auto'?startForecast():setManualWeather(Number(button.dataset.weather));
}
setInterval(getForecast,30000);
document.addEventListener('visibilitychange',getForecast);
window.addEventListener('online',()=>{if(autoWeather&&!report){nextCheck=0;getForecast()}});

/* ---------- Contacts ---------- */
const statusBox=document.querySelector('output'),addresses=byId('addresses');
let messageTimer;
function message(text){
  clearTimeout(messageTimer);
  statusBox.textContent=text;
  messageTimer=setTimeout(()=>statusBox.textContent='',2200);
}
for(const link of addresses.querySelectorAll('a')){
  const address=link.querySelector('strong').textContent;
  const label=link.protocol==='mailto:'?'Адрес':'Ник';
  const row=document.createElement('div');
  row.className='address';
  link.before(row);
  const copy=document.createElement('button');
  copy.className='copy';
  copy.title='Скопировать '+address;
  copy.setAttribute('aria-label',copy.title);
  copy.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="13" height="13" rx="2"/><path d="M15 5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2"/></svg>';
  copy.onclick=async()=>{
    try{
      await navigator.clipboard.writeText(address);
      message(label+' скопирован');
    }catch{
      const range=document.createRange();
      range.selectNodeContents(link.querySelector('strong'));
      const selection=getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      message(label+' выделен. Скопируйте его вручную');
    }
  };
  row.append(link,copy);
}
// The flag on the mailbox goes up while an address is in use.
for(const [name,up] of [['pointerenter',true],['pointerleave',false],['focusin',true],['focusout',false]]){
  addresses.addEventListener(name,()=>{if(live)World.mail(up)});
}

/* ---------- Headings in block letters ---------- */
for(const heading of document.querySelectorAll('.text h2')){
  const text=heading.textContent;
  // A word with unknown characters keeps the ordinary font.
  if(Blocks.known(text))heading.innerHTML=`<span class="sr">${text}</span>${Blocks.svg(text)}`;
}

/* ---------- Landing: the page scrolls as usual and the camera follows ---------- */
const sections=[...document.querySelectorAll('main>section')],links=[...document.querySelectorAll('#menu a')];
const portrait=matchMedia('(max-aspect-ratio:1/1),(max-width:760px)');
const ease=(a,b,v)=>{const k=Math.max(0,Math.min(1,(v-a)/(b-a)));return k*k*(3-2*k)};
let stops=[],position=0;
function measure(){
  stops=sections.map(section=>{
    const box=section.querySelector('.text').getBoundingClientRect();
    const side=section.className||'centre';
    return {
      from:section.offsetTop,to:section.offsetTop+Math.max(0,section.offsetHeight-innerHeight),
      side:portrait.matches?'centre':side,
      left:box.left,right:box.right,top:box.top+scrollY,bottom:box.bottom+scrollY
    };
  });
  follow();
}
function follow(){
  const y=scrollY;
  let t=stops.length-1;
  for(let i=0;i<stops.length-1;i++){
    if(y<=stops[i].to){t=i;break}
    const next=stops[i+1].from;
    // Stay a little longer at every stop.
    if(y<next){t=i+ease(.05,.95,(y-stops[i].to)/(next-stops[i].to));break}
  }
  position=t;
  if(live)World.travel(t);
  const id=sections[Math.round(t)].id;
  for(const link of links){
    if(link.hash==='#'+id)link.setAttribute('aria-current','true');
    else link.removeAttribute('aria-current');
  }
  shelter();
}
// Darken the scene behind the text that is on screen and nowhere else.
function shelter(){
  if(!live)return;
  const h=innerHeight,w=innerWidth,y=scrollY,{quiet}=World;
  if(document.body.matches('.playing,.console-open')){quiet.strength=0;return}
  let best=null,seen=0;
  for(const s of stops){
    const part=(Math.min(h,s.bottom-y)-Math.max(0,s.top-y))/Math.min(h,s.bottom-s.top);
    if(part>seen){seen=part;best=s}
  }
  quiet.strength=.76*ease(0,.55,seen);
  if(!best)return;
  const far=1e5;
  if(best.side==='centre'){
    quiet.rect=[-far,best.top-y-8,far,best.bottom-y+8];
    quiet.feather=[1,h*(portrait.matches?.16:.2)];
  }else{
    quiet.rect=best.side==='left'?[-far,-far,best.right-72,far]:[best.left+24,-far,far,far];
    quiet.feather=[w*.27,1];
  }
}
addEventListener('scroll',follow,{passive:true});
addEventListener('resize',measure);
portrait.addEventListener('change',measure);

// The boat, the sun and the moon are buttons, so they work with a keyboard and a screen reader.
const orbButton=byId('orb');
function pin(button,point,size){
  const shown=!!point&&point.x>-size/3&&point.x<innerWidth+size/3&&point.y>-size/3&&point.y<innerHeight+size/3;
  if(button.hidden===shown)button.hidden=!shown;
  if(shown)button.style.transform=`translate(${(point.x-size/2).toFixed(1)}px,${(point.y-size/2).toFixed(1)}px)`;
}
let orbSize=0,boatSize=0;
function track(){
  if(Voyage.active){
    launchGame.hidden=orbButton.hidden=true;
    return;
  }
  const boat=World.project(World.boat),near=boat&&boat.size>5?boat:null,size=near?Math.round(Math.max(56,Math.min(240,near.size*6.4))/8)*8:0;
  if(near&&size!==boatSize){
    boatSize=size;
    launchGame.style.width=launchGame.style.height=size+'px';
  }
  pin(launchGame,near,size);
  const {at,radius,up}=World.orb,disc=up?World.project(at):null;
  const width=disc?Math.round(disc.size*radius*2):0;
  if(disc&&width!==orbSize){
    orbSize=width;
    orbButton.style.width=orbButton.style.height=width+'px';
  }
  pin(orbButton,disc,width);
}
let cat=false;
orbButton.onclick=()=>{
  cat=!cat;
  World.cat(cat);
  if(cat)message('Мяу, ты нашёл меня');
};

// Letters rise under the pointer and jump when clicked.
const isFree=target=>target instanceof Element&&!target.closest('a,button,input,dialog,.text,header,#shell,#voyage');
function aimAt(e){
  const nx=e.clientX/innerWidth*2-1,ny=1-e.clientY/innerHeight*2;
  return {nx,ny,over:isFree(e.target)?World.letterAt(nx,ny):-1};
}
addEventListener('pointermove',e=>{
  if(!live||Voyage.active||e.pointerType!=='mouse'||document.querySelector('dialog[open]'))return;
  const {nx,ny,over}=aimAt(e);
  World.look(nx,ny,over);
  document.documentElement.style.cursor=over<0?'':'pointer';
},{passive:true});
document.documentElement.addEventListener('pointerleave',()=>{if(live)World.look(0,0,-1)});
addEventListener('click',e=>{
  if(live&&!Voyage.active&&isFree(e.target))World.hop(aimAt(e).over);
});

launchGame.onclick=byId('playButton').onclick=e=>Voyage.open(e.currentTarget);
document.querySelector('.brand').onclick=()=>Console.toggle();

still.addEventListener('change',()=>{
  if(live)World.reduce(still.matches);
  if(!game.open||game.matches('.exiting')||round.phase!=='ready')return;
  cancelAnimationFrame(gameFrame);
  previous=performance.now();
  if(!still.matches)gameFrame=requestAnimationFrame(gameLoop);
});

// The text is on screen first; the lake is built right after the first paint.
document.body.classList.toggle('live','WebGL2RenderingContext' in window);
let begun=false;
function begin(){
  if(begun)return;
  begun=true;
  live=World.start(byId('stage'),{reduced:still.matches,frame:track});
  document.body.classList.toggle('live',live);
  scheduleSky();
  showWeather('Для местной погоды выберите «Авто»');
  resumeLocation();
  measure();
  if(live){
    World.jump(position);
    World.onThunder(()=>{if(Voyage.active)Sound.play('thunder')});
    Voyage.dress();
    World.play();
    byId('stage').classList.add('ready');
  }
}
addEventListener('DOMContentLoaded',()=>{
  requestAnimationFrame(()=>setTimeout(begin));
  setTimeout(begin,300);
});
addEventListener('load',measure);
