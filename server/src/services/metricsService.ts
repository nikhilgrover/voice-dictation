/**
 * Telemetry & Observability Service
 * System Design Insight:
 * Production voice gateways require real-time observability into audio throughput,
 * VAD speech duty-cycle, packet loss, and backpressure drops.
 */

export interface SystemMetricsSnapshot {
  activeConnections: number;
  totalSessions: number;
  totalAudioFramesIngested: number;
  totalAudioDurationSeconds: number;
  totalSpeechFrames: number;
  totalSilenceFrames: number;
  speechDutyCyclePercent: number;
  totalSegmentsCommitted: number;
  totalFramesDropped: number;
  serverUptimeSeconds: number;
  memoryUsageMb: {
    rss: number;
    heapUsed: number;
    heapTotal: number;
  };
}

class MetricsService {
  private activeConnections = 0;
  private totalSessions = 0;
  private totalAudioFrames = 0;
  private totalSpeechFrames = 0;
  private totalSilenceFrames = 0;
  private totalSegmentsCommitted = 0;
  private totalFramesDropped = 0;
  private startTime = Date.now();

  public incrementConnections(): void {
    this.activeConnections++;
  }

  public decrementConnections(): void {
    this.activeConnections = Math.max(0, this.activeConnections - 1);
  }

  public incrementSessions(): void {
    this.totalSessions++;
  }

  public recordAudioFrame(isSpeech: boolean): void {
    this.totalAudioFrames++;
    if (isSpeech) {
      this.totalSpeechFrames++;
    } else {
      this.totalSilenceFrames++;
    }
  }

  public recordSegmentCommitted(): void {
    this.totalSegmentsCommitted++;
  }

  public recordFramesDropped(count = 1): void {
    this.totalFramesDropped += count;
  }

  public getSnapshot(): SystemMetricsSnapshot {
    const mem = process.memoryUsage();
    const uptimeSeconds = Math.floor((Date.now() - this.startTime) / 1000);
    const audioSeconds = Number(((this.totalAudioFrames * 100) / 1000).toFixed(1)); // 100ms per frame
    const dutyCycle = this.totalAudioFrames > 0 ? (this.totalSpeechFrames / this.totalAudioFrames) * 100 : 0;

    return {
      activeConnections: this.activeConnections,
      totalSessions: this.totalSessions,
      totalAudioFramesIngested: this.totalAudioFrames,
      totalAudioDurationSeconds: audioSeconds,
      totalSpeechFrames: this.totalSpeechFrames,
      totalSilenceFrames: this.totalSilenceFrames,
      speechDutyCyclePercent: Number(dutyCycle.toFixed(2)),
      totalSegmentsCommitted: this.totalSegmentsCommitted,
      totalFramesDropped: this.totalFramesDropped,
      serverUptimeSeconds: uptimeSeconds,
      memoryUsageMb: {
        rss: Number((mem.rss / (1024 * 1024)).toFixed(1)),
        heapUsed: Number((mem.heapUsed / (1024 * 1024)).toFixed(1)),
        heapTotal: Number((mem.heapTotal / (1024 * 1024)).toFixed(1)),
      },
    };
  }
}

export const metricsService = new MetricsService();
