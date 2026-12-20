export const experiences = [
  ['schools','School tours','school','loreto','We bring mentors, hosts and a production crew to your school. Students rehearse, perform and learn how a live show is made, within a timetable your teachers approve.','Urban Gang Tour School Experience','Hosts and DJs, sound, stage management and a running order agreed with the school','Mentorship, student performances and a closing showcase'],
  ['campus','Campus experiences','campus','campus-rave','Bring student clubs and performers together for a freshers’ night, cultural festival or campus production.','Urban Gang Tour Campus Experience','Student auditions, fashion showcases and live sets','Venue planning, production, crowd flow and approved sponsor activities'],
  ['festivals','Festivals & concerts','public','festival-colours','Plan a public show around the audience, venue and lineup.','Festival production','Artist coordination, rehearsals, stage changes and live hosting','Ticket setup, entry planning and production schedules'],
  ['talent','Talent development','school','g-winning','Give emerging performers time to rehearse, get feedback and show what they can do.','Urban Gang Tour Talent Experience','Auditions for singers, dancers, actors, comedians and visual artists','Judging criteria, coaching, awards and a showcase'],
  ['inspire','Mentorship & careers','school','crew','Connect students with working creatives for practical conversations about career choices and leadership.','Urban Gang Tour Inspire Experience','Public speaking, presenting and confidence workshops','Digital literacy, photography and journalism exercises'],
  ['production','Event production','public','crew','Hire the full production team or choose the people you need for a launch, concert, school showcase or festival.','Event production','Site survey, staging, lighting and sound checks','Crew schedules, show cues and approved film coverage'],
  ['entertainment','Hosts & DJs','hosts','xp-dance','Book Eugine Micah and Lucy Ogunde or discuss a DJ set for your audience.','Event hosts','A tailored script, introductions and guest interviews','Music direction, audience games and stage handovers'],
  ['discovery','Educational visits','school','g-trees','Design a learning visit with teachers and a host organisation. Destinations and dates are subject to school and host approval.','Urban Gang Tour Discovery Experience','Learning objectives, industry visits and guided activities','Agree transport, supervision and permissions before confirming'],
] as const;

export const impact = [
  ['scouts-and-culture','Scouts & Culture','partnership','g-runway','Bring local traditions to a youth festival through dance, storytelling and creative competitions.','Scouts & Culture','Invite scouting groups, schools and local artists to shape a county showcase','Recognise leadership and document performances with permission'],
  ['safe-communities','Safe Communities','partnership','crew','Plan a road safety or emergency awareness day for riders, families and schools. Urban Gang Tour coordinates production and outreach. Qualified partners deliver all technical instruction.','Safe Communities','Boda boda rider discussions and child safety demonstrations','First aid awareness, emergency planning and educational films'],
  ['young-voices','Young Voices','partnership','xp-dance','Give young people a moderated platform to discuss identity, entrepreneurship and careers.','Young Voices','Develop a podcast, webinar or digital open mic with a facilitator','Agree guest consent, moderation and publication rights before recording'],
  ['wellbeing','Mental health awareness','partnership','loreto','Plan professionally supported conversations for students, community groups or public service teams. Urban Gang Tour coordinates awareness events and does not provide clinical care.','Mental health awareness','Agree safeguarding and referral arrangements with qualified professionals','Use moderated questions and protect participant privacy'],
  ['environment','Environment & citizenship','partnership','g-trees','Connect creative performances with a practical community project.','Environment & citizenship','Plan a clean-up or tree planting day with local groups','Agree who will provide materials, maintain the site and record progress'],
] as const;

export const mediaOffers = [
  ['podcasts','Podcast production','partnership','crew','Propose a series or sponsor a conversation.','Podcast production'],
  ['webinars','Webinar production','partnership','crew','Plan a moderated online session.','Webinar production'],
  ['production-media','Original productions','partnership','crew','Plan an original film or live recording.','Original productions'],
] as const;

export const programmes = [...experiences,...impact,...mediaOffers];
export type Programme = typeof programmes[number];
export const programmePaths = [...experiences.map(p=>'/experiences/'+p[0]), ...impact.map(p=>'/impact/'+p[0])];
export function enquiry(p:Programme){
  return '/book?type='+p[2]+'&programme='+p[0]+'#booking-enquiry';
}
