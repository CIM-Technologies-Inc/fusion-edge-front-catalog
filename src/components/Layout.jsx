import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuth, signOut, isEmbeddedInCim } from '../lib/auth'
import { useToast } from '../lib/toast'
import { getCategories, getMySubscription } from '../lib/queries'
import { useAsync } from '../lib/useAsync'
import Logo from './Logo'
import Breadcrumbs from './Breadcrumbs'
import { BreadcrumbContext } from '../lib/breadcrumbs'
import { SearchIcon, UserIcon, HeartIcon, Caret, Burger, Close } from './Icons'

// When the site runs inside the Revit plugin's panel, the plugin's Account
// button is the ONE place to sign in / out — so hide the site's own sign-in /
// sign-out / account controls to avoid a second, competing login door. The
// sign-up / create-account flow stays reachable (the plugin opens it on
// purpose for new users). Constant per page load.
const EMBEDDED = isEmbeddedInCim()

// Build the nav from a live category list. "Product" carries the categories as
// children: it still links to /products, and reveals a category dropdown.
// `to: null` renders a plain label for sections that have no page yet.
function useNavItems() {
  const { data: categories } = useAsync(() => getCategories(), [])
  const catChildren = (categories ?? []).map((c) => ({
    label: c.name,
    to: `/shop?category=${c.slug}`,
  }))

  return [
    { label: 'Home', to: '/', caret: true },
    { label: 'Product Catalog', to: '/shop', caret: true },
    { label: 'Category', to: '/shop', children: catChildren },
    { label: 'Contact', to: null },
  ]
}

// Desktop nav: a top-level item, plus a hover dropdown when it has children.
function DesktopNav({ items }) {
  return (
    <nav className="mainnav" aria-label="Primary">
      <ul>
        {items.map((item) => (
          <li key={item.label} className={item.children?.length ? 'has-menu' : ''}>
            {item.to ? (
              <NavLink to={item.to} end={item.to === '/'}>
                {item.label}
                {(item.caret || item.children?.length) && <Caret />}
              </NavLink>
            ) : (
              <span className="nav-static">{item.label}</span>
            )}

            {Boolean(item.children?.length) && (
              <ul className="submenu">
                {item.children.map((c) => (
                  <li key={c.to}>
                    <Link to={c.to}>{c.label}</Link>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </nav>
  )
}

// Off-canvas navigation for small screens. Closes on link click, on Escape,
// on backdrop click; locks body scroll while open.
function MobileNav({ open, onClose }) {
  const { user } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const items = useNavItems()

  // Route change closes the drawer (covers links, and back/forward).
  useEffect(() => {
    onClose()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname])

  useEffect(() => {
    if (!open) return
    const onKey = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [open, onClose])

  return (
    <div className={open ? 'drawer-root open' : 'drawer-root'} aria-hidden={!open}>
      <div className="drawer-backdrop" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-label="Menu">
        <div className="drawer-head">
          <Link to="/" className="logo" aria-label="Fusion Edge home" onClick={onClose}>
            <Logo />
          </Link>
          <button type="button" className="drawer-close" onClick={onClose} aria-label="Close menu">
            <Close />
          </button>
        </div>

        <nav aria-label="Mobile">
          <ul className="drawer-nav">
            {items.map((item) => (
              <li key={item.label}>
                {item.to ? (
                  <NavLink to={item.to} end={item.to === '/'} onClick={onClose}>
                    {item.label}
                  </NavLink>
                ) : (
                  <span className="nav-static">{item.label}</span>
                )}

                {/* Categories expand inline beneath their parent. */}
                {Boolean(item.children?.length) && (
                  <ul className="drawer-subnav">
                    {item.children.map((c) => (
                      <li key={c.to}>
                        <Link to={c.to} onClick={onClose}>
                          {c.label}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </nav>

        <div className="drawer-actions">
          <Link to="/library" onClick={onClose}>
            <HeartIcon /> Your library
          </Link>
          {/* Embedded in the plugin: no sign-in/out here — the plugin's
              Account button is the one door. Also hidden on /reset-password,
              where the recovery session isn't a real login. */}
          {!EMBEDDED &&
            location.pathname !== '/reset-password' &&
            (user ? (
              <button
                type="button"
                onClick={async () => {
                  onClose()
                  await signOut()
                  toast.success('Signed out.')
                  navigate('/')
                }}
              >
                <UserIcon /> Sign out
              </button>
            ) : (
              <Link to="/signin" onClick={onClose}>
                <UserIcon /> Sign in
              </Link>
            ))}
        </div>
      </aside>
    </div>
  )
}

// Header search: the icon opens a centred overlay with a large search bar.
// Submitting navigates to /products?q=<term>, where the Products page filters
// by name. Backdrop click / Escape closes; body scroll locks while open.
function SearchBox() {
  const [open, setOpen] = useState(false)
  const [term, setTerm] = useState('')
  const inputRef = useRef(null)
  const navigate = useNavigate()

  useEffect(() => {
    if (!open) return
    inputRef.current?.focus()
    const onKey = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [open])

  const submit = (e) => {
    e.preventDefault()
    const q = term.trim()
    if (!q) return
    navigate(`/products?q=${encodeURIComponent(q)}`)
    setOpen(false)
    setTerm('')
  }

  return (
    <>
      <button type="button" aria-label="Open search" onClick={() => setOpen(true)}>
        <SearchIcon />
      </button>

      <div
        className={open ? 'search-overlay open' : 'search-overlay'}
        aria-hidden={!open}
      >
        <div className="search-backdrop" onClick={() => setOpen(false)} />
        <form className="search-panel" onSubmit={submit} role="search">
          <span className="search-panel-icon" aria-hidden="true">
            <SearchIcon />
          </span>
          <input
            ref={inputRef}
            type="search"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder="Search products…"
            aria-label="Search products"
            tabIndex={open ? 0 : -1}
          />
          <button type="button" className="search-close" aria-label="Close search" onClick={() => setOpen(false)}>
            <Close />
          </button>
        </form>
      </div>
    </>
  )
}

// Signed-in account control: the user icon (with a small "online" dot) opens a
// dropdown with the account's name/email and links to their pages. Signed out,
// the same slot is a plain link to /signin. This is what makes the header
// visibly reflect a successful login.
const PLAN_NAMES = {
  fusionedge: 'FusionEdge only',
  plugin: 'Revit Plugin only',
  bundle: 'FusionEdge + Plugin',
}

// `embedded`: inside the Revit plugin panel. The session comes from the plugin,
// whose Account window owns sign-in/out, so show the profile but no Log in link
// and no Sign out button there.
function AccountMenu({ embedded = false }) {
  const { user } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  // Fetch the current plan lazily — only once the menu is opened.
  const { data: sub } = useAsync(
    () => (open ? getMySubscription() : Promise.resolve(null)),
    [open, user?.id]
  )
  const planName = sub
    ? sub.plan?.name ?? PLAN_NAMES[sub.plan_id] ?? sub.plan_id
    : null

  // Close on outside click / Escape while open.
  useEffect(() => {
    if (!open) return
    const onDown = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false)
    }
    const onKey = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  if (!user) {
    if (embedded) return null
    return (
      <Link to="/signin" className="login-btn">
        Log in
      </Link>
    )
  }

  // full_name from signup metadata; fall back to the email's local part.
  const name =
    user.user_metadata?.full_name?.trim() || user.email?.split('@')[0] || 'Account'

  // Up to two initials for the avatar: first letters of the first two words of
  // the name, e.g. "Patrick Anonuevo" -> "PA"; a single word gives one letter.
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('')

  const go = (to) => {
    setOpen(false)
    navigate(to)
  }

  return (
    <div className="account" ref={ref}>
      <button
        type="button"
        className="account-btn"
        aria-label="Account menu"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="account-avatar" aria-hidden="true">
          {initials}
          <span className="account-dot" />
        </span>
      </button>

      {open && (
        <div className="account-menu" role="menu">
          <div className="account-head">
            <strong>{name}</strong>
            {user.email && <small>{user.email}</small>}
            {planName && <span className="account-plan">{planName}</span>}
          </div>
          <button type="button" role="menuitem" onClick={() => go('/dashboard')}>
            Dashboard
          </button>
          <button type="button" role="menuitem" onClick={() => go('/library')}>
            Your library
          </button>
          {!embedded && (
          <button
            type="button"
            role="menuitem"
            className="account-signout"
            onClick={async () => {
              setOpen(false)
              await signOut()
              toast.success('Signed out.')
              navigate('/')
            }}
          >
            Sign out
          </button>
          )}
          {embedded && (
            <small className="account-note">Sign out from the plugin's Account window.</small>
          )}
        </div>
      )}
    </div>
  )
}

// Thin marketing strip above the header. Always shown (not dismissible).
// Hidden inside the Revit plugin panel — that's a tool surface, not a
// storefront, and vertical space is tight.
const PROMO_TEXT = 'Launch offer'
const PROMO_MSG = 'Get FusionEdge + Revit Plugin bundle and save on your first year.'
const PROMO_CTA_TO = '/signin'
const PROMO_CTA_LABEL = 'See plans'

function PromoStrip() {
  if (EMBEDDED) return null

  return (
    <div className="promo-strip" role="region" aria-label="Announcement">
      <p className="promo-strip-msg">
        <span className="promo-strip-tag">{PROMO_TEXT}</span>
        {PROMO_MSG}{' '}
        <Link to={PROMO_CTA_TO} className="promo-strip-cta">
          {PROMO_CTA_LABEL} &rarr;
        </Link>
      </p>
    </div>
  )
}

function Header({ onOpenMenu, menuOpen }) {
  const items = useNavItems()
  const { user } = useAuth()
  const { pathname } = useLocation()

  // On the reset-password page the user holds a temporary recovery session (so
  // they can set a new password) — but they are NOT really "logged in". Hide
  // the account/logged-in controls there so it reads as logged-out; they'll
  // sign in normally afterwards.
  const hideAccount = pathname === '/reset-password'

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <button
          type="button"
          className="burger-btn"
          aria-label="Open menu"
          aria-expanded={menuOpen}
          onClick={onOpenMenu}
        >
          <Burger />
        </button>

        <Link to="/" className="logo" aria-label="Fusion Edge home">
          <Logo />
        </Link>

        <DesktopNav items={items} />

        <div className="topbar-actions">
          <SearchBox />
          {/* The library (wishlist) is a signed-in feature, so only show its
              icon when there's a user. */}
          {user && (
            <Link to="/library" aria-label="Your library">
              <HeartIcon />
            </Link>
          )}
          {/* In the plugin panel the session is synced from Revit, so show the
              same profile menu, minus Log in / Sign out (the plugin's Account
              button owns those). */}
          {!hideAccount && <AccountMenu embedded={EMBEDDED} />}
        </div>
      </div>
    </header>
  )
}

function Footer() {
  return (
    <footer className="footer">
      <div className="footer-inner">
        <Link to="/" className="logo light" aria-label="Fusion Edge home">
          <img
            src="/fusion-edgev2-dark.png"
            alt="Fusion Edge"
            className="footer-logo-img"
            width="720"
            height="157"
          />
        </Link>
        <address>
          706 SEDCCO 1 Building, 120 Rada cor. Legaspi St.,
          <br />
          Legaspi Village, Makati City
        </address>
        <address>
          907-723-4608
          <br />
          hello@fusionedge.com
        </address>
        <a href="#newsletter" className="newsletter">
          ✉ JOIN OUR NEWSLETTER.
        </a>
      </div>
      <div className="footer-bottom">
        <p>Copyright © 2026 Fusion Edge. All rights reserved.</p>
      </div>
    </footer>
  )
}

// Reset scroll to the top on navigation. A SPA keeps the previous scroll
// position, so following a link from mid-page lands you partway down the next
// one. Keyed on pathname only — a ?category= change on Shop is an in-page
// filter and shouldn't jump the view.
function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}

// Floating button that appears once the page is scrolled down and smooth-
// scrolls back to the top. Present on every page via Layout.
function BackToTop() {
  const [show, setShow] = useState(false)

  useEffect(() => {
    const onScroll = () => setShow(window.scrollY > 400)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const toTop = () => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' })
  }

  return (
    <button
      type="button"
      className={show ? 'back-to-top show' : 'back-to-top'}
      onClick={toTop}
      aria-label="Back to top"
      aria-hidden={!show}
      tabIndex={show ? 0 : -1}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 19V5M5 12l7-7 7 7" />
      </svg>
    </button>
  )
}

// Floating bottom tab bar for the Revit WebView2 host (no browser chrome).
// Back · Refresh · [Home center] · Menu. Mobile-width only. Back is disabled
// when there's nothing in history to return to.
function MobileTabBar({ onOpenMenu }) {
  const navigate = useNavigate()
  const location = useLocation()
  const [canGoBack, setCanGoBack] = useState(false)

  useEffect(() => {
    const idx = window.history.state?.idx
    setCanGoBack(typeof idx === 'number' ? idx > 0 : window.history.length > 1)
  }, [location.key])

  const icon = {
    back: <path d="M15 18l-6-6 6-6" />,
    refresh: <path d="M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6" />,
    home: <path d="M3 10.5 12 3l9 7.5M5 9.5V21h14V9.5" />,
    menu: <path d="M3 6h18M3 12h18M3 18h18" />,
  }
  const Ico = ({ d }) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {d}
    </svg>
  )

  return (
    <nav className="tabbar" aria-label="Quick navigation">
      <button
        type="button"
        className="tab-item"
        onClick={() => navigate(-1)}
        disabled={!canGoBack}
        aria-label="Go back"
      >
        <Ico d={icon.back} />
        <span>Back</span>
      </button>

      <button
        type="button"
        className="tab-item"
        onClick={() => window.location.reload()}
        aria-label="Refresh page"
      >
        <Ico d={icon.refresh} />
        <span>Refresh</span>
      </button>

      <button
        type="button"
        className="tab-center"
        onClick={() => navigate('/')}
        aria-label="Home"
      >
        <Ico d={icon.home} />
      </button>

      <button
        type="button"
        className="tab-item"
        onClick={onOpenMenu}
        aria-label="Open menu"
      >
        <Ico d={icon.menu} />
        <span>Menu</span>
      </button>
    </nav>
  )
}

export default function Layout() {
  const [menuOpen, setMenuOpen] = useState(false)
  // A page may override the auto-derived breadcrumb trail via useBreadcrumb().
  const [crumbs, setCrumbs] = useState(null)

  return (
    <BreadcrumbContext.Provider value={setCrumbs}>
      <div className="site">
        <ScrollToTop />
        <PromoStrip />
        <Header menuOpen={menuOpen} onOpenMenu={() => setMenuOpen(true)} />
        <MobileNav open={menuOpen} onClose={() => setMenuOpen(false)} />
        <main>
          <Breadcrumbs items={crumbs ?? undefined} />
          <Outlet />
        </main>
        <Footer />
        <MobileTabBar onOpenMenu={() => setMenuOpen(true)} />
        <BackToTop />
      </div>
    </BreadcrumbContext.Provider>
  )
}
