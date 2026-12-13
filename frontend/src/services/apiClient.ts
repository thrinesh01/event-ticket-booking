import axios from 'axios'

export const TOKEN_STORAGE_KEY = 'eventora_token'

/**
 * Dispatched on `window` when any API request returns 401. AuthContext
 * listens for it and clears the authenticated user, so the navbar and
 * route guards fall back to the logged-out state without a page reload.
 * Using a DOM event keeps apiClient decoupled from React state and
 * avoids circular imports.
 */
export const UNAUTHORIZED_EVENT = 'eventora:unauthorized'

const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000',
  headers: { 'Content-Type': 'application/json' },
})

apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_STORAGE_KEY)
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    // A 401 means the stored token is invalid/expired: drop it and
    // notify AuthContext so React state matches storage. Navigation is
    // left to React Router guards (no full-page redirect / reload here).
    if (error.response?.status === 401) {
      localStorage.removeItem(TOKEN_STORAGE_KEY)
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT))
    }
    return Promise.reject(error)
  },
)

export default apiClient
