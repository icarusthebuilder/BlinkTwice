import { apiHandler, json } from '../http'
export default apiHandler((event) => json({ mode: event.context.receipts.mode }))
