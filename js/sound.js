'use strict';
/* A small synthesizer for the game: oscillators and noise, no audio files.
   Nothing sounds until the visitor starts a game, and the choice to mute is remembered. */
const Sound=(()=>{
const key='ospanov-sound';
let rig=null,muted=false,hiss=null;
try{muted=localStorage.getItem(key)==='off'}catch{}

function build(ctx){
  const out=ctx.createGain(),press=ctx.createDynamicsCompressor();
  out.gain.value=.34;
  out.connect(press).connect(ctx.destination);
  return {ctx,out};
}
function ready(){
  if(muted)return false;
  if(!rig){
    const Context=window.AudioContext||window.webkitAudioContext;
    if(!Context)return false;
    rig=build(new Context());
  }
  if(rig.ctx.state==='suspended')rig.ctx.resume();
  return true;
}
// One note. `bend` is how far the pitch slides, in hertz.
function tone({ctx,out},freq,{at=0,time=.25,type='triangle',level=.5,bend=0}={}){
  const start=ctx.currentTime+at,osc=ctx.createOscillator(),env=ctx.createGain();
  osc.type=type;
  osc.frequency.setValueAtTime(freq,start);
  if(bend)osc.frequency.exponentialRampToValueAtTime(Math.max(20,freq+bend),start+time);
  env.gain.setValueAtTime(0,start);
  env.gain.linearRampToValueAtTime(level,start+.006);
  env.gain.exponentialRampToValueAtTime(.0008,start+time);
  osc.connect(env).connect(out);
  osc.start(start);
  osc.stop(start+time+.02);
}
// Filtered noise: splashes, wind, thunder.
function rush({ctx,out},{at=0,time=.3,level=.4,from=1200,to=300,type='lowpass',soft=.01}={}){
  if(!hiss||hiss.sampleRate!==ctx.sampleRate){
    hiss=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate);
    const data=hiss.getChannelData(0);
    for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
  }
  const start=ctx.currentTime+at,source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),env=ctx.createGain();
  source.buffer=hiss;
  source.loop=true;
  filter.type=type;
  filter.frequency.setValueAtTime(from,start);
  filter.frequency.exponentialRampToValueAtTime(to,start+time);
  env.gain.setValueAtTime(0,start);
  env.gain.linearRampToValueAtTime(level,start+soft);
  env.gain.exponentialRampToValueAtTime(.0008,start+time);
  source.connect(filter).connect(env).connect(out);
  source.start(start,Math.random());
  source.stop(start+time+.02);
}
const note=semitones=>523.25*2**(semitones/12);
// Stars play this tune: the longer the streak, the further it goes.
const tune=[0,4,7,12,9,12,16,12,14,16,19,16,21,19,24,19];
const effects={
  star(r,i=0){
    const n=tune[i%tune.length]+(i>=tune.length?12:0);
    tone(r,note(n),{time:.4,level:.42});
    tone(r,note(n+12),{at:.03,time:.25,type:'sine',level:.16});
  },
  miss:r=>rush(r,{time:.3,level:1.1,from:900,to:180}),
  splash:r=>rush(r,{time:.45,level:.75,from:1500,to:240}),
  hit(r){
    rush(r,{time:.6,level:1.5,from:1900,to:70});
    tone(r,170,{time:.5,type:'sawtooth',level:.36,bend:-125});
  },
  gift:r=>[0,7,12,19].forEach((n,i)=>tone(r,note(n),{at:i*.06,time:.3,type:'square',level:.12})),
  shield:r=>[12,5].forEach((n,i)=>tone(r,note(n),{at:i*.08,time:.35,type:'sine',level:.4})),
  stage:r=>[0,4,7,12,16,19,24].forEach((n,i)=>tone(r,note(n),{at:i*.075,time:.5,level:.3})),
  over:r=>[7,3,0,-5].forEach((n,i)=>tone(r,note(n-12),{at:i*.17,time:.6,level:.36})),
  wind:r=>rush(r,{time:1.9,level:.4,from:420,to:900,type:'bandpass',soft:.7}),
  thunder(r){
    rush(r,{at:.25,time:2.4,level:1.5,from:190,to:45,soft:.05});
    rush(r,{at:.9,time:1.8,level:.9,from:120,to:40,soft:.3});
  },
  bump:r=>rush(r,{time:.2,level:2,from:700,to:150,type:'bandpass'}),
  tick:r=>tone(r,note(12),{time:.06,type:'square',level:.12})
};
return {
  effects,build,
  play(name,value){if(ready())effects[name](rig,value)},
  get muted(){return muted},
  toggle(){
    muted=!muted;
    try{localStorage.setItem(key,muted?'off':'on')}catch{}
    if(!muted)this.play('gift');
    return muted;
  }
};
})();
