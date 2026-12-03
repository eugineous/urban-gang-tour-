// Cached public reads (coalesced through microcache so a cache miss under load
// is one query). Only published, fully rendered issues; the projection carries
// no storage keys and no buyer data.
import {hasDb} from '../db';
import {cached} from '../microcache';
import {isIssueId,publicIssue,type MagazineIssue,type MagazinePublicIssue} from '@/lib/shared/magazine';
import {listPublishedIssues} from './store';

export async function publishedIssues():Promise<MagazineIssue[]>{
 if(!hasDb())return [];
 return cached('magazine-published',30_000,()=>listPublishedIssues());
}
export async function publishedIssueList():Promise<MagazinePublicIssue[]>{return (await publishedIssues()).map(publicIssue)}
export async function publishedIssue(id:string):Promise<MagazineIssue|null>{
 if(!isIssueId(id))return null;
 return (await publishedIssues()).find(issue=>issue.id===id)??null;
}
