import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { resolve, relative, dirname } from 'node:path';

const root=resolve(import.meta.dirname,'..'), bridge=resolve(process.argv[2]??resolve(root,'../playbridge'));
const output=resolve(root,'vendor/playbridge');mkdirSync(output,{recursive:true});
const git=(...args)=>execFileSync('git',['-c',`safe.directory=${bridge.replaceAll('\\','/')}`,...args],{cwd:bridge,encoding:'utf8'});
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const baseline=git('rev-parse','HEAD').trim();
let patch=git('diff','--no-ext-diff','--binary','HEAD','--','packages/core','packages/crazygames');
for(const name of git('ls-files','--others','--exclude-standard','--','packages/core','packages/crazygames').trim().split('\n').filter(Boolean)){
 const lines=readFileSync(resolve(bridge,name),'utf8').replaceAll('\r\n','\n').replace(/\n$/,'').split('\n');
 patch+=`diff --git a/${name} b/${name}\nnew file mode 100644\n--- /dev/null\n+++ b/${name}\n@@ -0,0 +1,${lines.length} @@\n${lines.map(line=>'+'+line).join('\n')}\n`;
}
writeFileSync(resolve(output,'source.patch'),patch);
const sourceFiles=[];
for(const name of ['core','crazygames']){
 const folder=resolve(bridge,'packages',name);
 const walk=dir=>{for(const entry of readdirSync(dir,{withFileTypes:true})){const path=resolve(dir,entry.name);if(entry.isDirectory())walk(path);else sourceFiles.push({path:relative(bridge,path).replaceAll('\\','/'),sha256:hash(readFileSync(path))});}};
 walk(resolve(folder,'src'));sourceFiles.push({path:`packages/${name}/package.json`,sha256:hash(readFileSync(resolve(folder,'package.json')))});
 // npm pack's content, ownership and timestamp normalization make these archives repeatable.
 const npm=process.env.npm_execpath??resolve(dirname(process.execPath),'node_modules/npm/bin/npm-cli.js');
 execFileSync(process.execPath,[npm,'pack',folder,'--pack-destination',output,'--cache',resolve(root,'scratch/cg-sdk-44b006c/npm-cache'),'--silent'],{cwd:root,stdio:'inherit'});
}
const packages=['playbridge-core-0.1.0.tgz','playbridge-crazygames-0.1.0.tgz'].map(name=>({path:`vendor/playbridge/${name}`,sha256:hash(readFileSync(resolve(output,name)))}));
writeFileSync(resolve(output,'pin.json'),JSON.stringify({repository:'https://github.com/mcorcosa/playbridge',baseline,patchSha256:hash(Buffer.from(patch)),packages,sourceFiles:sourceFiles.sort((a,b)=>a.path.localeCompare(b.path))},null,2)+'\n');
console.log(JSON.stringify({baseline,packages}));
