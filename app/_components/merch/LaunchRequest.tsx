'use client';

import {SITE} from '@/lib/site';
import {useMessages} from '@/ui/i18n/LanguageProvider';
import {commerceMessages} from '@/ui/i18n/catalogues/commerce';

export function LaunchRequest({product, className}: {product: {id: string; name: string}; className: string}) {
  const t = useMessages(commerceMessages);
  const subject = t('design.notify') + ' · ' + product.name;
  const body = t('design.request', {name: product.name}) + '\n' + SITE.domain + '/shop/' + encodeURIComponent(product.id);
  return <a className={className} href={'mailto:' + SITE.email + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body)}>
    {t('design.notify')} <span aria-hidden="true">✉</span>
  </a>;
}
