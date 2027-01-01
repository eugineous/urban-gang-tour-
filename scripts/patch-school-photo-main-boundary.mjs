import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const hash=code=>createHash('sha256').update(code).digest('hex');
export function patchSchoolPhotoBoundary(before,expected){
 assert.equal(hash(before),expected,'Re-audit exact retained/source wrapper before integration');
 const anchor='  const sessionsResult=ownerSessionManagement(req,current,owner);if(sessionsResult)return sessionsResult;';
 const addition='  const schoolPhotoResult=await schoolPhotoMainBoundary(req,current,owner,live,env,ctx);if(schoolPhotoResult)return schoolPhotoResult;\n';
 const imports="import {schoolPhotoMainBoundary} from './school-photos/main-boundary.mjs';\n";
 assert.equal(before.split(anchor).length,2);assert(!before.includes(imports)&&!before.includes(addition));
 const out=imports+before.replace(anchor,addition+anchor);
 assert.equal(out.replace(imports,'').replace(addition,''),before);return out;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [file,out,expected]=process.argv.slice(2);
 if(!file||!out||file===out||!expected)throw Error('Supply exact wrapper input and independent SHA; output is separate');
 const before=await readFile(file,'utf8'),after=patchSchoolPhotoBoundary(before,expected);await writeFile(out,after,{flag:'wx'});
 console.log(JSON.stringify({before:hash(before),after:hash(after),reverseExact:true}));
}
