// Planning estimates, not provider measurements or a verified load test.
export const LIMITS = Object.freeze({ dbBytes: 1_000_000_000, workersPerDay: 100_000, queriesPerDay: 100_000, kvBytes: 1_000_000_000, assetsPerRelease: 20_000 });
export function forecast({photos=10000, attendees=10000, eventsPerYear=12, thumbBytes=35000, displayBytes=220000, ticketRecordBytes=6000, galleryRecordBytes=1500, otherDbBytes=100_000_000, requestsPerAttendee=6, queriesPerAttendee=7, otherDailyRequests=10000, otherDailyQueries=10000}={}) {
 const values={photos,attendees,eventsPerYear,thumbBytes,displayBytes,ticketRecordBytes,galleryRecordBytes,otherDbBytes,requestsPerAttendee,queriesPerAttendee,otherDailyRequests,otherDailyQueries};
 for(const [name,value] of Object.entries(values)) if(!Number.isSafeInteger(value)||value<0) throw new Error(`Invalid ${name}`);
 const mediaBytes=photos*(thumbBytes+displayBytes), dbBytes=otherDbBytes+photos*galleryRecordBytes+attendees*eventsPerYear*ticketRecordBytes;
 const dailyRequests=attendees*requestsPerAttendee+otherDailyRequests, dailyQueries=attendees*queriesPerAttendee+otherDailyQueries;
 if(![mediaBytes,dbBytes,dailyRequests,dailyQueries].every(Number.isSafeInteger))throw new Error('Forecast exceeds numerical range');
 const assets=photos*2, dbTransferBudget=3_000_000_000;
 return {mediaBytes,dbBytes,dailyRequests,dailyQueries,assets,dbTransferBudget, warnings:{db:dbBytes>=LIMITS.dbBytes*.7,workers:dailyRequests>=LIMITS.workersPerDay*.8,queries:dailyQueries>=LIMITS.queriesPerDay*.8,kv:mediaBytes>=LIMITS.kvBytes*.8,assets:assets>=LIMITS.assetsPerRelease*.8}, assumptions:values};
}
if(process.argv[1]&&import.meta.url===new URL(`file://${process.argv[1]}`).href) {
 console.log(JSON.stringify(forecast(),null,2));
}
