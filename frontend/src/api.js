// The browser can use the Vite proxy in development or an explicit backend URL
// in production. Keeping URL construction in one place makes the two processes
// independently deployable without duplicating API paths throughout the UI.
const configuredBase = typeof import.meta.env?.VITE_API_BASE_URL === 'string'
  ? import.meta.env.VITE_API_BASE_URL.trim().replace(/\/$/, '')
  : ''

export function apiURL(path) {
  if (typeof path !== 'string' || !path) return path
  if (/^[a-z][a-z\d+.-]*:/i.test(path)) return path
  return configuredBase + (path.startsWith('/') ? path : '/' + path)
}
