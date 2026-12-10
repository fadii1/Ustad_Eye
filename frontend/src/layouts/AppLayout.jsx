import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { KeyRound, LogOut, Menu, X } from 'lucide-react'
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
                'flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 font-semibold transition-colors',
                isActive ? 'bg-white text-brand-900' : 'text-brand-100 hover:bg-brand-800',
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
            {ROLE_LABELS[profile.role]} · {profile.school.name}
          </p>
        </div>
        <NavLink
          to="/set-password"
          onClick={onNavigate}
          className="flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 font-semibold text-brand-100 hover:bg-brand-800"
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
      <aside className="hidden w-72 shrink-0 bg-brand-900 lg:sticky lg:top-0 lg:block lg:h-screen">{sidebar}</aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {profile.school.is_demo && <DemoBanner />}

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
