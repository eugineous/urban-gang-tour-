type TrafficRow={day?:string|null;path?:string|null;hits:string|number;period:'recent'|'previous'|'page'};

export function trafficSummary(rows:TrafficRow[]){
  const byDay=new Map<string,number>(),byPath=new Map<string,number>();
  let recent=0,previous=0;
  for(const row of rows){
    const hits=Number(row.hits);
    if(!Number.isSafeInteger(hits)||hits<0)continue;
    if(row.period==='page'&&row.path)byPath.set(row.path,hits);
    else if(row.period==='recent'&&row.day){
      recent+=hits;
      byDay.set(row.day,hits);
    }else if(row.period==='previous')previous+=hits;
  }
  return {days:[...byDay].sort(([a],[b])=>a.localeCompare(b)),paths:[...byPath].sort((a,b)=>b[1]-a[1]),
    recent,previous,change:previous?Math.round(100*(recent-previous)/previous):null};
}
