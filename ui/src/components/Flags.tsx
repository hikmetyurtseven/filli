import type { Lang } from '@/lib/i18n'

export function FlagTR({ className = 'h-4 w-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 30 20" className={`${className} rounded-[3px] shadow-sm shrink-0`} aria-hidden="true">
      <rect width="30" height="20" fill="#E30A17" />
      <circle cx="10.6" cy="10" r="5" fill="#fff" />
      <circle cx="12" cy="10" r="4" fill="#E30A17" />
      <polygon
        fill="#fff"
        points="18.1,10 16.274,10.635 16.234,12.568 15.066,11.027 13.216,11.588 14.32,10 13.216,8.412 15.066,8.973 16.234,7.432 16.274,9.365"
      />
    </svg>
  )
}

export function FlagEN({ className = 'h-4 w-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 60 40" className={`${className} rounded-[3px] shadow-sm shrink-0`} aria-hidden="true">
      <rect width="60" height="40" fill="#012169" />
      <path d="M0,0 L60,40 M60,0 L0,40" stroke="#fff" strokeWidth="7" />
      <path d="M0,0 L60,40 M60,0 L0,40" stroke="#C8102E" strokeWidth="2.6" />
      <rect x="24" width="12" height="40" fill="#fff" />
      <rect y="14" width="60" height="12" fill="#fff" />
      <rect x="26.5" width="7" height="40" fill="#C8102E" />
      <rect y="16.5" width="60" height="7" fill="#C8102E" />
    </svg>
  )
}

export function LangFlag({ lang, className }: { lang: Lang; className?: string }) {
  return lang === 'tr' ? <FlagTR className={className} /> : <FlagEN className={className} />
}
