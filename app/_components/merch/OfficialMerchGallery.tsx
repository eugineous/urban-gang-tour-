'use client';

import {createContext, useContext, useState, type ReactNode} from 'react';
import {getOfficialMerchDesign, getOfficialMerchImage, merchVariantColour} from '@/data/official-merch';
import {useMessages} from '@/ui/i18n/LanguageProvider';
import {commerceMessages} from '@/ui/i18n/catalogues/commerce';
import GeneratedProductImage from './GeneratedProductImage';
import MerchZoom from './MerchZoom';
import styles from './OfficialMerchShop.module.css';

const OrderVariantContext = createContext<{variant: string; setVariant: (variant: string) => void} | null>(null);

export function MerchOrderVariantProvider({children}: {children: ReactNode}) {
  const [variant, setVariant] = useState('');
  return <OrderVariantContext.Provider value={{variant, setVariant}}>{children}</OrderVariantContext.Provider>;
}

export function useMerchOrderVariant() {
  return useContext(OrderVariantContext);
}

type GalleryProps = {
  id: string;
  name: string;
  colours: readonly string[];
  orderColours?: readonly string[];
  colour?: string;
};

export default function OfficialMerchGallery({id, name, colours, orderColours, colour}: GalleryProps) {
  const variant = useMerchOrderVariant()?.variant || '';
  return <ColourGallery key={variant || colour} id={id} name={name} colours={colours} orderColours={orderColours}
    colour={merchVariantColour(variant) || colour}/>;
}

function ColourGallery({id, name, colours, orderColours, colour}: GalleryProps) {
  const t = useMessages(commerceMessages);
  const [preview, setPreview] = useState<string>();
  const [zoom, setZoom] = useState(false);
  const defaultColour = orderColours?.find(option => getOfficialMerchImage(id, option)) || colours[0];
  const active = (preview || (colour ? getOfficialMerchImage(id, colour)?.colour : undefined) || defaultColour);
  const note = orderColours ? t('image.mockup') : t('gallery.previewNote');
  const previewOnly = orderColours && !orderColours.some(option => option.toLowerCase() === active.toLowerCase());
  const renderImage = (priority = false) => <GeneratedProductImage id={id} colour={active} priority={priority}/>;

  return <section className={styles.gallery} aria-label={t('gallery.images')}>
    <button type="button" className={`${styles.detailImage} ${styles.zoomTrigger}`} aria-label={t('gallery.enlarge', {name})} onClick={() => setZoom(true)}>
      {renderImage(true)}
      <span>{t('gallery.tap')}</span>
    </button>
    <div className={styles.views} role="group" aria-label={t('gallery.previewColours')}>
      {colours.map(option => <button type="button" key={option} lang="en-KE" aria-pressed={active === option}
        onClick={() => setPreview(option)}>{option}</button>)}
    </div>
    <p className={styles.imageNote} aria-live="polite">
      <span lang="en-KE">{active}.</span> {note}{previewOnly ? ' '+t('gallery.colourPreviewOnly') : orderColours?.length && colour?.toLowerCase() !== active.toLowerCase() ? ' '+t('gallery.chooseOrderColour') : ''}
    </p>
    {zoom && <MerchZoom title={`${name} · ${active}`} note={note} onClose={() => setZoom(false)}>{renderImage()}</MerchZoom>}
  </section>;
}

export function OfficialMerchOrderGallery({id, name, variants}: {id:string; name:string; variants: readonly {label: string; stock?: number|null}[]}) {
  const design = getOfficialMerchDesign(id);
  const orderColours = [...new Set(variants.map(variant => merchVariantColour(variant.label)))];
  return design ? <OfficialMerchGallery id={id} name={name} colours={design.colours}
    orderColours={orderColours} colour={variants.length === 1 ? merchVariantColour(variants[0].label) : undefined}/> : null;
}
