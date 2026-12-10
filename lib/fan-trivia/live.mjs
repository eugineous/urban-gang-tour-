const replayWindow = 24 * 3600_000;
const success = body => Response.json(body);
const fail = (error,status=409) => Response.json({error},{status});

function readView(game,vote,host=false) {
  const {title,step,phase,endsAt,questions,counts}=game;
  const question=questions[step];
  const remainingMs=phase==='open'?Math.max(0,endsAt-Date.now()):0;
  return {
    title,number:step+1,length:questions.length,phase,acceptingVotes:remainingMs>0,remainingMs,
    ...(phase==='waiting'||phase==='finished'?{}:{prompt:question.prompt,options:question.options}),
    ...(phase==='reveal'?{counts,correct:question.correct,explanation:question.explanation}:{}),
    ...(vote===undefined?{}:{pick:vote}),
    ...(host&&phase!=='finished'?{hostPreview:question}:{}),
  };
}

export async function serveLiveGame(state,request) {
  const url=new URL(request.url);
  const {storage}=state;
  if (request.method==='GET') {
    const game=await storage.get('live-session');
    if (!game||game.reset<=Date.now()) return fail('room_missing',404);
    const visitor=url.searchParams.get('player');
    const vote=visitor&&['open','reveal'].includes(game.phase)?await storage.get(`vote:${game.generation}:${game.step}:${visitor}`):undefined;
    return success(readView(game,vote,url.searchParams.get('staff')==='1'));
  }

  const command=await request.json();
  const result=await storage.transaction(async tx=>{
    const game=await tx.get('live-session');
    const now=Date.now();
    if (command.action==='create') {
      if (game&&game.reset>now) return {error:'code_in_use'};
      const next={generation:command.generation,title:command.title,questions:command.questions,phase:'waiting',step:0,endsAt:null,counts:[0,0,0],reset:now+replayWindow};
      await tx.put('live-session',next);
      return {view:readView(next,undefined,true),alarm:next.reset};
    }
    if (!game||game.reset<=now) return {error:'room_missing'};
    if (command.action==='vote') {
      if (game.step+1!==command.number||game.phase!=='open'||now>=game.endsAt) return {error:'answer_closed'};
      const key=`vote:${game.generation}:${game.step}:${command.player}`;
      const previous=await tx.get(key);
      if (previous!==undefined) return {view:readView(game,previous)};
      game.counts[command.pick]++;
      await tx.put(key,command.pick);
      await tx.put('live-session',game);
      return {view:readView(game,command.pick)};
    }
    if (game.step+1!==command.number||game.phase!==command.phase) return {error:'room_changed'};
    if (command.action==='open'&&game.phase==='waiting') {
      game.phase='open';
      game.endsAt=now+command.seconds*1000;
    } else if (command.action==='reveal'&&game.phase==='open') {
      game.phase='reveal';
    } else if (command.action==='next'&&game.phase==='reveal'&&game.step+1<game.questions.length) {
      game.phase='waiting';
      game.step++;
      game.counts=[0,0,0];
      game.endsAt=null;
    } else if (command.action==='finish'&&game.phase!=='finished') {
      game.phase='finished';
      game.endsAt=null;
    } else {
      return {error:'room_changed'};
    }
    await tx.put('live-session',game);
    return {view:readView(game,undefined,true)};
  });
  if (result.alarm) await storage.setAlarm(result.alarm);
  return result.error ? fail(result.error,result.error==='room_missing'?404:409) : success(result.view);
}
