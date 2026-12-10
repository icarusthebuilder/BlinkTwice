export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}
export async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, options)
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    throw new ApiError(
      response.status,
      typeof body?.error === 'string' ? body.error : 'Request unavailable',
    )
  }
  return response.json()
}
export function apiUrl(path: string): string {
  return '/api/' + path
}
