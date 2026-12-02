import {RenderedPage} from '@/app/_components/RenderedPage';
import {JsonLd} from '@/app/_components/JsonLd';
import {metadataForPathDynamic} from '@/app/_lib/seo';
import {structuredDataForPath} from '@/app/_lib/jsonld';
import AuthorStories from '../_stories/AuthorStories';
const PATH='/author/eugine-micah';
export const dynamic='force-dynamic';
export async function generateMetadata(){return metadataForPathDynamic(PATH)}
export default function Page(){return <><JsonLd data={structuredDataForPath(PATH)}/><RenderedPage pathName={PATH}/><AuthorStories author="eugine-micah"/></>}
