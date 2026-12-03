'use client';
import type {ReactNode} from 'react';
import {OriginalContent} from '@/ui/i18n/OriginalContent';
import {useInterfaceLanguage} from '@/ui/i18n/LanguageProvider';

/** Base language of a BCP 47 tag ("en-KE" → "en"). */
export const baseLanguage=(tag:string)=>tag.trim().toLowerCase().split(/[-_]/)[0]||'en';

/**
 * Story text in its own language. The "shown in its original language"
 * notice appears only when that language differs from the reader's interface
 * language, so English readers of an English story never see it.
 */
export default function StoryOriginal({children,language='en-KE'}:{children:ReactNode;language?:string}){
  const {locale}=useInterfaceLanguage();
  return <OriginalContent language={language} disclose={baseLanguage(locale)!==baseLanguage(language)}>{children}</OriginalContent>;
}
