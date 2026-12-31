import { useState } from 'react'
import { Link } from 'react-router-dom'
import { FolderOpen, Hash, Pencil, Plus, Trash2 } from 'lucide-react'
import { Button, ErrorState, Menu, MenuItem, Spinner } from '../components/ui'
import { NamedDialog } from '../features/collections/NamedDialog'
import { useMemberships, useNamed } from '../hooks/useStash'
import { pastel } from '../lib/utils'
import type { EntityKind, NamedItem } from '../types'
export function NamedPage({ kind }: { kind: EntityKind }) {
  const query = useNamed(kind),
    [dialog, setDialog] = useState<{ item?: NamedItem; deleting?: boolean } | null>(null)
  const memberships = useMemberships(kind, query.data?.data),
    isCollections = kind === 'buckets'
  return (
    <div className="page">
      <section className="page-heading">
        <div>
          <p className="eyebrow">YOUR PERSONAL INTERNET</p>
          <h1>{isCollections ? 'A place for every interest.' : 'Follow the little threads.'}</h1>
          <p className="page-subtitle">
            {isCollections
              ? 'Bring your finds together. Let your curiosity lead.'
              : 'Small labels that connect the things you love.'}
          </p>
          <p className="bookmark-count">
            {query.data
              ? `${query.data.data.length} ${isCollections ? 'collections' : 'tags'}`
              : 'Everything in its place'}
          </p>
        </div>
        <Button className="heading-button" onClick={() => setDialog({})}>
          <Plus size={17} />
          New {isCollections ? 'collection' : 'tag'}
        </Button>
      </section>
      <nav className="page-tabs" aria-label="Organization views">
        <Link to="/collections" className={isCollections ? 'active' : ''}>
          <FolderOpen size={17} />
          Collections
        </Link>
        <Link to="/tags" className={!isCollections ? 'active' : ''}>
          <Hash size={17} />
          Tags
        </Link>
      </nav>
      {query.isPending ? (
        <Spinner label={`Gathering your ${isCollections ? 'collections' : 'tags'}…`} />
      ) : query.isError ? (
        <ErrorState
          error={query.error}
          retry={() => {
            void query.refetch()
          }}
        />
      ) : query.data.data.length ? (
        <div className={isCollections ? 'collection-grid' : 'tag-grid'}>
          {query.data.data.map((item, i) => (
            <article className={isCollections ? 'collection-card' : 'tag-card'} key={item.id}>
              <Link
                to={`/${isCollections ? 'collections' : 'tags'}/${item.id}`}
                className="named-card-link"
              >
                {isCollections ? (
                  <div className="collection-art" style={{ backgroundColor: pastel(item.id) }}>
                    <FolderOpen size={58} strokeWidth={1} />
                    <span className="collection-art-small">a collection of good things</span>
                    <span className="collection-art-circle" />
                  </div>
                ) : (
                  <span className="tag-art" style={{ backgroundColor: pastel(item.id) }}>
                    <Hash size={24} />
                  </span>
                )}
                <div className="named-card-copy">
                  <h2>{item.name}</h2>
                  <p>
                    {memberships.queries[i]?.isPending
                      ? 'Counting your finds…'
                      : memberships.queries[i]?.isError
                        ? 'Count unavailable'
                        : `${memberships.queries[i]?.data?.length ?? 0} bookmarks`}
                  </p>
                </div>
              </Link>
              <Menu label={`Options for ${item.name}`}>
                <MenuItem onSelect={() => setDialog({ item })}>
                  <Pencil size={16} />
                  Rename {isCollections ? 'collection' : 'tag'}
                </MenuItem>
                <MenuItem danger onSelect={() => setDialog({ item, deleting: true })}>
                  <Trash2 size={16} />
                  Delete {isCollections ? 'collection' : 'tag'}
                </MenuItem>
              </Menu>
            </article>
          ))}
        </div>
      ) : (
        <div className="state-box empty-state">
          <span className="state-icon">
            {isCollections ? <FolderOpen size={30} /> : <Hash size={30} />}
          </span>
          <h2>{isCollections ? 'Make room for your interests.' : 'Start a little thread.'}</h2>
          <p>
            {isCollections
              ? 'A reading list, a new project, a never-ending obsession. Give it a collection.'
              : 'Add a tag, then assign it to bookmarks from their Organize menu.'}
          </p>
          <Button onClick={() => setDialog({})}>
            <Plus size={17} />
            Create your first {isCollections ? 'collection' : 'tag'}
          </Button>
        </div>
      )}
      {dialog && (
        <NamedDialog
          kind={kind}
          item={dialog.item}
          deleting={dialog.deleting}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  )
}
