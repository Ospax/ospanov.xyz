'use strict';
// Both companions share one click-through canvas and the same pointer tracking.
function installCompanions(){
  const canvas=byId('firefly'),brush=canvas.getContext('2d');
  const clamp=(n,min,max)=>Math.max(min,Math.min(n,max));
  const trail=[];
  let x,y,vx,vy,tx,ty,start,last,moved,frameId=0,heart=null;
  const ink='#322039',honey='#ffb531',light='#fff7a6';
  const colors={'#':ink,g:honey,y:light,p:'#fc845e',w:'#fffce3',a:'#b7f5ed',
    b:'#3476ed',c:'#37d9f5',v:'#7755cc',l:'#d9adff'};
  const body=[
    '..#.....#..',
    '...#...#...',
    '..#######..',
    '.#yyyyyyy#.',
    '#yy#yyy#yy#',
    '#yp#yyy#py#',
    '.#gggyggg#.',
    '..#######..',
    '...#yyy#...',
    '...#ywy#...',
    '....#g#....',
    '.....#.....'
  ];
  const wings=[
    ['.###..','#waa#.','#waa#.', '.#aa##','..###.'],
    ['......','......','.####.','#wwaa#','.####.'],
    ['......','......','...##.','.##aa#','#waa#.','.###..']
  ];
  // Right wing, from spread to folded. The hindwing closes a little later.
  const butterflyWings=[
    ['......####.','....##waa##','..##accbb#w','.#accbbb#w#','#accbbbcb##',
     '#cbbvbbc##.','#bvvbb##...','#######....','#vllvvb#...','#lvvvbc#...',
     '.#vvbb##...','.#bb#w#....','..####.....','..#........'],
    ['.....###.','...##wa##','..#accbb#','.#accbb#w','#accbbc##',
     '#cbbvb#..','#bvv##...','#####....','#vllvb#..','#lvvbc#..',
     '.#vbb##..','.#b#w#...','..###....','..#......'],
    ['...##.','..#wa#','.#acb#','.#ccb#','#acb##',
     '#cbb#.','#bv#..','####..','#lvb#.','#vbc#.',
     '#vb##.','.#w#..','.##...','.#....'],
    ['..#.','.#a#','.#c#','#ac#','#cb#',
     '#b#.','#v#.','###.','#l#.','#v#.',
     '#b#.','##..','.#..','....']
  ];
  function butterfly(px,py,t){
    const phase=(t*3.25+.12*Math.sin(t*4))%1;
    const pose=[0,0,1,2,3,2,1,0][Math.floor(phase*8)];
    const bank=Math.sign(vx)*Math.min(1,Math.floor(Math.abs(vx)/70));
    for(const side of [-1,1]){
      sprite(butterflyWings[pose],px+side,py-7+side*bank,side);
    }
    sprite(['#...#','.#.#.','..#..','.###.','.#v#.','..#..','..#..','..#..','..#..','..#..','..#..'],px-2,py-6);
  }
  function sprite(pattern,cx,cy,dir=1){
    pattern.forEach((row,j)=>{
      for(let i=0;i<row.length;i++){
        const color=colors[row[i]];
        if(!color)continue;
        brush.fillStyle=color;
        brush.fillRect(cx+dir*i,cy+j,1,1);
      }
    });
  }
  function stop(){
    cancelAnimationFrame(frameId);
    frameId=0;
    trail.length=0;
    heart=null;
    brush.clearRect(0,0,canvas.width,canvas.height);
  }
  function resize(){
    stop();
    canvas.width=Math.ceil(innerWidth/2);
    canvas.height=Math.ceil(innerHeight/2);
  }
  function fly(now){
    const idle=(now-moved)/1000;
    if(idle>=8||document.querySelector('dialog[open],body.playing')){stop();return}
    const dt=clamp((now-last)/1000,0,.033);
    last=now;
    const t=Math.max(0,now-start)/1000;
    const night=document.body.classList.contains('night');
    const angle=Math.max(0,idle-.22)*2.4-Math.PI/4;
    const sway=night?0:5*Math.sin(t*6);
    const bob=night?2*Math.sin(t*5):5*Math.sin(t*9)+2*Math.sin(t*16);
    const aimX=clamp(tx+22*Math.cos(angle)+sway,12,canvas.width-12);
    const aimY=clamp(ty+16*Math.sin(angle)+bob,12,canvas.height-12);
    // Damped spring, stepped independently of the display refresh rate.
    const steps=Math.max(1,Math.ceil(dt*120)),step=dt/steps;
    for(let i=0;i<steps;i++){
      vx+=(175*(aimX-x)-26*vx)*step;
      vy+=(175*(aimY-y)-26*vy)*step;
      x+=vx*step;y+=vy*step;
    }
    const px=Math.round(x),py=Math.round(y);
    const fade=clamp(Math.min(t*7,8-idle),0,1);
    brush.clearRect(0,0,canvas.width,canvas.height);
    const tail=trail[trail.length-1];
    if(!tail||Math.hypot(x-tail.x,py+3-tail.y)>3){
      trail.push({x,y:py+3,born:now,drift:Math.random()*8-4});
    }
    while(trail.length&&now-trail[0].born>620)trail.shift();
    for(const spark of trail){
      const age=(now-spark.born)/620;
      const sx=Math.round(spark.x+age*spark.drift),sy=Math.round(spark.y+age*6);
      brush.globalAlpha=fade*(1-age);
      brush.fillStyle=night?(age<.4?light:'#ffad54'):(age<.4?'#fffdf3':'#6882dc');
      const size=age<.55&&spark.drift>1?1:0;
      brush.fillRect(sx-size,sy,1+size*2,1);
      brush.fillRect(sx,sy-size,1,1+size*2);
    }
    brush.globalAlpha=fade;
    if(night)firefly(px,py,t);
    else butterfly(px,py,t);
    if(heart){
      const age=(now-heart.born)/820;
      if(age>=1)heart=null;
      else{
        brush.globalAlpha=fade*clamp(2.5*(1-age),0,1);
        sprite(['.##.##.','#pp#pp#','#pwppp#','.#ppp#.','..#p#..','...#...'],
          heart.x-3,Math.round(heart.y-9-17*age));
      }
    }
    brush.globalAlpha=1;
    frameId=requestAnimationFrame(fly);
  }
  function firefly(px,py,t){
    const glow=brush.createRadialGradient(px,py+3,1,px,py+3,17+3*Math.sin(t*4));
    glow.addColorStop(0,'#ffea65da');
    glow.addColorStop(1,'#ffb42300');
    brush.fillStyle=glow;
    brush.fillRect(px-20,py-17,40,40);
    const wing=wings[[0,1,2,1][Math.floor(t*24)%4]];
    sprite(wing,px-10,py-4);
    sprite(wing,px+10,py-4,-1);
    sprite(body,px-5,py-6);
    if(t%3.1>2.96){
      brush.fillStyle=light;
      brush.fillRect(px-2,py-2,5,1);
    }
  }
  function follow(event){
    if(still.matches||!event.isPrimary||document.querySelector('dialog[open],body.playing'))return;
    tx=event.clientX*canvas.width/innerWidth;
    ty=event.clientY*canvas.height/innerHeight;
    moved=performance.now();
    if(!frameId){
      x=clamp(tx-34,12,canvas.width-12);
      y=clamp(ty+14,12,canvas.height-12);
      vx=vy=0;
      last=start=moved;
      frameId=requestAnimationFrame(fly);
    }
    if(event.type==='pointerdown'&&event.button===0&&!event.target.closest('a,button,input')){
      heart={x:Math.round(tx),y:Math.max(29,ty),born:moved};
    }
  }
  resize();
  window.addEventListener('resize',resize);
  still.addEventListener('change',resize);
  window.addEventListener('pointermove',follow,{passive:true});
  window.addEventListener('pointerdown',follow,{passive:true});
  document.documentElement.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse')stop()});
  document.addEventListener('visibilitychange',stop);
  window.addEventListener('blur',stop);
}
installCompanions();
