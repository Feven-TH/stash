import { useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  BookOpen,
  FolderOpen,
  Inbox,
  LogOut,
  Moon,
  Plus,
  Search,
  Settings,
  Sun,
  Tag,
  UserRound,
} from 'lucide-react'
import { Logo } from '../components/Logo'
import { Button, IconButton, Menu, MenuItem, useToast } from '../components/ui'
import { SaveDialog } from '../features/bookmarks/BookmarkDialogs'
import { NamedDialog } from '../features/collections/NamedDialog'
import { useAuth } from '../features/auth/AuthProvider'
import { useNamed } from '../hooks/useStash'
import { useTheme } from '../hooks/usePreferences'
import { errorMessage } from '../lib/utils'
export interface WorkspaceContext {
  openSave: () => void
}
const navigation = [
  { to: '/library', label: 'Library', icon: BookOpen },
  { to: '/inbox', label: 'Inbox', icon: Inbox },
  { to: '/search', label: 'Search', icon: Search },
]
export function AppLayout() {
  const [saving, setSaving] = useState(false),
    [creatingCollection, setCreatingCollection] = useState(false)
  const { user, signOut } = useAuth(),
    { theme, toggleTheme } = useTheme(),
    notify = useToast(),
    navigate = useNavigate(),
    location = useLocation()
  const collections = useNamed('buckets')
  const accountMenu = (
    <Menu
      label="Account menu"
      trigger={
        <button className="account-trigger" aria-label="Account menu">
          <span className="avatar">
            {user?.name?.[0]?.toUpperCase() || <UserRound size={17} />}
          </span>
          <span className="account-copy">
            <strong>{user?.name || 'Your account'}</strong>
            <small>Your little corner of the web</small>
          </span>
        </button>
      }
    >
      <MenuItem onSelect={() => navigate('/settings')}>
        <Settings size={16} />
        Settings
      </MenuItem>
      <MenuItem onSelect={toggleTheme}>
        {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}Switch to{' '}
        {theme === 'dark' ? 'light' : 'dark'} theme
      </MenuItem>
      <MenuItem
        onSelect={() => {
          void signOut().catch((e) => notify(errorMessage(e)))
        }}
      >
        <LogOut size={16} />
        Sign out
      </MenuItem>
    </Menu>
  )
  return (
    <div className="app-layout">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <aside className="sidebar">
        <Link to="/library" className="brand-link" aria-label="Stash library">
          <Logo />
        </Link>
        <p className="sidebar-eyebrow">A HOME FOR YOUR FINDS</p>
        <nav aria-label="Main navigation" className="sidebar-nav">
          {navigation.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to}>
              <Icon size={19} />
              <span>{label}</span>
            </NavLink>
          ))}
          <div className="nav-divider" />
          <NavLink to="/collections">
            <FolderOpen size={19} />
            <span>Collections</span>
          </NavLink>
          <NavLink to="/tags">
            <Tag size={19} />
            <span>Tags</span>
          </NavLink>
        </nav>
        <div className="sidebar-collections">
          <div className="sidebar-section-title">
            <span>YOUR COLLECTIONS</span>
            <IconButton label="Create collection" onClick={() => setCreatingCollection(true)}>
              <Plus size={16} />
            </IconButton>
          </div>
          {collections.data?.data.slice(0, 7).map((c, i) => (
            <NavLink to={`/collections/${c.id}`} key={c.id}>
              <span className={`collection-dot dot-${i % 5}`} />
              {c.name}
            </NavLink>
          ))}
          {collections.data?.data.length === 0 && (
            <p className="sidebar-hint">
              Good things belong together.
              <br />
              Make your first collection.
            </p>
          )}
          {collections.data && collections.data.data.length > 7 && (
            <Link className="sidebar-view-all" to="/collections">
              View all collections
            </Link>
          )}
        </div>
        <div className="sidebar-bottom">
          <div className="sidebar-note">
            <BookmarkNote />
            <p>
              A little less scrolling.
              <br />
              <strong>A little more keeping.</strong>
            </p>
          </div>
          {accountMenu}
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <Link to="/library" className="mobile-brand" aria-label="Stash library">
            <Logo />
          </Link>
          <div className="workspace-location">
            <span className="workspace-dot" />
            Your personal space<span>/</span>
            <span>
              {location.pathname.startsWith('/collections')
                ? 'Collections'
                : location.pathname.startsWith('/tags')
                  ? 'Tags'
                  : location.pathname === '/settings'
                    ? 'Settings'
                    : 'Library'}
            </span>
          </div>
          <div className="topbar-actions">
            <IconButton
              className="desktop-only"
              label="Search your stash"
              onClick={() => navigate('/search')}
            >
              <Search size={19} />
            </IconButton>
            <IconButton
              label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              onClick={toggleTheme}
            >
              {theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
            </IconButton>
            <Button onClick={() => setSaving(true)} className="save-desktop">
              <Plus size={17} />
              Save a link
            </Button>
            <IconButton label="Save a link" className="add-mobile" onClick={() => setSaving(true)}>
              <Plus size={23} />
            </IconButton>
            <div className="mobile-account">{accountMenu}</div>
          </div>
        </header>
        <main id="main" tabIndex={-1}>
          <Outlet context={{ openSave: () => setSaving(true) } satisfies WorkspaceContext} />
        </main>
        <footer className="workspace-footer">
          <span>A home for your curious mind.</span>
          <span>Made for keeping.</span>
        </footer>
      </div>
      <nav className="bottom-nav" aria-label="Mobile navigation">
        <NavLink to="/library">
          <BookOpen size={21} />
          <span>Library</span>
        </NavLink>
        <NavLink to="/collections">
          <FolderOpen size={21} />
          <span>Collections</span>
        </NavLink>
        <NavLink to="/search">
          <Search size={21} />
          <span>Search</span>
        </NavLink>
      </nav>
      {saving && <SaveDialog onClose={() => setSaving(false)} />}
      {creatingCollection && (
        <NamedDialog kind="buckets" onClose={() => setCreatingCollection(false)} />
      )}
    </div>
  )
}
function BookmarkNote() {
  return (
    <span className="note-symbol">
      <BookOpen size={20} strokeWidth={1.5} />
    </span>
  )
}
