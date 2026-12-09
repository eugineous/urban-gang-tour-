import {createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {defaultRound,nairobiDay,validateRound} from './rounds.mjs';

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
  if (!response.ok) throw Error('trivia_storage_unavailable');
  return response.json();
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
  return {day:round.day,title:round.title,questions:round.questions.map(({prompt,options})=>({prompt,options}))};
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
    if (path === '/api/trivia' && method === 'GET') {
      const [round,profile] = await Promise.all([publishedRound(env,day),fan?storage(env,fan.key,'profile'):{total:0,last:null}]);
      return json({round:publicRound(round),total:profile.total,result:resultFor(profile,day),mode:fan?.mode??null});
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
      if (!submitted || !Array.isArray(submitted.picks) || submitted.picks.length!==3 ||
          submitted.picks.some(pick=>!Number.isInteger(pick) || pick<0 || pick>2)) return json({error:'answer_all_questions'},400);
      if (submitted.day !== day) return json({error:'round_finished'},409);
      const round = await publishedRound(env,day);
      const answers = round.questions.map(({correct,explanation},index)=>({pick:submitted.picks[index],correct,explanation}));
      const points = answers.filter(answer=>answer.pick===answer.correct).length * 10;
      const profile = await storage(env,fan.key,'award','POST',{day,points,answers});
      const result = resultFor(profile,day);
      return result ? json({result,total:profile.total}) : json({error:'round_finished'},409);
    }
    return json({error:'method_not_allowed'},405);
  } catch {
    return json({error:'unavailable'},503,{'Retry-After':'10'});
  }
}
