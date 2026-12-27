import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { supabase } from './supabase'
import Icon from './Icon'
import { useBackClose } from './UseBackClose'
import { getDisplayName } from './DisplayName'

const SOCIAL_ICON_MAP = {
  instagram: 'instagram',
  twitter: 'twitter',
  tiktok: 'tiktok',
  facebook: 'facebook',
  linkedin: 'linkedin',
  youtube: 'youtube',
  snapchat: 'snapchat',
  github: 'github',
  website: 'globe',
}

const BRAND_PURPLE = '#7C3AED'

function iconForPlatform(id) {
  return SOCIAL_ICON_MAP[id] || 'globe'
}

function whatsappUrlFor(digits) {
  return `https://wa.me/${digits}`
}

function PublicProfileCard({ userId, session, onClose, onMessage, hideMessageButton, allowRecommend = false }) {
  const [profile, setProfile] = useState(null)
  const [skills, setSkills] = useState([])
  const [loading, setLoading] = useState(true)
  const [viewingAvatar, setViewingAvatar] = useState(false)
  const [recCount, setRecCount] = useState(0)
  const [iRecommended, setIRecommended] = useState(false)
  const [canRecommend, setCanRecommend] = useState(false)
  const [recBusy, setRecBusy] = useState(false)
  const [recError, setRecError] = useState('')

  // Phone back button: first press shrinks the enlarged avatar, the next
  // closes the card. Must stay above the early return below.
  useBackClose(!!userId, () => onClose(), 'profile-card')
  useBackClose(viewingAvatar, () => setViewingAvatar(false), 'profile-card-avatar')

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      setRecError('')
      const me = session.user.id
      const isSelf = userId === me
      // Counted once a week per viewer; a failure here must not affect the card.
      if (!isSelf) supabase.rpc('record_profile_view', { p_profile: userId }).then(() => {})
      const [
        { data: profileData, error: profileErr },
        { data: skillData, error: skillErr },
        { count: recTotal, error: recErr },
        { data: myRec },
        { data: chatRows },
      ] = await Promise.all([
        supabase
          .from('profiles')
          .select('full_name, department, year_of_study, region, bio, avatar_url, whatsapp_number, social_links, is_admin, admin_title')
          .eq('id', userId)
          .maybeSingle(),
        supabase
          .from('skills')
          .select('id, skill_name')
          .eq('user_id', userId),
        // How many people recommend this person
        supabase
          .from('recommendations')
          .select('id', { count: 'exact', head: true })
          .eq('recommended_id', userId),
        // Have I already recommended them?
        isSelf
          ? Promise.resolve({ data: null })
          : supabase
              .from('recommendations')
              .select('id')
              .eq('recommender_id', me)
              .eq('recommended_id', userId)
              .maybeSingle(),
        // Recommending is only allowed after an accepted chat between the two.
        isSelf
          ? Promise.resolve({ data: [] })
          : supabase
              .from('conversations')
              .select('id')
              .eq('status', 'accepted')
              .or(`and(buyer_id.eq.${me},seller_id.eq.${userId}),and(buyer_id.eq.${userId},seller_id.eq.${me})`)
              .limit(1),
      ])
      if (cancelled) return
      if (profileErr) console.error('Error loading profile:', profileErr.message)
      if (skillErr) console.error('Error loading skills:', skillErr.message)
      if (recErr) console.error('Error loading recommendations:', recErr.message)
      setProfile(profileData)
      setSkills(skillData || [])
      setRecCount(recTotal || 0)
      setIRecommended(!!myRec)
      setCanRecommend((chatRows || []).length > 0)
      setLoading(false)
    }
    if (userId) load()
    return () => { cancelled = true }
  }, [userId])

  if (!userId) return null

  const isOwnProfile = userId === session.user.id
  const displayName = getDisplayName(profile)
  const initials = displayName.split(' ').map(n => n[0]).slice(0, 2).join('')
  const whatsappDigits = (profile?.whatsapp_number || '').replace(/[^0-9]/g, '')
  const socialLinks = profile?.social_links || []

  const firstName = displayName.split(' ')[0] || 'them'

  async function toggleRecommend() {
    if (recBusy) return
    setRecBusy(true)
    setRecError('')
    const me = session.user.id
    if (iRecommended) {
      const { error } = await supabase
        .from('recommendations')
        .delete()
        .eq('recommender_id', me)
        .eq('recommended_id', userId)
      if (error) {
        console.error('Error removing recommendation:', error.message)
        setRecError('Could not undo that. Please try again.')
      } else {
        setIRecommended(false)
        setRecCount(c => Math.max(0, c - 1))
      }
    } else {
      const { error } = await supabase
        .from('recommendations')
        .insert({ recommender_id: me, recommended_id: userId })
      if (error) {
        console.error('Error adding recommendation:', error.message)
        setRecError('Could not recommend right now. Please try again.')
      } else {
        setIRecommended(true)
        setRecCount(c => c + 1)
      }
    }
    setRecBusy(false)
  }

  // Fires immediately on tap. Works for messaging yourself too — self-chat
  // is intentionally supported, so this no longer checks isOwnProfile.
  function handleMessage(e) {
    e.preventDefault()
    e.stopPropagation()
    if (!onMessage) {
      console.warn('PublicProfileCard: no onMessage handler was passed in')
      return
    }
    onMessage({ id: userId, name: displayName, avatar: profile?.avatar_url || null })
    onClose()
  }

  return (
    <AnimatePresence>
      <motion.div
        key="profile-card-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        onClick={onClose}
        style={{
          position: 'fixed', inset: 0, zIndex: 400,
          background: 'rgba(10,10,14,0.6)', backdropFilter: 'blur(3px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: '30px 24px',
        }}
      >
        <motion.div
          key="profile-card-panel"
          onClick={e => e.stopPropagation()}
          initial={{ opacity: 0, scale: 0.7, y: 30 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.7, y: 30 }}
          transition={{ type: 'spring', stiffness: 260, damping: 24 }}
          style={{
            position: 'relative',
            width: '100%', maxWidth: '340px', maxHeight: '82vh', overflowY: 'auto',
            background: 'var(--card-bg)', borderRadius: '28px',
            boxShadow: '0 24px 70px rgba(0,0,0,0.4)',
          }}
        >
          <div
            onClick={onClose}
            style={{
              position: 'absolute', top: '14px', right: '14px', zIndex: 5,
              width: '32px', height: '32px', borderRadius: '50%',
              background: 'rgba(124,58,237,0.12)', color: BRAND_PURPLE,
              display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
            }}
          >
            <Icon name="x" size={16} />
          </div>

          {loading ? (
            <div style={{ minHeight: '260px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <div style={{ display: 'flex', gap: '10px' }}>
                {[0, 1, 2].map(i => (
                  <div key={i} style={{ width: '10px', height: '10px', borderRadius: '50%', background: BRAND_PURPLE, animation: `dotPulse 1.2s ease-in-out ${i * 0.2}s infinite` }} />
                ))}
              </div>
              <style>{`@keyframes dotPulse {0%,100%{opacity:.2;transform:scale(.8)}50%{opacity:1;transform:scale(1.2)}}`}</style>
            </div>
          ) : (
            <div style={{ padding: '36px 24px 26px', textAlign: 'center' }}>
              {/* Shared layoutId with the maximized version below — since
                  both are perfect circles (equal width/height), Framer
                  Motion scales this uniformly with no distortion into an
                  oval as it enlarges. */}
              <motion.div
                layoutId="profile-card-avatar"
                onClick={() => setViewingAvatar(true)}
                whileTap={{ scale: 0.96 }}
                style={{
                  width: '104px', height: '104px', borderRadius: '50%', overflow: 'hidden',
                  background: 'rgba(124,58,237,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                  margin: '0 auto', boxShadow: '0 8px 24px rgba(124,58,237,0.25)',
                  border: '4px solid var(--card-bg)', cursor: 'pointer',
                }}
              >
                {profile?.avatar_url ? (
                  <img src={profile.avatar_url} alt={displayName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : (
                  <span style={{ color: BRAND_PURPLE, fontSize: '32px', fontWeight: 700 }}>{initials}</span>
                )}
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.15, duration: 0.25 }}
              >
                <div style={{ fontSize: '19px', fontWeight: 800, color: 'var(--text-strong)', marginTop: '14px' }}>
                  {displayName}{isOwnProfile ? ' (You)' : ''}
                </div>
                <div style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '3px' }}>
                  {profile?.department || 'No department set'}{profile?.year_of_study ? ` · Year ${profile.year_of_study}` : ''}
                </div>

                {profile?.region && (
                  <div style={{
                    display: 'inline-flex', alignItems: 'center', gap: '5px', marginTop: '10px',
                    padding: '4px 11px 4px 9px', borderRadius: '999px', background: 'rgba(124,58,237,0.12)',
                    color: BRAND_PURPLE, fontSize: '12px', fontWeight: 700,
                  }}>
                    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></svg>
                    {profile.region}
                  </div>
                )}

                {recCount > 0 && (
                  <div style={{
                    display: 'inline-flex', alignItems: 'center', gap: '5px', marginTop: '10px', marginLeft: profile?.region ? '6px' : 0,
                    padding: '4px 11px', borderRadius: '999px', background: 'rgba(22,163,74,0.12)',
                    color: '#16A34A', fontSize: '12px', fontWeight: 700,
                  }}>
                    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6z" />
                      <path d="M8.5 12l2.5 2.5 4.5-5" />
                    </svg>
                    Recommended by {recCount} {recCount === 1 ? 'person' : 'people'}
                  </div>
                )}

                {profile?.bio && (
                  <p style={{ margin: '14px 0 0', fontSize: '13px', color: 'var(--text-body)', lineHeight: 1.6 }}>{profile.bio}</p>
                )}

                {skills.length > 0 && (
                  <div style={{ marginTop: '16px' }}>
                    <div style={{
                      fontSize: '10px', fontWeight: 800, letterSpacing: '1px', textTransform: 'uppercase',
                      color: 'var(--text-muted)', marginBottom: '8px',
                    }}>
                      Skills
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', justifyContent: 'center' }}>
                      {skills.map(skill => (
                        <div key={skill.id} style={{ background: 'var(--page-bg)', border: '1px solid var(--app-border-soft)', borderRadius: '999px', padding: '5px 11px', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-strong)' }}>
                          {skill.skill_name}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {socialLinks.length > 0 && (
                  <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', marginTop: '16px' }}>
                    {socialLinks.map((link, idx) => (
                      <a key={idx} href={link.url} target="_blank" rel="noopener noreferrer"
                        style={{ width: '34px', height: '34px', borderRadius: '10px', background: 'rgba(124,58,237,0.12)', color: BRAND_PURPLE, display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}>
                        <Icon name={iconForPlatform(link.platform)} size={15} />
                      </a>
                    ))}
                  </div>
                )}

                {whatsappDigits.length >= 6 && (
                  <a href={whatsappUrlFor(whatsappDigits)} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', marginTop: '14px', fontSize: '12px', fontWeight: 700, color: '#25D366', textDecoration: 'none' }}>
                    <Icon name="whatsapp" size={13} color="#25D366" />
                    WhatsApp
                  </a>
                )}

                {!hideMessageButton && (
                  <button
                    type="button"
                    onClick={handleMessage}
                    style={{
                      width: '100%', marginTop: '22px', padding: '13px', borderRadius: '14px',
                      border: 'none', background: BRAND_PURPLE, color: '#fff',
                      fontWeight: 700, fontSize: '14px', cursor: 'pointer',
                      boxShadow: '0 6px 20px rgba(124,58,237,0.35)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '7px',
                      appearance: 'none', WebkitAppearance: 'none', MozAppearance: 'none',
                      outline: 'none',
                    }}
                  >
                    <Icon name="send" size={14} />
                    {isOwnProfile ? 'Message Yourself' : 'Message'}
                  </button>
                )}

                {allowRecommend && !isOwnProfile && (canRecommend || iRecommended) && (
                  <button
                    type="button"
                    onClick={toggleRecommend}
                    disabled={recBusy}
                    style={{
                      width: '100%', marginTop: hideMessageButton ? '22px' : '10px', padding: '12px', borderRadius: '14px',
                      border: iRecommended ? '1.5px solid transparent' : `1.5px solid ${BRAND_PURPLE}`,
                      background: iRecommended ? 'rgba(22,163,74,0.12)' : 'transparent',
                      color: iRecommended ? '#16A34A' : BRAND_PURPLE,
                      fontWeight: 700, fontSize: '13.5px', cursor: recBusy ? 'default' : 'pointer',
                      display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '7px',
                      appearance: 'none', WebkitAppearance: 'none', outline: 'none',
                    }}
                  >
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6z" />
                      <path d="M8.5 12l2.5 2.5 4.5-5" />
                    </svg>
                    {recBusy ? 'Please wait...' : iRecommended ? 'Recommended · tap to undo' : `Recommend ${firstName}`}
                  </button>
                )}

                {allowRecommend && !isOwnProfile && !canRecommend && !iRecommended && (
                  <p style={{ margin: '12px 0 0', fontSize: '11.5px', color: 'var(--text-muted)', lineHeight: 1.4 }}>
                    Chat with {firstName} first to be able to recommend them.
                  </p>
                )}

                {recError && (
                  <p style={{ margin: '10px 0 0', fontSize: '12px', fontWeight: 600, color: 'var(--danger)' }}>{recError}</p>
                )}
              </motion.div>
            </div>
          )}
        </motion.div>
      </motion.div>

      {/* MAXIMIZED AVATAR — a bigger circle, not a fullscreen rectangle
          like the post/news image viewers. Tapping anywhere outside the
          circle closes it. */}
      {viewingAvatar && (
        <motion.div
          key="avatar-maximize-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={() => setViewingAvatar(false)}
          style={{
            position: 'fixed', inset: 0, zIndex: 450,
            background: 'rgba(10,10,14,0.75)', backdropFilter: 'blur(4px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            padding: '40px',
          }}
        >
          <motion.div
            layoutId="profile-card-avatar"
            transition={{ type: 'spring', stiffness: 260, damping: 26 }}
            onClick={e => e.stopPropagation()}
            style={{
              width: 'min(78vw, 320px)', height: 'min(78vw, 320px)',
              borderRadius: '50%', overflow: 'hidden',
              background: 'rgba(124,58,237,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center',
              boxShadow: '0 20px 60px rgba(0,0,0,0.5)',
              border: '4px solid var(--card-bg)',
            }}
          >
            {profile?.avatar_url ? (
              <img src={profile.avatar_url} alt={displayName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : (
              <span style={{ color: BRAND_PURPLE, fontSize: '72px', fontWeight: 700 }}>{initials}</span>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export default PublicProfileCard