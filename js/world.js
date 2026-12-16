'use strict';
/* The lake in WebGL2: no libraries, no build step, no network requests.
   The scene is drawn into a small buffer and enlarged without smoothing,
   so the 3D world keeps the pixels of the original page and stays cheap to draw. */
const World=(()=>{
const {M,places}=Scene;
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const mix=(a,b,k)=>a+(b-a)*k;
const smooth=(a,b,v)=>{const t=clamp((v-a)/(b-a));return t*t*(3-2*t)};
const cycle=(v,p)=>((v%p)+p)%p;
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
const blend=(a,b,k)=>a.map((v,i)=>mix(v,b[i],k));
const spin=n=>cycle(Math.sin(n*27.963)*8342.39,1);

const ROWS=440,NEAR=.25,FAR=1400,SHADOW=2048;

/* ---------- Shaders ---------- */
const HEAD=`#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DShadow;
${Object.entries(M).map(([name,i])=>'#define '+name.toUpperCase()+' '+i).join('\n')}
layout(std140) uniform Frame{
  mat4 uView;
  mat4 uShade;
  vec4 uEye;      // camera, time
  vec4 uRight;    // camera axes; w: tangent of the half-angle across
  vec4 uUp;       //               w: the same upwards
  vec4 uForward;  //               w: -1 while drawing the reflection
  vec4 uSize;     // buffer size, size of one pixel
  vec4 uLight;    // towards the light, strength
  vec4 uOrb;      // towards the sun or the moon, tangent of its radius
  vec4 uMoon;     // lit part, lit side, night, cat
  vec4 uAir;      // haze, snow cover, clouds, lens shift across
  vec4 uMood;     // rain, snowfall, mist, lens shift upwards
  vec4 uSky[4];   // from the zenith to the horizon
  vec4 uWater[4]; // far, middle, near, sparkle
  vec4 uLamp[5];  // position, falloff
  vec4 uGlow[5];  // colour, strength
  vec4 uBeam;     // lighthouse beam: direction x z, strength; lightning
  vec4 uBeamAt;   // lamp, northern lights
  vec4 uGust;     // wind
};
`;
const TOOLS=`
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise(vec2 p){
  vec2 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
}
float bayer(){
  ivec2 q=ivec2(gl_FragCoord.xy)&3;
  const float m[16]=float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
  return (m[q.x+q.y*4]+.5)/16.;
}
vec3 skyAt(vec3 d){
  float k=3.*(1.-clamp(asin(clamp(d.y,0.,1.))/.47,0.,1.));
  vec3 c=k<1.?mix(uSky[0].rgb,uSky[1].rgb,k):k<2.?mix(uSky[1].rgb,uSky[2].rgb,k-1.):mix(uSky[2].rgb,uSky[3].rgb,k-2.);
  float a=max(dot(d,uOrb.xyz),0.);
  return mix(c,uWater[3].rgb,pow(a,60.)*.2*(1.-uAir.z*.8)*(uMoon.z>.5?.2+.5*uMoon.x:1.));
}
float beamAt(vec3 p){
  vec2 d=p.xz-uBeamAt.xz;
  float r=length(d);
  return uBeam.z*smoothstep(.988,.999,abs(dot(d/r,uBeam.xy)))*exp(-r*.012)*smoothstep(2.,9.,r);
}
`;

const SOLID_VS=HEAD+`
layout(location=0) in vec3 aPos;
layout(location=1) in vec2 aKind;   // material, detail
layout(location=2) in vec4 aPlace;  // instance: position, turn
layout(location=3) in vec4 aForm;   // instance: width, height, seed
uniform mat4 uModel;
uniform vec4 uCoat;                 // this object: depth of snow, icicles, glow (below zero: by the hour)
out vec3 vPos;
out float vDetail;
flat out int vKind;
flat out float vSeed;
void main(){
  vec3 p=aPos*aForm.xyx;
  float c=cos(aPlace.w),s=sin(aPlace.w);
  p=vec3(p.x*c+p.z*s,p.y,p.z*c-p.x*s);
  vKind=int(aKind.x+.5);
  vDetail=aKind.y;
  vSeed=aForm.z;
  if(vKind==SNOW)p.y+=aKind.y*uAir.y*(aKind.y>0.?uCoat.x:min(uCoat.x,1.4));
  if(vKind==ICICLE)p.y+=aKind.y*uAir.y*uCoat.y;
  if(vKind==PINE)p.x+=sin(uEye.w*1.3+aForm.z*40.+aPlace.x*.05)*p.y*p.y*.0011*(1.+uMood.x+uMood.y+abs(uGust.x)*.3);
  vec4 w=uModel*vec4(p+aPlace.xyz,1.);
  vPos=w.xyz;
  gl_Position=uView*w;
  if((vKind==RILL&&uMood.x<.03)||(vKind==ICICLE&&uAir.y*uCoat.y<.04))gl_Position=vec4(2.,2.,2.,1.);
}`;
const SOLID_FS=HEAD+TOOLS+`
in vec3 vPos;
in float vDetail;
flat in int vKind;
flat in float vSeed;
uniform vec4 uCoat;
uniform sampler2D uPalette;
uniform sampler2DShadow uShadow;
layout(location=0) out vec4 oColor;
layout(location=1) out vec4 oNormal;
vec4 tone(int row,int i){return texelFetch(uPalette,ivec2(i,row),0);}
vec3 ramp(int row,float v){
  v=clamp(v,0.,1.)*2.;
  return v<1.?mix(tone(row,0).rgb,tone(row,1).rgb,v):mix(tone(row,1).rgb,tone(row,2).rgb,v-1.);
}
float sunlit(vec3 n){
  vec3 q=(uShade*vec4(vPos+n*.3,1.)).xyz*.5+.5;
  if(any(lessThan(q,vec3(0.)))||any(greaterThan(q,vec3(1.))))return 1.;
  return texture(uShadow,vec3(q.xy,q.z-.0012));
}
void main(){
  if(uForward.w<0.&&vPos.y<-.02)discard;
  if(vKind==RILL){
    // Falling water: streaks that run down and break up; the heavier the rain, the denser they are.
    float run=vPos.y*.5+uEye.w*(3.4+2.2*vDetail)+vDetail*31.;
    if(noise(vec2(run*1.6,vDetail*57.))>.22+.3*uMood.x)discard;
  }
  // Flat shading: the normal comes from the triangle itself.
  vec3 n=normalize(cross(dFdx(vPos),dFdy(vPos)));
  vec3 toEye=uEye.xyz-vPos;
  float dist=length(toEye);
  vec3 v=toEye/dist;
  if(dot(n,v)<0.)n=-n;
  int kind=vKind;
  float cover=0.,rough=noise(vPos.xz*.32)+.5*noise(vPos.xz*1.9);
  if(kind==TURF){
    if(n.y<.7)kind=ROCK;
    if(vPos.y<.35+rough*.3)kind=SHORE;
    float high=vPos.y+rough*13.+n.y*9.;
    float bare=mix(56.,34.,uAir.y);
    cover=uAir.y*step(.6-.12*rough,n.y)*step(.12+rough*.16,vPos.y)*max(step(high,bare),step(.955,n.y));
    cover=max(cover,step(76.,high)*step(.5,n.y));
    if(high>bare)kind=ROCK;
  }else if(kind==PINE){
    // Snow clings to the tips of the branches.
    cover=step(.45,vDetail)*step(1.-.4*uAir.y,noise(vec2(vPos.x+vPos.z*.8,vPos.y*1.5)*1.15+vSeed*91.))*step(dist,120.);
  }else if(tone(kind,0).a>.5)cover=uAir.y*step(.62,n.y)*step(.15,uCoat.x);
  if(cover>.5)kind=SNOW;

  float direct=max(dot(n,uLight.xyz),0.)*uLight.w;
  if(direct>0.)direct*=sunlit(n);
  float value=.2+.17*n.y+.12*max(dot(n,v),0.)+.66*direct;
  if(kind==PINE)value+=.16*vDetail-.12+.1*(vSeed-.5);
  if(kind==TURF||kind==SNOW||kind==ROCK)value+=.1*(noise(vPos.xz*.7)-.5);
  if(vKind==TURF)value-=.2*smoothstep(4.,18.,vPos.y);
  if(kind==LOG||kind==PLANK||kind==CRATE)value+=.14*(vDetail-.5);
  if(kind==LETTER)value+=.12*(vDetail-.5);
  // A few clear steps of light, softened by a pixel pattern.
  float steps=value*7.;
  value=(floor(steps)+smoothstep(.3,.7,fract(steps)+(bayer()-.5)*.5))/7.;
  vec3 c=ramp(kind,value);

  float night=uMoon.z;
  vec3 warm=vec3(0.);
  for(int i=0;i<5;i++){
    vec3 d=uLamp[i].xyz-vPos;
    float q=dot(d,d);
    warm+=uGlow[i].rgb*uGlow[i].w/(1.+q*uLamp[i].w)*(.35+.65*max(dot(n,d/sqrt(q)),0.));
  }
  warm+=vec3(1.,.86,.58)*beamAt(vPos)*.8;
  c+=warm*(ramp(kind,.8)*.75+.12);

  if(tone(kind,2).a>.5){
    float flicker=.5+.5*sin(uEye.w*(1.+vDetail*2.)+vDetail*40.);
    c=mix(tone(kind,1).rgb,tone(kind,2).rgb,flicker*.35+.25*vDetail);
    if(kind==SCREEN)c=vDetail<.5?tone(kind,0).rgb:mix(tone(kind,1).rgb,tone(kind,2).rgb,step(.5,fract(uEye.w*.7+vPos.y*3.)));
    if(vDetail>1.5)c=ramp(kind,.52+.5*dot(n,vec3(-.42,.7,.58)));  // signs from the game keep their shape
    if(kind==WINDOW)c=mix(tone(kind,0).rgb,tone(kind,2).rgb,.45+.2*flicker+.2*sin(vPos.y*3.));
  }
  if(kind==LETTER){
    // After dark the blocks light up like windows: one by one, each in its own rhythm.
    float turn=fract(vDetail*7.31),on=uCoat.z<0.?smoothstep(0.,.07,night-.18-.7*turn):smoothstep(0.,.08,uCoat.z-.9*turn);
    float pulse=.5+.5*sin(uEye.w*(.5+vDetail)+vDetail*57.);
    float face=.4+.6*step(.8,abs(n.z));
    vec3 lit=mix(vec3(1.,.69,.45),vec3(1.,.93,.75),.35+.4*vDetail+.25*pulse);
    c=mix(c,lit*(.82+.18*vDetail),on*face*.92);
    if(uMood.x>.02&&abs(n.y)<.5){
      // Rain runs down the blocks in narrow streams: a bright drop in front, a fading trail above it.
      float across=(abs(n.z)>.5?vPos.x:vPos.z)*3.7,lane=floor(across),seed=hash(vec2(lane,floor(n.x*3.+n.z*7.)+11.));
      float y=vPos.y*(.13+.12*seed)+uEye.w*(.35+.7*seed)+seed*29.,trail=1.-fract(y);
      float flow=step(hash(vec2(lane,floor(y)+seed*91.)),.07+.2*uMood.x)*trail*trail*step(abs(fract(across)-.5),.16+.3*smoothstep(25.,70.,dist));
      c*=1.-.14*uMood.x;
      vec3 stream=dot(c,vec3(.34))>.55?c*vec3(.72,.8,.93):mix(c,vec3(.86,.9,1.),.5);
      c=mix(c,stream,min(1.,flow*1.4)*uMood.x);
      c=mix(c,vec3(1.),step(.95,trail)*step(.5,flow)*.8*uMood.x);
    }
  }
  c+=uBeam.w*vec3(.4,.44,.6)*(.3+.5*max(n.y,0.)+.4*max(n.z,0.));
  // Distance dissolves into the sky behind it.
  vec3 back=skyAt(normalize(vec3(-v.x,max(-v.y,0.)*.4+.02,-v.z)));
  float fog=1.-exp(-pow(dist*uAir.x,1.35));
  fog=max(fog,(1.-exp(-dist*.004))*uMood.z*exp(-max(vPos.y,0.)*.05));
  oColor=vec4(mix(c,back,clamp(fog,0.,1.)),1.);
  oNormal=vec4(n*.5+.5,cover>.5&&vKind!=SNOW&&vKind!=LETTER?tone(vKind,1).a*.5:tone(kind,1).a);
}`;
const SHADE_FS=`#version 300 es
precision mediump float;
void main(){}`;

const SCREEN_VS=HEAD+`
out vec2 vNdc;
void main(){
  vNdc=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
  gl_Position=vec4(vNdc,1.,1.);
}`;
const SKY_FS=HEAD+TOOLS+`
in vec2 vNdc;
layout(location=0) out vec4 oColor;
void main(){
  vec3 d=normalize(uForward.xyz+uRight.xyz*(vNdc.x-uAir.w)*uRight.w+uUp.xyz*(vNdc.y-uMood.w)*uUp.w);
  vec3 c=skyAt(d);
  if(uBeamAt.w>.01&&d.y>.02){
    // Northern lights: folded curtains on a high plane
    vec2 p=d.xz/(d.y+.22);
    float t=uEye.w*.06,fold=noise(vec2(p.x*1.1+1.5*noise(p*.9+t),p.y*.5-t));
    float curtain=smoothstep(.42,.6,fold)*(1.-smoothstep(.62,.86,fold))*(.5+.5*noise(vec2(p.x*9.,t*4.)));
    float k=curtain*smoothstep(.04,.2,d.y)*(1.-smoothstep(.42,.85,d.y));
    c+=mix(vec3(.06,.8,.42),vec3(.5,.26,.85),smoothstep(.16,.46,d.y))*k*uBeamAt.w;
  }
  float ahead=dot(d,uOrb.xyz);
  if(ahead>.5){
    vec3 side=normalize(cross(uOrb.xyz,vec3(0,1,0))),top=cross(side,uOrb.xyz);
    vec2 q=vec2(dot(d,side),dot(d,top))/(ahead*uOrb.w);
    float r=length(q),night=step(.5,uMoon.z),light=mix(1.,uMoon.x,night),veil=1.-.55*uAir.z;
    vec3 disc=uWater[3].rgb;
    if(r<1.){
      vec3 face=disc;
      if(night>.5){
        const vec3 marks[8]=vec3[8](vec3(-.5,.31,.2),vec3(-.31,.5,.08),vec3(-.65,0.,.08),vec3(.46,-.38,.2),
          vec3(.23,-.54,.11),vec3(.54,.46,.11),vec3(-.27,-.69,.08),vec3(.65,-.11,.08));
        for(int i=0;i<8;i++)if(distance(q,marks[i].xy)<marks[i].z)face=mix(face,vec3(.6,.39,.59),.15);
        if(q.x*uMoon.y<=sqrt(1.-q.y*q.y)*(1.-2.*uMoon.x))face=vec3(.216,.204,.357);
      }
      if(uMoon.w>.5){
        const int cat[7]=int[7](257,387,511,443,443,495,254);
        ivec2 cell=ivec2(floor(vec2(q.x*10.+4.5,3.5-q.y*10.)));
        if(cell.x>=0&&cell.x<9&&cell.y>=0&&cell.y<7){
          if(((cat[cell.y]>>(8-cell.x))&1)==1)face=vec3(.16,.106,.25);
          if(cell.y==5&&cell.x==4)face=vec3(1.,.59,.6);
        }
      }
      c=mix(c,face,veil);
    }else if(r<1.66)c=mix(c,disc,(r<1.32?.3:.15)*(.24+.76*light)*veil*(night>.5?.62:1.));
  }
  c+=uBeam.w*vec3(.34,.36,.5);
  c=floor(c*48.+bayer())/48.;
  oColor=vec4(c,1.);
}`;

const STAR_VS=HEAD+TOOLS.replace(/float bayer[\s\S]*?\n}\n/,'')+`
flat out float vAlpha;
flat out float vSize;
void main(){
  vec2 id=vec2(float(gl_VertexID),7.);
  float a=hash(id)*6.2832,y=.04+.94*pow(hash(id+3.),1.2),big=step(.9,hash(id+9.));
  vec3 d=vec3(sin(a)*sqrt(1.-y*y),y,cos(a)*sqrt(1.-y*y));
  gl_Position=uView*vec4(uEye.xyz+d*600.,1.);
  gl_Position.z=gl_Position.w*.99999;
  float night=uMoon.z;
  vSize=big>.5?5.:1.;
  gl_PointSize=vSize;
  vAlpha=mix(big*.75,.62+.3*sin(uEye.w*(.6+hash(id+5.)*2.)+a*9.),night)*(1.-uAir.z)*smoothstep(.02,.12,y);
  if(dot(d,uOrb.xyz)>1.-uOrb.w*uOrb.w*.6)vAlpha=0.;
}`;
const STAR_FS=`#version 300 es
precision highp float;
flat in float vAlpha;
flat in float vSize;
layout(location=0) out vec4 oColor;
void main(){
  vec2 q=abs(floor(gl_PointCoord*vSize)-floor(vSize*.5));
  if(min(q.x,q.y)>.5||vAlpha<.03)discard;
  oColor=vec4(vec3(1.,.973,.812)*vAlpha,vAlpha);
}`;

const WATER_VS=HEAD+`
out vec3 vPos;
void main(){
  vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1);
  vPos=vec3(mix(-320.,320.,c.x),0.,mix(-560.,120.,c.y));
  gl_Position=uView*vec4(vPos,1.);
}`;
const WATER_FS=HEAD+TOOLS+`
in vec3 vPos;
uniform sampler2D uMirror;
uniform sampler2D uChart;
layout(location=0) out vec4 oColor;
layout(location=1) out vec4 oNormal;
void main(){
  vec3 toEye=uEye.xyz-vPos;
  float dist=length(toEye),t=uEye.w;
  vec3 v=toEye/dist;
  vec2 p=vPos.xz;
  vec2 chart=texture(uChart,(p-vec2(${Scene.chart.x}.,${Scene.chart.z}.))/vec2(${Scene.chart.w}.,${Scene.chart.d}.)).rg;
  float depth=p.y<${Scene.chart.z+2}.?3.:(.5-chart.r)*8.;
  // Perspective squeezes these waves into the long dashes of the flat picture.
  float a=noise(p*vec2(.42,1.)+vec2(t*.2,t*.42)),b=noise(p*vec2(1.2,2.4)+vec2(-t*.5,t*.36));
  float e=noise(p*.8+vec2(t*.3,-t*.2)+17.);
  vec2 slope=vec2(a+b*.6-.8,e-.5);
  vec2 uv=gl_FragCoord.xy*uSize.zw+slope*vec2(.016,.034)*min(1.,16./dist+.22);
  vec3 image=texture(uMirror,clamp(uv,.002,.998)).rgb;
  float graze=pow(1.-max(v.y,0.),5.);
  vec3 body=mix(uWater[2].rgb,uWater[1].rgb,smoothstep(.12,.75,graze));
  vec3 c=mix(body,image*mix(vec3(1.),uWater[1].rgb*1.25,.3),mix(.3,.82,graze));
  // Light and dark ripples
  float ripple=noise(p*vec2(.3,1.5)+vec2(t*.12,t*.3));
  c=mix(c,uWater[0].rgb,.26*step(.75,ripple)*step(.25,bayer()+.4*graze));
  c=mix(c,uWater[2].rgb,.3*step(ripple,.24));
  // The path of light under the sun or the moon
  vec3 r=reflect(-v,normalize(vec3(slope.x*.16,1.,slope.y*.3)));
  float shine=max(dot(normalize(vec3(r.x,max(r.y,.01),r.z)),uOrb.xyz),0.);
  float light=(1.-.85*uAir.z)*(uMoon.z>.5?.2+.8*uMoon.x:1.)*smoothstep(-.05,.06,uOrb.y);
  c=mix(c,uWater[3].rgb,.85*light*step(.9905-.004*b,shine)*step(.5,b*.75+.5*noise(p*vec2(1.1,5.)+vec2(t*.4,-t*.5))));
  // Foam and, in winter, a rim of ice
  float wet=.28+.12*sin(t*.9+p.x*.2)+.3*(e-.5);
  float edge=step(depth,wet)+step(.74+.1*sin(t*1.3+p.x),chart.g+.16*(b-.5));
  c=mix(c,mix(uWater[0].rgb,vec3(1.,.97,.93),.45-.25*uMoon.z),.6*min(edge,1.));
  float ice=uAir.y*step(depth+.5*noise(p*.45)+.25*noise(p*1.7),1.05);
  vec3 pale=mix(vec3(.93,.83,.86),vec3(.47,.49,.75),uMoon.z);
  c=mix(c,mix(pale,image,.22)+.05*step(.82,noise(p*vec2(2.,.7)+4.)),ice*.9);
  if(uMood.x>.01&&dist<110.)for(int k=0;k<2;k++){ // rings under the rain
    vec2 g=p*(k==0?.62:1.15)+float(k)*7.3,cell=floor(g);
    float beat=t*(1.1+.6*hash(cell+5.))+hash(cell),age=fract(beat);
    vec2 q=fract(g)-.5-(vec2(hash(cell+floor(beat)),hash(cell-floor(beat)))-.5)*.5;
    float ring=abs(length(q)-age*.32);
    c=mix(c,vec3(.95,.96,1.),uMood.x*.42*step(ring,.03+.0011*dist)*(1.-age)*step(hash(cell+floor(beat)*.7),.5));
  }
  vec3 warm=vec3(1.,.86,.58)*beamAt(vPos)*.35;
  for(int i=0;i<5;i++){
    vec3 d=uLamp[i].xyz-vPos;
    warm+=uGlow[i].rgb*uGlow[i].w/(1.+dot(d,d)*uLamp[i].w)*.3;
  }
  c+=warm*(.6+.8*step(.55,b));
  vec3 back=skyAt(normalize(vec3(-v.x,.02,-v.z)));
  float fog=1.-exp(-pow(dist*uAir.x,1.35));
  fog=max(fog,(1.-exp(-dist*.004))*uMood.z);
  oColor=vec4(mix(c,mix(back,uWater[0].rgb,.35),clamp(fog,0.,1.)),1.);
  oNormal=vec4(.5,1.,.5,0.);
}`;

const SPRITE_VS=HEAD+`
layout(location=0) in vec3 aAt;
layout(location=1) in vec4 aBox;
layout(location=2) in vec4 aInk;
layout(location=3) in float aShape;
out vec2 vUv;
flat out vec4 vInk;
flat out float vShape;
void main(){
  vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)-.5;
  vUv=c*2.;vInk=aInk;vShape=aShape;
  vec3 p=aAt+uRight.xyz*(aBox.x+c.x*aBox.z)+uUp.xyz*uForward.w*(aBox.y+c.y*aBox.w);
  gl_Position=uView*vec4(p,1.);
}`;
const SPRITE_FS=HEAD+TOOLS+`
in vec2 vUv;
flat in vec4 vInk;
flat in float vShape;
layout(location=0) out vec4 oColor;
void main(){
  float a=vInk.a;
  if(vShape>.5){ // glow: added to the picture, in pixel steps
    float k=max(0.,1.-length(vUv));
    k=floor(k*k*9.+bayer())/9.;
    oColor=vec4(vInk.rgb*a*k,0.);
    return;
  }
  oColor=vec4(vInk.rgb*a,a);
}`;

const BEAM_VS=HEAD+`
out float vK;
void main(){
  int tri=gl_VertexID/3,k=gl_VertexID%3;
  float side=tri<12?1.:-1.,turn=float(tri%12+(k==2?1:0))/12.*6.2832;
  vec3 d=normalize(vec3(uBeam.x*side,-.03,uBeam.y*side)),a=normalize(cross(d,vec3(0,1,0))),b=cross(a,d);
  vK=k==0?0.:1.;
  vec3 p=uBeamAt.xyz+d*.9+(k==0?vec3(0.):d*110.+(a*cos(turn)+b*sin(turn))*8.);
  gl_Position=uView*vec4(p,1.);
}`;
const BEAM_FS=HEAD+TOOLS+`
in float vK;
layout(location=0) out vec4 oColor;
void main(){
  float a=.2*uBeam.z*pow(1.-vK,2.);
  a=floor(a*24.+bayer())/24.;
  oColor=vec4(vec3(1.,.886,.608)*a,0.);
}`;

const FALL_VS=HEAD+TOOLS.replace(/float bayer[\s\S]*?\n}\n/,'')+`
uniform int uSnowing;
flat out vec4 vInk;
void main(){
  bool snow=uSnowing==1;
  float id=float(snow?gl_VertexID:gl_VertexID/2),t=uEye.w;
  vec3 h=vec3(hash(vec2(id,1.)),hash(vec2(id,2.)),hash(vec2(id,3.)));
  vec3 room=snow?vec3(46.,28.,46.):vec3(40.,26.,40.),v=snow?vec3(.8,-1.6-1.5*h.x,.3):vec3(-3.4,-25.-9.*h.x,0.);
  bool close=h.z>.72;
  vec3 at=h*room+v*t;
  if(snow)at.xz+=vec2(sin(t*.8+h.y*40.),cos(t*.6+h.x*40.))*.8;
  // The shower travels with the camera.
  vec3 c=uEye.xyz+uForward.xyz*room.x*.4-room*.5;
  at=mod(at-c,room)+c;
  at.x+=uGust.x*(snow?.5:.12)*(at.y-uEye.y);
  if(!snow&&(gl_VertexID&1)==1)at-=(v+vec3(uGust.x*4.,0.,0.))*(close?.045:.024);
  gl_Position=uView*vec4(at,1.);
  float near=1.-smoothstep(12.,30.,distance(at,uEye.xyz));
  gl_PointSize=near>.86&&uSize.x>400.?3.:near>.5?2.:1.;
  vInk=snow?vec4(1.,.976,.93,.85*uMood.y):vec4(.88,.95,1.,(close?.6:.3)*uMood.x);
}`;
const FALL_FS=`#version 300 es
precision highp float;
flat in vec4 vInk;
layout(location=0) out vec4 oColor;
void main(){oColor=vec4(vInk.rgb*vInk.a,vInk.a);}`;

const POST_FS=HEAD+TOOLS+`
in vec2 vNdc;
uniform sampler2D uScene;
uniform sampler2D uNormals;
uniform highp sampler2D uDepth;
uniform vec4 uQuiet;   // calm area behind the text, in buffer pixels
uniform vec4 uInk;     // its colour and strength
uniform vec2 uFeather;
uniform vec4 uRim;
layout(location=0) out vec4 oColor;
float away(ivec2 p){
  float z=texelFetch(uDepth,clamp(p,ivec2(0),ivec2(uSize.xy)-1),0).r*2.-1.;
  return 2.*${NEAR}*${FAR}./(${FAR}.+${NEAR}-z*(${FAR}.-${NEAR}));
}
vec4 facing(ivec2 p){return texelFetch(uNormals,clamp(p,ivec2(0),ivec2(uSize.xy)-1),0);}
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy);
  vec3 c=texelFetch(uScene,p,0).rgb;
  vec4 n=facing(p);
  if(n.a>.01){
    // One-pixel outlines: light on the upper edges, ink on the others.
    float d=away(p),gap=.28+d*.022,k=n.a*(1.-smoothstep(60.,170.,d));
    float up=away(p+ivec2(0,1))-d,low=away(p-ivec2(0,1))-d,l=away(p-ivec2(1,0))-d,r=away(p+ivec2(1,0))-d;
    if(up>gap)c=mix(c,uRim.rgb,k*uRim.a);
    else if(max(low,max(l,r))>gap)c*=1.-.3*k;
    else{
      vec3 m=n.xyz*2.-1.;
      float bend=min(dot(m,facing(p+ivec2(0,1)).xyz*2.-1.),dot(m,facing(p+ivec2(1,0)).xyz*2.-1.));
      if(bend<.75&&abs(up)<gap&&abs(r)<gap)c=mix(c,c*1.16+.03,k);
    }
  }
  vec2 q=max(max(uQuiet.xy-gl_FragCoord.xy,gl_FragCoord.xy-uQuiet.zw),0.)/uFeather;
  float calm=uInk.a*(1.-smoothstep(0.,1.,length(q)));
  calm=floor(calm*28.+bayer())/28.;
  c=mix(c,uInk.rgb,min(calm,uInk.a));
  oColor=vec4(c,1.);
}`;

/* ---------- Small matrix kit (column-major) ---------- */
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const unit=a=>{const l=Math.hypot(...a)||1;return a.map(v=>v/l)};
function multiply(a,b){
  const o=new Float32Array(16);
  for(let c=0;c<4;c++)for(let r=0;r<4;r++){
    o[c*4+r]=a[r]*b[c*4]+a[4+r]*b[c*4+1]+a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3];
  }
  return o;
}
function axes(eye,target){
  const f=unit(sub(target,eye)),r=unit(cross(f,[0,1,0]));
  return {f,r,u:cross(r,f)};
}
function lookFrom(eye,{f,r,u}){
  return new Float32Array([r[0],u[0],-f[0],0, r[1],u[1],-f[1],0, r[2],u[2],-f[2],0, -dot(r,eye),-dot(u,eye),dot(f,eye),1]);
}
function pose(x,y,z,yaw=0,roll=0,size=1,pitch=0){
  const c=Math.cos(yaw)*size,s=Math.sin(yaw)*size,a=Math.cos(roll),b=Math.sin(roll),u=Math.cos(pitch),v=Math.sin(pitch);
  return new Float32Array([c*a+s*v*b,u*b*size,c*v*b-s*a,0, s*v*a-c*b,u*a*size,s*b+c*v*a,0, s*u,-v*size,c*u,0, x,y,z,1]);
}

/* ---------- GPU resources ---------- */
let canvas,stage,gl,lost=false;
let solid,shade,skyP,starP,waterP,spriteP,beamP,fallP,postP;
let frameBuffer,paletteMap,shadowMap,shadowTarget,chartMap,blank;
let land,shoreMesh,crowds,letterMeshes,props,boatMesh,penguinMesh,buoyMesh,flagMesh,spriteMesh;
let main=null,mirror=null,W=0,H=0;
const units={uPalette:0,uShadow:1,uMirror:2,uChart:3,uScene:4,uNormals:5,uDepth:6};
// The geometry is generated once and survives a lost WebGL context.
let shapes=null;
function grow(){
  const pack=data=>new Float32Array(data);
  return {
    land:Scene.terrain(),shore:pack(Scene.shore()),forest:Scene.forest(),
    near:pack(Scene.pine(6,8,true)),far:pack(Scene.pine(3,6,false)),dim:pack(Scene.pine(2,4,false)),bush:pack(Scene.boulder()),
    letters:{},props:Object.fromEntries(Object.entries(Scene.props).map(([name,build])=>[name,pack(build())])),
    boat:pack(Scene.boat()),penguin:pack(Scene.penguin()),buoy:pack(Scene.buoy()),flag:pack(Scene.flag()),
    chart:Scene.soundings()
  };
}

function program(vs,fs){
  const p=gl.createProgram();
  for(const [type,text] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){
    const s=gl.createShader(type);
    gl.shaderSource(s,text);
    gl.compileShader(s);
    gl.attachShader(p,s);
  }
  gl.linkProgram(p);
  return p;
}
// Checked after every program has been queued, so drivers can compile them in parallel.
function finish(p){
  if(!gl.getProgramParameter(p,gl.LINK_STATUS)){
    const logs=gl.getAttachedShaders(p).map(s=>gl.getShaderInfoLog(s)).join('\n');
    throw Error('Shader: '+gl.getProgramInfoLog(p)+logs);
  }
  gl.useProgram(p);
  const block=gl.getUniformBlockIndex(p,'Frame');
  if(block!==gl.INVALID_INDEX)gl.uniformBlockBinding(p,block,0);
  const u={id:p};
  for(let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i++){
    const {name}=gl.getActiveUniform(p,i),at=gl.getUniformLocation(p,name);
    if(!at)continue;
    u[name]=at;
    if(name in units)gl.uniform1i(at,units[name]);
  }
  return u;
}
function texture(unit,inner,w,h,format,type,data,filter,extra){
  const t=gl.createTexture();
  gl.activeTexture(gl.TEXTURE0+unit);
  gl.bindTexture(gl.TEXTURE_2D,t);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);
  gl.texImage2D(gl.TEXTURE_2D,0,inner,w,h,0,format,type,data);
  for(const [key,value] of [[gl.TEXTURE_MIN_FILTER,filter],[gl.TEXTURE_MAG_FILTER,filter],
    [gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE],...(extra||[])])gl.texParameteri(gl.TEXTURE_2D,key,value);
  return t;
}
function attribute(slot,size,stride,offset,divisor=0){
  gl.enableVertexAttribArray(slot);
  gl.vertexAttribPointer(slot,size,gl.FLOAT,false,stride*4,offset*4);
  gl.vertexAttribDivisor(slot,divisor);
}
function upload(data,kind=gl.ARRAY_BUFFER){
  gl.bindBuffer(kind,gl.createBuffer());
  gl.bufferData(kind,data,gl.STATIC_DRAW);
}
function mesh(data,instances){
  const vao=gl.createVertexArray();
  gl.bindVertexArray(vao);
  if(data.buffer instanceof WebGLBuffer)gl.bindBuffer(gl.ARRAY_BUFFER,data.buffer);
  else upload(data);
  attribute(0,3,5,0);attribute(1,2,5,3);
  if(instances){upload(instances);attribute(2,4,8,0,1);attribute(3,4,8,4,1)}
  return {vao,count:data.length/5,crowd:instances?instances.length/8:0};
}
// Instances are grouped into 60-metre squares. Each square is drawn only when it is in sight.
function crowd(data,instances){
  const squares=new Map(),buffer=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
  for(let i=0;i<instances.length;i+=8){
    const key=Math.floor(instances[i]/60)+' '+Math.floor(instances[i+2]/60);
    if(!squares.has(key))squares.set(key,[]);
    squares.get(key).push(...instances.subarray(i,i+8));
  }
  return [...squares].map(([key,list])=>{
    const [x,z]=key.split(' ').map(v=>(Number(v)+.5)*60);
    return {...mesh({buffer,length:data.length},new Float32Array(list)),circle:[x,z,46]};
  });
}
// Letters are built when a word needs them.
function letterMesh(sign){
  shapes.letters[sign]??=new Float32Array(Scene.letter(sign));
  return letterMeshes[sign]??=mesh(shapes.letters[sign]);
}
// Is a circle on the map in view? Heights are ignored, the margin covers them.
function inSight([x,z,radius]){
  const {eye,basis:{f,r},tanX,shift}=camera,dx=x-eye[0],dz=z-eye[2],size=radius+14;
  const ahead=dx*f[0]+dz*f[2],aside=dx*r[0]+dz*r[2],right=(1-shift[0])*tanX,left=(1+shift[0])*tanX;
  return ahead>-size&&aside<ahead*right+size*Math.hypot(1,right)&&-aside<ahead*left+size*Math.hypot(1,left);
}
function setup(){
  const queue=[[SOLID_VS,SOLID_FS],[SOLID_VS,SHADE_FS],[SCREEN_VS,SKY_FS],[STAR_VS,STAR_FS],[WATER_VS,WATER_FS],
    [SPRITE_VS,SPRITE_FS],[BEAM_VS,BEAM_FS],[FALL_VS,FALL_FS],[SCREEN_VS,POST_FS]].map(([v,f])=>program(v,f));
  [solid,shade,skyP,starP,waterP,spriteP,beamP,fallP,postP]=queue.map(finish);
  frameBuffer=gl.createBuffer();
  gl.bindBufferBase(gl.UNIFORM_BUFFER,0,frameBuffer);
  gl.bufferData(gl.UNIFORM_BUFFER,frameData.byteLength,gl.DYNAMIC_DRAW);

  land={vao:gl.createVertexArray(),tiles:shapes.land.tiles};
  gl.bindVertexArray(land.vao);
  upload(shapes.land.points);
  attribute(0,3,3,0);
  upload(shapes.land.index,gl.ELEMENT_ARRAY_BUFFER);
  shoreMesh=mesh(shapes.shore);
  const {near,far,bushes}=shapes.forest;
  crowds={near:crowd(shapes.near,near),far:crowd(shapes.far,far),bushes:crowd(shapes.bush,bushes),dim:crowd(shapes.dim,far)};
  letterMeshes={};
  props=Object.fromEntries(Object.entries(shapes.props).map(([name,data])=>[name,mesh(data)]));
  boatMesh=mesh(shapes.boat);penguinMesh=mesh(shapes.penguin);buoyMesh=mesh(shapes.buoy);flagMesh=mesh(shapes.flag);
  spriteMesh={vao:gl.createVertexArray(),buffer:gl.createBuffer()};
  gl.bindVertexArray(spriteMesh.vao);
  gl.bindBuffer(gl.ARRAY_BUFFER,spriteMesh.buffer);
  gl.bufferData(gl.ARRAY_BUFFER,sprites.byteLength,gl.DYNAMIC_DRAW);
  attribute(0,3,12,0,1);attribute(1,4,12,3,1);attribute(2,4,12,7,1);attribute(3,1,12,11,1);
  blank=gl.createVertexArray();

  paletteMap=texture(0,gl.RGBA8,3,Scene.materialCount,gl.RGBA,gl.UNSIGNED_BYTE,null,gl.NEAREST);
  shadowMap=texture(1,gl.DEPTH_COMPONENT24,SHADOW,SHADOW,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null,gl.LINEAR,
    [[gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE],[gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL]]);
  shadowTarget=gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER,shadowTarget);
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,shadowMap,0);
  gl.drawBuffers([gl.NONE]);
  chartMap=texture(3,gl.RG8,Scene.chart.size,Scene.chart.size,gl.RG,gl.UNSIGNED_BYTE,shapes.chart,gl.LINEAR);
  main=mirror=null;
  paletteStale=shadowStale=true;
}
function release(target){
  if(!target)return;
  target.maps.forEach(t=>gl.deleteTexture(t));
  gl.deleteRenderbuffer(target.depth||null);
  gl.deleteFramebuffer(target.id);
}
function resize(){
  if(!gl||lost)return;
  const ratio=devicePixelRatio||1,w=stage.clientWidth*ratio,h=stage.clientHeight*ratio;
  if(!w||!h)return;
  const pixel=Math.max(1,Math.round(h/ROWS)+coarse);
  const nw=Math.ceil(w/pixel),nh=Math.ceil(h/pixel);
  canvas.style.width=nw*pixel/ratio+'px';
  canvas.style.height=nh*pixel/ratio+'px';
  if(nw===W&&nh===H&&main)return;
  W=canvas.width=nw;H=canvas.height=nh;
  release(main);release(mirror);
  main={id:gl.createFramebuffer(),maps:[
    texture(4,gl.RGBA8,W,H,gl.RGBA,gl.UNSIGNED_BYTE,null,gl.NEAREST),
    texture(5,gl.RGBA8,W,H,gl.RGBA,gl.UNSIGNED_BYTE,null,gl.NEAREST),
    texture(6,gl.DEPTH_COMPONENT24,W,H,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null,gl.NEAREST)]};
  gl.bindFramebuffer(gl.FRAMEBUFFER,main.id);
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,main.maps[0],0);
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT1,gl.TEXTURE_2D,main.maps[1],0);
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,main.maps[2],0);
  mirror={id:gl.createFramebuffer(),maps:[texture(2,gl.RGBA8,W,H,gl.RGBA,gl.UNSIGNED_BYTE,null,gl.NEAREST)]};
  gl.bindFramebuffer(gl.FRAMEBUFFER,mirror.id);
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,mirror.maps[0],0);
  mirror.depth=gl.createRenderbuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER,mirror.depth);
  gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,W,H);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,mirror.depth);
}

/* ---------- Sky, season and weather ---------- */
const now={night:0,snow:0,cloud:0,rain:0,flakes:0,mist:0,aurora:0,gust:0},goal={...now};
let season='winter',hour=12,fraction=1,litSide=1,cat=0,untouched=true,still=false;
let paletteStale=true,shadowStale=true,coarse=0,coats=null;
const mixHex=(a,b,k)=>blend(rgb(a),rgb(b),k);
// The colours of the flat sky, from the zenith to the horizon.
function skyTones(night,high){
  const day=[mixHex('#ffa391','#91cbf4',high),mixHex('#ffd1af','#ebe5e2',high),rgb('#ffe1ae'),rgb('#ffad78')];
  const dark=[mixHex('#312251','#0c112e',high),rgb('#282358'),rgb('#524486'),rgb('#c87ba2')];
  const dull=[mixHex('#8fa1ba','#12152f',night),mixHex('#bfc0cb','#232449',night),mixHex('#dccfcd','#3d3b68',night),mixHex('#e3bfae','#6b5a86',night)];
  return day.map((c,i)=>blend(blend(c,dark[i],night),dull[i],now.cloud*.85));
}
function orbAt(){
  const arc=(hour-12)*Math.PI/12,high=Math.abs(Math.cos(arc)),dark=now.night>.5;
  const offset=Math.sin(arc)*(dark?-1:1);
  // While the theme changes, one disc goes down and the other comes up.
  const down=dark?(1-now.night)*2:now.night*2;
  const azimuth=offset*.15,height=(dark?.172:.155)+.035*high-.42*down*down;
  return {high,dark,dir:[Math.sin(azimuth)*Math.cos(height),Math.sin(height),-Math.cos(azimuth)*Math.cos(height)]};
}
function sky(next){
  const turn=next.hour!==hour;
  ({season,hour,fraction,litSide}=next);
  Object.assign(goal,next.goal);
  if(untouched||still){Object.assign(now,goal);untouched=false}
  paletteStale=true;
  if(turn)shadowStale=true;
  wake();
}

/* ---------- Camera route ---------- */
// t follows the sections of the page; keys between them shape the flight.
// `tall` is the same stop for portrait screens. `span` is how much must fit across.
const route=[
  {t:0,at:[0,7.2,75],to:[0,10.6,0],lens:46,span:.58,tall:{at:[0,15,110],to:[0,9,0],span:.4}},
  {t:.55,at:[-12,4.6,52],to:[-18,7.4,0],lens:50,span:.5},
  {t:1,at:[-30,2.3,29],to:[-25.5,7.6,0],lens:52,span:.5,shift:[.3,0],tall:{at:[-22,2.4,34],to:[-27,7.6,0],shift:[0,.3]}},
  {t:1.4,at:[-32.6,4.2,14],to:[-33,5.5,-8],lens:56,span:.5},
  {t:1.58,at:[-32.4,5.4,0],to:[-41,5,-24],lens:58,span:.5},
  {t:1.78,at:[-36.5,5.5,-16],to:[-58,4.6,-42],lens:54,span:.5},
  {t:2,at:[-45.5,5.2,-34.5],to:[-66.5,4.7,-48.5],lens:46,span:.44,shift:[-.36,0],tall:{at:[-40,6,-32],shift:[0,.36]}},
  {t:2.45,at:[-14,8.6,-46],to:[18,7,-40],lens:52,span:.5},
  {t:3,at:[19.5,4.9,-37],to:[49,8.6,-18.6],lens:48,span:.46,shift:[.34,0],tall:{at:[17,5.6,-40],to:[48.5,9.6,-18.6],shift:[0,.3]}},
  {t:3.42,at:[36,6.4,-21],to:[42,5.4,6],lens:52,span:.5},
  {t:3.66,at:[40.2,6,-4],to:[42,4.4,20],lens:52,span:.5},
  {t:4,at:[38.5,4.8,9.5],to:[42.6,3.5,30],lens:46,span:.42,shift:[-.36,0],tall:{at:[39,6,4],to:[42.5,4.2,30],shift:[0,.34]}},
  {t:4.45,at:[18,7.4,38],to:[-2,6,52],lens:52,span:.5},
  {t:4.75,at:[-2,5.4,70],to:[-13,4.6,50],lens:52,span:.5},
  {t:5,at:[-8.2,3.3,79.6],to:[-12.2,3.5,60],lens:46,span:.42,shift:[.34,.02],tall:{at:[-9.2,3.6,82],to:[-12,3.2,66],shift:[.1,.34]}}
];
const camera={t:0,goal:0,eye:[0,7,75],basis:axes([0,7,75],[0,10,0]),tanX:1,tanY:.4,shift:[0,0],view:null};
const pointer={x:0,y:0,sx:0,sy:0,over:-1};
function key(i,narrow){
  const k=route[clamp(i,0,route.length-1)],tall=k.tall||{};
  const pick=name=>k[name]?blend(k[name],tall[name]||k[name],narrow):[0,0];
  return [...pick('at'),...pick('to'),k.lens,mix(k.span,tall.span||k.span,narrow),...(k.shift||tall.shift?blend(k.shift||[0,0],tall.shift||[0,0],narrow):[0,0])];
}
function along(t,narrow){
  let i=0;
  while(i<route.length-2&&t>route[i+1].t)i++;
  const [a,b,c,d]=[i-1,i,i+1,i+2].map(n=>key(n,narrow));
  const T=n=>route[clamp(n,0,route.length-1)].t;
  const span=T(i+1)-T(i),k=clamp((t-T(i))/span),k2=k*k,k3=k2*k;
  // Catmull-Rom for uneven steps
  return b.map((p1,n)=>{
    const s1=(c[n]-p1)/span,s0=i>0?(p1-a[n])/(T(i)-T(i-1)):s1,s2=i<route.length-2?(d[n]-c[n])/(T(i+2)-T(i+1)):s1;
    const m1=i>0?(s0*span+s1*(T(i)-T(i-1)))/(T(i+1)-T(i-1)):s1;
    const m2=i<route.length-2?(s1*(T(i+2)-T(i+1))+s2*span)/(T(i+2)-T(i)):s1;
    return (2*k3-3*k2+1)*p1+(k3-2*k2+k)*span*m1+(3*k2-2*k3)*c[n]+(k3-k2)*span*m2;
  });
}
// The game borrows the camera: `film` blends from the route to its shot and back.
const film={k:0,eye:[0,16,68],to:[0,4,24],lens:46,span:.5,shift:[0,0]};
let director=null,lower=0,lowerGoal=0,shadeNow=0;
function aim(dt){
  const ratio=W/H,narrow=1-smooth(.75,1.25,ratio);
  if(director?.shot)Object.assign(film,director.shot);
  film.k=clamp(film.k+(director?.shot?1:-1)*dt/1.5);
  lower=mix(lower,lowerGoal,1-Math.exp(-dt*5));
  shadeNow=mix(shadeNow,quiet.strength,still?1:1-Math.exp(-dt*10));
  const gap=camera.goal-camera.t;
  camera.t=still?Math.round(camera.goal):Math.abs(gap)<.0004?camera.goal:camera.t+clamp(gap*(1-Math.exp(-dt*5.5)),-dt*1.9,dt*1.9);
  const part=smooth(0,1,film.k),scene=[...film.eye,...film.to,film.lens,film.span,...film.shift];
  const [ex,ey,ez,tx,ty,tz,lens,span,sx,sy]=along(camera.t,narrow).map((v,i)=>mix(v,scene[i],part));
  pointer.sx=mix(pointer.sx,pointer.x,1-Math.exp(-dt*3));
  pointer.sy=mix(pointer.sy,pointer.y,1-Math.exp(-dt*3));
  const reach=Math.hypot(tx-ex,ty-ey,tz-ez),base=axes([ex,ey,ez],[tx,ty,tz]),sway=still?0:.022*reach*(1-part);
  const t=clock*.4,drift=still?0:.0035*reach*(1-part),quake=(director?.shake||0)*.5;
  const ox=pointer.sx*sway+Math.sin(t)*drift,oy=pointer.sy*sway*.55+Math.cos(t*.8)*drift;
  const eye=[ex+base.r[0]*ox+Math.sin(clock*71)*quake,Math.max(ey+oy+Math.sin(clock*93)*quake,.9),ez+base.r[2]*ox];
  camera.eye=eye;
  camera.basis=axes(eye,[tx,ty,tz]);
  camera.tanY=Math.tan(lens*Math.PI/360);
  camera.tanX=camera.tanY*ratio;
  if(camera.tanX<span){camera.tanX=span;camera.tanY=span/ratio}
  // Under the open console the scene gets the lower half of the screen, so step back a little.
  const back=1+lower*(ratio>1?1.05:.5);
  camera.tanX*=back;camera.tanY*=back;
  camera.shift=[sx,sy-lower];
  const lensMatrix=new Float32Array([1/camera.tanX,0,0,0, 0,1/camera.tanY,0,0, -sx,lower-sy,(FAR+NEAR)/(NEAR-FAR),-1, 0,0,2*FAR*NEAR/(NEAR-FAR),0]);
  camera.view=multiply(lensMatrix,lookFrom(eye,camera.basis));
}
// Returns CSS pixels, or null when the point is behind the camera.
function project([x,y,z]){
  const m=camera.view;
  if(!m)return null;
  const w=m[3]*x+m[7]*y+m[11]*z+m[15];
  if(w<.2)return null;
  return {
    x:((m[0]*x+m[4]*y+m[8]*z+m[12])/w*.5+.5)*stage.clientWidth,
    y:(.5-(m[1]*x+m[5]*y+m[9]*z+m[13])/w*.5)*stage.clientHeight,
    size:stage.clientHeight/(2*w*camera.tanY)
  };
}
function ray(nx,ny){
  const {f,r,u}=camera.basis,a=(nx-camera.shift[0])*camera.tanX,b=(ny-camera.shift[1])*camera.tanY;
  return unit(f.map((v,i)=>v+r[i]*a+u[i]*b));
}

// The point of the lake under a place on the screen
function water(nx,ny){
  const d=ray(nx,ny),e=camera.eye;
  if(d[1]>-.01)return null;
  const k=-e[1]/d[1];
  return {x:e[0]+d[0]*k,z:e[2]+d[2]*k};
}

/* ---------- Things that move ---------- */
const HOME='OSPANOV';
const stand=letters=>letters.map((l,i)=>({...l,up:0,speed:0,rise:-17-i*1.5,delay:.15+i*.09,splash:0,load:1,ice:.4,glow:-1,lit:null}));
let blocks=stand(Scene.letters),word=HOME,nextWord=null;
const boat={x:0,y:0,z:0,yaw:0,roll:0,dx:0,dz:0};
const mail={up:0,goal:0};
let clock=12,born=0;
function hop(i,power=9){
  if(still||!blocks[i])return;
  blocks[i].speed=Math.max(blocks[i].speed,power);
  shed(i);
  wake();
}
// The old word sinks, the new one comes up in its place.
function write(text){
  const next=Blocks.clean(text).slice(0,12).trim();
  if(!next)return false;
  if(next===word&&!nextWord)return true;
  nextWord=next;
  wake(6000);
  if(still)swap();
  return true;
}
function swap(){
  word=nextWord;nextWord=null;
  blocks=stand(Scene.layout(word));
  pointer.over=-1;
  born=0;
  Scene.foam(shapes.chart,blocks);
  gl.activeTexture(gl.TEXTURE3);
  gl.bindTexture(gl.TEXTURE_2D,chartMap);
  gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,Scene.chart.size,Scene.chart.size,gl.RG,gl.UNSIGNED_BYTE,shapes.chart);
  shadowStale=true;
  for(const p of parade)Object.assign(p,{stage:'away',wait:3+p.i*2});
}

// Loose pieces: snow from the letters, droplets, sparks
const bits=[],splashes=[];
const bit=(x,y,z,vx,vy,vz,size,ink,life=3,wet=true)=>{if(bits.length<420)bits.push({x,y,z,vx,vy,vz,size,ink,life,wet})};
function splash(x,z,size=1){
  splashes.push({x,z,size,age:0});
  if(splashes.length>40)splashes.shift();
}
const SNOW=[1,.965,.93],WET=[.93,.96,1];
// Touch a letter, and its snow slides into the lake.
function shed(i){
  const b=blocks[i];
  if(still||!b||now.snow<.5||b.load<.45)return;
  const heavy=b.load;
  for(const p of b.perches)for(let x=p.from;x<p.to;x+=.42)for(let k=0;k<1+heavy;k++){
    bit(x+Math.random()*.4,p.y+b.up+.2+Math.random()*.5*heavy,(Math.random()-.3)*b.d,(Math.random()-.5)*2.4,1.5+Math.random()*2.5,.8+Math.random()*3.4,.3+Math.random()*.42*Math.min(heavy,1.6),SNOW);
  }
  if(b.ice>.3)for(let k=0;k<7;k++)bit(b.x+(Math.random()-.5)*b.w,2+Math.random()*(b.h-3),b.d/2,0,0,.4,.16,WET);
  b.load=.04;b.ice=0;
}
function weather(dt){
  const winter=now.snow>.5;
  blocks.forEach((b,i)=>{
    // A snowfall keeps piling up, rain washes it away, otherwise it settles at its usual depth.
    if(winter){
      if(now.flakes>.1)b.load=Math.min(2.5,b.load+dt*.11*now.flakes);
      else if(now.rain>.1)b.load=Math.max(.2,b.load-dt*.12);
      else b.load+=clamp(1-b.load,-dt*.02,dt*.05);
      b.ice=clamp(b.ice+dt*(now.rain>.1?-.1:now.flakes>.1?.035:.012),0,now.flakes>.1?1:.6);
      if(b.load>2.3&&Math.random()<dt*.12)shed(i);
    }
  });
  for(let i=bits.length-1;i>=0;i--){
    const p=bits[i];
    p.vy-=14*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.z+=p.vz*dt;p.life-=dt;
    if(p.wet&&p.y<=.05){
      if(p.size>.22&&Math.random()<.5)splash(p.x,p.z,.35+p.size*.5);
      p.life=0;
    }
    if(p.life<=0)bits.splice(i,1);
  }
  for(let i=splashes.length-1;i>=0;i--)if((splashes[i].age+=dt*1.5)>1)splashes.splice(i,1);
  // Splashes on the top edges of the letters and under the falling water
  if(now.rain>.1)for(const b of blocks){
    if(b.up<-3)continue;
    const p=b.perches[Math.floor(Math.random()*b.perches.length)];
    if(p&&Math.random()<dt*26*now.rain)bit(p.from+Math.random()*(p.to-p.from),p.y+b.up+.05,(Math.random()*.5+.1)*b.d,(Math.random()-.5)*2.2,1.6+Math.random()*1.8,.6,.13,WET,.34,false);
    if(Math.random()<dt*7*now.rain)splash(b.x+(Math.random()-.5)*b.w,b.d*.5+.5*Math.random(),.45);
  }
}

// While it snows, penguins cross the lake along the tops of the letters.
const parade=Array.from({length:4},(_,i)=>({i,stage:'away',wait:2+i*2.6,x:0,y:-9,yaw:0,pitch:0,roll:0}));
function march(dt){
  const route=blocks.flatMap(b=>b.perches.map(p=>({b,...p}))),ready=now.flakes>.3&&!nextWord&&born>2.5&&route.length;
  const level=stop=>stop.y+stop.b.up+.5*stop.b.load*now.snow-.08;
  const leap=(p,x,y,time,height,flip=0)=>Object.assign(p,{stage:'air',k:0,time,height,flip,x0:p.x,y0:p.y,x1:x,y1:y});
  for(const p of parade){
    const stop=route[p.at];
    if(p.stage==='away'){
      p.y=-9;
      if(!ready||(p.wait-=dt)>0)continue;
      p.x=route[0].from-6.5;p.y=-1.2;p.at=0;
      splash(p.x,0,1.5);
      leap(p,route[0].from+.5,level(route[0]),1.25,3.2);
    }else if(p.stage==='air'){
      p.k=Math.min(1,p.k+dt/p.time);
      const k=p.k;
      if(p.at<route.length)p.y1=level(stop);
      p.x=mix(p.x0,p.x1,k);p.y=mix(p.y0,p.y1,k)+4*p.height*k*(1-k);
      p.yaw=1.57;p.roll=0;
      p.pitch=p.flip?p.flip*smooth(0,1,k):mix(-.5,.5,k);
      if(k<1)continue;
      if(p.at>=route.length){
        splash(p.x,0,1.7);
        for(let i=0;i<9;i++)bit(p.x,.2,0,(Math.random()-.5)*5,3+Math.random()*4,(Math.random()-.3)*4,.2,WET);
        Object.assign(p,{stage:'away',wait:2+Math.random()*5});
        continue;
      }
      for(let i=0;i<5;i++)bit(p.x,p.y+.1,1,(Math.random()-.5)*3,1+Math.random(),1,.16,SNOW,.4,false);
      const long=stop.to-stop.from;
      Object.assign(p,{stage:'walk',slide:long>3.5&&Math.random()<.6,rest:Math.random()<.4?.9+Math.random():0,speed:long>3.5?6.5:3});
    }else{
      if(!stop){p.stage='away';continue}
      p.y=level(stop);
      if(p.slide){
        p.x+=7.5*dt;p.pitch=mix(p.pitch,1.5,1-Math.exp(-dt*14));p.y+=.42;p.yaw=1.57;p.roll=.08*Math.sin(clock*14);
        if(Math.random()<dt*20)bit(p.x-.8,p.y,.6,-1-Math.random(),1+Math.random(),.6,.14,SNOW,.35,false);
      }else if(p.rest>0){
        p.rest-=dt;p.pitch=0;p.yaw=mix(p.yaw,0,1-Math.exp(-dt*9));p.roll=.05*Math.sin(clock*3+p.i);
      }else{
        p.x+=2.6*dt;p.pitch=0;p.yaw=mix(p.yaw,1.3,1-Math.exp(-dt*9));p.roll=.2*Math.sin(clock*11+p.i);
      }
      if(p.x<stop.to-.5)continue;
      const next=route[++p.at];
      if(next)leap(p,next.from+.45,level(next),.5+(next.from-p.x)*.06,1+(next.from-p.x)*.22);
      else leap(p,stop.to+7.5,-1,1.7,4.2,6.6);
    }
  }
}

// Lightning: a soft double flash and a bolt behind the mountains
const storm={wait:5,age:9,x:0,seed:0};
function thunder(dt){
  storm.age+=dt;
  if(now.rain<.6||still)return;
  if((storm.wait-=dt)>0)return;
  strike();
  storm.wait=9+Math.random()*14;
}
function strike(){
  Object.assign(storm,{age:0,x:(Math.random()-.5)*300,seed:Math.floor(Math.random()*999)});
  onThunder();
  wake();
}
const flash=()=>storm.age>1.2?0:Math.max(0,.85*Math.exp(-storm.age*7)+(storm.age>.16?.6*Math.exp(-(storm.age-.16)*8):0));

// Fireworks
const rockets=[];
function fireworks(count=6){
  const inks=[[1,.82,.4],[1,.5,.42],[.5,.95,.9],[.8,.62,1],[1,.95,.75]];
  for(let i=0;i<count;i++)rockets.push({wait:i*.32+Math.random()*.2,age:0,x:(Math.random()-.5)*84,y:24+Math.random()*16,z:-6-Math.random()*22,ink:inks[(i+Math.floor(Math.random()*5))%5],seed:Math.random()*99});
  wake(4000+count*400);
}

function spring(dt){
  born+=dt;
  // A custom word may stand where the camera flies, so its letters duck in time.
  const [ex,ey,ez]=camera.eye;
  let sunk=true;
  blocks.forEach((b,i)=>{
    if(still){b.up=0;return}
    if(nextWord){
      b.speed-=30*dt;
      b.up=Math.max(-b.h-4,b.up+b.speed*dt);
      if(b.up>-b.h-3)sunk=false;
      return;
    }
    if(born<b.delay){b.up=b.rise;return}
    const blocked=word!==HOME&&Math.abs(ez)<13&&Math.abs(ex-b.x)<b.w/2+3&&ey<b.h+3;
    const rest=blocked?-b.h-2:pointer.over===i?1.1:0;
    b.speed+=((rest-b.up)*46-b.speed*7.5)*dt;
    const before=b.up;
    b.up+=b.speed*dt;
    if(before>-1&&b.up<-.7&&b.speed<-3)b.splash=1;
    b.splash=Math.max(0,b.splash-dt*1.1);
  });
  if(nextWord&&sunk&&!still)swap();
}
function move(dt){
  for(const key of ['snow','cloud','rain','flakes','mist','aurora','gust'])now[key]=Math.abs(goal[key]-now[key])<.002?goal[key]:mix(now[key],goal[key],1-Math.exp(-dt*2.4));
  if(now.night!==goal.night){
    now.night=clamp(now.night+Math.sign(goal.night-now.night)*dt/1.9,Math.min(now.night,goal.night),Math.max(now.night,goal.night));
    paletteStale=true;
  }
  // Springs under the letters, in small steps so that a slow frame cannot shake them apart
  for(let left=dt;left>0;left-=.02)spring(Math.min(left,.02));
  for(const b of blocks)b.glow=b.lit===null?-1:mix(Math.max(0,b.glow),b.lit,1-Math.exp(-dt*5));
  if(!still){weather(dt);march(dt)}
  thunder(dt);
  for(let i=rockets.length-1;i>=0;i--){
    const r=rockets[i];
    if((r.wait-=dt)<0&&(r.age+=dt)>2.6)rockets.splice(i,1);
  }
  const t=clock;
  // A slow figure of eight in front of the name; by the time of the crates it is at the pier.
  const a=t*.06-.9,berth=smooth(3.1,3.8,camera.t)*(1-smooth(4.25,4.8,camera.t));
  const x=mix(9+8*Math.sin(a),31+2*Math.sin(a),berth),z=mix(29+4*Math.sin(a*2),31+1.5*Math.sin(a*2),berth);
  boat.y=.12*Math.sin(t*1.7);boat.roll=.045*Math.sin(t*1.25);
  if(director?.boat){
    const b=director.boat;
    Object.assign(boat,{x:b.x,z:b.z,yaw:b.yaw,roll:boat.roll+b.roll,dx:b.x-x,dz:b.z-z});
    boat.y+=b.y||0;
  }else{
    // After the game the boat drifts back to its usual course.
    const fade=Math.exp(-dt*.7);
    boat.dx*=fade;boat.dz*=fade;
    boat.x=x+boat.dx;boat.z=z+boat.dz;
    const yaw=mix(Math.atan2(-Math.cos(a*2)*8,Math.cos(a)*8),.5+.12*Math.sin(a),berth);
    boat.yaw+=Math.atan2(Math.sin(yaw-boat.yaw),Math.cos(yaw-boat.yaw))*(dt?1-Math.exp(-dt*2.5):1);
  }
  mail.up=mix(mail.up,mail.goal,1-Math.exp(-dt*7));
}

const LIMIT=3200,sprites=new Float32Array(LIMIT*12);
let spriteCount=0;
function sprite(at,ox,oy,w,h,ink,alpha,shape=0){
  if(spriteCount>=LIMIT||alpha<=.01)return;
  let p=spriteCount++*12;
  sprites[p++]=at[0];sprites[p++]=at[1];sprites[p++]=at[2];
  sprites[p++]=ox;sprites[p++]=oy;sprites[p++]=w;sprites[p++]=h;
  sprites[p++]=ink[0];sprites[p++]=ink[1];sprites[p++]=ink[2];sprites[p++]=alpha;sprites[p]=shape;
}
const cloudList=Array.from({length:78},(_,i)=>({
  a:spin(i+3)*Math.PI*2,r:330+spin(i+50)*170,y:52+spin(i+90)**1.4*190,w:22+spin(i+20)*64,s:.6+spin(i+7)
}));
const lamps=[],NONE={at:[0,-50,0],fall:1,ink:[0,0,0],power:0};
function paint(tones){
  spriteCount=0;
  lamps.length=0;
  const t=clock,n=now.night,warm=[1,.7,.4],glow=clamp(n+now.cloud*.35);
  // Clouds: the same four strips as before, now hanging at a real distance
  const puff=blend(blend(rgb('#fff0ca'),rgb('#a88ac0'),n),mixHex('#e9e4ea','#5b5987',n),now.cloud);
  const strong=mix(.46,.2,n)+.3*now.cloud;
  const cloud=(a,r,y,w,k,alpha)=>{
    const at=[Math.sin(a)*r,y,Math.cos(a)*r-40];
    for(const [dx,dy,l,h] of [[0,0,1,1],[-.08,1,.52,1],[-.095,2,.21,1],[.39,-1.5,.48,.5]])sprite(at,w*dx,k*dy,w*l,k*h,puff,alpha);
  };
  for(const c of cloudList)cloud(c.a+t*.0009*c.s,c.r,c.y,c.w,2.1,strong);
  if(now.cloud>.02)for(let i=0;i<70;i++){
    cloud(i/70*6.28+spin(i+300)*.2+t*.0018,300+spin(i+330)*160,58+spin(i+360)*150,70+spin(i+390)*90,4.2+spin(i+400)*3.4,.4*now.cloud);
  }
  // Mist over the water
  const haze=blend(tones[3],[1,1,1],.25*(1-n));
  for(let i=0;i<12;i++){
    const x=cycle(spin(i+500)*260+t*(.5+spin(i)*.6),260)-130,z=-60-spin(i+510)*190;
    sprite([x,1.4+spin(i+520)*3.4,z],0,0,34+spin(i+530)*44,1+spin(i+540)*1.6,haze,.16+.2*now.mist);
  }
  if(now.mist>.02)for(let i=0;i<22;i++){
    const x=cycle(spin(i+600)*190+t*(.6+spin(i)),190)-95,z=60-spin(i+610)*130;
    sprite([x,1+spin(i+620)*5,z],0,0,26+spin(i+630)*36,2+spin(i+640)*3,haze,.2*now.mist);
  }
  // Birds: columns of pixels along a beating wing
  const feather=blend(rgb('#44203f'),rgb('#100d28'),n),flock=still?14:34;
  for(let i=0;i<flock;i++){
    const r=24+spin(i+1)*62,dir=spin(i+99)>.5?1:-1,speed=(2.2+spin(i+5)*2.6)/r*dir;
    const a=spin(i+25)*6.28+t*speed,y=11+spin(i+66)*31+Math.sin(t*(.3+spin(i)*.4)+i)*1.6;
    const at=[Math.sin(a)*r*1.05,y,Math.cos(a)*r-28];
    if(Math.hypot(...sub(at,camera.eye))<22)continue;
    const glide=Math.sin(t*1.3+i)>.72;
    const wing=glide?-.2:Math.sin(t*(6+spin(i)*3)+i*1.54)*.62,s=.3;
    for(let j=-3;j<=3;j++)sprite(at,j*s,Math.abs(j)*wing*s+(Math.abs(j)===3&&wing<0?.14:0),s,j?s*.8:s*1.3,feather,.95);
  }
  // Smoke from the chimney
  for(let i=0;i<11;i++){
    const k=cycle(t*.13+i/11,1),[x,y,z]=places.smoke;
    sprite([x+k*3.2+Math.sin(k*8+t*.8)*.5,y+k*8.5,z-k*1.2],0,0,.45+k*1.5,.45+k*1.2,blend(rgb('#fff1db'),rgb('#9d90c4'),n),(1-k)*.5);
  }
  // Lamps
  const lamp=(at,size,power,fall=.06,ink=warm)=>{
    lamps.push({at,fall,ink,power:power*glow});
    sprite(at,0,0,size,size,ink,.5*glow,1);
  };
  const flutter=1+.06*Math.sin(t*9)+.05*Math.sin(t*23);
  lamp(places.windows,9,1.25,.035);
  lamp(places.pierLamp,7,1.1*flutter,.03);
  lamp(places.mailLamp,3.2,1.1*flutter,.16);
  const c=Math.cos(boat.yaw),s=Math.sin(boat.yaw);
  lamp([boat.x+2.5*c,1.55+boat.y,boat.z-2.5*s],4.5,.9,.14);
  lamp(places.jetty,4.5,.8,.1);
  const shine=signal===null?glow:signal*1.6;
  sprite(places.beacon,0,0,17,17,[1,.85,.5],.6*shine,1);
  sprite(places.beacon,0,0,5,5,[1,.95,.75],.7*shine,1);
  for(const b of blocks)sprite([b.x,b.y+b.h*.5+b.up,b.z+1.6],0,0,19*b.scale,19*b.scale,[1,.62,.36],.15*(b.glow<0?n:b.glow*1.3),1);
  // Packets running between the lighthouse and the buoys
  const node=i=>i<0?[places.beacon[0],places.beacon[1]-2,places.beacon[2]]:[Scene.buoys[i].x,1.85+.1*Math.sin(t*1.4+i),Scene.buoys[i].z];
  Scene.links.forEach(([from,to],i)=>{
    const a=node(from),b=node(to),far=Math.hypot(a[0]-b[0],a[2]-b[2]),sag=from<0?1.5:-2.2;
    const spot=k=>[mix(a[0],b[0],k),mix(a[1],b[1],k)-sag*4*k*(1-k),mix(a[2],b[2],k)];
    const wire=blend(rgb('#6f3c62'),rgb('#8fd8f0'),n),tint=back=>back?mixHex('#0f9d9d','#8ff7ea',n):mixHex('#ff6a3d','#ffe08a',n);
    for(let k=1;k<far/1.1;k++)sprite(spot(k*1.1/far),0,0,.17,.17,wire,.8);
    for(let p=0;p<2;p++){
      const back=(i+p)%2,k=cycle(t*(5.5/far)+i*.37+p*.5,1),at=spot(back?1-k:k);
      sprite(at,0,0,.38,.38,tint(back),1);
      sprite(at,0,0,1.9,1.9,back?[.35,.95,.9]:[1,.75,.35],.15+.5*n,1);
    }
  });
  Scene.buoys.forEach((b,i)=>sprite(node(i),0,0,3,3,warm,.25+.45*glow,1));
  // Splash rings under the letters
  for(const b of blocks)if(b.splash>0)for(let i=0;i<16;i++){
    const a=i/16*6.28,r=(1-b.splash)*4.5,k=Math.sin(b.splash*3);
    sprite([b.x+Math.sin(a)*(5+r),.3+k*1.6*spin(i+b.x),Math.cos(a)*(2+r)],0,0,.42,.42,[1,.96,.9],b.splash);
  }
  for(const p of bits)sprite([p.x,p.y,p.z],0,0,p.size,p.size,p.ink,Math.min(1,p.life*4));
  for(const q of splashes)for(let i=0;i<9;i++){
    const a=i/9*6.28+q.x,r=q.size*(.4+q.age*1.7);
    sprite([q.x+Math.sin(a)*r,.08+q.size*1.5*Math.sin(Math.min(1,q.age*1.5)*3.14)*spin(i+q.x),q.z+Math.cos(a)*r*.8],0,0,.17+.12*q.size,.13+.1*q.size,[1,.97,.95],(1-q.age)*.9);
  }
  if(storm.age<.34){
    // The bolt: a broken line with a couple of branches
    let x=storm.x,y=190;
    for(let i=0;y>26&&i<40;i++){
      const step=(spin(storm.seed+i)-.5)*15;
      sprite([x+step/2,y-2.6,-330],0,0,Math.abs(step)+1.5,1.5,[.92,.94,1],1-storm.age*2.6);
      x+=step;
      sprite([x,y-5.5,-330],0,0,1.5,7,[.96,.97,1],1-storm.age*2.6);
      if(i%6===3)for(let k=1;k<6;k++)sprite([x+k*3.4*(i%4?1:-1),y-5-k*3.6,-330],0,0,3.4,1.1,[.8,.84,1],.7-storm.age*2);
      y-=5.4;
    }
  }
  for(const r of rockets){
    if(r.age<=0)continue;
    if(r.age<.7){
      const k=r.age/.7;
      for(let i=0;i<5;i++)sprite([r.x,r.y*(k-i*.05),r.z],0,0,.3,.7,[1,.9,.7],.9-i*.17);
      continue;
    }
    const k=(r.age-.7)/1.9,size=13*(1-Math.exp(-k*5));
    sprite([r.x,r.y,r.z],0,0,30*(1-k),30*(1-k),r.ink,.5*(1-k)**3,1);
    for(let i=0;i<46;i++){
      const up=1-2*(i+.5)/46,turn=i*2.4+r.seed,flat=Math.sqrt(1-up*up),s=size*(.8+.3*spin(i+r.seed));
      const at=[r.x+Math.cos(turn)*flat*s,r.y+up*s-9*k*k,r.z+Math.sin(turn)*flat*s];
      sprite(at,0,0,.5,.5,i%5?r.ink:[1,1,.95],clamp(1.5-1.6*k)*(k>.5&&Math.sin(i*9+clock*30)<0?.3:1));
    }
  }
  // Wake of the boat
  for(let i=0;i<10;i++){
    const k=cycle(t*.35+i/10,1),side=i%2?1:-1;
    sprite([boat.x-(2.2+k*5)*c+side*(.5+k*1.1)*s,.06,boat.z+(2.2+k*5)*s+side*(.5+k*1.1)*c],0,0,.8+k,.13,[1,.93,.88],(1-k)*.5);
  }
  // Fireflies, unless the shore is under snow
  if(now.snow<.5)for(let i=0;i<54;i++){
    const a=spin(i+700)*6.28,r=56+spin(i+710)*16,x=Math.sin(a)*r+Math.sin(t*.5+i)*1.4,z=Math.cos(a)*r-4+Math.cos(t*.4+i*2)*1.4;
    const shine=(.5+.5*Math.sin(t*(1+spin(i))+i))*mix(.4,1,n);
    const at=[x,Math.max(0,Scene.ground(x,z))+1+spin(i+720)*2.4+.4*Math.sin(t+i),z];
    sprite(at,0,0,.16,.16,rgb('#ffea87'),shine);
    if(n>.3)sprite(at,0,0,1.5,1.5,[1,.8,.35],.5*shine*n,1);
  }
  // Falling stars on a clear night
  const clear=n*(1-now.cloud);
  if(clear>.1)for(let i=0;i<4;i++){
    const k=cycle(t*.16+i*.38197,1)*2.2,lap=Math.floor(t*.16+i*.38197);
    if(k>1)continue;
    const a=-2.2+4.4*spin(i+lap*7),x=Math.sin(a)*420-k*110,y=235-spin(lap+i*3)*90-k*85,z=-Math.cos(a)*420;
    for(let j=0;j<22;j++)sprite([x,y,z],j*2.1,j*1.65,2,1.6,rgb(j<7?'#fff7d6':j<14?'#ffca9f':'#ffaaca'),Math.sin(k*Math.PI)*clear*(j<7?1:.55-j*.015));
  }
  director?.paint?.(sprite,lamp);
  while(lamps.length<5)lamps.push(NONE);
}

/* ---------- Drawing ---------- */
const frameData=new Float32Array(16*2+4*10+4*4*2+4*5*2+12);
let shadeView=new Float32Array(16),tones=null,orb=null,lightDir=[0,1,0];
function light(){
  const arc=(hour-12)*Math.PI/12,azimuth=.62+.12*Math.sin(arc),height=.52;
  lightDir=[Math.sin(azimuth)*Math.cos(height),Math.sin(height),-Math.cos(azimuth)*Math.cos(height)];
  const centre=[0,0,-2],eye=centre.map((v,i)=>v+lightDir[i]*260),reach=128;
  const box=new Float32Array([1/reach,0,0,0, 0,1/(reach*.82),0,0, 0,0,-2/520,0, 0,0,-1,1]);
  shadeView=multiply(box,lookFrom(eye,axes(eye,centre)));
}
function describe(view,mirrored){
  const {f,r,u}=camera.basis,m=mirrored?-1:1,flip=v=>[v[0],v[1]*m,v[2]],e=camera.eye;
  const n=now.night,dusk=1-Math.abs(n*2-1),dim=1-.62*now.cloud;
  const water=[[rgb('#ffc39a'),rgb('#9a7db2')],[rgb('#e08a88'),rgb('#4a4179')],[rgb('#713c66'),rgb('#171a42')],[rgb('#fff6c4'),rgb('#fff3da')]]
    .map(([a,b],i)=>i===3?blend(a,b,n):blend(blend(a,b,n),mixHex('#8d8a9f','#23254a',n),now.cloud*.45));
  const list=[...view,...shadeView,...flip(e),clock,
    ...flip(r),camera.tanX,...flip(u),camera.tanY,...flip(f),m,
    W,H,1/W,1/H,
    ...lightDir,(mix(1,.8,n)-.9*dusk)*dim,
    ...orb.dir,orb.dark?.0576:.0687,
    fraction,litSide,n,cat,
    mix(.0027,.0029,n)*(1+.9*now.cloud+1.6*now.mist),now.snow,now.cloud,camera.shift[0],
    now.rain,now.flakes,now.mist,camera.shift[1]];
  for(const c of tones)list.push(...c,1);
  for(const c of water)list.push(...c,1);
  for(const l of lamps.slice(0,5))list.push(...l.at,l.fall);
  for(const l of lamps.slice(0,5))list.push(...l.ink,l.power);
  // The beam turns by itself; while somebody signals, it stands still and blinks.
  const turn=signal===null?clock*.42:-.72,beam=signal===null?clamp(n*1.1+now.mist*.8+now.rain*.6):signal*1.3;
  list.push(Math.sin(turn),Math.cos(turn),beam,flash(),...places.beacon,now.aurora*n,now.gust,0,0,0);
  frameData.set(list);
  gl.bindBuffer(gl.UNIFORM_BUFFER,frameBuffer);
  gl.bufferSubData(gl.UNIFORM_BUFFER,0,frameData);
}
const unitPose=pose(0,0,0),PLAIN=[1,.5,-1,0];
let signal=null;
function plain(){gl.vertexAttrib4f(2,0,0,0,0);gl.vertexAttrib4f(3,1,1,0,0)}
function put(p,m,model,coat=PLAIN){
  gl.uniformMatrix4fv(p.uModel,false,model);
  gl.uniform4fv(p.uCoat,coat);
  gl.bindVertexArray(m.vao);
  gl.drawArrays(gl.TRIANGLES,0,m.count);
}
// `lists` names the forests to draw. The shadow map needs everything, the camera only what it sees.
function solids(p,lists,everything=false){
  gl.useProgram(p.id);
  gl.uniformMatrix4fv(p.uModel,false,unitPose);
  gl.uniform4fv(p.uCoat,PLAIN);
  plain();
  gl.vertexAttrib2f(1,M.turf,0);
  gl.bindVertexArray(land.vao);
  // Neighbouring tiles share one draw call.
  let from=0,count=0;
  for(const tile of land.tiles){
    if(!everything&&!inSight(tile.circle))continue;
    if(from+count!==tile.start){
      if(count)gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_INT,from*4);
      from=tile.start;count=0;
    }
    count+=tile.count;
  }
  if(count)gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_INT,from*4);
  for(const name of lists)for(const c of crowds[name]){
    if(!everything&&!inSight(c.circle))continue;
    gl.bindVertexArray(c.vao);
    gl.drawArraysInstanced(gl.TRIANGLES,0,c.count,c.crowd);
  }
  plain();
  put(p,shoreMesh,unitPose);
  for(const b of blocks)if(b.up>-b.h-2)put(p,letterMesh(b.sign),pose(b.x,b.y+b.up,b.z,0,0,b.scale),[b.load,b.ice,b.glow,0]);
}
function movers(p){
  plain();
  const t=clock;
  if(!director?.hidden)put(p,boatMesh,pose(boat.x,boat.y,boat.z,boat.yaw,boat.roll,.9));
  for(const q of parade)if(q.stage!=='away')put(p,penguinMesh,pose(q.x,q.y,.1,q.yaw,q.roll,1.75,q.pitch));
  if(director?.actors)for(const a of director.actors)put(p,props[a.mesh],pose(a.x,a.y,a.z,a.yaw||0,a.roll||0,a.size||1,a.pitch||0));
  Scene.buoys.forEach((b,i)=>put(p,buoyMesh,pose(b.x,.1*Math.sin(t*1.4+i),b.z,i,.07*Math.sin(t*1.1+i*2))));
  // The penguin waddles along the porch, stops and looks at the lake.
  const [px,py,pz]=places.penguin,{yaw}=places.cabin,step=1.6*Math.sin(t*.35),course=Math.cos(t*.35),walking=Math.abs(course)>.5;
  put(p,penguinMesh,pose(px+step*Math.cos(yaw),Math.max(py,Scene.ground(px,pz)+.12)+(walking?Math.abs(Math.sin(t*5))*.06:0),pz-step*Math.sin(yaw),
    yaw+(walking?Math.sign(course)*.9:0),walking?.12*Math.sin(t*5):0,1.15));
  const lean=1.45*(1-mail.up),c=Math.cos(lean),s=Math.sin(lean);
  put(p,flagMesh,multiply(pose(...places.flag.at,places.flag.yaw),new Float32Array([1,0,0,0, 0,c,s,0, 0,-s,c,0, 0,0,0,1])));
}
function backdrop(){
  gl.disable(gl.DEPTH_TEST);
  gl.depthMask(false);
  gl.useProgram(skyP.id);
  gl.bindVertexArray(blank);
  gl.drawArrays(gl.TRIANGLES,0,3);
  gl.enable(gl.BLEND);
  gl.useProgram(starP.id);
  gl.drawArrays(gl.POINTS,0,900);
  gl.disable(gl.BLEND);
  gl.enable(gl.DEPTH_TEST);
  gl.depthMask(true);
}
function overlays(weather){
  gl.enable(gl.BLEND);
  gl.depthMask(false);
  gl.useProgram(spriteP.id);
  gl.bindVertexArray(spriteMesh.vao);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,spriteCount);
  gl.bindVertexArray(blank);
  if(weather){
    gl.useProgram(beamP.id);
    gl.drawArrays(gl.TRIANGLES,0,72);
    gl.useProgram(fallP.id);
    if(now.rain>.01){gl.uniform1i(fallP.uSnowing,0);gl.drawArrays(gl.LINES,0,2*Math.round(1500*now.rain))}
    if(now.flakes>.01){gl.uniform1i(fallP.uSnowing,1);gl.drawArrays(gl.POINTS,0,Math.round(3800*now.flakes))}
  }
  gl.depthMask(true);
  gl.disable(gl.BLEND);
}
const quiet={rect:[0,0,0,0],feather:[60,60],strength:0};
function render(){
  orb=orbAt();
  tones=skyTones(now.night,orb.high);
  paint(tones);
  if(paletteStale){
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D,paletteMap);
    gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,3,Scene.materialCount,gl.RGBA,gl.UNSIGNED_BYTE,Scene.palette(now.night,season,coats));
    paletteStale=false;
  }
  gl.bindBuffer(gl.ARRAY_BUFFER,spriteMesh.buffer);
  gl.bufferSubData(gl.ARRAY_BUFFER,0,sprites,0,spriteCount*12);
  gl.disable(gl.CULL_FACE);
  gl.depthFunc(gl.LEQUAL);
  gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  // The light hardly moves, so its map is drawn only when the hour changes.
  if(shadowStale){
    light();
    describe(shadeView,false);
    gl.bindFramebuffer(gl.FRAMEBUFFER,shadowTarget);
    gl.viewport(0,0,SHADOW,SHADOW);
    gl.enable(gl.DEPTH_TEST);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(2,4);
    const ups=blocks.map(b=>b.up);
    blocks.forEach(b=>b.up=0);
    solids(shade,['near','far','bushes'],true);
    blocks.forEach((b,i)=>b.up=ups[i]);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    shadowStale=false;
  }
  gl.viewport(0,0,W,H);
  // Everything above the water once more, upside down
  describe(multiply(camera.view,new Float32Array([1,0,0,0, 0,-1,0,0, 0,0,1,0, 0,0,0,1])),true);
  gl.bindFramebuffer(gl.FRAMEBUFFER,mirror.id);
  gl.clear(gl.DEPTH_BUFFER_BIT);
  backdrop();
  solids(solid,pace.level?['near']:['near','dim','bushes']);
  movers(solid);
  overlays(false);

  describe(camera.view,false);
  gl.bindFramebuffer(gl.FRAMEBUFFER,main.id);
  gl.drawBuffers([gl.COLOR_ATTACHMENT0,gl.COLOR_ATTACHMENT1]);
  gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.clearBufferfv(gl.COLOR,1,[0,0,0,0]);
  gl.drawBuffers([gl.COLOR_ATTACHMENT0,gl.NONE]);
  backdrop();
  gl.drawBuffers([gl.COLOR_ATTACHMENT0,gl.COLOR_ATTACHMENT1]);
  solids(solid,['near','far','bushes']);
  movers(solid);
  gl.useProgram(waterP.id);
  gl.bindVertexArray(blank);
  gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
  gl.drawBuffers([gl.COLOR_ATTACHMENT0,gl.NONE]);
  overlays(true);

  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  gl.disable(gl.DEPTH_TEST);
  gl.useProgram(postP.id);
  const k=W/stage.clientWidth,[l,t,r,b]=quiet.rect,ink=mixHex('#2b1a3c','#0d0c24',now.night),rim=mixHex('#ffd9b0','#b9b4ee',now.night);
  gl.uniform4f(postP.uQuiet,l*k,H-b*k,r*k,H-t*k);
  gl.uniform2f(postP.uFeather,quiet.feather[0]*k,quiet.feather[1]*k);
  gl.uniform4f(postP.uInk,...ink,shadeNow);
  gl.uniform4f(postP.uRim,...rim,.6);
  gl.bindVertexArray(blank);
  gl.drawArrays(gl.TRIANGLES,0,3);
}

/* ---------- Loop ---------- */
let running=false,request=0,last=0,busyUntil=0,fps=60,onFrame=()=>{},onThunder=()=>{};
function wake(ms=2500){
  busyUntil=Math.max(busyUntil,performance.now()+ms);
  if(still&&running&&!request)request=requestAnimationFrame(tick);
}
// Slow graphics: first a simpler reflection, then larger pixels. If neither helps, the frame rate
// is capped by something else (a battery saver, for example), so the full quality comes back.
const pace={level:0,sum:0,count:0,before:0,settled:false};
function setLevel(level){
  pace.level=level;
  coarse=level>1?1:0;
  resize();
}
function judge(ms){
  if(pace.settled||ms>200)return;
  pace.sum+=ms;
  if(++pace.count<80)return;
  const mean=pace.sum/pace.count;
  pace.sum=pace.count=0;
  if(mean>25&&pace.level<2){
    pace.before||=mean;
    setLevel(pace.level+1);
  }else if(pace.level===2){
    pace.settled=true;
    if(mean>pace.before*.88)setLevel(0);
  }
}
function tick(time){
  request=0;
  if(!running||lost)return;
  // Quiet moments run at about 30 frames per second, and fast displays are not pushed past 90.
  const calm=time>busyUntil&&Math.abs(camera.goal-camera.t)<.001;
  if(time-last>(calm?30:10.5)){
    const dt=clamp((time-last)/1000,0,.2);
    if(!calm&&!still)judge(time-last);
    if(time-last<400)fps=mix(fps,1000/Math.max(1,time-last),.06);
    last=time;
    if(!still)clock+=dt;
    if(director){
      director.tick(dt);
      wake(300);
    }
    move(dt);
    aim(dt);
    if(main){render();onFrame(camera.t)}
  }
  if(!still||time<busyUntil)request=requestAnimationFrame(tick);
}
function play(){
  if(running||!gl)return;
  running=true;
  last=performance.now();
  wake();
  if(!request)request=requestAnimationFrame(tick);
}
function pause(){
  running=false;
  cancelAnimationFrame(request);
  request=0;
}

function start(box,{reduced=false,frame}={}){
  stage=box;
  canvas=box.querySelector('canvas');
  still=reduced;
  if(frame)onFrame=frame;
  try{
    gl=canvas.getContext('webgl2',{alpha:false,antialias:false,depth:false});
    if(!gl)return false;
    shapes??=grow();
    setup();
    resize();
  }catch(error){
    console.error(error);
    gl=null;
    return false;
  }
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();lost=true;pause()});
  canvas.addEventListener('webglcontextrestored',()=>{lost=false;W=H=0;setup();resize();play()});
  new ResizeObserver(()=>{resize();wake()}).observe(box);
  return true;
}
function gpuName(){
  const info=gl.getExtension('WEBGL_debug_renderer_info'),name=String(gl.getParameter(info?info.UNMASKED_RENDERER_WEBGL:gl.RENDERER));
  return (/ANGLE \([^,]+, ([^,(]+)/.exec(name)?.[1]||name).replace(/ (Direct3D|OpenGL|Vulkan|Metal).*$/,'').trim();
}
// Which letter is under the pointer? A box test against each block.
function letterAt(nx,ny){
  const d=ray(nx,ny),e=camera.eye;
  let best=-1,near=Infinity;
  blocks.forEach((b,i)=>{
    const lo=[b.x-b.w/2,0,b.z-b.d/2],hi=[b.x+b.w/2,b.y+b.h+b.up,b.z+b.d/2];
    let a=0,z=near;
    for(let k=0;k<3;k++){
      const p=(lo[k]-e[k])/d[k],q=(hi[k]-e[k])/d[k];
      a=Math.max(a,Math.min(p,q));z=Math.min(z,Math.max(p,q));
    }
    if(a<z){best=i;near=a}
  });
  return best;
}
return {
  start,play,pause,sky,project,hop,letterAt,quiet,water,write,fireworks,strike,splash,
  // The game hands over {tick, shot, boat, actors, paint, shake}; null gives everything back.
  direct(next){director=next;wake(4000)},
  // Lights a letter from 0 to 1; null leaves it to the time of day.
  light(i,value){if(blocks[i])blocks[i].lit=value;wake()},
  // Lighthouse: 1 on, 0 off, null turns by itself.
  signal(value){signal=value;wake()},
  // Moves the picture down to make room for the console.
  lower(value){lowerGoal=value;wake()},
  dress(next){coats=next;paletteStale=true;wake()},
  wind(value){goal.gust=value;wake()},
  onThunder(fn){onThunder=fn},
  // The scene without the darkening behind the text, as a PNG
  async photo(){
    const keep=shadeNow,big=document.createElement('canvas'),k=Math.max(1,Math.round(1920/W));
    shadeNow=0;
    render();
    big.width=W*k;big.height=H*k;
    const g=big.getContext('2d');
    g.imageSmoothingEnabled=false;
    g.drawImage(canvas,0,0,big.width,big.height);
    shadeNow=keep;
    return new Promise(done=>big.toBlob(done,'image/png'));
  },
  get word(){return word},
  get home(){return HOME},
  get size(){return blocks.length},
  get aspect(){return W/H},
  get stats(){return {width:W,height:H,fps:Math.round(fps),trees:(shapes.forest.near.length+shapes.forest.far.length)/8,gpu:gpuName()}},
  travel(t){camera.goal=t;wake(600)},
  jump(t){camera.goal=camera.t=t;wake()},
  look(nx,ny,over){pointer.x=nx;pointer.y=ny;pointer.over=over;wake(1500)},
  mail(up){mail.goal=up?1:0;wake()},
  cat(on){cat=on?1:0;wake()},
  reduce(on){
    still=on;
    if(on){ // nothing may hang in the air
      bits.length=splashes.length=rockets.length=0;
      for(const p of parade)p.stage='away';
    }
    wake();
    if(running&&!request)request=requestAnimationFrame(tick);
  },
  get boat(){return [boat.x,boat.y+2.6,boat.z]},
  get helm(){return {x:boat.x,z:boat.z,yaw:boat.yaw}},
  get lamp(){return places.beacon},
  get orb(){const d=orbAt(),e=camera.eye;return {at:e.map((v,i)=>v+d.dir[i]*600),radius:600*(d.dark?.0576:.0687),up:d.dir[1]>.02}}
};
})();
