import { supabase } from './supabase'

// The most skills one profile can list. The database enforces the same number.
export const MAX_SKILLS = 5

// Supabase returns a limited number of rows per request, so ask in batches
// until there are none left.
export async function fetchAllRows(makeQuery) {
  const rows = []
  for (;;) {
    const { data, error } = await makeQuery().range(rows.length, rows.length + 999)
    if (error) return { data: null, error }
    if (!data?.length) return { data: rows, error: null }
    rows.push(...data)
  }
}

// True when every typed word appears in the skill, in any order, so
// "cake baking" also finds "Baking cakes".
export function skillMatches(skill, typed) {
  const name = skill.toLowerCase()
  return typed.toLowerCase().split(/\s+/).filter(Boolean)
    .every(word => name.includes(word.length > 5 ? word.replace(/ing$/, '') : word))
}

// One entry per skill, ignoring capital letters.
export function uniqueSkills(names) {
  const seen = new Map()
  names.forEach(n => {
    const name = n?.trim()
    if (name && !seen.has(name.toLowerCase())) seen.set(name.toLowerCase(), name)
  })
  return [...seen.values()]
}
