// Reference-derived preview. Production license is unverified.
const fs=require('fs'),path=require('path'),cp=require('child_process'),crypto=require('crypto');
const dir=__dirname,src=path.join(dir,'user-supplied-dragon-studio-pop-402324.mp3'),SR=48000;
if(!fs.existsSync(src))fs.copyFileSync('local-inputs/Downloads/dragon-studio-pop-402324.mp3',src);
const ff=(args)=>cp.execFileSync('ffmpeg',['-hide_banner','-loglevel','error',...args],{maxBuffer:8*1024*1024});
const raw=ff(['-i',src,'-f','f32le','-ac','2','-ar',String(SR),'-']);
const frames=raw.length/8;const data=new Float64Array(frames*2);for(let i=0;i<data.length;i++)data[i]=raw.readFloatLE(i*4);
// Find genuine silence using 5ms block RMS; preserve 8ms before/20ms after activity.
const block=240;let first=frames,last=0,quiet=0;
for(let k=0;k<frames;k+=block){let sum=0,count=0;for(let j=k;j<Math.min(frames,k+block);j++){sum+=data[j*2]**2+data[j*2+1]**2;count+=2;}if(Math.sqrt(sum/count)>10**(-60/20)){first=Math.min(first,k);last=Math.min(frames,k+block);quiet=0;}else if(last){quiet+=block;if(quiet>=1920)break;}}
first=Math.max(0,first-384);last=Math.min(frames,last+960);
const reference=data.slice(first*2,last*2),n=reference.length/2;
// 1ms entry/5ms exit safety fade only at trim boundaries. Shared gain leaves reference level comparable.
for(let i=0;i<n;i++){let g=Math.min(1,i/48,(n-1-i)/240);reference[2*i]*=g;reference[2*i+1]*=g;}
function peak(a){let p=0;for(const x of a)p=Math.max(p,Math.abs(x));return p;}
const sharedGain=Math.min(1,.62/peak(reference));for(let i=0;i<reference.length;i++)reference[i]*=sharedGain;
function variant(semitones,gain=1){let ratio=2**(semitones/12),len=Math.ceil(n/ratio),out=new Float64Array(len*2);for(let i=0;i<len;i++){const x=i*ratio,j=Math.floor(x),f=x-j;for(let c=0;c<2;c++){out[2*i+c]=((reference[2*j+c]||0)*(1-f)+(reference[2*(j+1)+c]||0)*f)*gain;}}out[0]=out[1]=out[out.length-1]=out[out.length-2]=0;return out;}
const mapping=[['red',0,1],['orange',.7,.98],['yellow',2,.94],['green',-.5,1],['blue',-1.5,1.02],['purple',-1,1],['cyan',1.5,.95],['pink',1,.97],['gray',-2,1.03]];
const clips={'reference-trimmed':reference};mapping.forEach(([c,s,g])=>clips['pop-'+c]=variant(s,g));
function mix(placements){let len=0;placements.forEach(([a,t])=>len=Math.max(len,Math.round(t*SR)+a.length/2));const out=new Float64Array(len*2);placements.forEach(([a,t,g=1])=>{const off=Math.round(t*SR)*2;for(let i=0;i<a.length;i++)out[off+i]+=a[i]*g;});let p=peak(out);if(p>.79)for(let i=0;i<out.length;i++)out[i]*=.79/p;out[0]=out[1]=out[out.length-1]=out[out.length-2]=0;return out;}
clips['combo-2']=mix([[variant(-.3),0,.82],[variant(.3),.035,.60]]);
clips['combo-3']=mix([[variant(-.5),0,.80],[variant(.2),.030,.62],[variant(.5),.065,.48]]);
clips['combo-4plus']=mix([[variant(-.7),0,.83],[variant(0),.025,.65],[variant(.5),.055,.56],[variant(.8),.090,.43]]);
const timeline=[['reference-trimmed',.5]];mapping.forEach(([c],i)=>timeline.push(['pop-'+c,2+i*1.25]));timeline.push(['combo-2',14.5],['combo-3',16],['combo-4plus',17.5],['reference-trimmed',20]);
const reel=new Float64Array(22*SR*2);timeline.forEach(([name,t])=>{let a=clips[name],off=Math.round(t*SR)*2;for(let i=0;i<a.length&&i+off<reel.length;i++)reel[i+off]+=a[i];});clips['reference-pop-v3-audition']=reel;
const stats={sourceSha256:crypto.createHash('sha256').update(fs.readFileSync(src)).digest('hex'),decodedSourceFrames:frames,trimStart:first/SR,trimEnd:last/SR,sharedGain,mapping,timeline,clips:{}};
for(const [name,a]of Object.entries(clips)){const b=Buffer.alloc(44+a.length*2);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(2,22);b.writeUInt32LE(SR,24);b.writeUInt32LE(SR*4,28);b.writeUInt16LE(4,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(a.length*2,40);for(let i=0;i<a.length;i++)b.writeInt16LE(Math.round(a[i]*32767),44+i*2);fs.writeFileSync(path.join(dir,name+'.wav'),b);stats.clips[name]={duration:a.length/2/SR,peakDbFS:20*Math.log10(peak(a)),first:[a[0],a[1]],last:[a[a.length-2],a[a.length-1]]};}
fs.writeFileSync(path.join(dir,'render-stats.json'),JSON.stringify(stats,null,2)+'\n');
ff(['-y','-i',path.join(dir,'reference-pop-v3-audition.wav'),'-c:a','libmp3lame','-b:a','160k',path.join(dir,'reference-pop-v3-audition.mp3')]);
console.log({trim:[first/SR,last/SR],duration:n/SR,sourceSha256:stats.sourceSha256,files:Object.keys(clips).length});
