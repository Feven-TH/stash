import { useState } from 'react'
import {
  Bookmark as BookmarkIcon,
  Code2,
  ExternalLink,
  FileText,
  FolderInput,
  Image,
  LoaderCircle,
  Pencil,
  Play,
  RefreshCw,
  Trash2,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { Menu, MenuItem } from '../../components/ui'
import { domain, pastel, relativeDate, safeURL } from '../../lib/utils'
import type { Bookmark, NamedItem } from '../../types'
export type BookmarkAction = 'edit' | 'organize' | 'delete' | 'refresh'
export function BookmarkCard({
  bookmark,
  collections = [],
  tags = [],
  onAction,
  organizingDisabled,
  refreshing,
}: {
  bookmark: Bookmark
  collections?: NamedItem[]
  tags?: NamedItem[]
  onAction: (action: BookmarkAction, bookmark: Bookmark) => void
  organizingDisabled?: boolean
  refreshing?: boolean
}) {
  const [brokenImage, setBrokenImage] = useState(false),
    [brokenFavicon, setBrokenFavicon] = useState(false)
  const host = domain(bookmark.url),
    href = safeURL(bookmark.url),
    image = safeURL(bookmark.thumbnail_url)
  const hiddenLabels = Math.max(0, collections.length - 2) + Math.max(0, tags.length - 2)
  const pending = ['pending', 'processing'].includes(bookmark.metadata_status)
  const Fallback = host.includes('github.com')
    ? Code2
    : host.includes('youtube.com') || host.includes('vimeo.com')
      ? Play
      : host.includes('figma.com') || host.includes('dribbble.com')
        ? Image
        : FileText
  const favicon = href ? `${new URL(href).origin}/favicon.ico` : undefined
  return (
    <article className="bookmark-card">
      <a
        className="bookmark-open"
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Open ${bookmark.title || host} (new tab)`}
      >
        <div className="bookmark-visual" style={{ backgroundColor: pastel(bookmark.id) }}>
          {image && !brokenImage ? (
            <img
              className="thumbnail"
              src={image}
              loading="lazy"
              alt=""
              referrerPolicy="no-referrer"
              onError={() => setBrokenImage(true)}
            />
          ) : (
            <div className="thumbnail-fallback">
              <span className="fallback-orbit" />
              <Fallback size={44} strokeWidth={1.3} />
              <span className="fallback-source">{host.split('.')[0]}</span>
            </div>
          )}
          <span className="open-indicator">
            <ExternalLink size={16} />
          </span>
        </div>
        <div className="bookmark-copy">
          <span className="bookmark-source">
            {favicon && !brokenFavicon ? (
              <img
                src={favicon}
                alt=""
                loading="lazy"
                referrerPolicy="no-referrer"
                onError={() => setBrokenFavicon(true)}
              />
            ) : (
              <span className="source-initial">{host[0]?.toUpperCase()}</span>
            )}
            {host}
          </span>
          <h3>{bookmark.title || (pending ? 'A new find, taking shape.' : host)}</h3>
          {bookmark.description && <p>{bookmark.description}</p>}
        </div>
      </a>
      <div className="bookmark-labels">
        {collections.slice(0, 2).map((c) => (
          <Link className="card-label collection-label" to={`/collections/${c.id}`} key={c.id}>
            <BookmarkIcon size={11} />
            {c.name}
          </Link>
        ))}
        {tags.slice(0, 2).map((t) => (
          <Link className="card-label" to={`/tags/${t.id}`} key={t.id}>
            #{t.name}
          </Link>
        ))}
        {hiddenLabels > 0 && <span className="card-label">+{hiddenLabels}</span>}
      </div>
      <footer className="bookmark-footer">
        <span className={`bookmark-date ${pending ? 'metadata-pending' : ''}`}>
          {pending ? (
            <>
              <LoaderCircle size={12} className="spin" />
              Gathering details
            </>
          ) : bookmark.metadata_status === 'failed' ? (
            'Link saved · details unavailable'
          ) : (
            relativeDate(bookmark.created_at)
          )}
        </span>
        <Menu label={`Options for ${bookmark.title || host}`}>
          <MenuItem onSelect={() => onAction('edit', bookmark)}>
            <Pencil size={16} />
            Edit bookmark
          </MenuItem>
          <MenuItem disabled={organizingDisabled} onSelect={() => onAction('organize', bookmark)}>
            <FolderInput size={16} />
            Organize
          </MenuItem>
          <MenuItem disabled={pending || refreshing} onSelect={() => onAction('refresh', bookmark)}>
            <RefreshCw size={16} />
            Refresh details
          </MenuItem>
          <MenuItem danger onSelect={() => onAction('delete', bookmark)}>
            <Trash2 size={16} />
            Delete bookmark
          </MenuItem>
        </Menu>
      </footer>
    </article>
  )
}
