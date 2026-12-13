import apiClient from './apiClient'
import type { TokenResponse, User } from '../types/api'

export interface LoginPayload {
  email: string
  password: string
}

export interface RegisterPayload {
  name: string
  email: string
  password: string
}

/** POST /api/v1/auth/login -> { access_token, token_type } */
export async function login(payload: LoginPayload): Promise<TokenResponse> {
  const { data } = await apiClient.post<TokenResponse>(
    '/api/v1/auth/login',
    payload,
  )
  return data
}

/**
 * POST /api/v1/auth/register -> 201 UserResponse (no token).
 * The backend always creates a CUSTOMER; callers must not send a role.
 */
export async function register(payload: RegisterPayload): Promise<User> {
  const { data } = await apiClient.post<User>(
    '/api/v1/auth/register',
    payload,
  )
  return data
}

/** GET /api/v1/auth/me -> current user (identity + role source of truth). */
export async function getMe(): Promise<User> {
  const { data } = await apiClient.get<User>('/api/v1/auth/me')
  return data
}
