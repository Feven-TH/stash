import { SelectionMenu } from '../components/SelectionMenu'
import { useEffect, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Link, useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router-dom'
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  FolderInput,
  Grid2X2,
  Inbox,
  List,
  LoaderCircle,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Tag,
  Trash2,
  X,
} from 'lucide-react'
import { api } from '../api/stash'
import {
  Button,
  ErrorState,
  IconButton,
  Menu,
  MenuItem,
  SkeletonCards,
  useToast,
} from '../components/ui'
import { BookmarkCard } from '../features/bookmarks/BookmarkCard'
import type { BookmarkAction } from '../features/bookmarks/BookmarkCard'
import {
  DeleteBookmarkDialog,
  EditBookmarkDialog,
  OrderDialog,
  OrganizeDialog,
} from '../features/bookmarks/BookmarkDialogs'
import { NamedDialog } from '../features/collections/NamedDialog'
import { useBookmarks, useInvalidateStash, useMemberships, useNamed } from '../hooks/useStash'
import { usePreference } from '../hooks/usePreferences'
import { errorMessage } from '../lib/utils'
import type { WorkspaceContext } from '../layouts/AppLayout'
import type { Bookmark, BookmarkFilters, MetadataStatus, NamedItem, Sort } from '../types'

type View = 'library' | 'inbox' | 'search' | 'collection' | 'tag'
export function LibraryPage({ view = 'library' }: { view?: View }) {
  const { id } = useParams(),
    [params, setParams] = useSearchParams(),
    { openSave } = useOutletContext<WorkspaceContext>()
  const collections = useNamed('buckets'),
    tags = useNamed('tags'),
    navigate = useNavigate(),
    notify = useToast(),
    invalidate = useInvalidateStash()
  const collectionItems = collections.data?.data ?? [],
    tagItems = tags.data?.data ?? []
  const collection = view === 'collection' ? collectionItems.find((c) => c.id === id) : undefined,
    tag = view === 'tag' ? tagItems.find((t) => t.id === id) : undefined
  const [layout, setLayout] = usePreference('stash-layout', 'grid', ['grid', 'list'] as const)
  const [dialog, setDialog] = useState<{
    action: Exclude<BookmarkAction, 'refresh'>
    bookmark: Bookmark
  } | null>(null)
  const [namedDialog, setNamedDialog] = useState<'edit' | 'delete' | null>(null),
    [ordering, setOrdering] = useState(false)
  const searchText = params.get('q') ?? '',
    [debouncedSearch, setDebouncedSearch] = useState(searchText)
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchText), 350)
    return () => clearTimeout(timer)
  }, [searchText])
  const bucketId = view === 'collection' ? id : params.get('bucket_id') || undefined,
    tagId = view === 'tag' ? id : params.get('tag_id') || undefined
  const filters: BookmarkFilters = {
    q: debouncedSearch,
    bucket_id: bucketId,
    tag_id: tagId,
    inbox: view === 'inbox' || params.get('inbox') === 'true',
    metadata_status: (params.get('metadata_status') || undefined) as MetadataStatus | undefined,
    sort: (params.get('sort') || (view === 'collection' ? 'position' : 'created_desc')) as Sort,
    page: Number(params.get('page') || 1),
    limit: 24,
  }
  const bookmarks = useBookmarks(filters)
  const memberships = useMemberships('buckets', collectionItems),
    tagMemberships = useMemberships('tags', tagItems)
  const organizingDisabled =
    collections.isPending ||
    tags.isPending ||
    memberships.isPending ||
    tagMemberships.isPending ||
    !!(collections.error || tags.error || memberships.error || tagMemberships.error)
  const refresh = useMutation({
    mutationFn: (bookmark: Bookmark) => api.refreshBookmark(bookmark.id),
    onSuccess: async () => {
      await invalidate()
      notify('Fresh details are on their way.')
    },
    onError: (e) => notify(errorMessage(e)),
  })
  function update(values: Record<string, string>) {
    // Browser history changes synchronously; React Router renders may be deferred.
    // Use the current URL so consecutive controls never restore an older filter.
    const next = new URLSearchParams(window.location.search)
    Object.entries(values).forEach(([key, value]) => {
      if (value) next.set(key, value)
      else next.delete(key)
    })
    if (!next.get('bucket_id') && view !== 'collection' && next.get('sort') === 'position')
      next.delete('sort')
    next.delete('page')
    setParams(next, { replace: true })
  }
  function action(next: BookmarkAction, bookmark: Bookmark) {
    if (next === 'refresh') refresh.mutate(bookmark)
    else setDialog({ action: next, bookmark })
  }
  const title =
    view === 'inbox'
      ? 'A place to begin.'
      : view === 'search'
        ? 'Find that thing.'
        : view === 'collection'
          ? (collection?.name ?? 'Your collection.')
          : view === 'tag'
            ? tag
              ? `#${tag.name}`
              : 'Your tag.'
            : 'Everything you save.'
  const subtitle =
    view === 'inbox'
      ? 'Your uncollected finds. A little room for possibility.'
      : view === 'search'
        ? 'Something you read. Something you loved. It’s in here.'
        : view === 'collection'
          ? 'A small collection. A world of possibilities.'
          : view === 'tag'
            ? 'Connected by a little common ground.'
            : 'Good ideas, rabbit holes, and things worth coming back to.'
  const total = bookmarks.data?.pagination.total
  const hasFilters = !!(
    searchText ||
    params.get('bucket_id') ||
    params.get('tag_id') ||
    params.get('inbox') ||
    params.get('metadata_status')
  )
  const entity: NamedItem | undefined = collection || tag
  if (
    (view === 'collection' && !collections.isPending && !collections.error && !collection) ||
    (view === 'tag' && !tags.isPending && !tags.error && !tag)
  )
    return (
      <div className="page">
        <ErrorState error={new Error('This collection or tag no longer exists.')} />
        <Link className="text-link" to={view === 'collection' ? '/collections' : '/tags'}>
          Back to {view === 'collection' ? 'collections' : 'tags'}
        </Link>
      </div>
    )
  return (
    <div className="page library-page">
      <section className="page-heading">
        <div>
          <p className="eyebrow">YOUR PERSONAL INTERNET</p>
          <h1>{title}</h1>
          <p className="page-subtitle">{subtitle}</p>
          <p className="bookmark-count">
            {total === undefined ? (
              'Your links, all together'
            ) : (
              <>
                <strong>{total.toLocaleString()}</strong> {total === 1 ? 'bookmark' : 'bookmarks'}
                {hasFilters
                  ? ' found'
                  : view === 'collection' || view === 'tag'
                    ? ' in this little corner'
                    : ' and counting'}
              </>
            )}
          </p>
        </div>
        {entity && (
          <Menu label={`${view === 'collection' ? 'Collection' : 'Tag'} options`}>
            <MenuItem onSelect={() => setNamedDialog('edit')}>
              <Pencil size={16} />
              Rename {view === 'collection' ? 'collection' : 'tag'}
            </MenuItem>
            {collection && (
              <MenuItem onSelect={() => setOrdering(true)}>
                <List size={16} />
                Arrange bookmarks
              </MenuItem>
            )}
            <MenuItem danger onSelect={() => setNamedDialog('delete')}>
              <Trash2 size={16} />
              Delete {view === 'collection' ? 'collection' : 'tag'}
            </MenuItem>
          </Menu>
        )}
      </section>
      <div className="search-field">
        <Search size={20} />
        <input
          aria-label="Search bookmarks"
          type="search"
          placeholder="Search your little corner of the internet…"
          value={searchText}
          maxLength={1000}
          onChange={(e) => update({ q: e.target.value })}
          autoFocus={view === 'search'}
        />
        {searchText ? (
          <IconButton label="Clear search" onClick={() => update({ q: '' })}>
            <X size={17} />
          </IconButton>
        ) : (
          <span className="search-hint">Find a good thing</span>
        )}
      </div>
      <div className="filter-row">
        <div className="filter-pills">
          {view !== 'inbox' && (
            <button
              className={`filter-pill ${!filters.inbox ? 'selected' : ''}`}
              onClick={() => update({ inbox: '' })}
            >
              <BookOpen size={14} />
              All saves
            </button>
          )}
          {view !== 'inbox' && (
            <button
              className={`filter-pill ${filters.inbox ? 'selected' : ''}`}
              onClick={() => update({ inbox: filters.inbox ? '' : 'true' })}
            >
              <Inbox size={15} />
              Inbox
            </button>
          )}
          {view !== 'collection' && (
            <SelectionMenu
              label="Filter by collection"
              value={bucketId ?? ''}
              icon={<FolderInput size={14} />}
              onChange={(value) => update({ bucket_id: value })}
              options={[
                { value: '', label: 'All collections' },
                ...collectionItems.map((item) => ({ value: item.id, label: item.name })),
              ]}
            />
          )}
          {view !== 'tag' && (
            <SelectionMenu
              label="Filter by tag"
              value={tagId ?? ''}
              icon={<Tag size={14} />}
              onChange={(value) => update({ tag_id: value })}
              options={[
                { value: '', label: 'All tags' },
                ...tagItems.map((item) => ({ value: item.id, label: item.name })),
              ]}
            />
          )}
          <SelectionMenu
            label="Filter by metadata status"
            value={filters.metadata_status ?? ''}
            icon={<SlidersHorizontal size={14} />}
            onChange={(value) => update({ metadata_status: value })}
            options={[
              { value: '', label: 'All statuses' },
              { value: 'pending', label: 'Pending' },
              { value: 'processing', label: 'Processing' },
              { value: 'completed', label: 'Ready' },
              { value: 'failed', label: 'Details unavailable' },
            ]}
          />
          {hasFilters && (
            <button
              className="clear-filters"
              onClick={() =>
                update({
                  q: '',
                  bucket_id: '',
                  tag_id: '',
                  inbox: '',
                  metadata_status: '',
                  sort: '',
                })
              }
            >
              Reset
            </button>
          )}
        </div>
      </div>
      {(memberships.error || tagMemberships.error || collections.error || tags.error) && (
        <div className="inline-warning" role="status">
          Some collection or tag labels couldn’t load.{' '}
          <button
            onClick={() => {
              void invalidate()
            }}
          >
            Retry labels
          </button>
        </div>
      )}
      <section className="results-section" aria-label="Saved bookmarks">
        <div className="section-toolbar">
          <h2>
            {view === 'search' || hasFilters
              ? 'Your finds'
              : view === 'inbox'
                ? 'Waiting to be collected'
                : view === 'collection'
                  ? 'In this collection'
                  : 'Recently saved'}
            {bookmarks.isFetching && !bookmarks.isPending && (
              <LoaderCircle className="spin" size={15} aria-label="Updating results" />
            )}
          </h2>
          <div className="view-controls">
            <SelectionMenu
              label="Sort bookmarks"
              value={filters.sort ?? 'created_desc'}
              onChange={(value) => update({ sort: value })}
              options={[
                ...(bucketId ? [{ value: 'position', label: 'Collection order' }] : []),
                { value: 'created_desc', label: 'Newest first' },
                { value: 'created_asc', label: 'Oldest first' },
                { value: 'updated_desc', label: 'Recently updated' },
                { value: 'title_asc', label: 'Title A–Z' },
              ]}
            />
            <div className="view-toggle" role="group" aria-label="Bookmark layout">
              <IconButton
                label="Grid view"
                aria-pressed={layout === 'grid'}
                onClick={() => setLayout('grid')}
              >
                <Grid2X2 size={17} />
              </IconButton>
              <IconButton
                label="List view"
                aria-pressed={layout === 'list'}
                onClick={() => setLayout('list')}
              >
                <List size={19} />
              </IconButton>
            </div>
          </div>
        </div>
        {bookmarks.isPending ? (
          <SkeletonCards />
        ) : bookmarks.isError ? (
          <ErrorState
            error={bookmarks.error}
            retry={() => {
              void bookmarks.refetch()
            }}
          />
        ) : bookmarks.data.data.length ? (
          <>
            <div
              className={`bookmark-grid ${layout === 'list' ? 'bookmark-list' : ''}`}
              aria-busy={bookmarks.isFetching}
            >
              {bookmarks.data.data.map((b) => (
                <BookmarkCard
                  key={`${b.id}-${b.thumbnail_url}`}
                  bookmark={b}
                  collections={memberships.index[b.id]}
                  tags={tagMemberships.index[b.id]}
                  onAction={action}
                  organizingDisabled={organizingDisabled}
                  refreshing={refresh.isPending && refresh.variables?.id === b.id}
                />
              ))}
            </div>
            <div className="pagination">
              <p>
                Showing {((filters.page ?? 1) - 1) * 24 + 1}–
                {Math.min((filters.page ?? 1) * 24, total ?? 0)} of {total?.toLocaleString()}{' '}
                bookmarks
              </p>
              <div>
                <Button
                  variant="secondary"
                  disabled={(filters.page ?? 1) <= 1}
                  onClick={() =>
                    setParams((p) => {
                      p.set('page', String((filters.page ?? 1) - 1))
                      return p
                    })
                  }
                >
                  <ChevronLeft size={16} />
                  <span>Previous</span>
                </Button>
                <Button
                  variant="secondary"
                  disabled={(filters.page ?? 1) * 24 >= (total ?? 0)}
                  onClick={() =>
                    setParams((p) => {
                      p.set('page', String((filters.page ?? 1) + 1))
                      return p
                    })
                  }
                >
                  <span>Next</span>
                  <ChevronRight size={16} />
                </Button>
              </div>
            </div>
          </>
        ) : total && total > 0 && (filters.page ?? 1) > 1 ? (
          <div className="state-box">
            <h2>This page has moved on.</h2>
            <p>Your library changed. Head back to the first page to see your finds.</p>
            <Button onClick={() => update({})}>Back to the first page</Button>
          </div>
        ) : (
          <div className="state-box empty-state">
            <span className="state-icon">
              {hasFilters ? <Search size={29} /> : <BookOpen size={29} />}
            </span>
            <h2>
              {hasFilters
                ? 'Nothing here. Yet.'
                : view === 'inbox'
                  ? 'All finds have a home.'
                  : 'Your next good find starts here.'}
            </h2>
            <p>
              {hasFilters
                ? 'Try a different search or give your filters a little breathing room.'
                : view === 'inbox'
                  ? 'New bookmarks without a collection will land here.'
                  : 'Save an article, a useful tool, or the start of your next rabbit hole.'}
            </p>
            <Button
              onClick={
                hasFilters
                  ? () =>
                      update({
                        q: '',
                        bucket_id: '',
                        tag_id: '',
                        inbox: '',
                        metadata_status: '',
                        sort: '',
                      })
                  : openSave
              }
            >
              {hasFilters ? (
                'Clear filters'
              ) : (
                <>
                  <Plus size={17} />
                  Save your first link
                </>
              )}
            </Button>
          </div>
        )}
      </section>
      {dialog?.action === 'edit' && (
        <EditBookmarkDialog bookmark={dialog.bookmark} onClose={() => setDialog(null)} />
      )}
      {dialog?.action === 'delete' && (
        <DeleteBookmarkDialog bookmark={dialog.bookmark} onClose={() => setDialog(null)} />
      )}
      {dialog?.action === 'organize' && (
        <OrganizeDialog
          bookmark={dialog.bookmark}
          currentCollections={(memberships.index[dialog.bookmark.id] ?? []).map((c) => c.id)}
          currentTags={(tagMemberships.index[dialog.bookmark.id] ?? []).map((t) => t.id)}
          onClose={() => setDialog(null)}
        />
      )}
      {namedDialog && entity && (
        <NamedDialog
          kind={collection ? 'buckets' : 'tags'}
          item={entity}
          deleting={namedDialog === 'delete'}
          onClose={() => setNamedDialog(null)}
          onDeleted={() => navigate(collection ? '/collections' : '/tags')}
        />
      )}
      {ordering && id && <OrderDialog bucketId={id} onClose={() => setOrdering(false)} />}
    </div>
  )
}
