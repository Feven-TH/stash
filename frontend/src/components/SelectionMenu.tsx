import * as Dropdown from '@radix-ui/react-dropdown-menu'
import {
  Check,
  ChevronDown,
  FolderOpen,
  Inbox,
  LoaderCircle,
  Plus,
  Search,
  Tag,
  X,
} from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/stash'
import { useNamed } from '../hooks/useStash'
import { errorMessage } from '../lib/utils'
import type { ApiResponse, EntityKind, NamedItem } from '../types'

export function SelectionMenu({
  label,
  value,
  options,
  onChange,
  icon,
}: {
  label: string
  value: string
  options: { value: string; label: string }[]
  onChange: (value: string) => void
  icon?: ReactNode
}) {
  return (
    <Dropdown.Root>
      <Dropdown.Trigger
        className={`selection-trigger ${value ? 'has-value' : ''}`}
        aria-label={label}
      >
        {icon}
        <span>{options.find((option) => option.value === value)?.label ?? label}</span>
        <ChevronDown size={14} />
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content className="selection-menu" sideOffset={7} collisionPadding={12}>
          <Dropdown.Label className="selection-heading">{label}</Dropdown.Label>
          <Dropdown.RadioGroup value={value} onValueChange={onChange}>
            {options.map((option) => (
              <Dropdown.RadioItem
                className="selection-option"
                key={option.value}
                value={option.value}
              >
                <span>{option.label}</span>
                <Dropdown.ItemIndicator>
                  <Check size={16} />
                </Dropdown.ItemIndicator>
              </Dropdown.RadioItem>
            ))}
          </Dropdown.RadioGroup>
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  )
}

// A shared picker for existing relationships, backed by the same named-item APIs
// as the Tags and Collections pages. No optimistic IDs or local-only entities.
export function NamedPicker({
  kind,
  selected,
  onChange,
  multiple = false,
  disabled = false,
  onCreatingChange,
}: {
  kind: EntityKind
  selected: string[]
  onChange: (ids: string[]) => void
  multiple?: boolean
  disabled?: boolean
  onCreatingChange?: (pending: boolean) => void
}) {
  const query = useNamed(kind),
    client = useQueryClient()
  const [open, setOpen] = useState(false),
    [search, setSearch] = useState('')
  const searchRef = useRef<HTMLInputElement>(null),
    labelId = useId()
  const items = query.data?.data ?? [],
    noun = kind === 'tags' ? 'tag' : 'collection'
  const Icon = kind === 'tags' ? Tag : FolderOpen
  const name = search.trim()
  const visible = items.filter((item) =>
    item.name.toLocaleLowerCase().includes(name.toLocaleLowerCase()),
  )
  const exact = items.find((item) => item.name.toLocaleLowerCase() === name.toLocaleLowerCase())
  function choose(id: string) {
    onChange(
      multiple
        ? selected.includes(id)
          ? selected.filter((value) => value !== id)
          : [...selected, id]
        : id
          ? [id]
          : [],
    )
    if (!multiple) {
      setOpen(false)
      setSearch('')
    }
  }
  const create = useMutation({
    mutationFn: () => api.createNamed(kind, name),
    onSuccess: (response) => {
      client.setQueryData<ApiResponse<NamedItem[]>>([kind], (current) => ({
        data: [
          ...(current?.data ?? []).filter((item) => item.id !== response.data.id),
          response.data,
        ].sort((a, b) => a.name.localeCompare(b.name)),
      }))
      onChange(multiple ? [...new Set([...selected, response.data.id])] : [response.data.id])
      setSearch('')
      if (!multiple) setOpen(false)
      void client.invalidateQueries({ queryKey: [kind] })
    },
  })
  useEffect(() => {
    onCreatingChange?.(create.isPending)
  }, [create.isPending, onCreatingChange])
  useEffect(() => {
    if (!open) return
    const timer = window.setTimeout(() => searchRef.current?.focus(), 0)
    return () => window.clearTimeout(timer)
  }, [open])
  const busy = disabled || create.isPending
  return (
    <div className="named-picker">
      <span id={labelId} className="picker-label">
        {kind === 'tags' ? 'Tags' : multiple ? 'Collections' : 'Collection'}{' '}
        <span className="optional">optional</span>
      </span>
      {multiple && selected.length > 0 && (
        <div className="picker-chips" aria-label={`Selected ${noun}s`}>
          {selected.map((id) => (
            <span className="picker-chip" key={id}>
              <Icon size={13} />
              {items.find((item) => item.id === id)?.name ?? 'Loading…'}
              <button
                type="button"
                disabled={busy}
                aria-label={`Remove ${items.find((item) => item.id === id)?.name ?? noun}`}
                onClick={() => onChange(selected.filter((value) => value !== id))}
              >
                <X size={13} />
              </button>
            </span>
          ))}
        </div>
      )}
      <Dropdown.Root
        open={open}
        onOpenChange={(next) => {
          setOpen(next)
          if (!next) {
            setSearch('')
            create.reset()
          }
        }}
        modal={false}
      >
        <Dropdown.Trigger
          type="button"
          className="selection-trigger picker-trigger"
          disabled={busy}
          aria-label={multiple ? `Choose ${noun}s` : `Choose ${noun}`}
        >
          {!multiple && selected.length === 0 ? <Inbox size={17} /> : <Icon size={17} />}
          <span>
            {multiple
              ? selected.length
                ? `Add ${noun}s`
                : `Choose ${noun}s`
              : (items.find((item) => item.id === selected[0])?.name ?? 'Inbox')}
          </span>
          <ChevronDown size={15} />
        </Dropdown.Trigger>
        <Dropdown.Portal>
          <Dropdown.Content
            aria-labelledby={labelId}
            className="selection-menu picker-menu"
            sideOffset={6}
            collisionPadding={12}
            onCloseAutoFocus={(event) => {
              if (create.isPending) event.preventDefault()
            }}
          >
            <div className="picker-search">
              <Search size={16} />
              <input
                ref={searchRef}
                aria-label={`Search ${noun}s`}
                placeholder={`Find or create a ${noun}…`}
                value={search}
                disabled={create.isPending}
                maxLength={200}
                onChange={(event) => {
                  setSearch(event.target.value)
                  create.reset()
                }}
                onKeyDown={(event) => {
                  // Let the menu handle Escape/Tab; typing and spaces belong to the search input.
                  if (event.key === 'Escape' || event.key === 'Tab') return
                  event.stopPropagation()
                  if (event.key === 'ArrowDown') {
                    event.preventDefault()
                    event.currentTarget
                      .closest('[role="menu"]')
                      ?.querySelector<HTMLElement>(
                        '[role="menuitemcheckbox"], [role="menuitemradio"], [role="menuitem"]',
                      )
                      ?.focus()
                  }
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    if (exact) choose(exact.id)
                    else if (name && !create.isPending && query.isSuccess) create.mutate()
                  }
                }}
              />
            </div>
            <Dropdown.RadioGroup value={selected[0] ?? ''}>
              <div className="picker-options">
                {!multiple && !name && (
                  <Dropdown.RadioItem
                    value=""
                    className="selection-option"
                    onSelect={() => choose('')}
                  >
                    <Inbox size={15} />
                    <span>Inbox</span>
                    {selected.length === 0 && <Check size={16} />}
                  </Dropdown.RadioItem>
                )}
                {query.isPending && <p className="picker-note">Loading {noun}s…</p>}
                {query.isError && (
                  <div className="picker-note" role="alert">
                    {errorMessage(query.error)}{' '}
                    <button type="button" onClick={() => void query.refetch()}>
                      Retry
                    </button>
                  </div>
                )}
                {visible.map((item) =>
                  multiple ? (
                    <Dropdown.CheckboxItem
                      key={item.id}
                      className="selection-option"
                      checked={selected.includes(item.id)}
                      disabled={busy}
                      onSelect={(event) => {
                        event.preventDefault()
                        choose(item.id)
                      }}
                    >
                      <Icon size={15} />
                      <span>{item.name}</span>
                      <Dropdown.ItemIndicator>
                        <Check size={16} />
                      </Dropdown.ItemIndicator>
                    </Dropdown.CheckboxItem>
                  ) : (
                    <Dropdown.RadioItem
                      key={item.id}
                      value={item.id}
                      className="selection-option"
                      disabled={busy}
                      onSelect={() => choose(item.id)}
                    >
                      <Icon size={15} />
                      <span>{item.name}</span>
                      <Dropdown.ItemIndicator>
                        <Check size={16} />
                      </Dropdown.ItemIndicator>
                    </Dropdown.RadioItem>
                  ),
                )}
                {query.isSuccess && visible.length === 0 && (
                  <p className="picker-note">
                    {name ? 'No matches yet.' : `No ${noun}s yet. Create your first below.`}
                  </p>
                )}
              </div>
            </Dropdown.RadioGroup>
            {name && !exact && query.isSuccess && (
              <Dropdown.Item
                className="selection-option picker-create"
                disabled={busy}
                onSelect={(event) => {
                  event.preventDefault()
                  create.mutate()
                }}
              >
                {create.isPending ? (
                  <LoaderCircle className="spin" size={16} />
                ) : (
                  <Plus size={16} />
                )}
                <span>
                  Create {noun} “{name}”
                </span>
              </Dropdown.Item>
            )}
            {create.error && (
              <p className="picker-note form-error" role="alert">
                {errorMessage(create.error)}
              </p>
            )}
          </Dropdown.Content>
        </Dropdown.Portal>
      </Dropdown.Root>
      {!multiple && selected.length === 0 && (
        <p className="picker-hint">Uncollected links live in your Inbox.</p>
      )}
    </div>
  )
}
