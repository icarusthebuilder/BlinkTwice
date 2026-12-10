export interface ReadinessCheck {
  name: string
  status: 'pass' | 'fail' | 'unverified'
  detail: string
}

export function check(
  name: string,
  status: ReadinessCheck['status'],
  detail: string,
): ReadinessCheck {
  return { name, status, detail }
}
