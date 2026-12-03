// Ice Lobby: original synthesized composition, 84 BPM, 32 bars, stereo 44.1 kHz.
// Run node compose.cjs, then transcode the WAV with ffmpeg. No samples/dependencies.
const fs = require('fs'), path = require('path');
const SR=44100, beat=60/84, duration=128*beat, N=Math.round(duration*SR);
const left=new Float64Array(N),right=new Float64Array(N);
let seed=841109; function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
const hz=n=>440*2**((n-69)/12), tau=2*Math.PI;
function put(start,seconds,amp,pan,voice){
  const first=Math.round(start*SR), count=Math.ceil(seconds*SR);
  const a=Math.cos((pan+1)*Math.PI/4)*amp,b=Math.sin((pan+1)*Math.PI/4)*amp;
  for(let j=0;j<count;j++){const i=((first+j)%N+N)%N,v=voice(j/SR,j);left[i]+=v*a;right[i]+=v*b;}
}
function piano(t,n,v=1,pan=0){const f=hz(n);put(t,4.7,.092*v,pan,x=>{
  const attack=1-Math.exp(-x*140), release=Math.min(1,(4.7-x)/.5);
  const bell=Math.sin(tau*f*x+.48*Math.exp(-x*3)*Math.sin(tau*f*2*x));
  return attack*release*(bell*Math.exp(-x/1.35)+.17*Math.sin(tau*f*2*x)*Math.exp(-x/.38)+.07*Math.sin(tau*f*3*x)*Math.exp(-x/.18));
});}
function bass(t,n,v=.9,len=.72){const f=hz(n);put(t,len,.18*v,-.03,x=>{
  const e=(1-Math.exp(-x*90))*Math.exp(-x/1.1)*Math.min(1,(len-x)/.11);
  return e*(Math.sin(tau*f*x)+.19*Math.sin(tau*f*2*x)+.05*Math.sin(tau*f*3*x));
});}
function kick(t,v=1){put(t,.32,.14*v,0,x=>Math.sin(tau*(43*x+2.1*(1-Math.exp(-x*34))))*(1-Math.exp(-x*250))*Math.exp(-x*17));}
function brush(t,v=1){let prev=0;put(t,.22,.045*v,.18,(x)=>{const r=random()*2-1;prev=.76*prev+.24*r;return prev*(1-Math.exp(-x*500))*Math.exp(-x*23);});}
function shaker(t,v=1,p=.25){let prev=0;put(t,.075,.019*v,p,x=>{const r=random()*2-1,d=r-prev;prev=r;return d*Math.exp(-x*66)*(1-Math.exp(-x*900));});}
function glass(t,n,v=.6,pan=.4){const f=hz(n);put(t,4,.033*v,pan,x=>(1-Math.exp(-x*65))*Math.min(1,4-x)*(Math.sin(tau*f*x)*Math.exp(-x/1.05)+.14*Math.sin(tau*f*2.003*x)*Math.exp(-x/.5)));}
// A coherent eight-bar harmonic cycle: Dm9, G13, Cmaj9, Am9,
// Dm9, G13, Cmaj9/E, A7sus -> A7. Four passes vary rhythm/voicing.
const chords=[[53,57,60,64,69],[53,57,59,64,69],[52,55,59,62,67],[55,59,60,64,71],
 [53,57,60,64,69],[53,57,59,64,69],[55,59,62,64,71],[55,57,62,64,67]];
const roots=[38,31,36,33,38,31,40,33];
for(let bar=0;bar<32;bar++){
 const t=bar*4*beat, k=bar%8, pass=Math.floor(bar/8),ch=chords[k];
 // Soft chord onsets leave room for gameplay chimes and the unhurried bass.
 ch.forEach((n,j)=>piano(t+.025+j*.018,n,.77+(j%2)*.08,(j-2)*.18));
 if(bar%4!==3)ch.slice(1,4).forEach((n,j)=>piano(t+2.65*beat+j*.021,n,.31,(j-1)*.22));
 if(k===7){[56,61,64].forEach((n,j)=>piano(t+3.05*beat+j*.019,n,.48,(j-1)*.2));}
 bass(t+.015,roots[k],.8,1.35*beat);
 bass(t+2.48*beat,roots[k]+(k===5?7:12),.39,.72*beat);
 if(bar%4===2)bass(t+3.5*beat,roots[(k+1)%8]+(roots[(k+1)%8]<34?12:0),.27,.42*beat);
 kick(t+.008,.8); if(bar%4!==3)kick(t+2*beat,.43);
 brush(t+beat+.018,.72);brush(t+3*beat+.027,.62);
 for(let s=0;s<8;s++)if(!(bar%4===3&&s>5))shaker(t+(s*.5+(s%2?.055:0))*beat,.55+(s%2)*.23,(s%2?.38:-.3));
 // Slow, quiet, detuned sine/triangle-like pad, wrapping its tail naturally.
 [ch[0]+12,ch[2]+12,ch[3]+12].forEach((n,j)=>{
 const f=hz(n);put(t,5.7,.013, (j-1)*.65,x=>{
 const env=Math.min(1,x/.95)*Math.min(1,(5.7-x)/1.8);
 return env*(.7*Math.sin(tau*f*.999*x)+.3*Math.sin(tau*f*1.0015*x)+.035*Math.sin(tau*f*3*x));});});
 // Four sparse two/three-note gestures per complete loop; no continuous solo.
 if(bar%8===2){glass(t+1.5*beat,76, .65,-.4);glass(t+3*beat,74,.42,.45);}
 if(bar%8===6){glass(t+.75*beat,pass%2?79:76,.5,.35);glass(t+2.5*beat,74,.38,-.35);}
}
// Circular stereo early reflections and diffuse delay taps: exact tails cross seam.
const dryL=left.slice(),dryR=right.slice();
for(const [delay,g,cross] of [[.107,.10,1],[.173,.08,0],[beat*.75,.13,1],[beat*1.5,.075,1],[1.113,.045,0],[1.791,.035,1],[2.417,.02,1]]){
 const offset=Math.round(delay*SR);for(let i=0;i<N;i++){const j=(i+offset)%N;left[j]+=g*(cross?dryR[i]:dryL[i]);right[j]+=g*(cross?dryL[i]:dryR[i]);}
}
// Remove DC, apply a gentle darkening filter in periodic steady state, normalize.
for(const channel of [left,right]){
 let mean=0;for(const v of channel)mean+=v;mean/=N;for(let i=0;i<N;i++)channel[i]-=mean;
 const a=1-Math.exp(-tau*7200/SR);let state=0;
 for(let i=N-1000;i<N;i++)state+=a*(channel[i]-state);
 for(let i=0;i<N;i++){state+=a*(channel[i]-state);channel[i]=state;}
}
let peak=0,sum=0;for(let i=0;i<N;i++){peak=Math.max(peak,Math.abs(left[i]),Math.abs(right[i]));sum+=left[i]**2+right[i]**2;}
const gain=.79/peak, wav=Buffer.alloc(44+N*4);
wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(2,22);wav.writeUInt32LE(SR,24);wav.writeUInt32LE(SR*4,28);wav.writeUInt16LE(4,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(N*4,40);
for(let i=0;i<N;i++){wav.writeInt16LE(Math.round(left[i]*gain*32767),44+i*4);wav.writeInt16LE(Math.round(right[i]*gain*32767),46+i*4);}
fs.writeFileSync(path.join(__dirname,'ice-lobby-synthesized-draft.wav'),wav);
const stats={title:'Ice Lobby — synthesized draft',bpm:84,bars:32,frames:N,sampleRate:SR,channels:2,durationSeconds:N/SR,peakDbFS:20*Math.log10(peak*gain),rmsDbFS:20*Math.log10(Math.sqrt(sum/(N*2))*gain),seamDelta:[(left[0]-left[N-1])*gain,(right[0]-right[N-1])*gain],seed:841109};
fs.writeFileSync(path.join(__dirname,'render-stats.json'),JSON.stringify(stats,null,2)+'\n');console.log(stats);
