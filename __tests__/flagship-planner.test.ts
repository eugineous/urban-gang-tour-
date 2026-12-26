import {it,expect} from 'vitest';
import {economics,emptyBrief,parseBrief} from '@/lib/shared/flagship';
const values={capacity:'100',reserved:'10',fixed:'10000',funding:'1000',price:'115',cost:'15'};
it('reserves holds and rounds fractional ticket targets up',()=>{
 expect(economics(values)).toEqual({available:90,required:90,feasible:true});
 expect(economics({...values,cost:'15.01'})).toEqual({available:90,required:91,feasible:false});
});
it('counts fully funded free entry separately from unprofitable sales',()=>{
 expect(economics({...values,funding:'10000',price:'0',cost:'0'})).toMatchObject({required:0,feasible:true});
 expect(economics({...values,price:'0'})).toHaveProperty('error');
});
it.each(['','1e5','-1','0.001',' 12','1,000','Infinity'])('rejects invalid money %s',price=>{
 expect(economics({...values,price})).toHaveProperty('error');
});
it('rejects non-integer space counts and over-reservation',()=>{
 for(const reserved of ['3.5','101'])expect(economics({...values,reserved})).toHaveProperty('error');
});
it('round-trips a private draft and rejects foreign, oversized or incomplete records',()=>{
 const plan={...emptyBrief(),...values,owner:'Production lead'};
 const wrap=(value:unknown)=>JSON.stringify({version:'tour-plan-2027-v1',plan:value});
 expect(parseBrief(wrap(plan))).toEqual(plan);
 for(const raw of [wrap(values),wrap({...plan,safety:'a'.repeat(501)}),wrap({...plan,approved:true}),wrap({...plan,review:3}),'null'])expect(()=>parseBrief(raw)).toThrow();
});
