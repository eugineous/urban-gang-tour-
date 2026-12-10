import {createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {defaultRound,legacyRound,nairobiDay,validateRound} from './rounds.mjs';

const cookieName = '__Host-ugt-trivia';
const duration = 180 * 86400;
const headers = {'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex'};
const json = (body,status=200,extra={}) => Response.json(body,{status,headers:{...headers,...extra}});
const cookie = (request,name) => request.headers.get('cookie')?.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`))?.[1];
const mac = (secret,text) => createHmac('sha256',secret).update(text).digest('base64url');
function openSession(token,secret,context='') {
  if (typeof token !== 'string' || token.length > 8192) return null;
  const parts = token.split('.');
  if (parts.length !== 2 || !/^[\w-]+$/.test(parts[0]) || !/^[\w-]{43}$/.test(parts[1])) return null;
  if (!timingSafeEqual(Buffer.from(parts[1]),Buffer.from(mac(secret,context+parts[0])))) return null;
  try {
    const value = JSON.parse(Buffer.from(parts[0],'base64url').toString('utf8'));
    return Number.isSafeInteger(value?.exp) && value.exp > Date.now() ? value : null;
  } catch { return null; }
}

function identity(request,secret) {
  const user = openSession(cookie(request,'ugt_user'),secret);
  const accountContact = (typeof user?.email==='string' && user.email.includes('@') && user.email.length<=320) ||
    (typeof user?.phone==='string' && /^(\+?254|0)(7|1)\d{8}$/.test(user.phone));
  if (accountContact && Number.isSafeInteger(user.id) && user.id>0 &&
      user.role===undefined && user.scope===undefined && user.ctx===undefined) return {key:`user:${user.id}`,mode:'account'};
  const guest = openSession(cookie(request,cookieName),secret,'fan-trivia:');
  return typeof guest?.id === 'string' && /^[\w-]{22}$/.test(guest.id) ? {key:`guest:${guest.id}`,mode:'device'} : null;
}

async function storage(env,name,path,method='GET',value) {
  const store = env.UGT_RATE_LIMITER;
  const response = await store.get(store.idFromName(`fan-trivia:${name}`)).fetch(`https://trivia.internal/trivia/${path}`,{
    method,body:value===undefined?undefined:JSON.stringify(value),signal:AbortSignal.timeout(5000),
  });
  const result = await response.json();
  if (!response.ok && !(path.startsWith('live') && [404,409].includes(response.status))) throw Error('trivia_storage_unavailable');
  return result;
}

async function parseBody(request) {
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json' || !request.body) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let text = '', bytes = 0;
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      bytes += next.value.byteLength;
      if (bytes > 8192) { await reader.cancel(); return null; }
      text += decoder.decode(next.value,{stream:true});
    }
    return JSON.parse(text + decoder.decode());
  } catch { return null; }
  finally { reader.releaseLock(); }
}

async function publishedRound(env,day) {
  return await storage(env,`round:${day}`,`schedule?day=${day}`) || defaultRound(day);
}

function publicRound(round) {
  return {day:round.day,title:round.title,questions:round.questions.map(({prompt,options,category})=>({prompt,options,category}))};
}

function resultFor(profile,day) {
  return profile.last?.day===day ? profile.last : null;
}

export function trustedEdit(request) {
  return request.headers.get('origin') === new URL(request.url).origin;
}

export async function fanTriviaApi(request,env,canEdit) {
  const url = new URL(request.url);
  const path = url.pathname;
  const day = nairobiDay();
  const method = request.method;
  const secret = env.SESSION_SECRET;
  if (!secret || !env.UGT_RATE_LIMITER) return json({error:'unavailable'},503);
  if (method !== 'GET' && !trustedEdit(request)) return json({error:'forbidden'},403);
  try {
    const liveHost = path === '/api/admin/trivia/live';
    if (liveHost || path === '/api/trivia/live') {
      if (liveHost && !await canEdit(request)) return json({error:'sign_in_required'},401);
      const code = url.searchParams.get('code');
      if (!/^[A-Z2-9]{6}$/.test(code||'')) return json({error:'invalid_code'},400);
      const person = identity(request,secret);
      const player = person ? mac(secret,`tv-trivia:${code}:${person.key}`) : null;
      let command;
      if (method==='POST') {
        const body = await parseBody(request);
        if (liveHost) {
          if (body?.action === 'create') {
            const round = await publishedRound(env,day);
            const title = typeof body.title==='string' ? body.title.trim() : '';
            if (!title || title.length>64) return json({error:'invalid_title'},400);
            command = {action:'create',generation:randomBytes(12).toString('base64url'),title,questions:round.questions};
          } else if (body?.action==='open' && Number.isInteger(body.seconds) && body.seconds>=15 && body.seconds<=120) {
            command = {action:'open',seconds:body.seconds};
          } else if (['reveal','next','finish'].includes(body?.action)) {
            command = {action:body.action};
          }
          if (command && command.action!=='create') {
            if (!Number.isInteger(body.number)||body.number<1||body.number>5||
                !['waiting','open','reveal'].includes(body.phase)) return json({error:'invalid_action'},400);
            command.number=body.number;
            command.phase=body.phase;
          }
        } else {
          if (!player) return json({error:'start_session'},401);
          if (Number.isInteger(body?.number) && body.number>0 && body.number<=5 &&
              Number.isInteger(body.pick) && body.pick>=0 && body.pick<3) {
            command = {action:'vote',number:body.number,pick:body.pick,player};
          }
        }
        if (!command) return json({error:'invalid_action'},400);
      } else if (method!=='GET') return json({error:'method_not_allowed'},405);
      const params = new URLSearchParams(liveHost ? {staff:'1'} : player ? {player} : {});
      const result = await storage(env,`live:${code}`,`live?${params}`,method,command);
      return json(result,result.error==='room_missing'?404:result.error?409:200);
    }
    if (path === '/api/admin/trivia/replies') {
      if (!await canEdit(request)) return json({error:'sign_in_required'},401);
      const object=`replies:${day}`;
      if (method==='GET') return json(await storage(env,object,'replies?staff=1'));
      if (method!=='PATCH') return json({error:'method_not_allowed'},405);
      const change=await parseBody(request);
      if (!change||!/^[-\w]{16}$/.test(change.id)||!['approved','hidden'].includes(change.status)) return json({error:'invalid_status'},400);
      const result=await storage(env,object,'replies','PATCH',{id:change.id,status:change.status});
      return json(result,result.ok?200:404);
    }
    if (path === '/api/admin/trivia') {
      if (!await canEdit(request)) return json({error:'sign_in_required'},401);
      if (!['GET','PUT','DELETE'].includes(method)) return json({error:'method_not_allowed'},405);
      const date = url.searchParams.get('day');
      const distance = (Date.parse(date)-Date.parse(day))/86400_000;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date||'') || !Number.isInteger(distance) || distance<1 || distance>180 ||
          nairobiDay(Date.parse(date))!==date) return json({error:'choose_future_date'},400);
      const object = `round:${date}`, key = `schedule?day=${date}`;
      if (method==='GET') return json({round:await storage(env,object,key)});
      if (method==='DELETE') return json(await storage(env,object,key,'DELETE'));
      const round = validateRound(await parseBody(request),day);
      return round?.day === date ? json({round:await storage(env,object,key,'PUT',round)}) : json({error:'invalid_round'},400);
    }

    const fan = identity(request,secret);
    if (path === '/api/trivia/replies') {
      const object=`replies:${day}`;
      if (method==='GET') return json(await storage(env,object,'replies'));
      if (method!=='POST') return json({error:'method_not_allowed'},405);
      if (!fan) return json({error:'start_session'},401);
      const body=await parseBody(request);
      const text=typeof body?.text==='string'?body.text.trim().replace(/\s+/g,' '):'';
      if (text.length<3||text.length>220||/[<>@]|https?:|www\.|(?:\d[+() .-]*){7,}/i.test(text)) return json({error:'invalid_reply'},400);
      const result=await storage(env,object,'replies','POST',{
        visitor:mac(secret,`trivia-reply:${day}:${fan.key}`),id:randomBytes(12).toString('base64url'),text,
        reset:Date.parse(day)+7*86400_000-3*3600_000,
      });
      return json(result,result.ok?202:429);
    }
    if (path === '/api/trivia' && method === 'GET') {
      const [round,profile] = await Promise.all([publishedRound(env,day),fan?storage(env,fan.key,'profile'):{total:0,last:null}]);
      const result = resultFor(profile,day);
      const played = result?.questions ? {...round,questions:result.questions} :
        result && result.answers.length !== round.questions.length ? legacyRound(day) : round;
      return json({round:publicRound(played),total:profile.total,result,mode:fan?.mode??null});
    }
    if (path === '/api/trivia/session' && method === 'POST') {
      if (fan) return json({mode:fan.mode});
      const ip = request.headers.get('CF-Connecting-IP');
      if (!ip) return json({error:'unavailable'},503);
      const budget = await storage(env,`network:${mac(secret,`trivia-network:${ip}`)}`,'budget','POST');
      if (!budget.allowed) return json({error:'try_again_later'},429,{'Retry-After':'3600'});
      const claim = Buffer.from(JSON.stringify({id:randomBytes(16).toString('base64url'),exp:Date.now()+duration*1000})).toString('base64url');
      const token = `${claim}.${mac(secret,'fan-trivia:'+claim)}`;
      return json({mode:'device'},200,{'Set-Cookie':`${cookieName}=${token}; Max-Age=${duration}; Path=/; Secure; HttpOnly; SameSite=Lax`});
    }
    if (path === '/api/trivia/answer' && method === 'POST') {
      if (!fan) return json({error:'start_session'},401);
      const submitted = await parseBody(request);
      if (!submitted || !Array.isArray(submitted.picks) || ![3,5].includes(submitted.picks.length) ||
          submitted.picks.some(pick=>!Number.isInteger(pick) || pick<0 || pick>2)) return json({error:'answer_all_questions'},400);
      if (submitted.day !== day) return json({error:'round_finished'},409);
      const round = await publishedRound(env,day);
      if (submitted.picks.length !== round.questions.length) return json({error:'round_finished'},409);
      const answers = round.questions.map(({correct,explanation},index)=>({pick:submitted.picks[index],correct,explanation}));
      const points = answers.filter(answer=>answer.pick===answer.correct).length * 10;
      const profile = await storage(env,fan.key,'award','POST',{day,points,answers,questions:publicRound(round).questions});
      const result = resultFor(profile,day);
      return result ? json({result,total:profile.total}) : json({error:'round_finished'},409);
    }
    return json({error:'method_not_allowed'},405);
  } catch {
    return json({error:'unavailable'},503,{'Retry-After':'10'});
  }
}
