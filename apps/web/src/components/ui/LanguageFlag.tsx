// A flag for each of the app's languages, drawn simply enough to read at icon size: English with
// the British flag (the app writes British English) and Portuguese with Brazil's (the app writes
// Brazilian Portuguese).

import { useId, type ReactNode } from 'react';
import type { Language } from '../../i18n/languages';

export function LanguageFlag({ lang, className = '' }: { lang: Language; className?: string }) {
  // An id for the British flag's clip, without the characters useId may give that url() can't take.
  const id = `flag${useId().replace(/[^\w-]/g, '')}`;
  return (
    <svg
      viewBox="0 0 30 20"
      preserveAspectRatio="xMidYMid slice"
      className={`overflow-hidden rounded-[3px] ring-1 ring-black/15 ${className}`}
      aria-hidden
    >
      {FLAGS[lang](id)}
    </svg>
  );
}

const FLAGS: Record<Language, (id: string) => ReactNode> = {
  en: (id) => (
    // The Union Flag, its 2:1 cut to the frame's 3:2.
    <g transform="translate(-5 0) scale(0.6667)">
      <clipPath id={`${id}t`}>
        <path d="M30,15 h30 v15 z v15 h-30 z h-30 v-15 z v-15 h30 z" />
      </clipPath>
      <rect width="60" height="30" fill="#012169" />
      <path d="M0,0 L60,30 M60,0 L0,30" stroke="#fff" strokeWidth="6" />
      <path d="M0,0 L60,30 M60,0 L0,30" clipPath={`url(#${id}t)`} stroke="#C8102E" strokeWidth="4" />
      <path d="M30,0 v30 M0,15 h60" stroke="#fff" strokeWidth="10" />
      <path d="M30,0 v30 M0,15 h60" stroke="#C8102E" strokeWidth="6" />
    </g>
  ),
  de: () => (
    <>
      <rect width="30" height="6.67" fill="#000" />
      <rect y="6.67" width="30" height="6.67" fill="#DD0000" />
      <rect y="13.33" width="30" height="6.67" fill="#FFCE00" />
    </>
  ),
  es: () => (
    <>
      <rect width="30" height="20" fill="#AA151B" />
      <rect y="5" width="30" height="10" fill="#F1BF00" />
    </>
  ),
  fr: () => (
    <>
      <rect width="10" height="20" fill="#002654" />
      <rect x="10" width="10" height="20" fill="#fff" />
      <rect x="20" width="10" height="20" fill="#ED2939" />
    </>
  ),
  it: () => (
    <>
      <rect width="10" height="20" fill="#009246" />
      <rect x="10" width="10" height="20" fill="#fff" />
      <rect x="20" width="10" height="20" fill="#CE2B37" />
    </>
  ),
  pt: () => (
    <>
      <rect width="30" height="20" fill="#009C3B" />
      <path d="M15 2.6 L27 10 L15 17.4 L3 10 Z" fill="#FFDF00" />
      <circle cx="15" cy="10" r="4.6" fill="#002776" />
      <path d="M10.6 8.9 Q15 7.6 19.4 10.4" stroke="#fff" strokeWidth="0.9" fill="none" />
    </>
  ),
};
