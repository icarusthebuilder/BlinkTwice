import type { DatabaseSync } from 'node:sqlite'
import { fieldAt } from '../receipt-values'

export function storeTokenMetadata(db: DatabaseSync, mint: string, info: unknown): void {
  const text = (field: string): string | null => {
    const value = fieldAt(info, 'attributes.' + field)
    return typeof value === 'string' && value.trim() ? value.trim() : null
  }
  const logo = text('image_url')
  const imageUrl = logo?.startsWith('https://') ? logo : null
  const name = text('name')
  const symbol = text('symbol')
  if (name || symbol || imageUrl) {
    db.prepare('INSERT INTO token_metadata VALUES (?, ?, ?, ?) ON CONFLICT(mint) DO UPDATE SET name=coalesce(excluded.name,name),symbol=coalesce(excluded.symbol,symbol),image_url=coalesce(excluded.image_url,image_url)')
      .run(mint, name, symbol, imageUrl)
  }
}
