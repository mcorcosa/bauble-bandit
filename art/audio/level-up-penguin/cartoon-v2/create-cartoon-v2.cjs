// Isolated audition only. Run with FFMPEG pointing to an installed FFmpeg executable.
const fs=require('fs'),path=require('path'),cp=require('child_process'),crypto=require('crypto');
const dir=__dirname,base=path.dirname(dir),root=path.resolve(base,'../../..'),sr=24000;
const ff=process.env.FFMPEG||'ffmpeg';
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
function walk(p){return fs.readdirSync(p,{withFileTypes:true}).flatMap(x=>x.isDirectory()?walk(path.join(p,x.name)):[path.join(p,x.name)]);}
const protectedFiles=[...walk(path.join(root,'public/assets/audio')),...walk(path.join(root,'art/audio')).filter(p=>!p.startsWith(dir+path.sep))];
const before=Object.fromEntries(protectedFiles.map(p=>[path.relative(root,p),hash(fs.readFileSync(p))]));
const source=fs.readFileSync(path.join(base,'user-supplied-penguin-honk.mp3'));
if(hash(source)!=='91bc684f566e426bd70dfadf4efd98fa008c1163f0b6cba1ec97744e98ba29bb')throw Error('Unexpected source');
const voice=fs.readFileSync(path.join(base,'level-up-penguin.wav')),current=fs.readFileSync(path.join(base,'level-up-penguin-icy.wav')),jingle=fs.readFileSync(path.join(base,'icy-jingle.wav'));
const frames=(voice.length-44)/4,out=new Float64Array(frames*2);
// Preserve both complete calls and their onsets; playback-rate scoops shorten each
// call slightly into its existing quiet tail. No synthetic voice or TTS.
const calls=[{start:0,end:.49,from:3,to:6.2},{start:.64,end:frames/sr,from:3.4,to:6.7}];
for(const call of calls){const start=Math.round(call.start*sr),end=Math.min(frames,Math.round(call.end*sr));let src=start,dst=start;
 while(src<end-1&&dst<frames){const u=(src-start)/(end-start),smooth=u*u*(3-2*u),semi=call.from+(call.to-call.from)*smooth+.9*Math.sin(6*Math.PI*u)*Math.sin(Math.PI*u)+.8*Math.exp(-(((u-.68)/.10)**2)),ratio=2**(semi/12),i=Math.floor(src),f=src-i;
  for(let c=0;c<2;c++)out[dst*2+c]=((1-f)*voice.readInt16LE(44+(i*2+c)*2)+f*voice.readInt16LE(44+((i+1)*2+c)*2))/32768;
  src+=ratio;dst++;
 }
 // 4ms cosine boundary taper, confined to already quiet envelope edges.
 const n=96;for(let k=0;k<n;k++){const g=.5-.5*Math.cos(Math.PI*k/(n-1));for(let c=0;c<2;c++){out[(start+k)*2+c]*=g;out[(dst-1-k)*2+c]*=g;}}
 call.outputEndSeconds=dst/sr;
}
// Integer residual is the exact jingle contribution in the existing combined
// PCM, including its original rounding. Preserve this at unity, sample for sample.
const residual=new Int32Array(frames*2);let maxJingleDifferenceLSB=0;
for(let i=0;i<residual.length;i++){residual[i]=current.readInt16LE(44+i*2)-voice.readInt16LE(44+i*2);const j=i<(jingle.length-44)/2?jingle.readInt16LE(44+i*2):0;maxJingleDifferenceLSB=Math.max(maxJingleDifferenceLSB,Math.abs(j-residual[i]));}
if(maxJingleDifferenceLSB>1)throw Error('Jingle residual verification failed');
function wav(samples){const b=Buffer.alloc(44+samples.length*2);voice.copy(b,0,0,44);b.writeUInt32LE(b.length-8,4);b.writeUInt32LE(samples.length*2,40);for(let i=0;i<samples.length;i++){if(Math.abs(samples[i])>=32767)throw Error('Clipping');b.writeInt16LE(Math.round(samples[i]),44+2*i);}return b;}
const v=Int16Array.from(out,x=>Math.round(x*32768));v[0]=v[1]=v[v.length-1]=v[v.length-2]=0;
const mix=Int16Array.from(v,(x,i)=>{const y=x+residual[i];if(Math.abs(y)>=32767)throw Error("Mixed clipping");return y;});
const outputs={};
function save(name,samples){const b=wav(samples),p=path.join(dir,name+'.wav');fs.writeFileSync(p,b);cp.execFileSync(ff,['-v','error','-y','-i',p,'-c:a','libmp3lame','-b:a','128k',path.join(dir,name+'.mp3')]);let peak=0,sum=0;for(const x of samples){peak=Math.max(peak,Math.abs(x));sum+=x*x;}const decoded=cp.execFileSync(ff,['-v','error','-i',path.join(dir,name+'.mp3'),'-f','s16le','-acodec','pcm_s16le','-'],{maxBuffer:4e6});let dp=0;for(let i=0;i<decoded.length;i+=2)dp=Math.max(dp,Math.abs(decoded.readInt16LE(i)));outputs[name]={durationSeconds:samples.length/2/sr,frames:samples.length/2,bytes:b.length,sha256:hash(b),mp3Sha256:hash(fs.readFileSync(path.join(dir,name+'.mp3'))),peakDbFS:20*Math.log10(peak/32768),rmsDbFS:20*Math.log10(Math.sqrt(sum/samples.length)/32768),endpoints:[...samples.slice(0,2),...samples.slice(-2)],mp3DecodedFrames:decoded.length/4,mp3DecodedPeakDbFS:20*Math.log10(dp/32768)};}
save('penguin-cartoon-v2-voice-audition',v);save('penguin-cartoon-v2-icy-audition',mix);
// A is the exact v1 combined WAV PCM, at original gain.
const runtime=path.join(root,'public/assets/audio/level-up-penguin-icy-v1/level-up-penguin-icy.m4a');
const a=fs.readFileSync(path.join(base,'cartoon-v1/penguin-cartoon-v1-icy-audition.wav')).subarray(44);
const gapFrames=14400,ab=new Int16Array(a.length/2+gapFrames*2+mix.length);for(let i=0;i<a.length/2;i++)ab[i]=a.readInt16LE(i*2);ab.set(mix,a.length/2+gapFrames*2);save('penguin-cartoon-v2-v1-then-v2-ab',ab);
let residualMaxError=0;for(let i=0;i<mix.length;i++)residualMaxError=Math.max(residualMaxError,Math.abs((mix[i]-v[i])-residual[i]));
for(const [p,h]of Object.entries(before))if(hash(fs.readFileSync(path.join(root,p)))!==h)throw Error('Protected file changed: '+p);
const provenance={status:'Proposed audition; no auditory review or user acceptance claimed; not integrated',license:'Production license unverified; user-supplied ElevenLabs penguin derivative',sourceSha256:hash(source),voiceMasterSha256:hash(voice),jingleMasterSha256:hash(jingle),currentCombinedMasterSha256:hash(current),runtimeSha256:hash(fs.readFileSync(runtime)),recipe:{sampleRate:sr,channels:2,method:'Linear-interpolated variable playback-rate pitch scoops with natural associated formant lift on existing approved voice master; no separate timbre filter; no normalization; gain 1',contour:'from+(to-from)*smoothstep(u)+0.9*sin(6*pi*u)*sin(pi*u)+0.8*exp(-((u-0.68)/0.10)^2); u normalized source position',bounceCycles:3,wobbleAmplitudeSemitones:.9,overshootSemitones:.8,overshootCenter:.68,overshootWidth:.10,calls,additionalSemitonesRelativeToMaster:true,masterAlreadyRaisedSemitones:.9998805158254643,boundaryTaperSamples:96,outputFrames:frames,jingle:'Exact current combined-minus-voice integer PCM residual at gain 1; unchanged onset, notes and samples'},verification:{protectedFileHashes:before,allProtectedFilesUnchanged:true,jingleResidualMaxErrorLSB:residualMaxError,isolatedJingleVsResidualMaxDifferenceLSB:maxJingleDifferenceLSB,clipping:false},abTimeline:{v1Start:0,v1End:a.length/4/sr,gapSeconds:gapFrames/sr,v2Start:a.length/4/sr+gapFrames/sr,v2End:ab.length/2/sr},outputs,ffmpegVersion:cp.execFileSync(ff,['-version'],{encoding:'utf8'}).split('\n')[0]};
fs.writeFileSync(path.join(dir,'cartoon-v2-provenance.json'),JSON.stringify(provenance,null,2)+'\n');console.log(JSON.stringify({outputs,abTimeline:provenance.abTimeline,verification:{protectedFiles:protectedFiles.length,residualMaxError,maxJingleDifferenceLSB}},null,2));

