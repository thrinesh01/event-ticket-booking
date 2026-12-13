import axios from 'axios'

interface ValidationDetail {
  loc?: unknown[]
  msg?: string
}

/** Turn an Axios error into a single human-readable message. */
export function getErrorMessage(error: unknown, fallback: string): string {
  if (!axios.isAxiosError(error)) {
    return fallback
  }

  const detail = error.response?.data?.detail

  if (typeof detail === 'string' && detail.trim()) {
    return detail
  }

  if (Array.isArray(detail)) {
    const messages = detail
      .map((item) => (item as ValidationDetail)?.msg)
      .filter(Boolean)
    if (messages.length > 0) {
      return messages.join('. ')
    }
  }

  if (error.response?.status === 401) {
    return 'Your session has expired. Please log in again.'
  }

  if (!error.response) {
    return 'Cannot reach the server. Please check that the backend is running.'
  }

  return fallback
}
