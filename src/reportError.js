// Saves crashes to the app_errors table so problems on other people's phones
// can be seen. Never throws, and stops after 5 per visit to save data.
let sent = 0

export async function reportError(error, kind) {
  if (!import.meta.env.PROD || sent >= 5) return
  sent++
  try {
    const { supabase } = await import('./supabase')
    await supabase.from('app_errors').insert({
      kind,
      message: String(error?.message || error).slice(0, 500),
      stack: String(error?.stack || '').slice(0, 2000),
      page: window.location.pathname,
      device: navigator.userAgent.slice(0, 300),
    })
  } catch {
    // Reporting must never cause another error.
  }
}
