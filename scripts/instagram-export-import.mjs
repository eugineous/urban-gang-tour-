// Imports the owner's Instagram data export (owner decision, 3 Dec 2026: no
// Instagram API). The owner downloads "Your information" from the Instagram
// app in JSON format and uploads the ZIP to the GitHub release
// `instagram-export`. The scheduled Instagram job then unpacks it and adds
// every post's photographs and videos to the same `instagram-media` archive
// the gallery reads, skipping posts already archived (same id, or a post
// published within three minutes of it by the Apify import). It is resumable:
// each run imports up to MAX_POSTS new posts and the next run continues.
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createHash} from 'node:crypto';
import {mkdtemp,readFile,readdir,stat,rm,writeFile,copyFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {INSTAGRAM_ACCOUNT,INSTAGRAM_REPOSITORY,instagramPermalink,validateInstagramArchive} from '../lib/instagram-public.mjs';
import {TAG,gh,releaseInfo,archiveIndex,publishIndex} from './instagram-github-store.mjs';

const exec=promisify(execFile);
export const EXPORT_TAG='instagram-export';
const MAX_POSTS=40,MAX_FILE=250*1024*1024,NEAR_SECONDS=180;

/** Instagram's export writes UTF-8 bytes as \u00XX escapes; this restores the real text. */
export function fixExportText(value){
 if(typeof value!=='string')return '';
 try{const fixed=Buffer.from(value,'latin1').toString('utf8');return fixed.includes('\uFFFD')?value:fixed}catch{return value}
}
const kindOf=uri=>/\.(mp4|mov|m4v)$/i.test(uri)?'video':/\.(jpe?g|png|webp|heic)$/i.test(uri)?'photograph':null;

/**
 * Posts and reels from the export's JSON (both old `content/` and new
 * `your_instagram_activity/content/` layouts). Each: {id, timestamp, caption, media:[{uri,kind}]}.
 * The id is the post's Unix time plus its position, so a re-run maps the same post to the same id.
 */
export function exportPosts(files){
 const posts=[];
 for(const [name,value] of files){
  const rows=Array.isArray(value)?value:Array.isArray(value?.ig_reels_media)?value.ig_reels_media:/reels/.test(name)&&Array.isArray(value?.reels)?value.reels:[];
  rows.forEach((row,index)=>{
   const media=(Array.isArray(row?.media)?row.media:[]).filter(item=>typeof item?.uri==='string'&&kindOf(item.uri)&&!item.uri.includes('..'));
   if(!media.length)return;
   const timestamp=Number(row.creation_timestamp??media[0].creation_timestamp);
   if(!Number.isSafeInteger(timestamp)||timestamp<1262304000)return;
   const caption=fixExportText(row.title||media[0].title||'');
   posts.push({id:String(timestamp)+String(index%1000).padStart(3,'0'),timestamp,caption,media:media.slice(0,100).map(item=>({uri:item.uri,kind:kindOf(item.uri)}))});
  });
 }
 const seen=new Set();
 return posts.filter(post=>seen.has(post.id)?false:(seen.add(post.id),true)).sort((a,b)=>b.timestamp-a.timestamp);
}

/** True when the archive already holds this post: same id, or a post within three minutes of it. */
export function alreadyArchived(post,archived){
 return archived.some(item=>item.id===post.id||Math.abs(Date.parse(item.timestamp)/1000-post.timestamp)<=NEAR_SECONDS);
}

async function walk(dir,out=[]){for(const entry of await readdir(dir,{withFileTypes:true})){const path=join(dir,entry.name);if(entry.isDirectory())await walk(path,out);else out.push(path)}return out}
function signature(bytes,kind){
 if(kind==='video')return bytes.length>=12&&bytes.subarray(4,8).toString('ascii')==='ftyp'?'mp4':null;
 if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return'jpg';
 if(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return'png';
 if(bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP')return'webp';return null;
}
async function probe(path){
 const data=JSON.parse((await exec(process.env.FFPROBE_BIN||'ffprobe',['-v','error','-show_streams','-show_format','-of','json',path],{timeout:30000,maxBuffer:256*1024})).stdout);
 const visual=data.streams?.find(stream=>stream.codec_type==='video');
 if(!visual?.width||!visual?.height||visual.width>16000||visual.height>16000)throw Error('invalid_media_dimensions');
 return {width:visual.width,height:visual.height,duration:Number(data.format?.duration)};
}
async function archiveFile(path,kind,sourceId,dir){
 const info=await stat(path);if(!info.size||info.size>MAX_FILE)throw Error('media_size_out_of_range');
 const bytes=await readFile(path);const extension=signature(bytes,kind);if(!extension)throw Error('unexpected_media_bytes');
 const sha256=createHash('sha256').update(bytes).digest('hex'),id='ig-'+sourceId+'-'+sha256.slice(0,16),file=id+'.'+extension,localPath=join(dir,file);
 await copyFile(path,localPath);
 const size=await probe(localPath);
 if(kind==='video'&&(!Number.isFinite(size.duration)||size.duration<=0))throw Error('incomplete_video_or_audio');
 return {localPath,asset:{id,kind,width:size.width,height:size.height,bytes:info.size,sha256,file,release:TAG,...(kind==='video'?{duration:size.duration}:{})}};
}
async function posterFor(video,sourceId,dir){
 const frame=join(dir,'poster-'+sourceId+'.jpg');
 await exec(process.env.FFMPEG_BIN||'ffmpeg',['-y','-loglevel','error','-ss','1','-i',video.localPath,'-frames:v','1','-q:v','3',frame],{timeout:60000});
 return archiveFile(frame,'photograph',sourceId+'_0',dir);
}

export async function runInstagramExportImport({publish=true}={}){
 let exportRelease;
 try{exportRelease=JSON.parse(await gh(['api','repos/'+INSTAGRAM_REPOSITORY+'/releases/tags/'+EXPORT_TAG]))}catch{return{state:'no_export',imported:0}}
 const zips=(exportRelease.assets||[]).filter(asset=>/\.zip$/i.test(asset.name));
 if(!zips.length)return{state:'no_export',imported:0};
 const release=await releaseInfo();if(!release)throw Error('instagram_media_release_missing');
 const stored=await archiveIndex(release);if(!stored)throw Error('archive_index_missing');
 const work=await mkdtemp(join(tmpdir(),'ugt-instagram-export-'));
 try{
  const unpacked=join(work,'export');
  for(const zip of zips){
   await gh(['release','download',EXPORT_TAG,'--repo',INSTAGRAM_REPOSITORY,'--pattern',zip.name,'--dir',work,'--clobber']);
   await exec('unzip',['-o','-q',join(work,zip.name),'-d',unpacked],{timeout:600000,maxBuffer:1024*1024});
  }
  const all=await walk(unpacked);
  const jsonFiles=all.filter(path=>/[\\/]content[\\/](posts_\d+|reels)\.json$/.test(path));
  if(!jsonFiles.length)return{state:'not_json_export',imported:0};
  const files=await Promise.all(jsonFiles.map(async path=>[path,JSON.parse(await readFile(path,'utf8'))]));
  const root=dirname(dirname(jsonFiles[0])).replace(/[\\/]your_instagram_activity$/,'');
  const posts=exportPosts(files).filter(post=>!alreadyArchived(post,stored.posts));
  const value={...stored,posts:[...stored.posts]};let imported=0;const failures=[];
  for(const post of posts.slice(0,MAX_POSTS)){
   try{
    const entries=[];
    for(const [index,item] of post.media.entries()){
     const path=resolve(root,item.uri);
     if(!path.startsWith(resolve(root)+sep))throw Error('unsafe_export_path');
     const entry=await archiveFile(path,item.kind,post.id+(post.media.length>1?'_'+index:''),work);
     if(item.kind==='video'){const poster=await posterFor(entry,post.id+'_'+index,work);entry.asset.poster=poster.asset;entries.push(poster)}
     entries.push(entry);
    }
    for(const entry of entries){
     const exists=(release.assets||[]).find(asset=>asset.name===entry.asset.file);
     if(!exists)await gh(['release','upload',TAG,entry.localPath,'--repo',INSTAGRAM_REPOSITORY]);
    }
    const code='export_'+post.id;
    value.posts.push({id:post.id,code,caption:post.caption.slice(0,20000),permalink:instagramPermalink(code),timestamp:new Date(post.timestamp*1000).toISOString(),
     assets:entries.filter(entry=>!entries.some(other=>other.asset.poster?.id===entry.asset.id)).map(entry=>entry.asset),published:publish,audience:publish?'general':'review'});
    imported++;
   }catch(error){failures.push({id:post.id,error:String(error.message||'import_failed').slice(0,150)})}
  }
  const next={...value,account:INSTAGRAM_ACCOUNT,lastChecked:new Date().toISOString(),summary:{archived:value.posts.length,failed:failures.length}};
  if(!validateInstagramArchive(next))throw Error('generated_archive_manifest_invalid');
  if(imported){
   const checkpoint=join(work,'archive-index-'+Date.now()+'.json');await writeFile(checkpoint,JSON.stringify(next));
   await gh(['release','upload',TAG,checkpoint,'--repo',INSTAGRAM_REPOSITORY]);
   await publishIndex(next,work,next.summary);
  }
  return{state:'imported',imported,remaining:Math.max(0,posts.length-MAX_POSTS),failed:failures.length,failures};
 }finally{await rm(work,{recursive:true,force:true})}
}

if(process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1])){
 runInstagramExportImport().then(result=>{console.log(JSON.stringify(result));if(process.env.GITHUB_STEP_SUMMARY)return writeFile(process.env.GITHUB_STEP_SUMMARY,'## Instagram export\n\n'+JSON.stringify(result)+'\n',{flag:'a'})}).catch(error=>{console.error(String(error.message||error));process.exit(1)});
}
