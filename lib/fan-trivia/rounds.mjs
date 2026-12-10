import bank from './question-bank.mjs';

const sets = [
  [
    ['What is the name of Urban Gang Tour’s entertainment newsroom?', ['Urban News','Campus Desk','Tour Daily'],'Urban Gang Tour publishes its entertainment coverage as Urban News.'],
    ['Which currency does KES stand for?', ['Kenyan shilling','Kenyan cent','East African pound'],'KES is the international currency code for the Kenyan shilling.'],
    ['Which city is Kenya’s capital?', ['Nairobi','Mombasa','Kisumu'],'Nairobi is Kenya’s capital.'],
  ],[
    ['Which section is home to Urban Gang Tour’s event listings?', ['Events','Shop','Gallery'],'Use Events to find upcoming shows and ticket links.'],
    ['Which instrument is a nyatiti?', ['A string instrument','A drum','A flute'],'The nyatiti is a traditional string instrument of the Luo community.'],
    ['Which ocean borders Kenya?', ['Indian Ocean','Atlantic Ocean','Pacific Ocean'],'Kenya’s coastline faces the Indian Ocean.'],
  ],[
    ['What does a DJ traditionally work with?', ['Recorded music','Stage lighting only','Costumes'],'A DJ selects and plays recorded music for an audience.'],
    ['Which sport is played at the Safari Rally?', ['Motorsport','Rugby','Cycling'],'The Safari Rally is a motorsport event.'],
    ['Which of these is a coastal Kenyan city?', ['Mombasa','Nakuru','Eldoret'],'Mombasa is on Kenya’s coast.'],
  ],[
    ['What does a stage encore follow?', ['The scheduled performance','The sound check','The opening announcement'],'An encore is an extra performance after the scheduled set.'],
    ['Which city sits on the shore of Lake Victoria?', ['Kisumu','Nairobi','Nyeri'],'Kisumu is a Kenyan city on Lake Victoria.'],
    ['Which instrument commonly carries the bass line in a band?', ['Bass guitar','Triangle','Tambourine'],'The bass guitar typically plays the lower notes that support the rhythm and harmony.'],
  ],[
    ['What does a setlist describe?', ['The songs a performer plans to play','The venue seating chart','The list of ticket prices'],'A setlist gives the planned running order for songs in a performance.'],
    ['Which of these is a Kenya-hosted annual rugby sevens tournament?', ['Safari Sevens','Safari Rally','Kenya Open'],'Safari Sevens is a rugby sevens tournament.'],
    ['Where can you open an existing event ticket on this site?', ['My tickets','Shop','Urban News'],'My tickets is the entry point for retrieving an existing ticket.'],
  ],[
    ['What is the role of the MC at a live show?', ['Host and introduce acts','Print the tickets','Mix each recording'],'An MC hosts the show and introduces acts or speakers.'],
    ['Which language is “karibu” from?', ['Kiswahili','French','Arabic'],'Karibu means welcome in Kiswahili.'],
    ['Which of these is a film credit for the person who shapes the shots into a final cut?', ['Editor','Choreographer','Ticket agent'],'The editor assembles the footage into the final sequence.'],
  ],[
    ['What is a sound check for?', ['Testing and balancing live audio','Checking tickets at the gate','Changing the stage backdrop'],'A sound check is used to test and balance the audio before the performance.'],
    ['How many players from each team are on the pitch in rugby sevens?', ['Seven','Eleven','Fifteen'],'Rugby sevens is played with seven players on each team.'],
    ['What does “asante” mean in Kiswahili?', ['Thank you','Good morning','Goodbye'],'Asante is the Kiswahili word for thank you.'],
  ],
];

export function nairobiDay(now = Date.now()) {
  return new Date(now + 3 * 3600_000).toISOString().slice(0, 10);
}

export function legacyRound(day) {
  const offset = Math.floor(Date.parse(day) / 86400_000);
  const questions = sets[offset % sets.length].map(([prompt, choices, explanation], index) => {
    const correct = (offset + index) % choices.length;
    const options = choices.map((_, option) => choices[(option - correct + choices.length) % choices.length]);
    return { prompt, options, correct, explanation };
  });
  return { day, title: 'The daily fan quiz', questions };
}

// Keep the ordering fixed so an in-progress round is scored against the same questions.
const library = bank.map(([category,prompt,...choices])=>({category,prompt,choices,explanation:''}));
for (const [index,round] of sets.entries()) {
  library.splice(Math.floor(index*bank.length/sets.length),0,...round.map(([prompt,choices,explanation])=>({category:'Kenyan culture & Urban Gang',prompt,choices,explanation})));
}
export function defaultRound(day) {
  const offset = Math.floor(Date.parse(day)/86400_000);
  const start = (offset*5)%library.length;
  const questions = Array.from({length:5},(_,index)=>{
    const {category,prompt,choices,explanation}=library[(start+index)%library.length];
    const correct=(offset+index)%choices.length;
    const options=choices.map((_,option)=>choices[(option-correct+choices.length)%choices.length]);
    return {category,prompt,options,correct,explanation};
  });
  return {day,title:'Today’s round',questions};
}

const shortText = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max;
export function validateRound(value, today) {
  if (!value || typeof value !== 'object' || !/^\d{4}-\d{2}-\d{2}$/.test(value.day) || value.day <= today ||
      !Number.isFinite(Date.parse(value.day)) || nairobiDay(Date.parse(value.day)) !== value.day ||
      Date.parse(value.day) - Date.parse(today) > 180 * 86400_000 || !shortText(value.title, 64) ||
      !Array.isArray(value.questions) || value.questions.length !== 3) return null;
  const questions = [];
  for (const question of value.questions) {
    if (!question || !shortText(question.prompt, 150) || !shortText(question.explanation, 240) ||
        !Array.isArray(question.options) || question.options.length !== 3 || question.options.some(option => !shortText(option, 76)) ||
        new Set(question.options.map(option => option.trim().toLowerCase())).size !== 3 ||
        !Number.isInteger(question.correct) || question.correct < 0 || question.correct >= 3) return null;
    questions.push({ prompt:question.prompt.trim(), options:question.options.map(option => option.trim()), correct:question.correct, explanation:question.explanation.trim() });
  }
  if (new Set(questions.map(question => question.prompt.toLowerCase())).size !== questions.length) return null;
  return { day:value.day, title:value.title.trim(), questions };
}
