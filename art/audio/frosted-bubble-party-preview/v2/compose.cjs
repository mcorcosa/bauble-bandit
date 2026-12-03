// V2: dry, transient-led balloon pops. Original procedural noise; no samples.
const fs=require('fs'),path=require('path'),SR=44100,T=2*Math.PI;
let seed=19029;function rnd(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296*2-1;}
const colors=['red','orange','yellow','green','blue','purple','cyan','pink','gray'];
// Color identity is pitch/weight/texture, never a melodic line or ringing note.
const settings=[[.060,520,185,.95],[.052,660,230,1],[.039,920,330,.75],[.055,600,210,.86],[.067,420,140,1.05],[.064,470,160,.94],[.041,860,290,.85],[.046,740,260,.90],[.073,350,115,1.12]];
function pop(sec,high,low,weight){const n=Math.round(sec*SR),a=new Float64Array(n);let smooth=0,phase=0;
 for(let i=0;i<n;i++){const t=i/SR;const raw=rnd();smooth+=.46*(raw-smooth);
  const f=low+(high-low)*Math.exp(-t/0.0048);phase+=T*f/SR;
  const envelope=(1-Math.exp(-t*2500))*Math.exp(-t/.0095)*Math.min(1,(sec-t)/.007);
  // Short broadband pressure snap plus damped body; low-pass noise softens treble.
  const snap=smooth*Math.exp(-t/.0028)*2.5;
  const body=(Math.sin(phase)+.21*Math.sin(phase*1.83))*weight;
  a[i]=.74*envelope*(body*.64+snap*.78+smooth*.27);
 }a[0]=a[n-1]=0;return a;}
function add(a,b,t,g=1){const k=Math.round(t*SR);for(let i=0;i<b.length&&i+k<a.length;i++)a[i+k]+=b[i]*g;}
function cap(a,p=.76){let peak=0;for(const v of a)peak=Math.max(peak,Math.abs(v));if(peak>p)for(let i=0;i<a.length;i++)a[i]*=p/peak;return a;}
const clips={};colors.forEach((color,i)=>{clips['pop-'+color]=cap(pop(...settings[i]),.60);});
for(const [name,sec,offsets]of [['combo-2',.081,[0,.014]],['combo-3',.102,[0,.017,.035]],['combo-4plus',.118,[0,.012,.027]]]){
 const a=new Float64Array(Math.round(sec*SR));offsets.forEach((t,i)=>add(a,pop(.068,460+i*45,135+i*12,1.16),t,.91));a[a.length-1]=0;clips[name]=cap(a,.78);}
const timeline=[];colors.forEach((c,i)=>timeline.push(['pop-'+c,.7+i*.85]));
timeline.push(['pop-red',9],['pop-yellow',9.75],['pop-blue',10.5],['pop-gray',11.25],['combo-2',13],['combo-3',14],['combo-4plus',15],['combo-2',16.4],['combo-3',17.2],['combo-4plus',18]);
const reel=new Float64Array(SR*20);timeline.forEach(([n,t])=>add(reel,clips[n],t));clips['punchy-color-pops-v2-audition']=reel;
const stats={sampleRate:SR,channels:1,seed:19029,timeline,clips:{}};
for(const [name,a]of Object.entries(clips)){
 const b=Buffer.alloc(44+a.length*2);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(SR,24);b.writeUInt32LE(SR*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(a.length*2,40);let peak=0;
 for(let i=0;i<a.length;i++){b.writeInt16LE(Math.round(a[i]*32767),44+i*2);peak=Math.max(peak,Math.abs(a[i]));}
 fs.writeFileSync(path.join(__dirname,name+'.wav'),b);stats.clips[name]={seconds:a.length/SR,peakDbFS:20*Math.log10(peak),first:a[0],last:a[a.length-1]};}
fs.writeFileSync(path.join(__dirname,'render-stats.json'),JSON.stringify(stats,null,2)+'\n');console.log(stats.clips);
