// Original cosmetic SFX draft; seeded randomness never touches gameplay state.
const fs=require('fs'),path=require('path'),SR=44100,T=2*Math.PI;
let seed=110984;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
const make=sec=>new Float64Array(Math.round(sec*SR));
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function pop(sec=.12,semi=0,weight=1){
 const a=make(sec),pitch=2**(semi/12)*(1+(rand()-.5)*.06),level=10**(((rand()-.5)*2)/20);let noise=0;
 for(let i=0;i<a.length;i++){const t=i/SR,u=t/sec,edge=Math.min(1,t/.005,(sec-t)/.014);
 const phase=T*pitch*(330*t+18*(1-Math.exp(-t*38)));
 const body=Math.sin(phase)*Math.exp(-t/(sec*.3));
 const chime=Math.sin(T*1180*pitch*t)*Math.exp(-t/.022)*.11;
 noise=.72*noise+.28*(rand()*2-1);
 a[i]=.32*level*edge*(body*weight+chime+noise*.10*Math.exp(-t/.012));}
 return a;
}
function tonalPop(sec,semi){
 // Keep rounded body fixed; transpose only the quiet tonal/chime layer.
 const a=pop(sec,0);const f=1080*2**(semi/12);
 for(let i=0;i<a.length;i++){let t=i/SR;let e=Math.min(1,t/.005,(sec-t)/.015);a[i]+=.055*e*Math.sin(T*f*t)*Math.exp(-t/.037);}
 return a;
}
function add(dest,clip,time,g=1){let off=Math.round(time*SR);for(let i=0;i<clip.length&&i+off<dest.length;i++)dest[i+off]+=clip[i]*g;}
function cap(a,limit=.5){let p=0;for(let x of a)p=Math.max(p,Math.abs(x));if(p>limit)for(let i=0;i<a.length;i++)a[i]*=limit/p;return a;}
function star(){const sec=.24,a=make(sec);for(let i=0;i<a.length;i++){let t=i/SR,e=Math.min(1,t/.006,(sec-t)/.02);
 const ting=.14*Math.sin(T*1430*t)*Math.exp(-t/.045);
 const x=Math.max(0,t-.055),lup=t>.055?.22*Math.sin(T*(390*x+7*(1-Math.exp(-x*32))))*Math.exp(-x/.045):0;
 a[i]=e*(ting+lup);}return a;}
function ice(){const sec=.34,a=make(sec);let noise=0;for(let i=0;i<a.length;i++){
 let t=i/SR,e=Math.min(1,t/.008,(sec-t)/.027);noise=.83*noise+.17*(rand()*2-1);
 const stress=t<.09?.10*Math.sin(T*(760*t+90*t*t))*Math.sin(Math.PI*t/.09):0;
 const x=Math.max(0,t-.075),crunch=t>.075?noise*.78*Math.exp(-x/.070)*(0.5+.5*Math.sin(T*71*x)**2):0;
 const grains=t>.14?noise*.22*Math.exp(-(t-.14)/.085)*(.2+.8*Math.sin(T*43*t)**8):0;
 a[i]=e*(stress+crunch+grains);}return a;}
const clips={};
clips['ordinary-3-a']=pop(.115);clips['ordinary-3-b']=pop(.125);clips['ordinary-3-c']=pop(.105);
clips['larger-4']=pop(.165,0,1.07);clips['larger-5plus']=pop(.195,0,1.13);
clips['simultaneous-3-groups']=make(.19);[0,.027,.054].forEach((t,j)=>add(clips['simultaneous-3-groups'],pop(.13,0,1),t,.73));cap(clips['simultaneous-3-groups'],.42);
clips['combo-ladder']=make(2.0);[0,2,4,7,7].forEach((s,j)=>add(clips['combo-ladder'],tonalPop(.15,s),j*.4));
clips['star-collection']=star();clips['ice-break']=ice();
function wav(name,a){cap(a,.5);const b=Buffer.alloc(44+a.length*2);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(SR,24);b.writeUInt32LE(SR*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(a.length*2,40);for(let i=0;i<a.length;i++)b.writeInt16LE(Math.round(a[i]*32767),44+i*2);fs.writeFileSync(path.join(__dirname,name+'.wav'),b);}
for(const [name,a]of Object.entries(clips))wav(name,a);
const reel=make(28);
const timeline=[['ordinary-3-a',1],['ordinary-3-b',2],['ordinary-3-c',3],['larger-4',5],['larger-5plus',6.2],['larger-4',7.4],['simultaneous-3-groups',9.5],['simultaneous-3-groups',10.8],['combo-ladder',13],['combo-ladder',16],['star-collection',19.5],['star-collection',20.7],['ice-break',23],['ice-break',24.5],['ordinary-3-a',26]];
timeline.forEach(([name,t])=>add(reel,clips[name],t));wav('frosted-bubble-party-audition',reel);
const stats=Object.fromEntries([...Object.entries(clips),['frosted-bubble-party-audition',reel]].map(([name,a])=>{let peak=0;for(const v of a)peak=Math.max(peak,Math.abs(v));return[name,{duration:a.length/SR,peakDbFS:20*Math.log10(peak),first:a[0],last:a[a.length-1]}];}));
fs.writeFileSync(path.join(__dirname,'render-stats.json'),JSON.stringify({sampleRate:SR,channels:1,seed:110984,clips:stats},null,2)+'\n');console.log(stats);
