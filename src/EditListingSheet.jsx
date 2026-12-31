import { useState } from 'react'
import { createPortal } from 'react-dom'

// Change the words and price of your own listing. Photos stay as they are.
function EditListingSheet({ listing, categories, onSave, onClose }) {
  const [title, setTitle] = useState(listing.title || '')
  const [price, setPrice] = useState(String(listing.price ?? ''))
  const [description, setDescription] = useState(listing.description || '')
  const [category, setCategory] = useState(listing.category || 'other')
  const [shareAll, setShareAll] = useState(!!listing.shared_all)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const valid = title.trim() && Number.isFinite(Number(price)) && price !== ''

  async function save() {
    if (!valid || saving) return
    setSaving(true)
    setError('')
    const ok = await onSave({ title: title.trim(), price: Number(price), description, category, shared_all: shareAll })
    if (!ok) { setSaving(false); setError('Could not save. Please try again.') }
  }

  const field = {
    width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: '12px', fontSize: '16px',
    border: '1.5px solid var(--app-border-soft)', background: 'transparent', color: 'var(--text-strong)',
    fontFamily: 'inherit', marginBottom: '10px',
  }
  const stop = e => e.stopPropagation()

  return createPortal(
    <div onTouchStart={stop} onTouchMove={stop} onTouchEnd={stop}
      style={{ position: 'fixed', inset: 0, zIndex: 320, background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
      onClick={onClose}>
      <div onClick={stop} style={{ width: '100%', maxWidth: '440px', maxHeight: '90%', overflowY: 'auto', background: 'var(--card-bg)', borderRadius: '20px 20px 0 0', padding: '18px 18px calc(18px + env(safe-area-inset-bottom, 0px))', fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif' }}>
        <h2 style={{ margin: '0 0 12px', fontSize: '17px', color: 'var(--text-strong)' }}>Edit listing</h2>
        <input aria-label="Title" placeholder="Title" value={title} onChange={e => setTitle(e.target.value)} style={field} />
        <input aria-label="Price" placeholder="Price in $" inputMode="decimal" value={price}
          onChange={e => setPrice(e.target.value.replace(/[^0-9.]/g, ''))} style={field} />
        <textarea aria-label="Description" placeholder="Description (optional)" rows={3} value={description}
          onChange={e => setDescription(e.target.value)} style={{ ...field, resize: 'none' }} />
        <select aria-label="Category" value={category} onChange={e => setCategory(e.target.value)} style={{ ...field, background: 'var(--card-bg)' }}>
          {categories.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
        </select>
        <label style={{ display: 'flex', gap: '10px', alignItems: 'center', fontSize: '13px', color: 'var(--text-strong)', marginBottom: '12px' }}>
          <input type="checkbox" checked={shareAll} onChange={e => setShareAll(e.target.checked)} />
          Offer to all campuses
        </label>
        {error && <p style={{ color: 'var(--danger)', fontSize: '12.5px', margin: '0 0 10px' }}>{error}</p>}
        <div style={{ display: 'flex', gap: '10px' }}>
          <button onClick={onClose} style={{ flex: 1, padding: '12px', borderRadius: '12px', border: '1px solid var(--app-border)', background: 'transparent', color: 'var(--text-strong)', fontWeight: 700 }}>Cancel</button>
          <button onClick={save} disabled={!valid || saving} style={{ flex: 1, padding: '12px', borderRadius: '12px', border: 'none', background: 'linear-gradient(135deg, #7C3AED, #A855F7)', color: '#fff', fontWeight: 700, opacity: valid && !saving ? 1 : 0.5 }}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}

export default EditListingSheet
