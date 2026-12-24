// Compact two-segment switch: "my campus" | "All". Small enough to sit beside
// a search bar or at the end of a filter row. Both screens use this one
// component so the control looks identical everywhere.
// Short codes so the switch stays tiny whatever the campus is called.
const SHORT = {
  bulawayo: 'BYO', gweru: 'GWE', gwanda: 'GWA', harare: 'HRE',
  kwekwe: 'KWE', marondera: 'MAR', masvingo: 'MSV', mutare: 'MUT',
}
function shortLabel(name) {
  if (!name) return 'Mine'
  return SHORT[name.trim().toLowerCase()] || name.trim().slice(0, 3).toUpperCase()
}

function CampusSwitch({ value, onChange, myLabel, isDark }) {
  const isAll = value === 'all'
  const trackBg = isDark ? 'rgba(255,255,255,0.08)' : 'var(--input-bg)'
  const trackBorder = isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid var(--app-border)'
  const idleColor = isDark ? 'rgba(255,255,255,0.6)' : 'var(--text-muted)'
  const seg = (active) => ({
    position: 'relative', zIndex: 1, padding: '0 9px', height: '24px',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    fontSize: '10.5px', fontWeight: 700, whiteSpace: 'nowrap', cursor: 'pointer',
    color: active ? '#fff' : idleColor, transition: 'color 0.18s',
  })
  return (
    <div
      role="group"
      aria-label="Campus filter"
      style={{
        position: 'relative', flexShrink: 0, display: 'grid', gridTemplateColumns: '1fr 1fr',
        padding: '2px', borderRadius: '999px', background: trackBg, border: trackBorder,
      }}
    >
      {/* Sliding thumb */}
      <div style={{
        position: 'absolute', top: '2px', bottom: '2px', left: '2px', width: 'calc(50% - 2px)',
        borderRadius: '999px', background: 'linear-gradient(135deg, #7C3AED, #A855F7)',
        boxShadow: '0 2px 6px rgba(124,58,237,0.35)',
        transform: isAll ? 'translateX(100%)' : 'translateX(0)',
        transition: 'transform 0.2s ease',
      }} />
      <div role="button" tabIndex={0} aria-pressed={!isAll} aria-label={myLabel || 'My campus'} title={myLabel || 'My campus'} style={seg(!isAll)}
        onClick={() => onChange('mine')} onKeyDown={e => { if (e.key === 'Enter') onChange('mine') }}>
        {shortLabel(myLabel)}
      </div>
      <div role="button" tabIndex={0} aria-pressed={isAll} style={seg(isAll)}
        onClick={() => onChange('all')} onKeyDown={e => { if (e.key === 'Enter') onChange('all') }}>
        All
      </div>
    </div>
  )
}

export default CampusSwitch
