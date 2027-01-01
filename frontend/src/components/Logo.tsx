import { Bookmark } from 'lucide-react'
export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="logo">
      <span className="logo-mark">
        <Bookmark size={23} strokeWidth={2.5} />
      </span>
      {!compact && (
        <span>
          stash<span className="logo-dot">.</span>
        </span>
      )}
    </span>
  )
}
