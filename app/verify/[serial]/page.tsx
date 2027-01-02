import {DocumentLabel} from '@/app/_components/PrintDocumentButton';
import LanguageChooser from '@/app/_components/LanguageChooser';
import {MessageText} from '@/ui/i18n/MessageText';
import {documentsMessages} from '@/ui/i18n/catalogues/documents';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getDocumentBySerial, DOC_TYPES, isOperationalDoc } from '@/lib/server/docgen';

// Older serials are predictable human reference numbers, NOT confidential
// credentials. Do not disclose pupil or school details via these references.
// New school certificate issuance uses a distinct opaque verification design.
export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
 title:'Verify Document | Urban Gang Tour',
 description:'Check an Urban Gang Tour document reference.',
 robots:{index:false,follow:false},
 referrer:'no-referrer',
};
const SERIAL_RE=/^UGT-[A-Z]{2,6}-\d{2}-\d{3,6}$/;
const SCHOOL_SENSITIVE=new Set(['certw','certp','spass','rel','cons']);
const fmtDate=(v:string|null)=>{
 if(!v)return '';
 const d=new Date(v);
 return Number.isNaN(d.getTime())?'':d.toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric',timeZone:'Africa/Nairobi'});
};
async function lookup(serial:string){
 // Verification is a read-only request: no ensure-schema or database DDL.
 try{return {kind:'ready' as const,doc:await getDocumentBySerial(serial)};}
 catch{return {kind:'unavailable' as const};}
}
export default async function VerifyPage({params}:{params:Promise<{serial:string}>}){
 const {serial:rawSerial}=await params;
 let serial:string;
 try{serial=decodeURIComponent(rawSerial||'').toUpperCase();}catch{notFound();}
 if(!SERIAL_RE.test(serial))notFound();
 const result=await lookup(serial);
 if(result.kind==='unavailable')return <section className="document-stage"><article className="document-card"><h1>Verification temporarily unavailable</h1><p role="status">The document record could not be checked. This is not a finding that it is invalid or missing. Please retry later or contact <a href="mailto:admin@urbangangtour.co.ke">admin@urbangangtour.co.ke</a>.</p><a className="button" href="/">Back to Urban Gang Tour</a></article></section>;
 const doc=result.doc;
 if(!doc||isOperationalDoc(doc.type))notFound();
 const sensitive=SCHOOL_SENSITIVE.has(doc.type),voided=doc.status==='void';
 const complete=doc.status==='final'&&(!sensitive||!!doc.pdf_url&&!!doc.png_url);
 const verified=complete&&!sensitive;
 const typeLabel=DOC_TYPES[doc.type]?.label||doc.type;
 const rows:Array<[string,string]>=[['Document type',typeLabel],['Serial number',doc.serial]];
 if(!sensitive){
  rows.push(['Issued to',doc.issued_to||'-']);
  if(doc.event)rows.push(['Event / Reference',doc.event]);
  rows.push(['Date issued',fmtDate(doc.created_at)]);
  if(voided&&doc.void_reason)rows.push(['Void reason',doc.void_reason]);
 }
 return <section className="document-stage"><div className="no-print"><LanguageChooser path="/documents"/></div><article className="document-card">
 <a className="document-brand" href="/"><img src="/assets/ugt-logo.png" alt="Urban Gang Tour" width={72}/><span><MessageText catalogue={documentsMessages} message="copy.document_verification"/></span></a>
 <p className={`document-status ${verified?'valid':voided?'void':''}`} role="status">{voided?<MessageText catalogue={documentsMessages} message="copy.document_cancelled"/>:verified?<MessageText catalogue={documentsMessages} message="copy.verified_document"/>:complete?'Legacy document record found':'Verification incomplete'}</p>
 <h1>{typeLabel}</h1>
 <p>{voided?<MessageText catalogue={documentsMessages} message="copy.this_document_is_no_longer_valid"/>:verified?<MessageText catalogue={documentsMessages} message="copy.this_document_matches_our_official_records"/>:complete?'Contact the issuer to confirm the document contents. Personal details and original documents are not displayed on this legacy reference page.':'The stored record does not yet establish completed issuance. Contact the issuer before relying on the document.'}</p>
 <dl className="document-details">{rows.map(([k,v])=><div key={k}><dt><DocumentLabel label={k}/></dt><dd lang="en-KE">{v}</dd></div>)}</dl>
 <p className="document-note">{sensitive?'For privacy, confirm personal details directly with ':<span lang="en-KE">Check these details against the document in your hand. If they differ, contact </span>}<a href="mailto:admin@urbangangtour.co.ke"><span lang="en-KE">admin@urbangangtour.co.ke</span></a><MessageText catalogue={documentsMessages} message="copy."/></p>
 <a className="button" href="/"><MessageText catalogue={documentsMessages} message="copy.back_to_urban_gang_tour"/></a></article></section>;
}
