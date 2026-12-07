'use client';
import {useMessages} from '@/ui/i18n/LanguageProvider';
import {commerceMessages} from '@/ui/i18n/catalogues/commerce';
import {type StudioTile} from '@/data/generated-merch';
import {getColourPreview,type GalleryTile} from '@/data/merch-gallery';
import {useId} from 'react';
import {getOfficialMerchImage} from '@/data/official-merch';
/** `fit="cover"` fills a fixed-ratio card frame edge to edge (no letterbox);
 * the default `contain` keeps the whole garment visible in galleries and zoom. */
export default function GeneratedProductImage({id='ugt-oversized-tee',colour,tile:provided,fit='contain',priority=false}:{id?:string;colour?:string;tile?:StudioTile;fit?:'contain'|'cover';priority?:boolean}){
 const t=useMessages(commerceMessages);
 const clipId='studio-'+useId().replaceAll(':','');
 const official=getOfficialMerchImage(id,colour)||getOfficialMerchImage(id);
 if(official)return <img data-studio-product={id} data-example-colour={official.colour} data-gallery-kind="product" src={official.src} width={512} height={512}
   alt={t('image.generated',{kind:t('image.mockup'),id:id.replace(/^(?:cb|ugt)-/,'').replaceAll('-',' '),colour:official.colour})} loading={priority?'eager':'lazy'} fetchPriority={priority?'high':undefined}
   decoding="async" style={{display:'block',width:'100%',height:'100%',objectFit:fit}}/>;
 const tile=provided||getColourPreview(id,colour||'Black');if(!tile)return null;
 const kind=(tile as Partial<GalleryTile>).kind;
 if(tile.presentation==='mannequin')return <img data-studio-product={id} data-example-colour={tile.colour} data-gallery-kind={kind||'product'} data-mannequin-product={id} src={tile.sheet} width={tile.tileWidth} height={tile.tileHeight} alt={t('image.generated',{kind:t('image.mannequin'),id:id.replace(/^(?:cb|ugt)-/,'').replaceAll('-',' '),colour:tile.colour})} loading="lazy" decoding="async" style={{display:'block',width:'100%',height:'100%',objectFit:fit}}/>;
 return <svg data-studio-product={id} data-example-colour={tile.colour} data-gallery-kind={kind||'product'} viewBox={`0 0 ${tile.tileWidth} ${tile.tileHeight}`} role="img" aria-label={t(tile.source==='generated'?'image.generated':'image.supplied',{kind:kind==='eugine'?t('image.eugine'):kind==='lucy'?t('image.lucy'):kind==='detail'?t('image.detail'):t('image.mockup'),id:id.replace(/^(?:cb|ugt)-/,'').replaceAll('-',' '),colour:tile.colour})} preserveAspectRatio={fit==='cover'?'xMidYMid slice':'xMidYMid meet'} style={{display:'block',width:'100%',height:'100%',overflow:'hidden'}}><defs><clipPath id={clipId}><rect width={tile.tileWidth} height={tile.tileHeight}/></clipPath></defs><image clipPath={`url(#${clipId})`} href={tile.sheet} x={-tile.left} y={-tile.top} width={tile.width} height={tile.height}/></svg>;
}
