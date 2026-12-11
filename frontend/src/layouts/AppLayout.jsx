import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { Building2, KeyRound, LogOut, Menu, UserRound, X } from 'lucide-react'
import { DemoBanner, Logo } from '../components/Brand'
import { Button } from '../components/ui/Button'
import { NAV_ITEMS, ROLE_LABELS } from '../config/navigation'
import { useAuth } from '../context/authContext'
import { cn } from '../lib/cn'

function NavLinks({ items, onNavigate }) {
  return (
    <ul className="space-y-1">
      {items.map(({ to, label, icon: Icon, end }) => (
        <li key={to}>
          <NavLink
            to={to}
            end={end}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'relative flex min-h-11 items-center gap-3 rounded-md px-3 py-2 font-semibold transition-colors',
                isActive
                  ? 'bg-white/[0.07] text-white before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-full before:bg-saffron-400 [&>svg]:text-saffron-300'
                  : 'text-brand-200 hover:bg-white/5 hover:text-white',
              )
            }
          >
            <Icon aria-hidden="true" className="size-5" />
            {label}
          </NavLink>
        </li>
      ))}
    </ul>
  )
}

function SidebarContent({ profile, onNavigate, onSignOut, signingOut }) {
  const items = NAV_ITEMS.filter((item) => item.roles.includes(profile.role))
  return (
    <div className="flex h-full flex-col gap-6 p-4">
      <div className="px-1 pt-1">
        <Logo />
      </div>
      <nav aria-label="Main">
        <NavLinks items={items} onNavigate={onNavigate} />
      </nav>
      <div className="mt-auto space-y-3 border-t border-white/15 pt-4">
        <div className="px-1">
          <p className="truncate font-semibold text-white">{profile.full_name}</p>
          <p className="truncate text-sm text-brand-200">
            {ROLE_LABELS[profile.role]}, {profile.school.name}
          </p>
        </div>
        <NavLink
          to="/set-password"
          onClick={onNavigate}
          className="flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 font-semibold text-brand-200 hover:bg-white/5 hover:text-white"
        >
          <KeyRound aria-hidden="true" className="size-5" />
          Change password
        </NavLink>
        <Button
          variant="secondary"
          icon={LogOut}
          onClick={onSignOut}
          loading={signingOut}
          className="w-full"
        >
          Sign out
        </Button>
      </div>
    </div>
  )
}

/** Page frame: sidebar on large screens, slide-over menu on phones and tablets. */
export default function AppLayout() {
  const { profile, signOut } = useAuth()
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [lastPath, setLastPath] = useState(location.pathname)

  // Close the phone menu after navigating (state adjusted during render, not in an effect).
  if (lastPath !== location.pathname) {
    setLastPath(location.pathname)
    setMenuOpen(false)
  }

  useEffect(() => {
    if (!menuOpen) return undefined
    const onKey = (event) => event.key === 'Escape' && setMenuOpen(false)
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [menuOpen])

  async function handleSignOut() {
    setSigningOut(true)
    try {
      await signOut()
    } finally {
      setSigningOut(false)
    }
  }

  const sidebar = (
    <SidebarContent
      profile={profile}
      onNavigate={() => setMenuOpen(false)}
      onSignOut={handleSignOut}
      signingOut={signingOut}
    />
  )

  return (
    <div className="min-h-screen lg:flex">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-[60] focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:font-semibold"
      >
        Skip to main content
      </a>

      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 overflow-y-auto bg-brand-900 lg:sticky lg:top-0 lg:block lg:h-screen">{sidebar}</aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {profile.school.is_demo && <DemoBanner />}

        {/* Desktop top bar */}
        <header className="hidden h-14 items-center justify-between border-b border-paper-edge bg-paper/80 px-8 backdrop-blur lg:flex">
          <div className="flex items-center gap-2 text-sm font-medium text-ink-muted">
            <Building2 aria-hidden="true" className="size-4 text-brand-700" />
            <span className="font-semibold text-ink">{profile.school.name}</span>
          </div>
          <div className="flex items-center gap-2.5 text-sm">
            <span className="grid size-8 place-items-center rounded-md bg-brand-800 text-saffron-300">
              <UserRound aria-hidden="true" className="size-4" />
            </span>
            <div className="leading-tight">
              <p className="font-semibold text-ink">{profile.full_name}</p>
              <p className="text-xs text-ink-muted">{ROLE_LABELS[profile.role]}</p>
            </div>
            <Button variant="secondary" size="sm" icon={LogOut} onClick={handleSignOut} loading={signingOut} className="ml-3">
              Sign out
            </Button>
          </div>
        </header>

        {/* Phone / tablet top bar */}
        <header className="flex items-center justify-between gap-3 bg-brand-900 px-4 py-2 lg:hidden">
          <Logo />
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label="Open menu"
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            className="flex size-11 items-center justify-center rounded-lg text-white hover:bg-brand-800"
          >
            <Menu aria-hidden="true" className="size-6" />
          </button>
        </header>

        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>

      {/* Phone / tablet slide-over menu */}
      {menuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-brand-900/60" aria-hidden="true" onClick={() => setMenuOpen(false)} />
          <div id="mobile-menu" className="relative h-full w-80 max-w-[85vw] bg-brand-900 shadow-xl">
            <button
              type="button"
              onClick={() => setMenuOpen(false)}
              aria-label="Close menu"
              className="absolute right-2 top-2 flex size-11 items-center justify-center rounded-lg text-white hover:bg-brand-800"
            >
              <X aria-hidden="true" className="size-6" />
            </button>
            {sidebar}
          </div>
        </div>
      )}
    </div>
  )
}
