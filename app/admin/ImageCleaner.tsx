"use client";
import {useEffect,useRef,useState} from 'react';
import {archive,batchLimit,cleanImage,outputLimit} from './image-cleaner';
import styles from './ImageCleaner.module.css';

type Result={original:string;detail:string;download?:{name:string;blob:Blob;url:string;preview:string}};
export default function ImageCleaner(){
  const [rows,setRows]=useState<Result[]>([]);
  const [error,setError]=useState('');
  const [total,setTotal]=useState(0);
  const [busy,setBusy]=useState(false);
  const [zip,setZip]=useState('');
  const [packing,setPacking]=useState(false);
  const urls=useRef<string[]>([]);
  const run=useRef(0);
  const input=useRef<HTMLInputElement>(null);
  function release(){
    run.current++;
    urls.current.splice(0).forEach(url=>URL.revokeObjectURL(url));
  }
  useEffect(()=>release,[]);
  function clear(){
    release();setRows([]);setError('');setZip('');setTotal(0);setBusy(false);setPacking(false);
  }
  function link(blob:Blob){
    const url=URL.createObjectURL(blob);
    urls.current.push(url);
    return url;
  }
  const ready=rows.flatMap(row=>row.download?[row.download]:[]);
  async function start(files:File[]){
    if(!files.length||busy||packing)return;
    if(files.length>batchLimit){setError('Select up to 50 images at a time.');return}
    clear();
    const id=run.current;
    setTotal(files.length);setBusy(true);
    let size=0;
    for(const [index,file] of files.entries()){
      const original=file.name;
      try{
        const {preview,blob,tags,width,height,ext}=await cleanImage(file);
        if(run.current!==id)return;
        if(size+blob.size>outputLimit)throw new Error('Batch exceeds 120 MB of output. Try a smaller batch.');
        size+=blob.size;
        const name='photo-'+String(index+1).padStart(2,'0')+'.'+ext;
        const download={preview,name,blob,url:link(blob)};
        const detail=width+' × '+height+' · '+(tags.length?'Removed '+tags.join(', '):'No common tags found');
        setRows(old=>[...old,{original,detail,download}]);
      }catch(e){
        if(run.current!==id)return;
        const detail=e instanceof Error && e.constructor===Error?e.message:'Could not read this image.';
        setRows(old=>[...old,{original,detail}]);
      }
    }
    setBusy(false);
  }
  async function pack(){
    const id=run.current;
    setPacking(true);setError('');
    try{
      const blob=await archive(ready);
      if(id===run.current)setZip(link(blob));
    }catch{
      if(id===run.current)setError('ZIP unavailable. Download individual photos below.');
    }finally{if(id===run.current)setPacking(false)}
  }
  return <div className={styles.cleaner}>
    <p>Choose JPEG, PNG or WebP photos. Files stay on this device. Originals are unchanged.</p>
    <small>Copies are re-encoded and may lose quality, credits and provenance. This checks common metadata only. It cannot guarantee removal of invisible watermarks or AI labels.</small>
    <input ref={input} type="file" multiple hidden accept="image/jpeg,image/png,image/webp"
      onChange={e=>{const files=Array.from(e.target.files??[]);e.target.value='';void start(files)}}/>
    <div className={styles.drop} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();void start(Array.from(e.dataTransfer.files))}}>
      <button type="button" className="cr-primary" disabled={busy||packing} onClick={()=>input.current?.click()}>{rows.length?'Replace batch':'Choose photos'}</button>
      <small>Or drop up to 50 here · 20 MB and 16 MP each · 120 MB total output</small>
    </div>
    {total>0&&<>
      <div className={styles.bar}>
        <span role="status">{busy?rows.length+' of '+total+' checked':ready.length+' ready · '+(rows.length-ready.length)+' skipped'}</span>
        {!busy&&ready.length>0&&(zip?<a className="cr-primary" download="clean-photos.zip" href={zip}>Download ZIP</a>:
          <button type="button" disabled={packing} className="cr-primary" onClick={pack}>{packing?'Preparing…':'Prepare ZIP'}</button>)}
        <button type="button" onClick={clear}>{busy||packing?'Cancel and clear':'Clear'}</button>
      </div>
      {busy&&<progress aria-label="Images checked" max={total} value={rows.length}/>}
    </>}
    {error&&<p role="alert">{error}</p>}
    {rows.length>0&&<ol>{rows.map(({original,detail,download},i)=><li key={i}>
      {download&&<img src={download.preview} alt="" width="48" height="48" loading="lazy"/>}
      <div><strong>{original}</strong><small>{detail}</small></div>
      {download?<a href={download.url} download={download.name} aria-label={'Download '+original}>Download</a>:<span>Skipped</span>}
    </li>)}</ol>}
  </div>
}
