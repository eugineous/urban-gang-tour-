'use client';
import {useState} from 'react';
import s from './Programmes.module.css';

export function SchoolActions(){
  const [manual,setManual]=useState('');
  const [status,setStatus]=useState('');
  async function share(){
    const url=location.origin+'/experiences/schools';
    setManual('');
    setStatus('');
    try{
      if(navigator.share){
        await navigator.share({title:'Urban Gang Tour | 2027 school programme',url});
        return;
      }
      await navigator.clipboard.writeText(url);
      setStatus('School brief link copied.');
    }catch(error){
      if(error instanceof Error&&error.name==='AbortError')return;
      setManual(url);
    }
  }
  return <div className={s.share}>
    <button type="button" onClick={share}>Share school brief ↗</button>
    <button type="button" onClick={()=>window.print()}>Print or save PDF</button>
    <span role="status">{status}</span>
    {manual&&<label>Copy this link<input readOnly value={manual} onFocus={e=>e.currentTarget.select()}/></label>}
  </div>;
}
