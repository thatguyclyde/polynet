// Turns whatever a student types ("071 188 1821", "+263 71 188 1821", "0711881821")
// into the plain international digits WhatsApp needs ("263711881821").
// Returns null when the number can't be a real phone number.
export function normalizeWhatsAppNumber(input) {
  if (!input) return null
  const raw = String(input).trim()
  let digits = raw.replace(/\D/g, '')
  if (!digits) return null

  if (digits.startsWith('00')) digits = digits.slice(2)

  if (digits.startsWith('263')) {
    // already international Zimbabwe format
  } else if (raw.startsWith('+') || raw.startsWith('00')) {
    // international number from another country: accept a sane length as typed
    return digits.length >= 8 && digits.length <= 15 ? digits : null
  } else if (digits.startsWith('0')) {
    digits = '263' + digits.slice(1)
  } else if (digits.length === 9) {
    digits = '263' + digits
  }

  return /^263\d{9}$/.test(digits) ? digits : null
}

// Opens the WhatsApp app (or WhatsApp Web on a computer) with a message ready to send.
export function whatsappLink(digits, text) {
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ''}`
}

// "263711881821" -> "+263 71 188 1821" for showing back to the person.
export function formatWhatsAppDisplay(digits) {
  if (!digits) return ''
  if (/^263\d{9}$/.test(digits)) {
    return `+263 ${digits.slice(3, 5)} ${digits.slice(5, 8)} ${digits.slice(8)}`
  }
  return `+${digits}`
}
