export const percent = (n: number): string => (n * 100).toFixed(1) + '%'
export const date = (seconds: number): string =>
  new Date(seconds * 1000).toISOString().replace('T', ' ').slice(0, 16) + ' UTC'
