import {createServer,type IncomingMessage} from 'node:http';
import {expect,it,vi} from 'vitest';
// @ts-expect-error The production entry is a standalone Node module.
import {runNodeTick} from '../deploy/oracle/run-scheduled-tick.mjs';
// @ts-expect-error Both runtimes use the same native ES module.
import {NEWS_JOB,SITE_JOBS} from '../scheduler.mjs';

it('uses the release job list over loopback and reports an ambiguous redirect without replay',async()=>{
 const warning=vi.spyOn(console,'warn').mockImplementation(()=>{});
 const info=vi.spyOn(console,'log').mockImplementation(()=>{});
 const received:{url:string|undefined;method:string|undefined;secret:string|string[]|undefined;body:string}[]=[];
 const server=createServer(async (req:IncomingMessage,res)=>{
   let body='';
   for await(const chunk of req) body+=chunk.toString();
   received.push({url:req.url,method:req.method,secret:req.headers['x-ugt-cron'],body});
   if(req.url?.endsWith('/ticket-sweeper'))res.writeHead(307,{Location:'/unexpected'});
   else res.writeHead(200,{'Content-Type':'application/json'});
   res.end('{"ok":true}');
 });
 try{
   await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
   const port=(server.address() as {port:number}).port;
   await expect(runNodeTick({secret:'local-fixture',port,now:Date.UTC(2026,11,8,7,15)})).rejects.toThrow('scheduled_job_failed');
   const paths=[NEWS_JOB,...SITE_JOBS].map(job=>'/api/internal/cron/'+job).sort();
   expect(received.map(req=>req.url).sort()).toEqual(paths);
   expect(received.every(req=>req.method==='POST'&&req.secret==='local-fixture')).toBe(true);
   expect(JSON.parse(received.find(req=>req.url?.endsWith('/urban-news'))!.body)).toEqual({job:'publisher'});
   expect(warning).toHaveBeenCalledWith('[scheduled-job]','ticket-sweeper','transport_failure');
 }finally{
   await new Promise<void>(resolve=>server.close(()=>resolve()));
   warning.mockRestore();
   info.mockRestore();
 }
});
