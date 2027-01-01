"use client";

import {useCallback,useEffect,useRef,useState} from 'react';
import {opsGet,opsPost,type OpsEvent} from './ui';
import {computeBudget,type BudgetData} from '@/lib/ops/budget-calc';

type Section='payouts'|'expenses';
type Phase='loading'|'ready'|'failed';
type Match=(detail:any)=>boolean;
type Pending={match:Match|null;onVerified:()=>void};
type ExpenseLock={id:number;operationId:string;digest:string};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const hex=/^[0-9a-f]{64}$/;
const validExpenseLock=(x:any):x is ExpenseLock=>sameId(x?.id,x?.id)&&typeof x.operationId==='string'&&uuid.test(x.operationId)&&typeof x.digest==='string'&&hex.test(x.digest);
export async function expenseDraftDigest(d:any){
 const bytes=new TextEncoder().encode(JSON.stringify(['ugt-expense-record-v1',d.operationId,d.eventId,d.label,d.category,d.amount,d.spentOn,d.note,d.evidenceType,d.evidenceReference]));
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
}
const positiveId=(x:any)=>((typeof x==='number'||typeof x==='string'&&/^\d+$/.test(x))&&Number.isSafeInteger(Number(x))&&Number(x)>0);
export const validAmount=(x:any)=>((typeof x==='number'||typeof x==='string'&&/^\d+(\.\d+)?$/.test(x))&&Number.isFinite(Number(x))&&Number(x)>=0&&Number(x)<=Number.MAX_SAFE_INTEGER);
const successful=(r:any)=>r?.status===200&&r.data?.ok===true&&!r.data.error;
export const sameId=(a:any,b:any)=>positiveId(a)&&positiveId(b)&&Number(a)===Number(b);
const text=(x:any)=>typeof x==='string';
export function verifiedBudget(detail:any){
 if(detail?.access?.budgets!==true)return null;
 const b=detail?.latestBudget?.data;
 const finiteOrTbd=(x:any)=>x===null||validAmount(x);
 if(!b||!finiteOrTbd(b.soundCost)||!finiteOrTbd(b.stageCost)||!Array.isArray(b.lines)||
 !b.lines.every((row:any)=>row&&text(row.label)&&finiteOrTbd(row.amount))||!validAmount(b.crewCount)||!validAmount(b.crewRate))return null;
 try{return computeBudget(b as BudgetData)}catch{return null}
}
function validList(rows:any):rows is OpsEvent[]{
 return Array.isArray(rows)&&rows.every(r=>r&&positiveId(r.id)&&text(r.name)&&r.name.trim().length>0)&&new Set(rows.map(r=>Number(r.id))).size===rows.length;
}
function validDetail(d:any,id:number,section:Section){
 const rows=d?.[section];
 if(!sameId(d?.event?.id,id)||d?.access?.[section]!==true||!Array.isArray(rows))return false;
 return rows.every(r=>r&&positiveId(r.id)&&sameId(r.event_id,id)&&validAmount(r.amount)&&
   (section==='payouts'?text(r.person)&&typeof r.paid==='boolean':text(r.label)&&text(r.category)))&&
   new Set(rows.map(r=>Number(r.id))).size===rows.length&&rows.reduce((sum,r)=>sum+Number(r.amount),0)<=Number.MAX_SAFE_INTEGER;
}

// Dedicated to these two ledgers. No request writes/retries on mount. An
// uncertain acknowledgment locks the selected event until readback confirms
// the exact change, or an operator explicitly reviews the retrieved ledger.
export function useVerifiedEventFinance(section:Section){
 const [events,setEvents]=useState<OpsEvent[]>([]),[eventsPhase,setEventsPhase]=useState<Phase>('loading');
 const [eventId,setEventId]=useState<number|null>(null),[detail,setDetail]=useState<any>(null),[detailPhase,setDetailPhase]=useState<Phase>('loading');
 const [busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false),[warning,setWarning]=useState('');
 const lockKey='ugt:event-finance:pending:'+section;
 const [expenseOperation,setExpenseOperation]=useState<ExpenseLock|null>(null),expenseRef=useRef<ExpenseLock|null>(null);
 const storeLock=(id:number|null,expense?:ExpenseLock)=>{try{if(id===null)sessionStorage.removeItem(lockKey);else sessionStorage.setItem(lockKey,expense?JSON.stringify(expense):String(id));return true;}catch{return false;}};
 const clearLock=()=>{storeLock(null);expenseRef.current=null;setExpenseOperation(null);};
 const mounted=useRef(true),eventRef=useRef<number|null>(null),current=useRef<any>(null),flight=useRef(false),seq=useRef(0),listSeq=useRef(0),pending=useRef<Pending|null>(null);
 const reloadEvents=useCallback(async()=>{
  if(flight.current)return;
  const token=++listSeq.current;setEventsPhase('loading');setEvents([]);
  const r=await opsGet('events');
  if(!mounted.current||token!==listSeq.current)return;
  if(successful(r)&&validList(r.data.rows)){setEvents(r.data.rows);setEventsPhase('ready')}
  else{setEventsPhase('failed');current.current=null;setDetail(null);setDetailPhase('failed')}
 },[]);
 const read=useCallback(async(id:number)=>{
  const token=++seq.current;current.current=null;setDetail(null);setDetailPhase('loading');
  const r=await opsGet('event',{id});
  if(!mounted.current||token!==seq.current||eventRef.current!==id)return false;
  if(!successful(r)||!validDetail(r.data,id,section)){setDetailPhase('failed');return false}
  current.current=r.data;setDetail(r.data);setDetailPhase('ready');
  const p=pending.current;
  if(p?.match?.(r.data)){pending.current=null;clearLock();setUncertain(false);p.onVerified()}
  return true;
 },[section]);
 useEffect(()=>{
  mounted.current=true;
  let saved:any=null;try{saved=sessionStorage.getItem(lockKey)}catch{}
  let savedExpense:any=null;if(section==='expenses'&&typeof saved==='string')try{savedExpense=JSON.parse(saved)}catch{}
  if(positiveId(saved)||validExpenseLock(savedExpense)){
   if(validExpenseLock(savedExpense)){expenseRef.current=savedExpense;setExpenseOperation(savedExpense);}
   const id=validExpenseLock(savedExpense)?Number(savedExpense.id):Number(saved);eventRef.current=id;setEventId(id);setWarning('');
   pending.current={match:null,onVerified:()=>{}};setUncertain(true);
   void read(id);
  }
  void reloadEvents();
  return()=>{mounted.current=false;seq.current++;listSeq.current++};
 },[read,reloadEvents]);
 const load=useCallback(async(id:number|null)=>{
  if(flight.current||pending.current)return;
  eventRef.current=id;setEventId(id);setWarning('');current.current=null;setDetail(null);setDetailPhase('loading');
  if(id!==null)await read(id);else seq.current++;
 },[read]);
 const retry=useCallback(async()=>{if(!flight.current&&eventRef.current!==null)await read(eventRef.current)},[read]);
 const resolve=useCallback(()=>{
  if(!pending.current||!current.current||flight.current||expenseRef.current)return;
  if(!confirm('Review the recorded ledger before continuing. The previous request may have succeeded. Confirm that you have checked it; do not submit a duplicate.'))return;
  pending.current=null;clearLock();setUncertain(false);
 },[]);
 const mutate=useCallback(async(kind:string,payload:any,ack:(data:any,id:number,before:any)=>Match|null,onVerified=()=>{},precondition?:Match,expenseDigest?:string)=>{
  const id=eventRef.current;
  const expense=section==='expenses'&&kind==='expense.save';
  const existingExpense=expenseRef.current;
  const replay=expense&&!!pending.current&&existingExpense!==null&&existingExpense.operationId===payload.operationId&&existingExpense.digest===expenseDigest;
  if(id===null||!current.current||flight.current||pending.current&&!replay||!validDetail(current.current,id,section))return;
  if(expense){if(!sameId(payload.eventId,id)){setWarning('Selected event changed before submission. No request sent.');return;}const lock={id,operationId:payload.operationId,digest:expenseDigest};if(!validExpenseLock(lock)||!storeLock(id,lock)){setWarning('Cannot safely persist the expense operation. No request sent.');return;}expenseRef.current=lock;setExpenseOperation(lock);}
  let before=current.current;flight.current=true;setBusy(true);setWarning('');current.current=null;setDetailPhase('loading');
  try{
   if(precondition){
    const fresh=await opsGet('event',{id});
    if(!mounted.current||eventRef.current!==id)return;
    if(!successful(fresh)||!validDetail(fresh.data,id,section)){setDetail(null);setDetailPhase('failed');return}
    before=fresh.data;
    if(!precondition(before)){current.current=before;setDetail(before);setDetailPhase('ready');setWarning('The selected record changed before the write. Review the current record before continuing.');return;}
   }
   if(!expense&&!storeLock(id)){current.current=before;setDetail(before);setDetailPhase('ready');setWarning('Cannot safely persist the payout operation. No request sent.');return;}
   pending.current={match:null,onVerified};
   const response=await opsPost(kind,payload);
   if(!mounted.current)return;
   const match=successful(response)?ack(response.data,id,before):null;
   pending.current={match,onVerified};
   if(!match)setUncertain(true);
   await read(id);
   if(pending.current)setUncertain(true);
  }catch(error){
   if(expense){pending.current={match:null,onVerified};setUncertain(true);setWarning('Expense outcome unconfirmed. Retain this operation and reconcile before changes.');await read(id);}
   else throw error;
  }finally{
   flight.current=false;if(mounted.current)setBusy(false);
  }
 },[read,section]);
 const reconcileExpenseOperation=useCallback(async(ack:(data:any,id:number,before:any)=>Match|null,onVerified=()=>{})=>{
  const lock=expenseRef.current,id=eventRef.current;
  if(section!=='expenses'||!lock||id!==lock.id||!current.current||!pending.current||flight.current)return;
  const before=current.current;flight.current=true;setBusy(true);setWarning('');
  try{
   const response=await opsPost('expense.reconcile',{eventId:id,operationId:lock.operationId});
   if(!mounted.current)return;
   const match=successful(response)?ack(response.data,id,before):null;
   if(match)pending.current={match,onVerified};
   else setWarning(response.status===404?'No matching record confirmed yet. Retry only this same operation, never a new one.':'Expense operation outcome remains unconfirmed.');
   await read(id);
  }catch{setWarning('Expense operation outcome remains unconfirmed.');}
  finally{flight.current=false;if(mounted.current)setBusy(false);}
 },[read,section]);
 return {events,eventsPhase,reloadEvents,eventId,detail,detailPhase,load,retry,resolve,busy,uncertain,mutate,warning,expenseOperation,reconcileExpenseOperation};
}
