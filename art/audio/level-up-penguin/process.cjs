// Actual supplied voice recording, gently brightened for a compact celebration.
const fs=require('fs'),path=require('path'),cp=require('child_process'),crypto=require('crypto');
const dir=__dirname,source=path.join(dir,'user-supplied-penguin-honk.mp3');
const original="local-inputs/Downloads/ElevenLabs_A_male_penguin_calling_out_to_its_mate_with_a_melodic_honk__'Hoooonk!'.mp3";
if(!fs.existsSync(source))fs.copyFileSync(original,source);
if(fs.existsSync(original)&&!fs.readFileSync(original).equals(fs.readFileSync(source)))throw Error('Preserved source does not match exact supplied recording');
const ff=args=>cp.execFileSync('ffmpeg',['-v','error',...args],{maxBuffer:8e6});
// Two complete adjacent voiced envelopes:8.159–8.599 and8.859–9.369s.
const raw=ff(['-i',source,'-af','atrim=start=8.140:end=9.420,asetpts=PTS-STARTPTS,asetrate=46722,aresample=24000,highpass=f=100,lowpass=f=6500,afade=t=in:d=0.008,afade=t=out:st=1.168:d=0.040','-ac','2','-f','f32le','-']);
const a=new Float64Array(raw.length/4);let peak=0,sum=0;for(let i=0;i<a.length;i++){a[i]=raw.readFloatLE(i*4);peak=Math.max(peak,Math.abs(a[i]));sum+=a[i]**2;}
const gain=Math.min(.56/peak,.12/Math.sqrt(sum/a.length)),b=Buffer.alloc(44+a.length*2);
b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(2,22);b.writeUInt32LE(24000,24);b.writeUInt32LE(96000,28);b.writeUInt16LE(4,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(a.length*2,40);for(let i=0;i<a.length;i++)b.writeInt16LE(Math.round(a[i]*gain*32767),44+i*2);for(const j of [44,46,b.length-4,b.length-2])b.writeInt16LE(0,j);
const output=path.join(dir,'level-up-penguin.wav');fs.writeFileSync(output,b);ff(['-y','-i',output,'-c:a','libmp3lame','-b:a','96k',path.join(dir,'level-up-penguin-preview.mp3')]);
const runtime=path.resolve(dir,'../../../public/assets/audio/level-up-penguin-v1');fs.mkdirSync(runtime,{recursive:true});fs.copyFileSync(output,path.join(runtime,'level-up-penguin.wav'));
const provenance={source:'User-supplied ElevenLabs male penguin melodic Hoooonk recording',sourceSha256:crypto.createHash('sha256').update(fs.readFileSync(source)).digest('hex'),license:'Production license unverified; user-supplied recording derivative.',sourceRegionSeconds:[8.14,9.42],rateRatio:46722/44100,pitchSemitones:12*Math.log2(46722/44100),durationSeconds:a.length/2/24000,sampleRate:24000,channels:2,bytes:b.length,gain,peakDbFS:20*Math.log10(peak*gain),rmsDbFS:20*Math.log10(Math.sqrt(sum/a.length)*gain),runtimeSha256:crypto.createHash('sha256').update(b).digest('hex')};for(const p of [dir,runtime])fs.writeFileSync(path.join(p,'provenance.json'),JSON.stringify(provenance,null,2)+'\n');console.log(provenance);
