// Dedicated object names use the site's existing SQLite storage binding.
// The limiter's alarm never reads the persistent trivia objects.
export async function serveTriviaStorage(state, request) {
  const path = new URL(request.url).pathname;
  const storage = state.storage;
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
