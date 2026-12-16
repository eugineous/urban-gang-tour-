import type {BlogPost,BlogPostSummary} from './blog';
import type {PublicNewsSource} from '@/lib/shared/urban-news';

// Release-reviewed errata for the precise public editions below. Applied only
// after the normal publication query, never to drafts or subsequent revisions.
const updated='2026-12-16T08:50:00.000Z';
const recap='wizkid-lights-up-nairobi-after-eight-years-despite-power-cut-0a974066';
const soundcheck='nikita-kering-skips-wizkid-show-after-soundcheck-snub-ad2dcce0';
const preview='wizkid-headlines-detty-dezemba-festival-in-nairobi-after-eight-years-away-785901e0';
const withdrawal='nikita-kering-pulls-out-of-wizkid-concert-over-soundcheck-snub-dfc3a046';
const reports:PublicNewsSource[]=[
  {id:'tnx-kering',publisher:'TNX Africa',title:'Nikita Kering apologises after missing Wizkid’s Nairobi concert',publishedAt:null,url:'https://www.tnx.africa/entertainment/article/2001564237/nikita-kering-apologises-after-missing-wizkid-s-nairobi-concert'},
  {id:'tnx-nairobi',publisher:'TNX Africa',title:'Wizkid’s Nairobi concert plunged into darkness before Nigerian star takes the stage',publishedAt:null,url:'https://www.tnx.africa/entertainment/article/2001564175/wizkid-s-nairobi-concert-plunged-into-darkness-before-nigerian-star-takes-the-stage'},
  {id:'tnx-history',publisher:'TNX Africa',title:'Wizkid returns to Kenya after eight years ahead of Detty Dezemba Festival',publishedAt:null,url:'https://www.tnx.africa/entertainment/article/2001564119/wizkid-returns-to-kenya-after-eight-years-ahead-of-detty-dezemba-festival'},
];
type Erratum={published:string;original:string;headline:string;summary:string;note:string;related:string[];body:string[]};
const entries:Record<string,Erratum>={
  [recap]:{
    published:'2026-12-14T04:46:22.500Z',original:'Wizkid lights up Nairobi after eight years despite power cut',
    headline:'Wizkid performs at Nairobi’s Detty Dezemba after a power cut',
    summary:'Power went out at Laureate Gardens on 12 December. Once it returned, Wizkid’s set took the crowd into Sunday morning.',
    note:'We incorrectly included Nikita Kering among the performers and described an eight-year gap between Nairobi shows. Kering withdrew. Wizkid’s 2018 show was in Nakuru.',
    related:[soundcheck,preview],
    body:[
      'On Saturday night the main stage at Laureate Gardens went dark. Footage described by TNX Africa shows the audience waiting for power to return at Nairobi’s Detty Dezemba festival.',
      'Wizkid went on to perform into the early hours of Sunday, 13 December. His set drew on different points in his career, from Soco and Caro to Kese (Dance).',
      'The eight years in the build-up to this show refer to his return to Kenya. In 2018 he headlined Katika Festival in Nakuru. His earlier Nairobi dates included a 2017 performance at the Kenyatta International Convention Centre.',
      'One name on the poster was missing from the stage. Kenyan singer Nikita Kering later apologised to fans and said she could not perform without the soundcheck and production support she had agreed on.',
      'The soundcheck dispute and the power cut are separate issues. The reports available to Urban News do not establish a connection between them.',
    ],
  },
  [soundcheck]:{
    published:'2026-12-15T05:00:44.311Z',original:'Nikita Kering skips Wizkid show after soundcheck snub',
    headline:'Nikita Kering explains why she missed Wizkid’s Nairobi show',
    summary:'The Kenyan singer apologised to fans after missing her Detty Dezemba set. She said she could not get the soundcheck and production support she had agreed on.',
    note:'An earlier version gave a precise point in Wizkid’s set for the outage and described how power returned. Those details were not established. The account of the soundcheck is Kering’s.',
    related:[recap,withdrawal],
    body:[
      'Nikita Kering was on the bill for Detty Dezemba at Laureate Gardens in Nairobi on 12 December. When the night ended without her set, she addressed the fans who had come to see her.',
      'In a message quoted by TNX Africa and Buzz Central, Kering said she had wanted to sing but could not deliver the performance she had prepared without the agreed technical support.',
      'She said her team had tried repeatedly to arrange a soundcheck and that other acts had been able to check their sound. That is her account of the preparations. The reports cited here do not establish the organisers’ explanation.',
      'A soundcheck gives a singer a chance to hear what comes back through the stage monitors. The engineer can adjust the balance between the voice and backing track before the audience hears the first song. A mix that works for one act can leave the next singer struggling to hear a cue.',
      'Wizkid’s performance went ahead. A power cut also affected the main stage that night, but the cause of Kering’s withdrawal, in her own account, was the preparation for her set.',
    ],
  },
  [withdrawal]:{
    published:'2026-12-13T14:18:12.968Z',original:'Nikita Kering pulls out of Wizkid concert over soundcheck snub',
    headline:'Nikita Kering says soundcheck concerns kept her off the Detty Dezemba stage',
    summary:'Kering had been billed for the Jamhuri Day festival in Nairobi. She said she could not perform under the conditions available to her.',
    note:'We have clarified the attribution of the soundcheck account and linked Kering’s subsequent explanation.',
    related:[soundcheck,recap],
    body:[
      'Kenyan singer Nikita Kering did not perform at the 12 December Detty Dezemba festival in Nairobi. Her name had appeared on the bill for the show headlined by Wizkid at Laureate Gardens.',
      'In a public statement reported by TNX Africa, Kering said her team had been trying to arrange her soundcheck and other preparations. She said the support agreed for the show was unavailable to her.',
      'Kering said performing for a Kenyan audience on Jamhuri Day had been important to her. She subsequently apologised to the people who had wanted to see her perform.',
      'The festival continued with Wizkid’s headline set. Our follow-up covers Kering’s explanation and why a live vocalist needs time with the sound crew before going on stage.',
    ],
  },
  [preview]:{
    published:'2026-12-13T06:17:25.155Z',original:'Wizkid headlines Detty Dezemba Festival in Nairobi after eight years away',
    headline:'How Wizkid’s return to Kenya shaped the Detty Dezemba line-up',
    summary:'The 12 December festival brought Wizkid to Laureate Gardens in Nairobi, eight years after his Katika Festival appearance in Nakuru.',
    note:'The original preview referred to the show as upcoming after it had taken place. This archive entry now distinguishes the announced line-up from the performances.',
    related:[recap,soundcheck],
    body:[
      'When Wizkid announced his Kenya date in October, the poster put him at the top of the bill for Detty Dezemba at Laureate Gardens. The Nairobi show took place on Saturday, 12 December.',
      'The eight-year gap referred to his 2018 appearance at Katika Festival in Nakuru. He had also performed in Nairobi at KICC in 2017.',
      'The advertised line-up brought Afrobeats and amapiano together, with Uncle Waffles, LeeMcKrazy and Heavy-K among the names on the bill. Kenyan singer Nikita Kering was listed too. She later explained why she did not perform.',
      'The prices in the original announcement applied to that December show. General admission was advertised from KSh 3,500. At the other end of the range, a KSh 2 million table for 30 worked out to roughly KSh 66,700 per guest.',
      'Our concert report covers what happened at the venue, including the power interruption and Wizkid’s headline performance.',
    ],
  },
};

export function correctPublicEdition<T extends BlogPostSummary>(post:T,modified?:string|null):T{
  if(!modified||Date.parse(modified)!==Date.parse(post.datePublished))return post;
  if(post.slug==='davido-says-only-wife-chioma-father-and-god-can-tell-him-no-71405db5'&&post.datePublished==='2026-12-15T10:00:44.360Z'&&post.newsCountry==='KE')
    return {...post,newsCountry:'NG'};
  const entry=entries[post.slug];
  if(!entry||entry.published!==post.datePublished||entry.original!==post.headline)return post;
  const card={...post,headline:entry.headline,description:entry.summary,imageAlt:post.imageAlt===entry.original?entry.headline:post.imageAlt};
  if(!('body' in post))return card;
  const full=post as unknown as BlogPost;
  if(full.newsCorrection||full.context?.supersededBy)return post;
  const sources=full.newsSources??[];
  return {...card,dateModified:updated,newsVerification:'attributed',newsCorrection:'16 December 2026. '+entry.note,
    body:full.body.length?entry.body.slice():[],
    newsSources:[...sources,...reports.filter(ref=>!sources.some(source=>source.url===ref.url||source.id===ref.id))],
    context:{relatedSlugs:entry.related,sourceImage:full.context?.sourceImage,eventKey:full.context?.eventKey,storyType:full.context?.storyType}};
}
