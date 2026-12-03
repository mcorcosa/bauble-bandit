// Derive the lock-freeze cue from the user's actual recording. No synthesis.
const fs=require('fs'),path=require('path'),cp=require('child_process'),crypto=require('crypto');
const dir=__dirname,source=path.join(dir,'user-supplied-tanweraman-ice-freezing-445024.mp3');
if(!fs.existsSync(source))fs.copyFileSync('local-inputs/Downloads/tanweraman-ice-freezing-445024.mp3',source);
const ff=args=>cp.execFileSync('ffmpeg',['-v','error',...args],{maxBuffer:8e6});
// Active natural freezing texture after the sparse lead-in; no speed change.
const raw=ff(['-i',source,'-af','atrim=start=0.700:end=1.080,asetpts=PTS-STARTPTS,highpass=f=90,lowpass=f=7500,afade=t=in:d=0.004,afade=t=out:st=0.345:d=0.035','-ar','24000','-ac','2','-f','f32le','-']);
const a=new Float64Array(raw.length/4);let peak=0,sum=0;for(let i=0;i<a.length;i++){a[i]=raw.readFloatLE(i*4);peak=Math.max(peak,Math.abs(a[i]));sum+=a[i]**2;}
// Quiet sustained texture under the short pops: RMS target -23dBFS, peak ceiling -7dBFS.
const gain=Math.min(.071/Math.sqrt(sum/a.length),.4467/peak),b=Buffer.alloc(44+a.length*2);
b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(2,22);b.writeUInt32LE(24000,24);b.writeUInt32LE(96000,28);b.writeUInt16LE(4,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(a.length*2,40);
for(let i=0;i<a.length;i++)b.writeInt16LE(Math.round(a[i]*gain*32767),44+i*2);
for(const offset of [44,46,b.length-4,b.length-2])b.writeInt16LE(0,offset);
const output=path.join(dir,'lock-freeze.wav');fs.writeFileSync(output,b);
ff(['-y','-i',output,'-c:a','libmp3lame','-b:a','96k',path.join(dir,'lock-freeze-preview.mp3')]);
const runtime=path.resolve(dir,'../../../public/assets/audio/lock-freeze-v1');fs.mkdirSync(runtime,{recursive:true});fs.copyFileSync(output,path.join(runtime,'lock-freeze.wav'));
const provenance={source:'user-supplied tanweraman-ice-freezing-445024.mp3',sourceSha256:crypto.createHash('sha256').update(fs.readFileSync(source)).digest('hex'),license:'Production license unverified; derivative of user-supplied recording.',sourceRegionSeconds:[.700,1.080],durationSeconds:a.length/2/24000,sampleRate:24000,channels:2,bytes:b.length,gain,peakDbFS:20*Math.log10(peak*gain),rmsDbFS:20*Math.log10(Math.sqrt(sum/a.length)*gain),runtimeSha256:crypto.createHash('sha256').update(b).digest('hex')};
for(const location of [dir,runtime])fs.writeFileSync(path.join(location,'provenance.json'),JSON.stringify(provenance,null,2)+'\n');console.log(provenance);
