import Icon from './Icon'

const VERIFIED_BLUE = '#1D9BF0'

// Small blue check badge marking admin accounts.
export default function VerifiedBadge({ size = 13 }) {
  return (
    <span
      title="Admin"
      style={{
        position: 'relative', width: size, height: size, display: 'inline-flex',
        alignItems: 'center', justifyContent: 'center', flexShrink: 0,
      }}
    >
      <Icon name="badgeCheck" size={size} color={VERIFIED_BLUE} fill={VERIFIED_BLUE} style={{ position: 'absolute', top: 0, left: 0 }} />
      <Icon name="check" size={size * 0.46} color="#fff" strokeWidth={3.5} style={{ position: 'relative' }} />
    </span>
  )
}
