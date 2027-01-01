// Exact public values observed in the retained booking handler. These are
// validation labels, not quotes, prices or a new delivery-cost catalogue.
export const LEGACY_BOOKING_TYPES=['Host Booking','DJ Booking','School Booking','Campus Rave','Sponsorship','Partnership','Mega Event','Media','Join the Crew'] as const;
const countyNames=['Mombasa','Kwale','Kilifi','Tana River','Lamu','Taita-Taveta','Garissa','Wajir','Mandera','Marsabit','Isiolo','Meru','Tharaka-Nithi','Embu','Kitui','Machakos','Makueni','Nyandarua','Nyeri','Kirinyaga',"Murang'a",'Kiambu','Turkana','West Pokot','Samburu','Trans Nzoia','Uasin Gishu','Elgeyo-Marakwet','Nandi','Baringo','Laikipia','Nakuru','Narok','Kajiado','Kericho','Bomet','Kakamega','Vihiga','Bungoma','Busia','Siaya','Kisumu','Homa Bay','Migori','Kisii','Nyamira','Nairobi'];
const counties=new Map(countyNames.map(name=>{const slug=name.toLowerCase().replace(/'/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');return[slug,{name,slug}]}));
const budgetLabels={
 'under-50k':'Under KES 50,000','50k-150k':'KES 50,000 - 150,000','150k-300k':'KES 150,000 - 300,000',
 '300k-750k':'KES 300,000 - 750,000','750k-plus':'KES 750,000 and above',unsure:'Not sure yet',
} as const;
const validBudget=(value:unknown):value is keyof typeof budgetLabels=>typeof value==='string'&&Object.hasOwn(budgetLabels,value);
export function legacyBookingDetails(body:Record<string,unknown>,eventBrief:string){
 const venue=typeof body.venue==='string'?body.venue.trim().slice(0,200):'';
 const county=body.county===undefined||body.county===''?null:typeof body.county==='string'?counties.get(body.county):undefined;
 if(county===undefined)return {ok:false,error:'invalid_county'} as const;
 if(body.budget!==undefined&&body.budget!==''&&!validBudget(body.budget))return {ok:false,error:'invalid_budget'} as const;
 const budget=validBudget(body.budget)?body.budget:'';
 if(/[\u0000-\u001f\u007f]/.test(venue))return {ok:false,error:'invalid_venue'} as const;
 const brief=[eventBrief,venue?'Venue: '+venue:'',county?'County: '+county.name:'',budget?'Budget: '+budgetLabels[budget]:''].filter(Boolean).join('\n');
 return {ok:true,venue,county:county?.slug||'',budget,brief} as const;
}
