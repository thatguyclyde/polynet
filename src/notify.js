// A small in-app message, used instead of the browser's alert() pop-up.
export function notify(message) {
  document.getElementById('polynet-notice')?.remove()
  const el = document.createElement('div')
  el.id = 'polynet-notice'
  el.setAttribute('role', 'alert')
  el.textContent = message
  el.style.cssText = 'position:fixed;left:16px;right:16px;bottom:calc(90px + env(safe-area-inset-bottom,0px));margin:auto;max-width:420px;padding:13px 16px;border-radius:14px;background:#1f1633;color:#fff;font-size:14px;line-height:1.4;text-align:center;box-shadow:0 8px 24px rgba(0,0,0,.3);z-index:100000'
  el.onclick = () => el.remove()
  document.body.appendChild(el)
  setTimeout(() => el.remove(), 5000)
}
