'use client';
import {useEffect} from 'react';
import {enhanceReveal} from '@/ui/lib/home-motion';

/**
 * Renders nothing. After hydration it adds a once-only scroll reveal to the cards inside
 * the server-rendered element marked data-reveal-scope={scope}. Content is never hidden
 * before this runs (see enhanceReveal), so the page reads the same with JavaScript off.
 */
export default function Reveal({scope,selector='[data-reveal]'}:{scope:string;selector?:string}){
  useEffect(()=>{
    const root=document.querySelector(`[data-reveal-scope="${scope}"]`);
    return root?enhanceReveal(root,selector):undefined;
  },[scope,selector]);
  return null;
}
