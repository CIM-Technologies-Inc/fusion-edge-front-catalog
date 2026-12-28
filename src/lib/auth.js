import { createContext, useContext } from 'react'
import { supabase } from './supabase'

// Non-component exports live here so useAuth.jsx exports only the provider,
// which keeps Fast Refresh working during development.

export const AuthContext = createContext({ user: null, loading: true })

export function useAuth() {
  return useContext(AuthContext)
}

// This storefront shares one Supabase project with the admin panel, so the same
// accounts exist in both. Only CUSTOMER accounts may use the storefront:
// role = 'customer', no admin role assigned (role_id null), and not an admin.
export const NOT_CUSTOMER_MESSAGE =
  "This account can't shop here. Staff accounts sign in through the admin panel."

/**
 * Whether the given user id is a customer account (allowed on the storefront).
 * Reads the user's own profiles row (RLS permits reading your own row). If the
 * row can't be read, treat as NOT a customer — fail closed.
 */
export async function isCustomerAccount(userId) {
  if (!userId) return false
  const { data, error } = await supabase
    .from('profiles')
    .select('is_admin, role, role_id')
    .eq('id', userId)
    .maybeSingle()

  if (error || !data) return false
  return (
    data.is_admin !== true &&
    data.role_id == null &&
    (data.role == null || data.role === 'customer')
  )
}

export function signUp(email, password, fullName) {
  // New signups are always customers (the DB defaults role to 'customer' and
  // leaves role_id null), so no extra check is needed here.
  return supabase.auth.signUp({
    email,
    password,
    options: { data: { full_name: fullName } },
  })
}

export async function signIn(email, password) {
  const result = await supabase.auth.signInWithPassword({ email, password })
  if (result.error) return result

  // Reject non-customer (staff/admin) accounts: sign them straight back out so
  // no half-authenticated staff session lingers on the storefront.
  const userId = result.data?.user?.id
  if (!(await isCustomerAccount(userId))) {
    await supabase.auth.signOut()
    return { data: null, error: { message: NOT_CUSTOMER_MESSAGE } }
  }
  return result
}

export function signOut() {
  return supabase.auth.signOut()
}

// Send a password-reset email. The link in it returns the user to /reset-password
// (a recovery session), where they set a new password. redirectTo must be in
// Supabase's allowed redirect URLs.
export function requestPasswordReset(email) {
  return supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${window.location.origin}/reset-password`,
  })
}

// Set a new password for the user in the current (recovery) session.
export function updatePassword(password) {
  return supabase.auth.updateUser({ password })
}

// True when the site is running inside the CIM Revit plugin's WebView2 panel.
// window.chrome.webview exists only there; undefined in a normal browser. Used
// to hide the site's own sign-in / sign-out controls when embedded, so the
// plugin's Account button is the single sign-in/out door ("one door").
export function isEmbeddedInCim() {
  return !!(
    typeof window !== 'undefined' &&
    window.chrome &&
    window.chrome.webview
  )
}

// Hands the current Supabase session to the CIM Revit plugin, but ONLY when the
// site is running inside the plugin's WebView2 panel. window.chrome.webview
// exists only there; in a normal browser it's undefined, so this is a no-op on
// the web and needs no environment gating. Lets the plugin auto sign-in when a
// user signs in on the storefront inside the docked panel.
export function postSessionToCimPlugin(session) {
  try {
    const bridge = window.chrome && window.chrome.webview
    if (!bridge || !session) return
    bridge.postMessage(
      JSON.stringify({
        type: 'cim-auth',
        access_token: session.access_token,
        refresh_token: session.refresh_token,
        expires_at: session.expires_at,
      })
    )
  } catch { /* ignore — not in the plugin panel, or bridge unavailable */ }
}

// Listen for a session pushed FROM the CIM Revit plugin (plugin -> site) and
// sign the site in with it, and — when we're inside the panel but not signed in
// — ask the plugin for its session (covers the user having signed in via the
// plugin's own Account window before this page loaded). Returns a cleanup fn.
// No-op outside the plugin's WebView2 panel. Pairs with postSessionToCimPlugin.
export function listenForCimSession({ onSetSession, onSignOut, onRejected } = {}) {
  const bridge =
    typeof window !== 'undefined' && window.chrome && window.chrome.webview
  if (!bridge) return () => {}

  // Logged so the handshake can be followed in the panel's DevTools console.
  const log = (...args) => console.info('[cim]', ...args)

  // A token the site already refused (setSession failed or not a customer).
  // The plugin re-sends the same token on every request; ignore it so a
  // rejected account doesn't loop sign-in -> sign-out or repeat the toast.
  let rejectedToken = null

  const onMessage = async (ev) => {
    // WebView2 delivers a string for PostWebMessageAsString and an already
    // parsed object for PostWebMessageAsJson — accept both.
    let msg = ev.data
    if (typeof msg === 'string') {
      try {
        msg = JSON.parse(msg)
      } catch {
        log('ignored non-JSON message from plugin')
        return
      }
    }
    if (!msg || typeof msg !== 'object') return

    if (msg.type === 'cim-set-session') {
      if (!msg.access_token || !msg.refresh_token) {
        log('cim-set-session is missing access_token or refresh_token')
        return
      }
      if (msg.access_token === rejectedToken) return
      log('received session from plugin')

      // On every load inside the panel we request a session, so the plugin
      // re-pushes cim-set-session even when we're already signed in as that
      // user. Only announce (toast) a genuine transition — no prior session, or
      // a different user — so a plain page refresh doesn't fire a sign-in toast.
      const { data: before } = await supabase.auth.getSession()
      const prevId = before?.session?.user?.id ?? null

      const { data, error } = await supabase.auth.setSession({
        access_token: msg.access_token,
        refresh_token: msg.refresh_token,
      })
      if (error || !data?.user) {
        log('plugin session was refused by Supabase:', error?.message)
        rejectedToken = msg.access_token
        onRejected?.('expired')
        return
      }

      // useAuth's onAuthStateChange signs non-customers out; say why here,
      // since otherwise the panel just silently stays signed out.
      if (!(await isCustomerAccount(data.user.id))) {
        log('plugin account is not a customer account; signed out')
        rejectedToken = msg.access_token
        onRejected?.('not-customer')
        return
      }

      log('signed in from plugin as', data.user.email)
      if (data.user.id !== prevId) onSetSession?.()
    }

    // Mirror a sign-out initiated in the plugin's own Account window.
    if (msg.type === 'cim-sign-out') {
      log('plugin signed out')
      await supabase.auth.signOut()
      onSignOut?.()
    }
  }

  // Ask the plugin for its session whenever we're signed out: on load, and
  // again when the panel regains focus or becomes visible (covers the plugin
  // not being ready at load, and signing in to Revit after the panel opened).
  // Throttled so focus flicker doesn't spam the plugin.
  let lastAsk = 0
  const requestIfSignedOut = async () => {
    if (Date.now() - lastAsk < 3000) return
    lastAsk = Date.now()
    const { data } = await supabase.auth.getSession()
    if (data.session) return
    log('signed out; requesting session from plugin')
    try {
      bridge.postMessage(JSON.stringify({ type: 'cim-request-session' }))
    } catch (e) {
      log('could not message plugin:', e)
    }
  }
  const onVisible = () => {
    if (document.visibilityState === 'visible') requestIfSignedOut()
  }

  bridge.addEventListener('message', onMessage)
  window.addEventListener('focus', requestIfSignedOut)
  document.addEventListener('visibilitychange', onVisible)
  requestIfSignedOut()

  return () => {
    bridge.removeEventListener('message', onMessage)
    window.removeEventListener('focus', requestIfSignedOut)
    document.removeEventListener('visibilitychange', onVisible)
  }
}

// SIMULATION ONLY — activate a plan for the signed-in user with no payment,
// via the simulate_subscribe() RPC. Requires an active session (auth.uid()).
// Mirrors signup_sim.html; must be removed when real checkout (PayMongo) ships.
// Plan ids match public.plans: 'fusionedge' | 'plugin' | 'bundle'.
export function simulateSubscribe(planId) {
  return supabase.rpc('simulate_subscribe', { p_plan_id: planId })
}
