export const newsroomArchive = 'https://raw.githubusercontent.com/eugineous/urban-gang-tour-/urban-news-feeds/';
export const newsSnapshotLimits = {
  'latest-briefs.json': 160_000,
  'archive-briefs.json': 1_250_000,
};
export const newsSnapshotKey = path => 'urban-news:public-snapshot:v1:' + path;

export async function fetchNewsSnapshot(path, maxBytes) {
  const response = await fetch(newsroomArchive + path, {
    redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(4000),
  });
  if (!response.ok || Number(response.headers.get('content-length')) > maxBytes || !response.body) {
    await response.body?.cancel();
    throw Error('news_edition_unavailable');
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', {fatal:true});
  let length = 0, json = '';
  try {
    while (true) {
      const {value,done} = await reader.read();
      if (done) return json + decoder.decode();
      length += value.byteLength;
      if (length > maxBytes) {
        await reader.cancel();
        throw Error('news_edition_too_large');
      }
      json += decoder.decode(value, {stream:true});
    }
  } finally { reader.releaseLock(); }
}

export async function storePublicNewsSnapshot(kv) {
  for (const [path,limit] of Object.entries(newsSnapshotLimits)) {
    const json = await fetchNewsSnapshot(path,limit);
    if (!Array.isArray(JSON.parse(json))) throw Error('news_edition_invalid');
    await kv.put(newsSnapshotKey(path),json,{expirationTtl:72*3600});
  }
}
