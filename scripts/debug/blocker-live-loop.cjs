/* Actual main-route regression loop. No forced board/state, no auth/header capture.
 * Run: node rowshift/scripts/debug/blocker-live-loop.cjs [red|green]
 * A saved valid-gesture trace makes subsequent runs deterministic and fast.
 */
const fs=require('node:fs'),crypto=require('node:crypto'),zlib=require('node:zlib');
const phase=process.argv[2]||'red',origin='http://127.0.0.1:5173',out='docs/handoffs/assets/2026-11-09-blocker-live-'+phase+'.json',tracePath='rowshift/scripts/debug/blocker-natural-trace.json';
function decode(data){const png=Buffer.from(data,'base64');let w,h,channels;const parts=[];for(let p=8;p<png.length;){const n=png.readUInt32BE(p),type=png.toString('ascii',p+4,p+8),body=png.subarray(p+8,p+8+n);if(type==='IHDR'){w=body.readUInt32BE(0);h=body.readUInt32BE(4);channels=body[9]===6?4:3;if(body[8]!==8||![2,6].includes(body[9]))throw Error('Unsupported screenshot PNG');}if(type==='IDAT')parts.push(body);p+=n+12;}const raw=zlib.inflateSync(Buffer.concat(parts)),stride=w*channels,pixels=Buffer.alloc(h*stride);const paeth=(a,b,c)=>{const p=a+b-c,x=Math.abs(p-a),y=Math.abs(p-b),z=Math.abs(p-c);return x<=y&&x<=z?a:y<=z?b:c;};let p=0;for(let y=0;y<h;y++){const f=raw[p++];for(let x=0;x<stride;x++){const at=y*stride+x,a=x>=channels?pixels[at-channels]:0,b=y?pixels[at-stride]:0,c=y&&x>=channels?pixels[at-stride-channels]:0;pixels[at]=(raw[p++]+(f===0?0:f===1?a:f===2?b:f===3?Math.floor((a+b)/2):paeth(a,b,c)))&255;}}return{w,h,channels,pixels};}
function contrast(a,b,center){let n=0,peak=0;for(let y=Math.max(0,Math.floor(center.y-110));y<Math.min(a.h,center.y+110);y++)for(let x=Math.max(0,Math.floor(center.x-110));x<Math.min(a.w,center.x+110);x++){if((x-center.x)**2+(y-center.y)**2>12100)continue;let d=0;for(let c=0;c<3;c++)d=Math.max(d,Math.abs(a.pixels[(y*a.w+x)*a.channels+c]-b.pixels[(y*b.w+x)*b.channels+c]));if(d>=40)n++;peak=Math.max(peak,d);}return{pixelsDelta40:n,peakDelta:peak};}
async function run(){
 const index=await(await fetch(origin+'/')).text();const entry=Array.from(index.matchAll(/<script[^>]+src=["']([^"']+)/g),m=>m[1]).find(x=>x.includes('/src/main'));
 const tabs=await(await fetch('http://127.0.0.1:9334/json')).json(),ws=new WebSocket(tabs[0].webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);
 let id=0;const pending=new Map(),scripts=new Map();ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){pending.get(m.id)?.(m);pending.delete(m.id);}else if(m.method==='Debugger.scriptParsed'&&m.params.url.startsWith(origin))scripts.set(m.params.url,m.params);};
 const call=(method,params={})=>new Promise(r=>{pending.set(++id,r);ws.send(JSON.stringify({id,method,params}));});
 const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.result?.exceptionDetails)throw Error(r.result.exceptionDetails.exception?.description||r.result.exceptionDetails.text);return r.result?.result.value;};
 await call('Runtime.enable');await call('Debugger.enable');await call('Page.enable');await call('Emulation.setDeviceMetricsOverride',{width:390,height:680,deviceScaleFactor:1,mobile:false});await call('Page.navigate',{url:origin+'/'});
 let boardModule;for(let i=0;i<40;i++){boardModule=[...scripts.keys()].find(x=>x.includes('/src/presentation/PixiBoard.ts'));if(boardModule)break;await new Promise(r=>setTimeout(r,100));}
 if(!boardModule)throw Error('Main route did not load PixiBoard source');
 await evaluate(`(async()=>{const {PixiBoard}=await import(${JSON.stringify(boardModule)});const draw=PixiBoard.prototype.draw;PixiBoard.prototype.draw=function(...args){window.__liveBoard=this;return draw.apply(this,args);};for(let i=0;i<40&&!window.__liveBoard;i++)await new Promise(r=>setTimeout(r,50));PixiBoard.prototype.draw=draw;if(!window.__liveBoard)throw Error('No actual main-route board captured');window.__liveBoard.app.ticker.stop();window.__liveBoard.app.ticker.autoStart=false;return true;})()`);
 const identity=await evaluate(`({url:location.href,skin:window.__liveBoard.art?.skin,reduced:matchMedia('(prefers-reduced-motion: reduce)').matches,boardOrigin:{x:window.__liveBoard.root.x,y:window.__liveBoard.root.y}})`);
 identity.entry=entry;identity.htmlSha256=crypto.createHash('sha256').update(index).digest('hex');identity.modules={};
 for(const name of ['main','PlaySession','PixiBoard','BlockerBreakFx']){const script=[...scripts.values()].find(s=>new URL(s.url).pathname.endsWith('/'+name+'.ts'));if(script){const r=await call('Debugger.getScriptSource',{scriptId:script.scriptId});identity.modules[name]={url:script.url,sha256:crypto.createHash('sha256').update(r.result.scriptSource).digest('hex')};}}
 console.log(JSON.stringify({servedIdentity:identity}));
 if(identity.skin!=='soft-penguins')throw Error('Default main route did not select Soft Penguins');
 const domainURL=[...scripts.keys()].find(x=>new URL(x).pathname==='/src/domain/index.ts');
 const saved=fs.existsSync(tracePath)?JSON.parse(fs.readFileSync(tracePath,'utf8')):null;
 const path=await evaluate(`(async()=>{const D=await import(${JSON.stringify(domainURL)}),b=window.__liveBoard,s=b.session;window.__liveDomain=D;const commands=[];let acquired=false;
 const drive=move=>{const x=move.axis==='column'?move.index+.5:.5,y=move.axis==='row'?move.index+.5:.5;if(!s.begin(91,x,y))throw Error('Actual input blocked');s.move(91,x+(move.axis==='row'?move.offset:0),y+(move.axis==='column'?move.offset:0));s.end(91);};window.__liveDrive=drive;
 const cached=${JSON.stringify(saved)};
 if(cached){for(const move of cached.commands){const result=D.attemptShift(s.state,move);if(!result.accepted)throw Error('Saved trace rejected');drive(move);b.tick({deltaMS:10000});commands.push(move);}window.__liveTarget=cached.target;return {commands,target:cached.target,acquired:s.state.board.cells.filter(id=>id&&s.state.board.pieces[id].locked).length,level:s.state.director.level,score:s.state.score};}
 for(let turn=0;turn<160;turn++){
  const locks=s.state.board.cells.filter(id=>id&&s.state.board.pieces[id].locked);acquired=acquired||locks.length>0;
  const options=D.legalMoves(s.state.board).map(move=>({move,result:D.attemptShift(s.state,move)})).filter(item=>item.result.accepted);
  const target=options.find(item=>item.result.events.some(event=>event.type==='clear'&&event.removed.some(piece=>piece.locked)));
  if(acquired&&target){window.__liveTarget=target.move;return {commands,target:target.move,acquired:locks.length,level:s.state.director.level,score:s.state.score};}
  const viable=options.filter(item=>!item.result.state.gameOver);if(!viable.length)throw Error('Natural path terminated before blocker clear at turn'+turn);
  let best,bestScore=-Infinity;
  for(const item of viable){const result=item.result,stars=result.events.reduce((sum,e)=>sum+(e.type==='clear'?(e.starsCollected||0):0),0),placed=result.events.filter(e=>e.type==='lock').length;
    let score=placed*1e8+stars*1e6+(result.lockEligible?10000:0)-result.cascades*100;
    if(locks.length&&D.legalMoves(result.state.board).some(move=>D.attemptShift(result.state,move).events.some(e=>e.type==='clear'&&e.removed.some(p=>p.locked))))score+=1e7;
    if(score>bestScore){best=item;bestScore=score;}
  }
  drive(best.move);b.tick({deltaMS:10000});commands.push(best.move);
 }
 throw Error('No natural blocker clear within160 valid moves');})()`);
 fs.writeFileSync(tracePath,JSON.stringify({commands:path.commands,target:path.target},null,2));
 const target=await evaluate(`(()=>{const b=window.__liveBoard,s=b.session,D=window.__liveDomain,result=D.attemptShift(s.state,window.__liveTarget);let lead=130,target;for(const event of result.events.slice(1)){if(event.type==='clear'&&event.removed.some(p=>p.locked)){target=event;break;}lead+=(event.type==='lock'?400:event.type==='director'||event.type==='game-over'?0:event.type==='clear'?190:230);}if(!target)throw Error('Natural target lacks locked metadata');const ids=target.removed.filter(p=>p.locked).map(p=>p.id);window.__liveIds=ids;window.__liveDrive(window.__liveTarget);b.tick({deltaMS:lead});window.__liveAge=0;const burst=s.blockerBreaks?.forId(ids[0]);if(!burst)throw Error('No burst descriptor at natural locked clear');const center=b.root.toGlobal({x:burst.x,y:burst.y});return {lead,ids,center:{x:center.x,y:center.y},scoreBefore:s.scoreDisplay.displayed,lockedMetadata:ids.length};})()`);
 if(phase==='native'){
  const cadence=await evaluate(`(async()=>{const b=window.__liveBoard,draw=b.draw,frames=[];b.draw=function(...args){const result=draw.apply(this,args),burst=this.session.blockerBreaks.forId(window.__liveIds[0]);if(burst)frames.push({wall:performance.now(),age:burst.age,visible:this.breakFx.front.visible});return result;};b.app.ticker.start();await new Promise(r=>setTimeout(r,850));b.app.ticker.stop();b.draw=draw;return frames;})()`);
  const report={identity,natural:path,frames:cadence.length,ruptureFrames:cadence.filter(f=>f.visible).length,maxFrameGap:Math.max(...cadence.slice(1).map((f,i)=>f.wall-cadence[i].wall))};fs.writeFileSync(out,JSON.stringify(report,null,2));console.log(JSON.stringify(report));ws.close();return;
 }
 const samples=[],proof=[];
 for(const age of [230,280,440,620,900]){
  const pipeline=await evaluate(`(()=>{const b=window.__liveBoard;b.tick({deltaMS:${age}-window.__liveAge});window.__liveAge=${age};b.app.render();const fx=b.breakFx,d=b.session.blockerBreaks.forId(window.__liveIds[0]);return {age:${age},descriptorAge:d?.age,anticipation:!!b.session.frame.transition?.anticipation,score:b.session.scoreDisplay.displayed,attached:fx.front.parent===b.root,frontVisible:fx.front.visible,maskMatches:fx.front.mask===b.mask,z:fx.front.zIndex,shardsVisible:fx.front.children.filter(v=>v.visible).reduce((n,v)=>n+v.children.filter(c=>c.visible&&(c.label==='ice-hero'||c.label==='padlock-fragment'||c.label==='padlock-shackle')).length,0)};})()`);
  const actual=await call('Page.captureScreenshot');proof.push({age,data:actual.result.data});
  if(age>=280){await evaluate(`(()=>{const b=window.__liveBoard;window.__fxVisibility=[b.breakFx.front.visible,b.breakFx.back.visible];b.breakFx.front.visible=b.breakFx.back.visible=false;b.app.render();})()`);const baseline=await call('Page.captureScreenshot');await evaluate(`(()=>{const b=window.__liveBoard;[b.breakFx.front.visible,b.breakFx.back.visible]=window.__fxVisibility;b.app.render();})()`);Object.assign(pipeline,contrast(decode(actual.result.data),decode(baseline.result.data),target.center));}
  samples.push(pipeline);
 }
 const visible=samples.every(s=>s.attached)&&(samples[0].anticipation===true)&&samples.slice(1).every(s=>s.frontVisible&&s.shardsVisible===6); 
 const report={verdict:visible?'GREEN':'RED',criterion:'Natural locked clear: anchored stress at230ms, six source-mapped fitted plates attached through rupture/release/gravity; visual review still required, pixel area is diagnostic only.',identity,natural:{acceptedMoves:path.commands.length,locks:path.acquired,level:path.level,target:path.target,lockedMetadata:target.lockedMetadata,center:target.center},samples};
 fs.writeFileSync(out,JSON.stringify(report,null,2));console.log(JSON.stringify(report));
 if(phase==='green'){
  const sheet=await evaluate(`(async()=>{const frames=${JSON.stringify(proof)},canvas=document.createElement('canvas');canvas.width=1950;canvas.height=716;const c=canvas.getContext('2d');c.fillStyle='#203b49';c.fillRect(0,0,1950,716);for(let i=0;i<frames.length;i++){const img=new Image();img.src='data:image/png;base64,'+frames[i].data;await img.decode();c.drawImage(img,i*390,36);c.fillStyle='#fff9e8';c.font='16px sans-serif';c.fillText('Natural MAIN route: '+frames[i].age+'ms / rupture '+(frames[i].age-260)+'ms',i*390+10,24);}return canvas.toDataURL('image/png').split(',')[1];})()`);
  fs.writeFileSync('docs/handoffs/assets/2026-11-09-blocker-live-phases.png',Buffer.from(sheet,'base64'));
 }
 await evaluate(`(()=>{delete window.__fxVisibility;delete window.__liveDomain;delete window.__liveDrive;delete window.__liveTarget;delete window.__liveIds;delete window.__liveAge;delete window.__liveBoard;})()`);
 ws.close();process.exitCode=visible?0:1;
}
module.exports={decode,contrast};
if(require.main===module)run().catch(error=>{console.error(JSON.stringify({verdict:'BLOCKED',error:error.message}));process.exitCode=2;});
