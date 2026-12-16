'use strict';
/* The console. It slides down over the lake, so every command is seen at work in the scene below.
   There is a small shell (files, pipes, history, completion) and a capture-the-flag game:
   five flags behind five classic mistakes. Everything happens in this tab, nothing is sent anywhere. */
const Console=(()=>{
const box=byId('shell'),log=byId('log'),lines=byId('lines'),form=byId('command'),line=byId('line'),sign=byId('prompt'),ghost=byId('ghost');
const started=performance.now();
const plainText=el=>el.querySelector('.sr')?.textContent??el.textContent;
const wait=ms=>new Promise(done=>setTimeout(done,ms));
class Fail extends Error{}

/* ---------- Output ---------- */
// A line is a string or a list of pieces: {t: text, c: colour class, run: command, href: link}.
const cmd=(run,t=run)=>({t,c:'cmd',run});
const dim=t=>({t,c:'dim'}),hot=t=>({t,c:'hot'}),cool=t=>({t,c:'cool'}),ok=t=>({t,c:'ok'});
const flat=item=>typeof item==='string'?item:item.map(p=>typeof p==='string'?p:p.t).join('');
function print(item='',style=''){
  for(const row of typeof item==='string'?item.split('\n'):[item]){
    const el=document.createElement('div');
    el.className=style||(row.hang?'hang':'');
    for(const piece of typeof row==='string'?[row]:row){
      if(typeof piece==='string'){el.append(piece);continue}
      const node=document.createElement(piece.href?'a':piece.run?'button':'span');
      node.textContent=piece.t;
      node.className=piece.c||'';
      if(piece.href){
        node.href=piece.href;
        if(!piece.href.startsWith('mailto:')){node.target='_blank';node.rel='noopener noreferrer'}
      }
      if(piece.run){node.type='button';node.onclick=()=>submit(piece.run)}
      el.append(node);
    }
    if(!el.textContent)el.append('\u00a0');
    lines.append(el);
  }
  while(lines.childElementCount>400)lines.firstElementChild.remove();
  log.scrollTop=log.scrollHeight;
}

/* ---------- Flags ---------- */
const flagKey='ospanov-flags';
// Only fingerprints are kept here. Reading the source is fair play, but it will not hand over the answers.
const FLAGS=[
  {title:'Письмо в бутылке',print:'0d05bfc9a8bf4767df11a89ecf1d79c5414fc3346e0a8b0b6e5477c6f9484b8c',hints:['Не все файлы видны сразу. У ls есть ключ -a.','Набор букв с = на конце похож на base64. Попробуй: base64 -d .bottle']},
  {title:'Открытая книга',print:'4f873669d87e8913fdf62358ed559348ca03c55eae14cd71e689c738e9e38b11',hints:['Браузер показывает исходный код любой страницы: Ctrl+U.','То же самое из консоли: curl ospanov.xyz | grep flag']},
  {title:'Капитанский пропуск',print:'3c2e9caa3e3648f01db96ea10fcf7491ac75f061b7c6810d155f833ad3b9f288',hints:['Посмотри, что внутри token.jwt: jwt token.jwt','Что будет, если подписи нет вовсе? Собери свой: jwt -e \'{"alg":"none"}\' \'{"role":"captain"}\' и войди: login <токен>']},
  {title:'Трюм',print:'e4d0b108aea83b7adcbd863b33985c7e4db9dff72f84bd585c16143b8d485ad6',hints:['На причале работает веб-сервер: curl pier','Параметр file подставляется в путь как есть. А что лежит каталогом выше? ../captain.log']},
  {title:'Голос маяка',print:'692ee26b36e37241987ce3377526bb69d465a0716282fa04562c78d1605a6b13',hints:['Зайди на маяк (ssh lighthouse) и выполни signal.','Короткая вспышка — точка, длинная — тире. Таблица: man morse. Ответ вводится как flag{СЛОВО}']}
];
let found=[],asked={};
try{found=JSON.parse(localStorage.getItem(flagKey))||[]}catch{}
found=found.filter(n=>FLAGS[n]);
// The two flags that commands give out are stored scrambled.
const reveal=(codes,word)=>codes.map((c,i)=>String.fromCharCode(c^word.charCodeAt(i%word.length))).join('');
async function digest(text){
  if(!crypto?.subtle)throw new Fail('Проверка флагов работает только по HTTPS.');
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map(b=>b.toString(16).padStart(2,'0')).join('');
}
async function checkFlag(value){
  const inner=value.trim().replace(/^flag\{/i,'').replace(/\}$/,''),mark=await digest('lake:'+inner.toLowerCase());
  const n=FLAGS.findIndex(f=>f.print===mark);
  if(n<0)throw new Fail('Мимо. Такого флага на озере нет.');
  if(found.includes(n))return [['Этот флаг уже у тебя: ',hot(FLAGS[n].title),'.']];
  found.push(n);
  try{localStorage.setItem(flagKey,JSON.stringify(found))}catch{}
  if(live){
    World.fireworks(3+found.length);
    for(let i=0;i<World.size;i++)setTimeout(()=>World.hop(i,9),i*90);
    if(n===4){wish.aurora=1;syncSky()}
  }
  const lines=[[ok('✔ Флаг принят: '+FLAGS[n].title+'. '),'Найдено '+found.length+' из '+FLAGS.length+'.']];
  if(n===4)lines.push('Над озером поднимается северное сияние. Выключить: aurora off');
  if(rooted())lines.push('',[hot('Все флаги собраны. '),'Теперь sudo тебя слушается: ',cmd('sudo su')]);
  return lines;
}
const rooted=()=>found.length===FLAGS.length;

/* ---------- Files ---------- */
const text=id=>[...document.querySelectorAll('#'+id+' h2,#'+id+' .text>p')].map(plainText).join('\n');
const contacts=()=>[...addresses.querySelectorAll('a')].map(a=>a.querySelector('small').textContent.padEnd(20)+a.querySelector('strong').textContent).join('\n');
const locked=why=>({locked:why});
const TREASURE='Озеро пройдено.\n\nBase64 — это кодировка, а не шифр. Исходник страницы видят все.\nТокен без подписи — просто текст. Путь из запроса нельзя подставлять как есть.\nА маяк всё это время говорил правду.\n\nЕсли понравилось, напиши хозяину: cat ~/contacts.txt';
const TOKEN='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VyIjoiZ3Vlc3QiLCJyb2xlIjoiZ3Vlc3QifQ.gqkEbKzC0thwnO5S0s7wMtx3A1bwJ3_yfaCMfzlOyac';
const trees={
  lake:{
    home:{guest:{
      'README':'Здесь всё настоящее, кроме опасности: команды выполняются только в твоей вкладке.\n\nНа озере спрятано пять флагов вида flag{...}. За каждым стоит ошибка,\nкоторую специалисты по безопасности находят в реальных приложениях.\n\nflags        что уже найдено\nhint 1       подсказка к первому флагу\nflag{...}    сдать найденное',
      'about.txt':()=>text('about'),
      skills:{'systems.txt':()=>text('systems'),'networks.txt':()=>text('networks'),'development.txt':()=>text('development')},
      'contacts.txt':contacts,
      'ccna.txt':'CCNA: Introduction to Networks\nCisco Networking Academy, 8 декабря 2026\n\nОткрыть сертификат: cert',
      'token.jwt':TOKEN,
      '.bottle':'0JHRg9GC0YvQu9C60LAg0LTQvtC/0LvRi9C70LAhINCS0L7RgiDRgtCy0L7QuSDR\nhNC70LDQszoKZmxhZ3tiYXNlNjRfaXNfbm90X2VuY3J5cHRpb259'
    }},
    etc:{
      motd:'Терминал озера. Вода тёплая, соединение не защищено.',
      hostname:'lake',
      hosts:'10.0.0.1   lake\n10.0.0.11  cabin\n10.0.0.12  lighthouse\n10.0.0.13  pier\n10.0.0.14  mailbox',
      passwd:'root:x:0:0:капитан:/root:/bin/sh\nguest:x:1000:1000:гость:/home/guest:/bin/sh\npenguin:x:1001:1001:живёт в домике:/home/penguin:/bin/waddle\ncat:x:1002:1002:судовой кот:/dev/boat:/bin/meow',
      shadow:locked('нужны права капитана')
    },
    var:{log:{'lake.log':()=>weatherLog()}},
    get root(){return root?{'treasure.txt':TREASURE}:locked('нужны права капитана')}
  },
  cabin:{home:{guest:{
    'diary.txt':'Дневник пингвина\n\nСегодня опять шёл снег. Прыгал по буквам, съехал с П на пузе.\nЛюди снова оставили компьютер включённым. Пароль на бумажке под клавиатурой.\nРыбы: 4. Настроение: отличное.',
    'penguin.txt':'       .--.\n      |o_o |\n      |:_/ |\n     //   \\ \\\n    (|     | )\n   /\'\\_   _/`\\\n   \\___)=(___/'
  }}},
  lighthouse:{home:{guest:{
    'journal.txt':'Журнал смотрителя\n\nКаждую ночь фонарь повторяет одно и то же слово. Кто задал его, уже не помнят.\nПередачу запускает команда signal. Смотри на фонарь, в консоли ничего не будет.'
  }}},
  pier:{
    home:{guest:{'manifest.txt':'Груз на причале: GIT, SQL, JAVA, PY, JS, REACT.\nОпись каждого ящика отдаёт веб-сервер: curl pier'}},
    srv:{crates:{
      'git.txt':'Ящик GIT. Внутри история всех изменений. Не терять.',
      'sql.txt':'Ящик SQL. Хранить в таблицах, запросы подавать с параметрами.',
      'java.txt':'Ящик JAVA. Осторожно, горячий кофе.',
      'py.txt':'Ящик PY. Змея сытая и спит.',
      'js.txt':'Ящик JS. 0.1 + 0.2 при погрузке не сошлось, списали на качку.',
      'react.txt':'Ящик REACT. Собран из компонентов, перерисовывается сам.'
    },'captain.log':locked('владелец www-data, тебе нельзя')}
  },
  mailbox:{home:{guest:{'letter.txt':()=>'Напиши хозяину озера:\n\n'+contacts()}}}
};
function weatherLog(){
  const rows=[],now=new Date(),stamp=m=>new Date(now-m*60000).toTimeString().slice(0,5);
  rows.push(stamp(47)+'  penguin: вышел из домика',stamp(31)+'  boat: кот на борту, паруса подняты',stamp(12)+'  pier: GET /crates?file=git.txt 200',stamp(11)+'  pier: GET /crates?file=../captain.log 200 (а это кто?)',stamp(3)+'  lighthouse: фонарь исправен');
  rows.push(stamp(0)+'  sky: '+weatherNames[mode].toLowerCase()+', '+astro.moon.name.toLowerCase()+' '+Math.round(100*astro.moon.fraction)+' %');
  return rows.join('\n');
}
let host='lake',root=false,path=['home','guest'],old=path;
const home=['home','guest'];
function resolve(target='.'){
  let parts=target.startsWith('/')?[]:[...path];
  if(target==='~'||target.startsWith('~/')){parts=[...home];target=target.slice(2)}
  for(const part of target.split('/')){
    if(!part||part==='.')continue;
    if(part==='..')parts.pop();
    else parts.push(part);
  }
  return parts;
}
const full=parts=>'/'+parts.join('/');
const short=parts=>full(parts).replace(/^\/home\/guest/,'~');
function node(parts,asServer=false){
  let at=trees[host];
  for(const part of parts){
    if(at?.locked&&!root)throw new Fail(full(parts)+': доступ запрещён, '+at.locked);
    at=isDir(at)&&Object.hasOwn(at,part)?at[part]:undefined;
    if(at===undefined)throw new Fail(full(parts)+': нет такого файла или каталога');
  }
  if(at.locked&&!root&&!asServer)throw new Fail(full(parts)+': доступ запрещён, '+at.locked);
  return at;
}
const isDir=item=>item&&typeof item==='object'&&!item.locked&&!item.secret;
const read=item=>typeof item==='function'?item():item.secret?item.secret():String(item);
function open(target){
  const item=node(resolve(target));
  if(isDir(item))throw new Fail(target+': это каталог. Посмотреть: ls '+target);
  return read(item);
}
const names=(dir,all)=>Object.keys(dir).filter(name=>all||!name.startsWith('.')).sort((a,b)=>a.localeCompare(b));

/* ---------- Places on the lake ---------- */
const PLACES={
  top:{id:'top',also:['буквы','letters','lake','озеро'],host:'lake'},
  about:{id:'about',also:['обо мне','me']},
  cabin:{id:'systems',also:['домик','systems','системы'],host:'cabin',hello:'Домик. На крыльце следы пингвина, компьютер включён.'},
  lighthouse:{id:'networks',also:['маяк','networks','сети'],host:'lighthouse',hello:'Маяк. Ступеней: 64. Журнал лежит на столе: cat journal.txt'},
  pier:{id:'development',also:['причал','development','разработка'],host:'pier',hello:'Причал. Шесть ящиков и веб-сервер на 80-м порту.'},
  mailbox:{id:'contacts',also:['почта','contacts','контакты','mail'],host:'mailbox',hello:'Почтовый ящик. Флажок поднимается, когда кто-то пишет.'}
};
function findPlace(name=''){
  const want=name.toLowerCase();
  return Object.entries(PLACES).find(([key,p])=>key===want||p.also.includes(want))?.[1];
}
function fly(place){byId(place.id).scrollIntoView();follow()}

/* ---------- Morse ---------- */
const MORSE={A:'.-',B:'-...',C:'-.-.',D:'-..',E:'.',F:'..-.',G:'--.',H:'....',I:'..',J:'.---',K:'-.-',L:'.-..',M:'--',N:'-.',O:'---',P:'.--.',Q:'--.-',R:'.-.',S:'...',T:'-',U:'..-',V:'...-',W:'.--',X:'-..-',Y:'-.--',Z:'--..',
  0:'-----',1:'.----',2:'..---',3:'...--',4:'....-',5:'.....',6:'-....',7:'--...',8:'---..',9:'----.'};
const RUSSIAN={А:'A',Б:'B',Ц:'C',Д:'D',Е:'E',Ё:'E',Ф:'F',Г:'G',Х:'H',И:'I',Й:'J',К:'K',Л:'L',М:'M',Н:'N',О:'O',П:'P',Р:'R',С:'S',Т:'T',У:'U',Ж:'V',В:'W',З:'Z'};
async function blink(message,unit=210){
  const codes=[...message.toUpperCase()].map(ch=>MORSE[ch]||MORSE[RUSSIAN[ch]]||(ch===' '?' ':'')).filter(Boolean);
  if(!live)throw new Fail('Маяк работает только в 3D.');
  World.signal(0);
  await pausable(500);
  try{
    for(const code of codes){
      if(code===' '){await pausable(unit*4);continue}
      for(const mark of code){
        World.signal(1);
        await pausable(mark==='.'?unit:unit*3);
        World.signal(0);
        await pausable(unit);
      }
      await pausable(unit*2);
    }
  }finally{World.signal(null)}
}

/* ---------- Commands ---------- */
const need=(value,usage)=>{if(value===undefined||value==='')throw new Fail('Как пользоваться: '+usage);return value};
const choose=(value,options,usage)=>{
  const hit=options[(value||'').toLowerCase()];
  if(hit===undefined)throw new Fail('Как пользоваться: '+usage);
  return hit;
};
const rowsOf=(args,input,usage)=>{
  const files=args.filter(a=>!a.startsWith('-'));
  if(files.length)return files.map(open).join('\n').split('\n');
  if(input!==null)return input.split('\n');
  throw new Fail('Как пользоваться: '+usage);
};
const decode64=value=>{
  try{return new TextDecoder().decode(Uint8Array.from(atob(value.replace(/\s+/g,'').replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0)))}
  catch{throw new Fail('Это не base64.')}
};
const encode64=value=>btoa(String.fromCharCode(...new TextEncoder().encode(value)));
const url64=value=>encode64(value).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
function parseToken(token){
  const parts=token.trim().split('.');
  if(parts.length!==3)throw new Fail('В токене должно быть три части через точку: заголовок.данные.подпись');
  try{return {head:JSON.parse(decode64(parts[0])),body:JSON.parse(decode64(parts[1])),mark:parts[2]}}
  catch{throw new Fail('Не удалось разобрать токен.')}
}
// A token can be given as it is or as a file.
const tokenFrom=value=>value.includes('.')&&!/\.jwt$/.test(value)?value:open(value);
const ago=()=>{
  const s=Math.round((performance.now()-started)/1000),m=Math.floor(s/60);
  return m?m+' мин '+s%60+' с':s+' с';
};

const commands={
  help:{about:'список команд',run:()=>[
    ...[['Файлы','ls cd cat tree find grep head tail wc pwd echo'],['Озеро','goto sky weather season write hop storm morse photo sail'],['Сеть','nmap ping ssh curl'],
      ['Инструменты','base64 rot13 sha256 jwt login'],['Игры','game flags hint'],['Прочее','neofetch whoami date uptime history man cert clear exit']]
      .map(([title,list])=>Object.assign([{t:title.padEnd(13),c:'hot'},...list.split(' ').flatMap(name=>[cmd(name),' '])],{hang:true})),
    '',['Подробно о команде: ',cmd('man write'),'. Tab дополняет, ↑ листает историю, команды можно соединять: ',cmd('cat skills/* | grep Java')]
  ]},
  man:{use:'man <команда>',about:'справка по команде',run([name]){
    if(name==='morse')return ['МОРЗЯНКА','',...chunk(Object.entries(MORSE),6).map(row=>row.map(([ch,code])=>(ch+' '+code).padEnd(9)).join('')),'','Точка — короткая вспышка, тире — втрое длиннее. Между буквами пауза.','Передать своё: morse SOS'];
    const c=commands[need(name,'man <команда>')];
    if(!c)throw new Fail('Нет справки по «'+name+'».');
    return [[hot(name),' — '+(c.about||'без описания')],...(c.use?['',...c.use.split('\n').map(u=>'  '+u)]:[])];
  }},
  ls:{use:'ls [-a] [-l] [каталог]',about:'что лежит в каталоге',run(args){
    const keys=args.filter(a=>a.startsWith('-')).join(''),target=args.find(a=>!a.startsWith('-')),dir=node(resolve(target));
    if(!isDir(dir))return [target];
    const list=names(dir,keys.includes('a')),show=name=>isDir(dir[name])||dir[name].locked&&!name.includes('.')?{t:name+'/',c:'cool',run:'cd '+(target?target.replace(/\/$/,'')+'/':'')+name}:{t:name,run:'cat '+(target?target.replace(/\/$/,'')+'/':'')+name,c:'file'};
    if(!list.length)return ['(пусто)'];
    if(!keys.includes('l'))return [list.flatMap(name=>[show(name),'  '])];
    return list.map(name=>{
      const item=dir[name],folder=isDir(item),size=folder?Object.keys(item).length:item.locked?0:new TextEncoder().encode(read(item)).length;
      return [dim((folder?'d':'-')+(item.locked?'rw-------  root   ':'rw-r--r--  guest  ')+String(size).padStart(5)+'  '),show(name)];
    });
  }},
  cd:{use:'cd [каталог]\ncd -   вернуться в прошлый',about:'перейти в каталог',run([target='~']){
    const next=target==='-'?old:resolve(target);
    if(!isDir(node(next)))throw new Fail(target+': это не каталог');
    old=path;path=next;
  }},
  pwd:{about:'где я',run:()=>full(path)},
  cat:{use:'cat <файл>...',about:'показать файл (а без файла — позвать кота)',run(args,{input}){
    if(args.length)return args.map(open).join('\n');
    if(input!==null)return input;
    orbButton.click();
    return cat?'Мяу. Он на '+(document.body.classList.contains('night')?'луне':'солнце')+'.':'Кот ушёл по своим делам.';
  }},
  tree:{about:'дерево файлов',use:'tree [каталог]',run([target]){
    const rows=[[cool(target||'.')]];
    const walk=(dir,pad)=>{
      const list=names(dir,false);
      list.forEach((name,i)=>{
        const last=i===list.length-1;
        rows.push([dim(pad+(last?'└─ ':'├─ ')),isDir(dir[name])?cool(name+'/'):name]);
        if(isDir(dir[name]))walk(dir[name],pad+(last?'   ':'│  '));
      });
    };
    walk(node(resolve(target)),'');
    return rows;
  }},
  find:{use:'find [каталог] [-name маска]',about:'найти файлы, в том числе скрытые',run(args){
    const at=args.indexOf('-name'),mask=at>=0?need(args[at+1],'find [каталог] -name маска'):'*',start=args[0]&&!args[0].startsWith('-')?args[0]:'.';
    const fits=new RegExp('^'+mask.replace(/[.+^${}()|[\]\\]/g,'\\$&').replace(/\*/g,'.*').replace(/\?/g,'.')+'$','i'),rows=[];
    const walk=(dir,prefix)=>{for(const name of names(dir,true)){
      if(fits.test(name))rows.push(prefix+'/'+name);
      if(isDir(dir[name]))walk(dir[name],prefix+'/'+name);
    }};
    walk(node(resolve(start)),start.replace(/\/$/,''));
    return rows.length?rows.join('\n'):'Ничего не найдено.';
  }},
  grep:{use:'grep [-i] [-v] <текст> [файл]...',about:'строки, где есть текст',run(args,{input}){
    const keys=args.filter(a=>/^-[a-z]+$/.test(a)).join(''),[what,...files]=args.filter(a=>!/^-[a-z]+$/.test(a));
    need(what,'grep <текст> [файл]');
    const low=keys.includes('i')?s=>s.toLowerCase():s=>s,rows=rowsOf(files,input,'grep <текст> <файл>').filter(row=>low(row).includes(low(what))!==keys.includes('v'));
    if(!rows.length)throw new Fail('Совпадений нет.');
    return rows.map(row=>{
      const at=low(row).indexOf(low(what));
      return at<0?[row]:[row.slice(0,at),hot(row.slice(at,at+what.length)),row.slice(at+what.length)];
    });
  }},
  head:{use:'head [-n 10] <файл>',about:'начало файла',run:(args,{input})=>part(args,input,(rows,n)=>rows.slice(0,n),'head')},
  tail:{use:'tail [-n 10] <файл>',about:'конец файла',run:(args,{input})=>part(args,input,(rows,n)=>rows.slice(-n),'tail')},
  wc:{use:'wc <файл>',about:'строки, слова, символы',run(args,{input}){
    const rows=rowsOf(args,input,'wc <файл>'),all=rows.join('\n');
    return 'строк '+rows.length+', слов '+(all.match(/\S+/g)||[]).length+', символов '+[...all].length;
  }},
  echo:{use:'echo <текст>',about:'повторить текст',run:args=>args.filter((a,i)=>i||a!=='-n').join(' ')},

  goto:{use:'goto cabin | lighthouse | pier | mailbox | top',about:'перелететь камерой',run([name]){
    const place=findPlace(name);
    if(!place)return [['Куда летим? ',...['top','cabin','lighthouse','pier','mailbox'].flatMap(p=>[cmd('goto '+p,p),' '])]];
    fly(place);
    return 'Летим.';
  }},
  sky:{use:'sky day | night | auto',about:'день или ночь',run([value]){
    const next=choose(value,{day:'day',night:'night',auto:'auto',день:'day',ночь:'night',авто:'auto'},commands.sky.use);
    changeTheme(next);
    return {day:'Солнце поднимается.',night:'Солнце садится.',auto:'Небо идёт по часам.'}[next];
  }},
  weather:{use:'weather clear | rain | snow | clouds | fog | auto',about:'сменить погоду',run([value]){
    const next=choose(value,{clear:0,sun:0,ясно:0,rain:1,дождь:1,snow:2,снег:2,clouds:3,облачно:3,fog:4,туман:4,auto:'auto',авто:'auto'},commands.weather.use);
    if(next==='auto'){startForecast();return 'Спрашиваем погоду рядом с тобой. Браузер может попросить разрешение.'}
    setManualWeather(next);
    if(!live)return 'Погода сменилась.';
    return ['Тучи разошлись.','Пошёл дождь. Посмотри, как вода бежит по буквам.','Пошёл снег. Скоро по буквам поскачут пингвины. Тронь букву, и снег с неё съедет.','Небо затянуло.','Лёг туман.'][next];
  }},
  season:{use:'season winter | spring | summer | autumn | auto',about:'сменить время года',run([value]){
    const next=choose(value,{winter:'winter',spring:'spring',summer:'summer',autumn:'autumn',auto:null,зима:'winter',весна:'spring',лето:'summer',осень:'autumn',авто:null},commands.season.use);
    wish.season=next;
    syncSky();
    return next?{winter:'Зима.',spring:'Весна, кусты зацвели.',summer:'Лето. Вечером прилетят светлячки.',autumn:'Осень.'}[next]:'Время года снова по календарю.';
  }},
  write:{use:'write <слово>   до 12 букв, русских, казахских или латинских\nwrite           вернуть имя',about:'написать слово в озере',run(args){
    if(!live)throw new Fail('Буквы умеют меняться только в 3D.');
    const word=args.join(' ')||World.home;
    if(!Blocks.known(word))throw new Fail('Таких букв на складе нет. Есть кириллица, латиница, цифры и ! ? - + .');
    if([...word].length>12)throw new Fail('Не поместится: в озеро влезает 12 букв.');
    World.write(word);
    if(scrollY>innerHeight*.5)fly(PLACES.top);
    return args.length?'Строим. Вернуть имя: write':'Возвращаем имя.';
  }},
  hop:{about:'буквы прыгают волной',run(){
    if(!live)throw new Fail('Буквы прыгают только в 3D.');
    for(let i=0;i<World.size;i++)setTimeout(()=>World.hop(i,11),i*120);
  }},
  storm:{about:'ударить молнией',run(){
    if(!live)throw new Fail('Молнии бывают только в 3D.');
    if(mode!==1)setManualWeather(1);
    World.strike();
  }},
  aurora:{use:'aurora on | off',about:'северное сияние',run([value]){
    if(!found.includes(4))throw new Fail('Сначала разгадай, что говорит маяк: hint 5');
    wish.aurora=choose(value||'on',{on:1,off:0},'aurora on | off');
    syncSky();
    return wish.aurora?'Видно только ночью: sky night':'Сияние погасло.';
  }},
  morse:{use:'morse <текст>',about:'передать текст вспышками маяка',async run(args){
    const message=need(args.join(' ').slice(0,24),'morse <текст>'),codes=[...message.toUpperCase()].map(ch=>MORSE[ch]||MORSE[RUSSIAN[ch]]).filter(Boolean);
    if(!codes.length)throw new Fail('Этого морзянкой не передать.');
    print(codes.join('  ').replace(/\./g,'·').replace(/-/g,'—'),'cool');
    await blink(message,150);
    return 'Передано.';
  }},
  signal:{about:'запустить передачу маяка',async run(){
    if(host!=='lighthouse')throw new Fail('Сигнал подают с маяка: ssh lighthouse');
    print('Маяк передаёт. Смотри на фонарь. Прервать: Ctrl+C');
    await blink(reveal([35,48,51,44,61,47],'beacon'));
    return 'Передача окончена. Повторить: signal';
  }},
  photo:{about:'сохранить снимок озера',async run(){
    if(!live)throw new Fail('Снимать нечего: 3D не запустилось.');
    const url=URL.createObjectURL(await World.photo()),link=document.createElement('a');
    link.href=url;link.download='ospanov-lake.png';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),5000);
    return 'Снимок сохранён как ospanov-lake.png';
  }},
  sail:{use:'sail [парус]',about:'сменить парус на лодке',run([name]){
    const list=Voyage.sails();
    if(!name)return list.map(s=>[s.current?ok('● '):'○ ',s.open?cmd('sail '+s.name,s.name.padEnd(9)):dim(s.name.padEnd(9)),s.title,...(s.open?[]:[dim('  откроется: '+s.need)])]);
    const s=list.find(q=>q.name===name||q.title===name);
    if(!s)throw new Fail('Такого паруса нет.');
    if(!Voyage.hoist(s.name))throw new Fail('Этот парус ещё закрыт: '+s.need+'.');
    return 'Подняли '+s.title+' парус.';
  }},
  fireworks:{about:'салют',run(){
    if(!root)throw new Fail('Порох выдают только капитану. Собери флаги: flags');
    World.fireworks(12);
  }},

  nmap:{use:'nmap [хост]',about:'кто живёт на озере',async run([name]){
    const list=Object.entries({cabin:['10.0.0.11','22/ssh','домик'],lighthouse:['10.0.0.12','22/ssh','маяк'],pier:['10.0.0.13','22/ssh, 80/http','причал'],mailbox:['10.0.0.14','22/ssh, 25/smtp','почтовый ящик']}).filter(([key])=>!name||name==='lake'||key===name);
    if(!list.length)throw new Fail('Сканировать можно только озеро: nmap');
    for(const [key,[ip,ports,title]] of list){
      await pausable(260);
      print([ip.padEnd(12),cmd('ssh '+key,key.padEnd(12)),ports.padEnd(18),dim(title)]);
    }
    return 'Готово, узлов: '+list.length;
  }},
  ping:{use:'ping <хост>',about:'проверить связь',async run([name]){
    const place=findPlace(need(name,'ping cabin | lighthouse | pier | mailbox'));
    if(!place?.host)throw new Fail(name+': неизвестный узел');
    const times=[];
    for(let i=0;i<4;i++){
      const ms=1.5+Math.random()*3;
      times.push(ms);
      print('64 байта от '+place.host+': время '+ms.toFixed(1)+' мс');
      await pausable(420);
    }
    return 'Потерь нет, в среднем '+(times.reduce((a,b)=>a+b)/4).toFixed(1)+' мс';
  }},
  ssh:{use:'ssh cabin | lighthouse | pier | mailbox',about:'зайти на узел (и прилететь туда)',async run([name='']){
    const place=findPlace(name.split('@').pop());
    if(!place?.host)throw new Fail('Как пользоваться: '+commands.ssh.use);
    await pausable(350);
    host=place.host;path=[...home];old=path;
    fly(place);
    return place.hello?[place.hello,['Осмотреться: ',cmd('ls'),'. Вернуться: ',cmd('exit')]]:'Ты снова на озере.';
  }},
  curl:{use:'curl ospanov.xyz\ncurl pier\ncurl "pier/crates?file=git.txt"',about:'запросить страницу',async run(args){
    const url=need(args.find(a=>!a.startsWith('-')),'curl <адрес>').replace(/^https?:\/\//,'').replace(/:80(?=\/|$)/,'');
    if(/^(www\.)?ospanov\.xyz\/?$/.test(url)){
      try{return (await (await fetch(location.pathname)).text()).trimEnd()}
      catch{throw new Fail('Страница не ответила.')}
    }
    const [,server,rest='/']=/^([^/?]+)(.*)$/.exec(url)||[];
    if(server!=='pier'&&server!=='10.0.0.13')throw new Fail(server+': в озере такого сервера нет. Попробуй curl pier');
    await pausable(200);
    if(rest===''||rest==='/')return ['<h1>Причал</h1>','<ul>',...Object.keys(trees.pier.srv.crates).map(f=>'  <li><a href="/crates?file='+f+'">'+f+'</a></li>'),'</ul>'].join('\n');
    const file=/^\/crates\/?\?(?:.*&)?file=([^&]*)/.exec(rest)?.[1];
    if(file===undefined)throw new Fail('404: такой страницы на причале нет');
    // The bug on display: the parameter goes straight into a path.
    const parts=['srv','crates'];
    for(const part of decodeURIComponent(file).split('/')){
      if(part==='..')parts.pop();
      else if(part&&part!=='.')parts.push(part);
    }
    if(full(parts)==='/srv/captain.log')return 'Журнал капитана\n\nФайлы отдаём по имени из запроса, проверку допишу завтра.\n(запись трёхлетней давности)\n\n'+reveal([22,5,4,21,11,13,10,6,47,13,10,6,47,26,9,19,3,1,58,6,31,54,17,26,21,54,13,29,28,13,24],'pier');
    const keep=host;
    host='pier';
    try{
      const item=node(parts,true);
      if(isDir(item))throw new Fail('403: это каталог '+full(parts));
      return read(item);
    }catch(error){
      throw error instanceof Fail&&error.message.startsWith('403')?error:new Fail('404: файл '+full(parts)+' не найден');
    }finally{host=keep}
  }},
  base64:{use:'base64 [-d] <файл>\necho текст | base64',about:'кодировать и декодировать base64',run(args,{input}){
    const value=args.filter(a=>a!=='-d'&&a!=='--decode'),source=value.length?tryOpen(value.join(' ')):input;
    need(source??undefined,'base64 [-d] <файл>');
    return args.includes('-d')||args.includes('--decode')?decode64(source):encode64(source);
  }},
  rot13:{use:'rot13 <текст>',about:'сдвиг на 13 букв',run:(args,{input})=>need(args.join(' ')||input||undefined,'rot13 <текст>').replace(/[a-z]/gi,c=>String.fromCharCode((c<='Z'?90:122)>=(c=c.charCodeAt(0)+13)?c:c-26))},
  sha256:{use:'sha256 <текст>',about:'хеш строки',run:async(args,{input})=>digest(need(args.join(' ')||input||undefined,'sha256 <текст>'))},
  jwt:{use:'jwt <файл или токен>           разобрать\njwt -e <заголовок> <данные>    собрать без подписи',about:'разобрать или собрать токен',run(args,{input}){
    if(args[0]==='-e'){
      const [,head,body]=args;
      need(body,'jwt -e \'{"alg":"..."}\' \'{"role":"..."}\'');
      try{return url64(JSON.stringify(JSON.parse(head)))+'.'+url64(JSON.stringify(JSON.parse(body)))+'.'}
      catch{throw new Fail('Заголовок и данные должны быть в формате JSON, в одинарных кавычках.')}
    }
    const {head,body,mark}=parseToken(tokenFrom(need(args[0]||input||undefined,'jwt <файл или токен>')));
    return [[hot('заголовок '),JSON.stringify(head)],[hot('данные    '),JSON.stringify(body)],[hot('подпись   '),mark||'(нет)']];
  }},
  login:{use:'login <токен>',about:'войти в каюту по токену',run([value],{input}){
    const token=tokenFrom(need(value||input||undefined,'login <токен>')).trim(),{head,body,mark}=parseToken(token);
    // The bug on display: the server believes a token that says it needs no signature.
    const unsigned=/^none$/i.test(head.alg)&&!mark;
    if(!unsigned&&token!==TOKEN)throw new Fail('Подпись не сходится. Сервер помнит свой ключ.');
    if(body.role!=='captain')return 'Привет, '+(body.user||'никто')+'. Роль: '+(body.role||'нет')+'. Каюта открыта только капитану (captain).';
    return [['Добро пожаловать, капитан. '],[ok(reveal([5,13,17,19,26,7,11,21,4,2,43,21,27,27,16,21,47,21,13,14,49,13,14,30,17,28],'captain'))],dim('Настоящий сервер обязан сам решать, каким алгоритмом проверять подпись.')].map(v=>Array.isArray(v)?v:[v]);
  }},

  flags:{about:'найденные флаги',run:()=>[
    ...FLAGS.map((f,i)=>[found.includes(i)?ok('✔ '):'○ ',(i+1)+'. '+f.title.padEnd(22),...(found.includes(i)?[]:[cmd('hint '+(i+1),'подсказка')])]),
    '',rooted()?[hot('Собраны все. '),'Доступно: ',cmd('sudo su')]:'Есть ответ? Просто введи flag{...}'
  ]},
  hint:{use:'hint <номер>',about:'подсказка к флагу',run([value]){
    const n=Number(value)-1,flag=FLAGS[n];
    if(!flag)throw new Fail('Как пользоваться: hint 1 … hint '+FLAGS.length);
    const step=asked[n]=Math.min(2,(asked[n]||0)+1);
    return [[hot(flag.title+'. '),flag.hints[step-1]],...(step<2?[['Мало? Ещё раз: ',cmd('hint '+value)]]:[])];
  }},
  flag:{use:'flag flag{...}',about:'сдать флаг',run:args=>checkFlag(need(args.join(' '),'flag flag{...}'))},

  game:{use:'game            игра на озере\ngame classic    старый игровой автомат',about:'поймай звезду',run([kind]){
    hide();
    if(kind==='classic'||!live)openArcade(byId('playButton'));
    else Voyage.open(byId('playButton'));
  }},
  cert:{about:'показать сертификат Cisco',run(){hide();fly(PLACES.lighthouse);setTimeout(()=>byId('viewCert').click(),live&&!still.matches?1400:200)}},
  whoami:{about:'кто я',run:()=>root?'root, капитан озера':'guest. А хозяин озера — Мақсат, он же Ospanov: cat about.txt'},
  id:{run:()=>root?'uid=0(root) gid=0(root)':'uid=1000(guest) gid=1000(guest)'},
  uname:{run:()=>'LakeOS 3.0 WebGL2 '+host},
  hostname:{run:()=>host},
  date:{about:'время',run:()=>new Date().toLocaleString('ru-RU',{dateStyle:'full',timeStyle:'medium'})},
  uptime:{about:'сколько открыта страница',run:()=>'На озере уже '+ago()},
  history:{about:'прошлые команды',run:()=>past.map((c,i)=>String(i+1).padStart(3)+'  '+c).join('\n')},
  neofetch:{about:'сведения о системе',run(){
    const art=['','         ▄▀▀▀▄','         ▀   ▀','      ▄█▄','     █████   ▄█▄','   ▄███████ █████','  ██████████████▄','▄█████████████████▄','▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀',''];
    const s=live?World.stats:null,ua=navigator.userAgentData?.brands?.find(b=>!/not|chromium/i.test(b.brand));
    const browser=ua?ua.brand+' '+ua.version:/Firefox\/(\d+)/.exec(navigator.userAgent)?.[0].replace('/',' ')||(/Version\/([\d.]+).*Safari/.exec(navigator.userAgent)?'Safari':'');
    const info=[[hot((root?'root':'guest')+'@'+host)],[dim('─────────────────')],['Система      LakeOS 3.0'+(browser?' · '+browser:'')],['Видеокарта   '+(s?.gpu||'не используется')],['Экран        '+innerWidth+'×'+innerHeight+(s?', озеро '+s.width+'×'+s.height:'')],
      ['Кадров/с     '+(s?s.fps:'—')],['Деревьев     '+(s?s.trees:'0')],['Луна         '+astro.moon.name.toLowerCase()+', '+Math.round(100*astro.moon.fraction)+' %'],['Флаги        '+found.length+' из '+FLAGS.length],['Рекорд       '+Voyage.record]];
    return log.clientWidth<560?info:info.map((row,i)=>[{t:(art[i]||'').padEnd(23),c:'cool'},...row]);
  }},
  sudo:{about:'выполнить от имени капитана',use:'sudo su',run(args){
    if(!rooted())throw new Fail('guest нет в списке sudoers. О попытке доложено коту.');
    if(args[0]!=='su'&&args.length)return commands[args[0]]?commands[args[0]].run(args.slice(1),{input:null}):'Неизвестная команда.';
    if(root)return 'Ты уже капитан.';
    root=true;host='lake';path=[];
    if(live){
      World.write('ROOT');
      World.fireworks(10);
      fly(PLACES.top);
    }
    return [[ok('Капитан на мостике.')],['Открылся каталог ',cmd('ls /root','/root'),', команда ',cmd('fireworks'),' и пиратский парус: ',cmd('sail pirate')]];
  }},
  rm:{about:'лучше не надо',async run(args){
    if(!args.some(a=>/^-.*r/.test(a))||!args.some(a=>/^\/\*?$/.test(a)))throw new Fail('Файлы общие, удалять нечего.');
    if(!root)throw new Fail('Нет прав. И хорошо.');
    for(const name of ['/boat','/lighthouse','/forest','/letters','/sky']){
      print('удаление '+name);
      await pausable(380);
    }
    if(live)World.write('-');
    changeTheme('night');
    await pausable(3200);
    if(live)World.write(World.home);
    changeTheme('auto');
    return 'Шутка. Озеро восстановлено из резервной копии. Делай их и ты.';
  }},
  vim:{run:()=>'Ты в vim. Выйти ещё никому не удавалось. Ладно, :q за тебя.'},
  make:{run:args=>args[0]==='coffee'?'418: это лодка, а не кофеварка':'make: нет правила для цели'},
  sl:{async run(){
    const art=['       |\\','       | \\','       |  \\','  _____|___\\__','  \\  =^.^=    /','~~~\\_________/~~~~'];
    const rows=art.map(()=>{const el=document.createElement('div');el.className='cool';lines.append(el);return el}),width=Math.max(20,Math.floor(log.clientWidth/8.2));
    for(let x=-18;x<width;x+=1.4){
      art.forEach((row,i)=>rows[i].textContent=(x<0?row.slice(Math.round(-x)):' '.repeat(Math.round(x))+row).slice(0,width)||'\u00a0');
      log.scrollTop=log.scrollHeight;
      await pausable(34);
    }
    rows.forEach(el=>el.remove());
    return 'Может, ls?';
  }},
  clear:{about:'очистить экран',run(){lines.replaceChildren()}},
  exit:{about:'выйти с узла или закрыть терминал',run(){
    if(root){root=false;if(live)World.write(World.home);path=[...home];return 'Капитан сошёл на берег.'}
    if(host!=='lake'){host='lake';path=[...home];return 'Ты снова на озере.'}
    hide();
  }}
};
// Familiar names from other shells and from the old terminal
const ALIASES={about:'cat ~/about.txt',contact:'cat ~/contacts.txt',contacts:'cat ~/contacts.txt',skills:'cat ~/skills/*',theme:'sky',dir:'ls',ll:'ls -la',cls:'clear',quit:'exit',logout:'exit',':q':'exit',nano:'vim',emacs:'vim',vi:'vim',su:'sudo su',фото:'photo',помощь:'help',coffee:'make coffee',meow:'cat',reboot:'write',reset:'clear',cp:'rm',mv:'rm',submit:'flag',beacon:'signal'};

function part(args,input,cut,name){
  const at=args.findIndex(a=>/^-n/.test(a)),rest=[...args];
  let n=10;
  if(at>=0){
    const glued=args[at].slice(2);
    n=Number(glued||args[at+1]);
    rest.splice(at,glued?1:2);
  }else if(/^-\d+$/.test(args[0]||'')){n=Number(args[0].slice(1));rest.shift()}
  if(!(n>0))throw new Fail('Как пользоваться: '+name+' -n 5 <файл>');
  return cut(rowsOf(rest,input,name+' <файл>'),n).join('\n');
}
function tryOpen(value){try{return open(value)}catch{return value}}
function chunk(list,n){const out=[];for(let i=0;i<list.length;i+=n)out.push(list.slice(i,i+n));return out}

/* ---------- Shell ---------- */
// Splits a line into words and operators, respecting quotes.
function parse(source){
  const words=[];
  let word='',open=false,quote='',glob=false;
  const push=()=>{if(open||word)words.push({word,glob});word='';open=glob=false};
  for(let i=0;i<source.length;i++){
    const ch=source[i];
    if(quote){
      if(ch===quote)quote='';
      else word+=ch;
    }else if(ch==='"'||ch==="'"){quote=ch;open=true}
    else if(ch==='\\'&&i+1<source.length)word+=source[++i];
    else if(/\s/.test(ch))push();
    else if(ch==='|'||ch===';'||(ch==='&'&&source[i+1]==='&')){
      push();
      words.push({op:ch==='&'?'&&':ch});
      if(ch==='&')i++;
    }else{
      if(ch==='*')glob=true;
      word+=ch;
    }
  }
  if(quote)throw new Fail('Не закрыта кавычка '+quote);
  push();
  return words;
}
function expand({word,glob}){
  word=word.replace(/\$(USER|HOME|HOSTNAME)\b/g,(_,name)=>({USER:root?'root':'guest',HOME:'/home/guest',HOSTNAME:host})[name]);
  if(!glob)return [word];
  const cut=word.lastIndexOf('/')+1,fits=new RegExp('^'+word.slice(cut).replace(/[.+^${}()|[\]\\]/g,'\\$&').replace(/\*/g,'.*')+'$');
  try{
    const dir=node(resolve(word.slice(0,cut)||'.')),list=names(dir,false).filter(name=>fits.test(name)&&!isDir(dir[name]));
    return list.length?list.map(name=>word.slice(0,cut)+name):[word];
  }catch{return [word]}
}
let stopped=false;
async function pausable(ms){
  await wait(ms);
  if(stopped){stopped=false;throw new Fail('^C')}
}
function distance(a,b){
  const row=Array.from({length:b.length+1},(_,i)=>i);
  for(let i=1;i<=a.length;i++)for(let j=1,diag=row[0]++;j<=b.length;j++){
    const up=row[j];
    row[j]=Math.min(up+1,row[j-1]+1,diag+(a[i-1]!==b[j-1]));
    diag=up;
  }
  return row[b.length];
}
async function pipeline(stages){
  let input=null,result;
  for(const words of stages){
    let [name,...args]=words.flatMap(expand);
    if(!name)throw new Fail('Пустая команда рядом с |');
    if(/^flag\{.*\}$/i.test(name)){args=[name];name='flag'}
    const key=name.toLowerCase(),known=Object.hasOwn(commands,key);
    if(!known&&Object.hasOwn(ALIASES,key)){
      const extra=ALIASES[key].split(' ');
      name=extra.shift();
      args=[...extra.flatMap(word=>expand({word,glob:word.includes('*')})),...args];
      if(key==='theme'&&!args.length)args=[document.body.classList.contains('night')?'day':'night'];
    }else if(known)name=key;
    if(!Object.hasOwn(commands,name)){
      const near=Object.keys(commands).map(c=>[distance(c,key),c]).sort((a,b)=>a[0]-b[0])[0];
      const fail=new Fail('Нет такой команды: '+name);
      if(near[0]<3&&key.length>1)fail.tip=[['Может быть, ',cmd([near[1],...args].join(' '),near[1]),'?']];
      else fail.tip=[['Все команды: ',cmd('help')]];
      throw fail;
    }
    if(args.includes('--help'))return [commands[name].use||commands[name].about||'Справки нет.'];
    result=await commands[name].run(args,{input});
    input=result===undefined?'':typeof result==='string'?result:result.map(flat).join('\n');
  }
  return result;
}
let busy=false,cursor=0;
const past=[];
async function submit(source){
  if(busy)return;
  const value=source.trim();
  print([{t:sign.textContent+' ',c:'prompt'},value],'entered');
  line.value='';
  suggest();
  if(!value)return;
  if(past.at(-1)!==value)past.push(value);
  cursor=past.length;
  busy=true;
  stopped=false;
  form.classList.add('busy');
  try{
    const words=parse(value),groups=[{stages:[[]],op:';'}];
    for(const w of words){
      if(w.op==='|')groups.at(-1).stages.push([]);
      else if(w.op)groups.push({stages:[[]],op:w.op});
      else groups.at(-1).stages.at(-1).push(w);
    }
    let good=true;
    for(const {stages,op} of groups){
      if(stages.length===1&&!stages[0].length)continue;
      if(op==='&&'&&!good)continue;
      try{
        const result=await pipeline(stages);
        good=true;
        if(result!==undefined)for(const row of typeof result==='string'?[result]:result)print(row);
      }catch(error){
        good=false;
        if(!(error instanceof Fail))throw error;
        print(error.message,'bad');
        error.tip?.forEach(row=>print(row));
      }
    }
  }catch(error){
    print(error instanceof Fail?error.message:'Что-то сломалось: '+error.message,'bad');
  }
  busy=false;
  form.classList.remove('busy');
  address();
  log.scrollTop=log.scrollHeight;
}
function address(){
  sign.textContent=(root?'root':'guest')+'@'+host+':'+short(path)+(root?'#':'$');
}

/* ---------- Completion ---------- */
function options(value){
  const before=value.split(/[|;]|&&/).pop().trimStart(),words=before.split(/\s+/),last=words.at(-1);
  if(words.length<2)return {last,list:Object.keys(commands).filter(c=>commands[c].about).concat(Object.keys(ALIASES).filter(a=>/^[a-z]{3,}$/.test(a))).filter(c=>c.startsWith(last)).sort()};
  const fixed={goto:['top','cabin','lighthouse','pier','mailbox'],ssh:['cabin','lighthouse','pier','mailbox'],ping:['cabin','lighthouse','pier','mailbox'],sky:['day','night','auto'],weather:['clear','rain','snow','clouds','fog','auto'],
    season:['winter','spring','summer','autumn','auto'],sail:Voyage.sails().filter(s=>s.open).map(s=>s.name),man:Object.keys(commands),curl:['pier','ospanov.xyz'],game:['classic'],aurora:['on','off'],hint:['1','2','3','4','5']}[words[0]];
  if(fixed)return {last,list:fixed.filter(v=>v.startsWith(last))};
  const cut=last.lastIndexOf('/')+1;
  try{
    const dir=node(resolve(last.slice(0,cut)||'.'));
    return {last,list:names(dir,last.slice(cut).startsWith('.')).filter(name=>name.startsWith(last.slice(cut))).map(name=>last.slice(0,cut)+name+(isDir(dir[name])?'/':''))};
  }catch{return {last,list:[]}}
}
function complete(){
  const {last,list}=options(line.value);
  if(!list.length)return;
  let common=list[0];
  for(const item of list)while(!item.startsWith(common))common=common.slice(0,-1);
  if(common.length>last.length||list.length===1)line.value=line.value.slice(0,line.value.length-last.length)+common+(list.length===1&&!common.endsWith('/')?' ':'');
  else{
    print([{t:sign.textContent+' ',c:'prompt'},line.value],'entered');
    print([dim(list.join('  '))]);
  }
  suggest();
}
// A pale continuation after the cursor: from the history first, then from the list of commands.
function suggest(){
  const value=line.value;
  let tail='';
  if(value){
    const earlier=past.findLast?.(c=>c.startsWith(value)&&c!==value);
    if(earlier)tail=earlier.slice(value.length);
    else{
      const {last,list}=options(value);
      if(last&&list.length&&list[0]!==last)tail=list[0].slice(last.length);
    }
  }
  ghost.textContent=tail;
  ghost.style.setProperty('--shift',[...value].length+'ch');
}
line.oninput=suggest;
line.onkeydown=e=>{
  if(e.key==='Tab'&&line.value){e.preventDefault();complete()}
  else if((e.key==='ArrowRight'||e.key==='End')&&ghost.textContent&&line.selectionStart===line.value.length){
    e.preventDefault();
    line.value+=ghost.textContent;
    suggest();
  }else if(e.key==='ArrowUp'||e.key==='ArrowDown'){
    e.preventDefault();
    cursor=Math.max(0,Math.min(past.length,cursor+(e.key==='ArrowUp'?-1:1)));
    line.value=past[cursor]||'';
    suggest();
  }else if(e.ctrlKey&&e.code==='KeyL'){e.preventDefault();commands.clear.run()}
  else if(e.ctrlKey&&e.code==='KeyU'){e.preventDefault();line.value='';suggest()}
  else if(e.ctrlKey&&e.code==='KeyC'&&!getSelection().toString()){
    e.preventDefault();
    if(busy)stopped=true;
    else{print([{t:sign.textContent+' ',c:'prompt'},line.value+'^C'],'entered');line.value='';suggest()}
  }
};
form.onsubmit=e=>{e.preventDefault();submit(line.value)};
// A click anywhere puts the cursor into the line, unless text is being selected.
box.addEventListener('click',e=>{if(!e.target.closest('button,a')&&!getSelection().toString())line.focus({preventScroll:true})});

/* ---------- Opening and closing ---------- */
let greeted=false,back=null;
const shown=()=>!box.hidden&&!box.classList.contains('leaving');
async function show(){
  if(shown()||Voyage.active||document.querySelector('dialog[open]'))return;
  back=document.activeElement;
  box.hidden=false;
  box.classList.remove('leaving');
  document.body.classList.add('console-open');
  if(live)World.lower(.5);
  shelter();
  if(!still.matches)box.animate([{transform:'translateY(-100%)'},{transform:'none'}],{duration:340,easing:'cubic-bezier(.2,.8,.2,1)'});
  address();
  if(matchMedia('(pointer:fine)').matches)line.focus({preventScroll:true});
  if(greeted)return;
  greeted=true;
  const rows=[[hot('Терминал озера '),dim('LakeOS 3.0')],[found.length?'Найдено флагов: '+found.length+' из '+FLAGS.length+'. Список: ':'На озере спрятаны пять флагов. С чего начать: ',cmd(found.length?'flags':'cat README')],['Попробуй ',cmd('write ПРИВЕТ'),', ',cmd('weather rain'),', ',cmd('ssh lighthouse'),' или ',cmd('help'),'.'],''];
  for(const row of rows){print(row);if(!still.matches)await wait(110)}
}
async function hide(){
  if(!shown())return;
  stopped=busy;
  document.body.classList.remove('console-open');
  if(live)World.lower(0);
  if(!still.matches){
    box.classList.add('leaving');
    await box.animate([{transform:'none'},{transform:'translateY(-100%)'}],{duration:240,easing:'cubic-bezier(.5,0,.9,.4)'}).finished.catch(()=>{});
  }
  // It may have been opened again in the meantime.
  if(!document.body.classList.contains('console-open'))box.hidden=true;
  box.classList.remove('leaving');
  shelter();
  if(box.contains(document.activeElement)||document.activeElement===document.body)back?.focus?.({preventScroll:true});
}
const toggle=()=>shown()?hide():show();
addEventListener('keydown',e=>{
  if(e.ctrlKey||e.altKey||e.metaKey)return;
  if(e.code==='Backquote'||/^[`~ёЁ]$/.test(e.key)){
    // In the Russian layout this key types «ё», so let it through while somebody is writing.
    if(shown()&&document.activeElement===line&&(line.value||/ё/i.test(e.key)))return;
    e.preventDefault();
    if(!e.repeat)toggle();
  }else if(e.code==='Escape'&&shown()&&!document.querySelector('dialog[open]')){
    e.preventDefault();
    hide();
  }
});
byId('consoleClose').onclick=hide;
for(const name of ['help','ls','flags','weather rain','game']){
  const button=document.createElement('button');
  button.type='button';
  button.textContent=name;
  button.onclick=()=>submit(name);
  byId('shortcuts').append(button);
}
return {show,hide,toggle,run:submit,get open(){return shown()},get rooted(){return rooted()}};
})();
