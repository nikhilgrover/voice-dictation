import { Redis } from 'ioredis';
import { ServerMessage } from '../types/protocol.js';

class RedisService {
  private pubClient: Redis | null = null;
  private subClient: Redis | null = null;
  private isConnected = false;

  constructor() {
    const redisUrl = process.env.REDIS_URL || (process.env.REDIS_HOST ? `redis://${process.env.REDIS_HOST}:${process.env.REDIS_PORT || 6379}` : null);

    if (redisUrl) {
      try {
        this.pubClient = new Redis(redisUrl, {
          maxRetriesPerRequest: 3,
          retryStrategy: (times) => Math.min(times * 100, 3000),
          lazyConnect: true,
        });

        this.subClient = new Redis(redisUrl, {
          maxRetriesPerRequest: 3,
          retryStrategy: (times) => Math.min(times * 100, 3000),
          lazyConnect: true,
        });

        this.initConnection();
      } catch (err) {
        console.warn('[Redis] Failed to initialize Redis client, falling back to standalone mode:', err);
      }
    } else {
      console.log('[Redis] No REDIS_URL configured; running in standalone local mode.');
    }
  }

  private async initConnection() {
    if (!this.pubClient || !this.subClient) return;

    try {
      await Promise.all([this.pubClient.connect(), this.subClient.connect()]);
      this.isConnected = true;
      console.log('[Redis] Connected successfully to Redis cluster/instance for distributed state & pub/sub.');

      this.pubClient.on('error', (err) => console.warn('[Redis Pub Error]', err.message));
      this.subClient.on('error', (err) => console.warn('[Redis Sub Error]', err.message));
    } catch (err: any) {
      console.warn(`[Redis] Connection failed (${err.message}); operating in standalone mode.`);
      this.isConnected = false;
    }
  }

  public async publishSessionEvent(sessionId: string, message: ServerMessage): Promise<void> {
    if (!this.isConnected || !this.pubClient) return;

    try {
      const channel = `voice:events:${sessionId}`;
      await this.pubClient.publish(channel, JSON.stringify(message));
    } catch (err: any) {
      console.warn(`[Redis] Failed to publish event to session ${sessionId}:`, err.message);
    }
  }

  public async pushAudioStreamChunk(sessionId: string, pcmChunk: Buffer, timestampMs: number): Promise<void> {
    if (!this.isConnected || !this.pubClient) return;

    try {
      const streamKey = `voice:audio:${sessionId}`;
      // Use Redis Streams (XADD) with MAXLEN to prevent unbounded stream growth
      await this.pubClient.xadd(
        streamKey,
        'MAXLEN',
        '~',
        '1000',
        '*',
        'timestamp',
        timestampMs.toString(),
        'chunk',
        pcmChunk.toString('base64')
      );
    } catch (err: any) {
      console.warn(`[Redis] Failed to append audio to stream ${sessionId}:`, err.message);
    }
  }

  public async cacheSessionState(sessionId: string, state: Record<string, any>, ttlSeconds = 86400): Promise<void> {
    if (!this.isConnected || !this.pubClient) return;

    try {
      const key = `voice:session:${sessionId}:meta`;
      await this.pubClient.set(key, JSON.stringify(state), 'EX', ttlSeconds);
    } catch (err: any) {
      console.warn(`[Redis] Failed to cache session state for ${sessionId}:`, err.message);
    }
  }

  public async getCachedSessionState(sessionId: string): Promise<Record<string, any> | null> {
    if (!this.isConnected || !this.pubClient) return null;

    try {
      const key = `voice:session:${sessionId}:meta`;
      const data = await this.pubClient.get(key);
      return data ? JSON.parse(data) : null;
    } catch (err: any) {
      console.warn(`[Redis] Failed to retrieve session state for ${sessionId}:`, err.message);
      return null;
    }
  }

  public isAvailable(): boolean {
    return this.isConnected;
  }

  public async disconnect(): Promise<void> {
    if (this.pubClient) await this.pubClient.quit();
    if (this.subClient) await this.subClient.quit();
    this.isConnected = false;
  }
}

export const redisService = new RedisService();
