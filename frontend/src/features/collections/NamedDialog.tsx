import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { api } from '../../api/stash'
import { Button, FormError, Modal, useToast } from '../../components/ui'
import { useInvalidateStash } from '../../hooks/useStash'
import { errorMessage } from '../../lib/utils'
import type { EntityKind, NamedItem } from '../../types'
export function NamedDialog({
  kind,
  item,
  deleting = false,
  onClose,
  onDeleted,
}: {
  kind: EntityKind
  item?: NamedItem
  deleting?: boolean
  onClose: () => void
  onDeleted?: () => void
}) {
  const [name, setName] = useState(item?.name ?? ''),
    invalidate = useInvalidateStash(),
    notify = useToast()
  const noun = kind === 'buckets' ? 'collection' : 'tag'
  const mutation = useMutation({
    mutationFn: async () => {
      if (deleting && item) await api.deleteNamed(kind, item.id)
      else if (item) await api.editNamed(kind, item.id, name.trim())
      else await api.createNamed(kind, name.trim())
    },
    onSuccess: async () => {
      await invalidate()
      notify(
        `${noun[0].toUpperCase() + noun.slice(1)} ${deleting ? 'deleted' : item ? 'updated' : 'created'}.`,
      )
      onClose()
      if (deleting) onDeleted?.()
    },
  })
  return (
    <Modal
      title={
        deleting
          ? `Delete “${item?.name}”?`
          : item
            ? `Rename ${noun}.`
            : kind === 'buckets'
              ? 'Room for a new rabbit hole.'
              : 'A little more context.'
      }
      description={
        deleting
          ? `The ${noun} will be removed. Your bookmarks will stay in your library.`
          : kind === 'buckets'
            ? 'A collection brings your related finds together.'
            : 'Tags make your finds easier to search and rediscover.'
      }
      onClose={onClose}
    >
      <form
        className="form-stack"
        onSubmit={(e) => {
          e.preventDefault()
          mutation.mutate()
        }}
      >
        {!deleting && (
          <label>
            {noun === 'tag' ? 'Tag name' : 'Collection name'}
            <input
              autoFocus
              required
              maxLength={200}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={
                kind === 'buckets'
                  ? 'Design inspiration, weekend reads…'
                  : 'inspiration, read-later…'
              }
            />
          </label>
        )}
        <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
        <div className="modal-actions">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant={deleting ? 'danger' : 'primary'}
            disabled={!deleting && !name.trim()}
            loading={mutation.isPending}
          >
            {deleting ? `Delete ${noun}` : item ? 'Save changes' : `Create ${noun}`}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
