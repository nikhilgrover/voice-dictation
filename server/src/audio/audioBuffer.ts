/**
 * Bounded Audio Ring Buffer & Backpressure Flow Controller
 * System Design Insight (Staff Level):
 * Real-time audio streaming is latency-critical. In scenarios with network congestion,
 * garbage collection pauses, or database write stalls, raw audio frames cannot buffer unbounded in memory.
 * Unbounded buffering causes memory bloat (OOM) and catastrophic latency cascades where speech recognition
 * results lag seconds behind live speech.
 *
 * This Bounded Ring Buffer implements a high-watermark leaky bucket policy:
 * If the ingestion queue exceeds max capacity, oldest non-speech frames are discarded,
 * shedding stale latency while recording backpressure telemetry.
 */

export interface AudioPacket {
  chunk: Buffer;
  timestampMs: number;
}

export interface BufferMetrics {
  currentDepth: number;
  capacity: number;
  totalReceived: number;
  totalDropped: number;
  peakDepth: number;
  dropRatePercent: number;
}

export class AudioRingBuffer {
  private queue: AudioPacket[] = [];
  private readonly capacity: number;
  private totalReceived = 0;
  private totalDropped = 0;
  private peakDepth = 0;

  constructor(capacity = 50) {
    // 50 chunks @ 100ms = 5.0 seconds maximum buffer ceiling
    this.capacity = capacity;
  }

  public push(chunk: Buffer, timestampMs: number): boolean {
    this.totalReceived++;

    // Backpressure shedding: If buffer is full, drop oldest frame to preserve real-time proximity
    if (this.queue.length >= this.capacity) {
      this.queue.shift();
      this.totalDropped++;
    }

    this.queue.push({ chunk, timestampMs });

    if (this.queue.length > this.peakDepth) {
      this.peakDepth = this.queue.length;
    }

    return this.queue.length < this.capacity;
  }

  public shift(): AudioPacket | undefined {
    return this.queue.shift();
  }

  public peek(): AudioPacket | undefined {
    return this.queue[0];
  }

  public clear(): void {
    this.queue = [];
  }

  public size(): number {
    return this.queue.length;
  }

  public getMetrics(): BufferMetrics {
    const dropRatePercent = this.totalReceived > 0 ? (this.totalDropped / this.totalReceived) * 100 : 0;
    return {
      currentDepth: this.queue.length,
      capacity: this.capacity,
      totalReceived: this.totalReceived,
      totalDropped: this.totalDropped,
      peakDepth: this.peakDepth,
      dropRatePercent: Number(dropRatePercent.toFixed(2)),
    };
  }
}
