/** Stable curated Unsplash photo URLs (category-based), with gradient fallback. */
const CATEGORY_IMAGES: Record<string, string> = {
  technology:
    'https://images.unsplash.com/photo-1540575467063-178a50c2df87?auto=format&fit=crop&w=1200&q=80',
  music:
    'https://images.unsplash.com/photo-1470229722913-7c0e2dbbafd3?auto=format&fit=crop&w=1200&q=80',
  sports:
    'https://images.unsplash.com/photo-1461896836934-ffe607ba8211?auto=format&fit=crop&w=1200&q=80',
  food:
    'https://images.unsplash.com/photo-1414235077428-338989a2e8c0?auto=format&fit=crop&w=1200&q=80',
  arts:
    'https://images.unsplash.com/photo-1501281668745-f7f57925c3b4?auto=format&fit=crop&w=1200&q=80',
  workshop:
    'https://images.unsplash.com/photo-1552664730-d307ca884978?auto=format&fit=crop&w=1200&q=80',
  default:
    'https://images.unsplash.com/photo-1492684223066-81342ee5ff30?auto=format&fit=crop&w=1200&q=80',
}

const GRADIENTS: Record<string, string> = {
  technology: 'from-violet-600 to-indigo-700',
  music: 'from-fuchsia-600 to-purple-700',
  sports: 'from-emerald-500 to-teal-700',
  food: 'from-orange-500 to-rose-600',
  arts: 'from-pink-500 to-violet-700',
  workshop: 'from-sky-500 to-indigo-700',
  default: 'from-primary to-primary-dark',
}

function normalize(category: string): string {
  const key = category.trim().toLowerCase()
  return CATEGORY_IMAGES[key] ? key : 'default'
}

export function getEventImage(category: string): string {
  return CATEGORY_IMAGES[normalize(category)]
}

export function getCategoryGradient(category: string): string {
  return GRADIENTS[normalize(category)]
}
