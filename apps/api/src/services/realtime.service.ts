import type { ServerResponse } from 'node:http';

export type RealtimeEventType = 'notification' | 'task_message' | 'ping';

export class RealtimeService {
  private readonly clients = new Map<string, Set<ServerResponse>>();

  subscribe(userId: string, stream: ServerResponse): () => void {
    let set = this.clients.get(userId);
    if (!set) {
      set = new Set();
      this.clients.set(userId, set);
    }
    set.add(stream);

    const heartbeat = setInterval(() => {
      if (!stream.writableEnded) {
        stream.write(`event: ping\ndata: {}\n\n`);
      }
    }, 25_000);

    return () => {
      clearInterval(heartbeat);
      const current = this.clients.get(userId);
      if (current) {
        current.delete(stream);
        if (current.size === 0) {
          this.clients.delete(userId);
        }
      }
    };
  }

  emit(userId: string, event: RealtimeEventType, payload: unknown): void {
    const set = this.clients.get(userId);
    if (!set || set.size === 0) return;

    const data = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const stream of set) {
      if (!stream.writableEnded) {
        stream.write(data);
      }
    }
  }
}
