import { useState } from 'react'
import type { FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, BookmarkPlus, GripVertical } from 'lucide-react'
import { api, allBookmarks } from '../../api/stash'
import { Button, ErrorState, FormError, Modal, Spinner, useToast } from '../../components/ui'
import { NamedPicker } from '../../components/SelectionMenu'
import { useInvalidateStash } from '../../hooks/useStash'
import { domain, errorMessage } from '../../lib/utils'
import type { Bookmark } from '../../types'

export function SaveDialog({ onClose }: { onClose: () => void }) {
  const [url, setURL] = useState(''),
    [title, setTitle] = useState(''),
    [tagIDs, setTagIDs] = useState<string[]>([]),
    [bucketIDs, setBucketIDs] = useState<string[]>([]),
    [creatingTag, setCreatingTag] = useState(false),
    [creatingBucket, setCreatingBucket] = useState(false)
  const invalidate = useInvalidateStash(),
    notify = useToast()
  const mutation = useMutation({
    mutationFn: () =>
      api.createBookmark({
        url: url.trim(),
        ...(title.trim() ? { title: title.trim() } : {}),
        tag_ids: tagIDs,
        ...(bucketIDs[0] ? { bucket_id: bucketIDs[0] } : {}),
      }),
    onSuccess: async () => {
      await invalidate()
      notify('Link saved. A little more internet, all yours.')
      onClose()
    },
  })
  function submit(e: FormEvent) {
    e.preventDefault()
    if (!creatingTag && !creatingBucket) mutation.mutate()
  }
  return (
    <Modal
      title="A good find? Stash it."
      description="Save a link now. We’ll gather the details for you."
      onClose={onClose}
    >
      <form onSubmit={submit} className="form-stack">
        <label>
          Link
          <input
            autoFocus
            type="url"
            name="url"
            required
            maxLength={8192}
            placeholder="https://something-worth-keeping.com"
            value={url}
            onChange={(e) => setURL(e.target.value)}
          />
        </label>
        <label>
          Title <span className="optional">optional</span>
          <input
            name="title"
            maxLength={2000}
            placeholder="Give it a name, or let us find one"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <NamedPicker
          kind="buckets"
          selected={bucketIDs}
          onCreatingChange={setCreatingBucket}
          onChange={setBucketIDs}
          disabled={mutation.isPending}
        />
        <NamedPicker
          kind="tags"
          selected={tagIDs}
          onCreatingChange={setCreatingTag}
          onChange={setTagIDs}
          multiple
          disabled={mutation.isPending}
        />
        <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
        <div className="modal-actions">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={creatingTag || creatingBucket} loading={mutation.isPending}>
            <BookmarkPlus size={18} />
            Save link
          </Button>
        </div>
      </form>
    </Modal>
  )
}
export function EditBookmarkDialog({
  bookmark,
  onClose,
}: {
  bookmark: Bookmark
  onClose: () => void
}) {
  const client = useQueryClient()
  // Capture membership once when opening the editor. New inline tags must not
  // remount the form or replace its unsaved local selections as queries refresh.
  const initial = useQuery({
    queryKey: ['memberships', 'bookmark-tags', bookmark.id],
    gcTime: 0,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const tags = await client.fetchQuery({
        queryKey: ['tags'],
        queryFn: ({ signal }) => api.named('tags', signal),
        staleTime: 60000,
      })
      const matches = await Promise.all(
        tags.data.map(async (tag) => {
          const members = await client.fetchQuery({
            queryKey: ['memberships', 'tags', tag.id],
            queryFn: ({ signal }) => allBookmarks({ tag_id: tag.id }, signal),
            staleTime: 60000,
          })
          return members.some((item) => item.id === bookmark.id) ? tag.id : null
        }),
      )
      return matches.filter((id): id is string => id !== null)
    },
  })
  if (initial.isPending)
    return (
      <Modal title="Edit bookmark" onClose={onClose}>
        <Spinner label="Loading tags…" />
      </Modal>
    )
  if (initial.isError)
    return (
      <Modal title="Edit bookmark" onClose={onClose}>
        <ErrorState error={initial.error} retry={() => void initial.refetch()} />
      </Modal>
    )
  return <BookmarkEditor bookmark={bookmark} initialTags={initial.data} onClose={onClose} />
}

function BookmarkEditor({
  bookmark,
  initialTags,
  onClose,
}: {
  bookmark: Bookmark
  initialTags: string[]
  onClose: () => void
}) {
  const [tagIDs, setTagIDs] = useState(initialTags)
  const [creatingTag, setCreatingTag] = useState(false)
  const tagsChanged = [...tagIDs].sort().join() !== [...initialTags].sort().join()
  const [title, setTitle] = useState(bookmark.title ?? ''),
    [description, setDescription] = useState(bookmark.description ?? '')
  const invalidate = useInvalidateStash(),
    notify = useToast()
  const changed =
    tagsChanged || title !== (bookmark.title ?? '') || description !== (bookmark.description ?? '')
  const mutation = useMutation({
    mutationFn: () =>
      api.editBookmark(bookmark.id, {
        ...(tagsChanged ? { tag_ids: tagIDs } : {}),
        ...(title !== (bookmark.title ?? '') ? { title: title || null } : {}),
        ...(description !== (bookmark.description ?? '')
          ? { description: description || null }
          : {}),
      }),
    onSuccess: async () => {
      await invalidate()
      notify('Bookmark updated.')
      onClose()
    },
  })
  return (
    <Modal
      title="Make it your own."
      description="Your edits stay yours, even when metadata refreshes."
      onClose={onClose}
    >
      <form
        className="form-stack"
        onSubmit={(e) => {
          e.preventDefault()
          if (!creatingTag) mutation.mutate()
        }}
      >
        <div className="url-preview">{bookmark.url}</div>
        <label>
          Title
          <input
            autoFocus
            value={title}
            maxLength={2000}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={domain(bookmark.url)}
          />
        </label>
        <label>
          Description
          <textarea
            rows={4}
            value={description}
            maxLength={10000}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What makes this worth saving?"
          />
        </label>
        <NamedPicker
          kind="tags"
          selected={tagIDs}
          onCreatingChange={setCreatingTag}
          onChange={setTagIDs}
          multiple
          disabled={mutation.isPending}
        />
        <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
        <div className="modal-actions">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!changed || creatingTag} loading={mutation.isPending}>
            Save changes
          </Button>
        </div>
      </form>
    </Modal>
  )
}
export function DeleteBookmarkDialog({
  bookmark,
  onClose,
}: {
  bookmark: Bookmark
  onClose: () => void
}) {
  const invalidate = useInvalidateStash(),
    notify = useToast()
  const mutation = useMutation({
    mutationFn: () => api.deleteBookmark(bookmark.id),
    onSuccess: async () => {
      await invalidate()
      notify('Bookmark deleted.')
      onClose()
    },
  })
  return (
    <Modal
      title="Let this one go?"
      description="This bookmark will be removed from your library and all its collections. This can’t be undone."
      onClose={onClose}
    >
      <p className="delete-preview">{bookmark.title || domain(bookmark.url)}</p>
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <div className="modal-actions">
        <Button variant="ghost" onClick={onClose}>
          Keep bookmark
        </Button>
        <Button variant="danger" loading={mutation.isPending} onClick={() => mutation.mutate()}>
          Delete bookmark
        </Button>
      </div>
    </Modal>
  )
}
export function OrganizeDialog({
  bookmark,
  currentCollections,
  currentTags,
  onClose,
}: {
  bookmark: Bookmark
  currentCollections: string[]
  currentTags: string[]
  onClose: () => void
}) {
  const [selectedCollections, setCollections] = useState(new Set(currentCollections)),
    [selectedTags, setTags] = useState(new Set(currentTags))
  const [creatingTag, setCreatingTag] = useState(false),
    [creatingBucket, setCreatingBucket] = useState(false)
  const invalidate = useInvalidateStash(),
    notify = useToast()
  const mutation = useMutation({
    mutationFn: async () => {
      await api.editBookmark(bookmark.id, {
        bucket_ids: [...selectedCollections],
        tag_ids: [...selectedTags],
      })
      await invalidate()
    },
    onSuccess: () => {
      notify('Everything in its place.')
      onClose()
    },
  })
  return (
    <Modal
      title="A place for every find."
      description="Add this bookmark to as many collections and tags as you like."
      onClose={onClose}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!creatingTag && !creatingBucket) mutation.mutate()
        }}
        className="form-stack"
      >
        <NamedPicker
          kind="buckets"
          onCreatingChange={setCreatingBucket}
          selected={[...selectedCollections]}
          onChange={(ids) => setCollections(new Set(ids))}
          multiple
          disabled={mutation.isPending}
        />
        <NamedPicker
          kind="tags"
          onCreatingChange={setCreatingTag}
          selected={[...selectedTags]}
          onChange={(ids) => setTags(new Set(ids))}
          multiple
          disabled={mutation.isPending}
        />
        <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
        <div className="modal-actions">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={creatingTag || creatingBucket} loading={mutation.isPending}>
            Save organization
          </Button>
        </div>
      </form>
    </Modal>
  )
}
export function OrderDialog({ bucketId, onClose }: { bucketId: string; onClose: () => void }) {
  const query = useQuery({
    queryKey: ['collection-order', bucketId],
    queryFn: ({ signal }) => allBookmarks({ bucket_id: bucketId, sort: 'position' }, signal),
    staleTime: 0,
  })
  return (
    <Modal
      title="Just the right order."
      description="Move your bookmarks up or down. Your collection’s order is saved for everyone who uses this account."
      onClose={onClose}
      wide
    >
      {query.isPending ? (
        <Spinner label="Loading the full collection…" />
      ) : query.isError ? (
        <ErrorState
          error={query.error}
          retry={() => {
            void query.refetch()
          }}
        />
      ) : (
        <OrderEditor
          key={query.data.map((b) => b.id).join(',')}
          initial={query.data}
          bucketId={bucketId}
          onClose={onClose}
        />
      )}
    </Modal>
  )
}
function OrderEditor({
  initial,
  bucketId,
  onClose,
}: {
  initial: Bookmark[]
  bucketId: string
  onClose: () => void
}) {
  const [items, setItems] = useState(initial),
    invalidate = useInvalidateStash(),
    notify = useToast()
  const mutation = useMutation({
    mutationFn: () =>
      api.order(
        bucketId,
        items.map((b) => b.id),
      ),
    onSuccess: async () => {
      await invalidate()
      notify('Collection order saved.')
      onClose()
    },
  })
  function move(index: number, offset: number) {
    setItems((current) => {
      const next = [...current]
      ;[next[index], next[index + offset]] = [next[index + offset], next[index]]
      return next
    })
  }
  if (initial.length > 1000)
    return (
      <p className="form-error">
        This collection has more than 1,000 bookmarks. The API supports ordering up to 1,000 at a
        time.
      </p>
    )
  return (
    <>
      <ol className="order-list">
        {items.map((b, i) => (
          <li key={b.id}>
            <GripVertical size={17} className="muted shrink-0" />
            <span>{b.title || domain(b.url)}</span>
            <button
              className="icon-button"
              aria-label={`Move ${b.title || domain(b.url)} up`}
              disabled={i === 0 || mutation.isPending}
              onClick={() => move(i, -1)}
            >
              <ArrowUp size={17} />
            </button>
            <button
              className="icon-button"
              aria-label={`Move ${b.title || domain(b.url)} down`}
              disabled={i === items.length - 1 || mutation.isPending}
              onClick={() => move(i, 1)}
            >
              <ArrowDown size={17} />
            </button>
          </li>
        ))}
      </ol>
      {!items.length && (
        <p className="muted">Add a few bookmarks before arranging this collection.</p>
      )}
      <FormError
        message={
          mutation.error
            ? `${errorMessage(mutation.error)} If membership changed elsewhere, close and reopen this dialog.`
            : null
        }
      />
      <div className="modal-actions">
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button
          disabled={!items.length}
          loading={mutation.isPending}
          onClick={() => mutation.mutate()}
        >
          Save order
        </Button>
      </div>
    </>
  )
}
