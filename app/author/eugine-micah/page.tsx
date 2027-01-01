import {RenderedPage} from '@/app/_components/RenderedPage';
import {JsonLd} from '@/app/_components/JsonLd';
import {metadataForPathDynamic} from '@/app/_lib/seo';
import {structuredDataForPath} from '@/app/_lib/jsonld';
import {PresenterProfile} from '@/ui/components/PresenterProfiles';
import {requestTime} from '@/lib/server/request-time';
import {publicDynamicRelease,privateHostProjection,privateHostMetadata} from '@/lib/server/public-dynamic-renderer-projection';
const PATH='/author/eugine-micah';
export const dynamic='force-dynamic';
export async function generateMetadata(){return publicDynamicRelease?privateHostMetadata(PATH):metadataForPathDynamic(PATH)}
export default function Page(){if(publicDynamicRelease){const v=privateHostProjection(PATH);return <><JsonLd data={structuredDataForPath(PATH)}/><div className="public-page" data-public-dynamic-release={publicDynamicRelease} data-public-dynamic-path={PATH}><PresenterProfile lucy={false} content={v.published} events={v.events} initialNow={requestTime()}/></div></>};return <><JsonLd data={structuredDataForPath(PATH)}/><RenderedPage pathName={PATH}/></>}
