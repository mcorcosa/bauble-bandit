// Original brief pentatonic glass/mallet flourish, mixed under unchanged honk PCM.
const fs=require('fs'),path=require('path'),cp=require('child_process'),crypto=require('crypto'),SR=24000,T=2*Math.PI,dir=__dirname;
const voicePath=path.join(dir,'level-up-penguin.wav'),voice=fs.readFileSync(voicePath),voiceHash=crypto.createHash('sha256').update(voice).digest('hex');
const frames=(voice.length-44)/4,jingle=new Float64Array(frames*2),notes=[[0,76,.075],[.12,80,.071],[.25,83,.070],[.40,85,.060]];
for(const [onset,note,amplitude]of notes){const f=440*2**((note-69)/12),start=Math.round(onset*SR),length=Math.round(.46*SR);
 for(let i=0;i<length&&start+i<frames;i++){const t=i/SR,env=(1-Math.exp(-t*350))*Math.exp(-t/.105)*Math.min(1,(length-1-i)/(SR*.055));
 const tone=Math.sin(T*f*t+.12*Math.exp(-t*23)*Math.sin(T*f*2*t))+.09*Math.sin(T*f*2*t)*Math.exp(-t*16);
 const sample=amplitude*tone*env;const pan=onset<.2?-.18:.18;
 jingle[(start+i)*2]+=sample*(1-pan);jingle[(start+i)*2+1]+=sample*(1+pan);}}
// Two gentle lowpass stages keep glass accents rounded; no reverb/delay.
for(let c=0;c<2;c++){let s=0,q=0,alpha=1-Math.exp(-T*4300/SR);for(let i=c;i<jingle.length;i+=2){s+=alpha*(jingle[i]-s);q+=alpha*(s-q);jingle[i]=q;}}
const mixed=new Float64Array(jingle.length);for(let i=0;i<mixed.length;i++)mixed[i]=voice.readInt16LE(44+i*2)/32768+jingle[i];
const stats={composition:'Original E major-pentatonic upward E5 G#5 B5 C#6 gesture, four soft glass/mallet notes; no samples.',voiceProvenance:JSON.parse(fs.readFileSync(path.join(dir,'provenance.json'),'utf8')),voiceSha256:voiceHash,voiceGain:1,jingleGain:1,notes,durationSeconds:frames/SR,channels:2,sampleRate:SR,outputs:{}};
function write(name,a,trim=false){const count=trim?Math.round(.90*SR)*2:a.length,b=Buffer.alloc(44+count*2);voice.copy(b,0,0,44);b.writeUInt32LE(b.length-8,4);b.writeUInt32LE(count*2,40);let peak=0,sum=0;
 for(let i=0;i<count;i++){const x=a[i];peak=Math.max(peak,Math.abs(x));sum+=x*x;if(Math.abs(x)>=.90)throw Error('Headroom exceeded');b.writeInt16LE(Math.round(x*32768),44+i*2);}
 for(const j of [44,46,b.length-4,b.length-2])b.writeInt16LE(0,j);const p=path.join(dir,name+'.wav');fs.writeFileSync(p,b);cp.execFileSync('ffmpeg',['-v','error','-y','-i',p,'-c:a','libmp3lame','-b:a','96k',path.join(dir,name+'-preview.mp3')]);stats.outputs[name]={bytes:b.length,duration:count/2/SR,peakDbFS:20*Math.log10(peak),rmsDbFS:20*Math.log10(Math.sqrt(sum/count)),sha256:crypto.createHash('sha256').update(b).digest('hex')};return b;}
write('icy-jingle',jingle,true);const combined=write('level-up-penguin-icy',mixed);
if(!fs.readFileSync(voicePath).equals(voice))throw Error('Voice master changed');
const runtime=path.resolve(dir,'../../../public/assets/audio/level-up-penguin-icy-v1');fs.mkdirSync(runtime,{recursive:true});fs.writeFileSync(path.join(runtime,'level-up-penguin-icy.wav'),combined);
for(const location of [dir,runtime])fs.writeFileSync(path.join(location,'jingle-provenance.json'),JSON.stringify(stats,null,2)+'\n');console.log(stats);
