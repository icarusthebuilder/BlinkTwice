import { onMounted, onScopeDispose, ref, type Ref } from 'vue'
import type { FeedData, FeedPayloads } from '@receipts/contracts/agent-api'
import { apiUrl } from './http'

type FeedEvent = keyof FeedPayloads
type Listeners = { [K in FeedEvent]?: (payload: FeedData<K>, cursor: number) => void }
export type FeedConnection = 'Connecting' | 'Connected' | 'Reconnecting' | 'Disconnected'

export function useAgentFeed(
  listeners: Listeners,
  opened?: () => void,
): {
  connection: Ref<FeedConnection>
  reconnect: () => void
} {
  const connection = ref<FeedConnection>('Connecting')
  let stream: EventSource | undefined

  function subscribe<K extends FeedEvent>(source: EventSource, name: K): void {
    const receive = listeners[name]
    if (!receive) return
    source.addEventListener(name, (event: MessageEvent<string>) => {
      const cursor = Number(event.lastEventId)
      if (Number.isSafeInteger(cursor) && cursor > 0) receive(JSON.parse(event.data), cursor)
    })
  }

  function reconnect(): void {
    stream?.close()
    connection.value = 'Connecting'
    const source = new EventSource(apiUrl('feed'))
    stream = source
    source.onopen = () => {
      connection.value = 'Connected'
      opened?.()
    }
    source.onerror = () => {
      connection.value = source.readyState === EventSource.CLOSED ? 'Disconnected' : 'Reconnecting'
    }
    for (const name of Object.keys(listeners) as FeedEvent[]) subscribe(source, name)
  }

  onMounted(reconnect)
  onScopeDispose(() => stream?.close())
  return { connection, reconnect }
}
