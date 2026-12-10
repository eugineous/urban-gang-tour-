import {serveLiveGame} from './live.mjs';

// Dedicated object names use the site's existing SQLite storage binding.
// The limiter's alarm never reads the persistent trivia objects.
export async function serveTriviaStorage(state, request) {
  const path = new URL(request.url).pathname;
  const storage = state.storage;
  if (path === '/trivia/live') return serveLiveGame(state,request);
  if (path === '/trivia/profile' && request.method === 'GET') {
    return Response.json(await storage.get('profile') || { total:0, last:null });
  }
  if (path === '/trivia/award' && request.method === 'POST') {
    const award = await request.json();
    const result = await storage.transaction(async tx => {
      const profile = await tx.get('profile') || { total:0, last:null };
      if (profile.last?.day >= award.day) return profile;
      const next = { total:profile.total + award.points, last:award };
      await tx.put('profile',next);
      return next;
    });
    return Response.json(result);
  }
  if (path === '/trivia/schedule') {
    const day = new URL(request.url).searchParams.get('day');
    if (request.method === 'GET') return Response.json(await storage.get('round') || null);
    if (request.method === 'PUT') {
      const round = await request.json();
      if (round.day !== day) return Response.json({error:'invalid_day'},{status:400});
      await storage.put('round',round);
      return Response.json(round);
    }
    if (request.method === 'DELETE') {
      await storage.delete('round');
      return Response.json({ok:true});
    }
  }
  if (path === '/trivia/replies') {
    if (request.method==='GET') {
      const staff=new URL(request.url).searchParams.get('staff')==='1';
      const {entries=[]}=await storage.get('viewer-replies') || {};
      return Response.json({replies:entries.filter(reply=>staff||reply.status==='approved')
        .slice(0,staff?180:20).map(({id,text,status})=>staff?{id,text,status}:{id,text})});
    }
    const command=await request.json();
    const result=await storage.transaction(async tx=>{
      const queue=await tx.get('viewer-replies') || {reset:command.reset,entries:[]};
      if (request.method==='PATCH') {
        const reply=queue.entries.find(entry=>entry.id===command.id);
        if (!reply) return {error:'reply_missing'};
        reply.status=command.status;
      } else {
        const previous=queue.entries.filter(reply=>reply.visitor===command.visitor);
        if (previous.some(reply=>reply.text===command.text)) return {ok:true};
        if (previous.length>=2||queue.entries.length>=180) return {error:'reply_limit'};
        queue.entries.unshift({id:command.id,text:command.text,visitor:command.visitor,status:'pending'});
      }
      await tx.put('viewer-replies',queue);
      return {ok:true};
    });
    if (result.ok && request.method==='POST') await storage.setAlarm(command.reset);
    return Response.json(result);
  }
  if (path === '/trivia/budget' && request.method === 'POST') {
    const now = Date.now();
    const allowed = await storage.transaction(async tx => {
      const current = await tx.get('trivia-budget');
      const next = current?.reset > now ? {...current,count:Math.min(current.count+1,121)} : {count:1,reset:now+3600_000};
      await tx.put('trivia-budget',next);
      return next.count <= 120;
    });
    return Response.json({allowed});
  }
  return Response.json({error:'method_not_allowed'},{status:405});
}
