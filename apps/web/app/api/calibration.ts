import { apiUrl } from './http'
export function calibrationUrl(version: string): string {
  return apiUrl('calibration') + '?version=' + encodeURIComponent(version)
}
