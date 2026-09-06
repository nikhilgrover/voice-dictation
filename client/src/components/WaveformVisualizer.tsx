import React, { useEffect, useRef } from 'react';

interface WaveformVisualizerProps {
  isRecording: boolean;
  getFrequencyData: () => Uint8Array;
}

export const WaveformVisualizer: React.FC<WaveformVisualizerProps> = ({
  isRecording,
  getFrequencyData,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animationFrameRef = useRef<number | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const render = () => {
      const width = canvas.width;
      const height = canvas.height;
      ctx.clearRect(0, 0, width, height);

      if (!isRecording) {
        // Draw idle baseline line
        ctx.beginPath();
        ctx.strokeStyle = '#374151';
        ctx.lineWidth = 2;
        ctx.moveTo(0, height / 2);
        ctx.lineTo(width, height / 2);
        ctx.stroke();
        return;
      }

      const data = getFrequencyData();
      const numBars = 32;
      const barWidth = (width / numBars) - 3;

      for (let i = 0; i < numBars; i++) {
        // Sample frequency bin
        const binIndex = Math.floor((i / numBars) * data.length);
        const value = data[binIndex] || 0;
        const percent = value / 255;
        const barHeight = Math.max(4, percent * (height - 8));

        const x = i * (barWidth + 3);
        const y = (height - barHeight) / 2;

        // Gradient coloring based on energy
        const gradient = ctx.createLinearGradient(0, y, 0, y + barHeight);
        gradient.addColorStop(0, '#38bdf8');
        gradient.addColorStop(1, '#2563eb');

        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barHeight, 2);
        ctx.fill();
      }

      animationFrameRef.current = requestAnimationFrame(render);
    };

    animationFrameRef.current = requestAnimationFrame(render);

    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [isRecording, getFrequencyData]);

  return (
    <canvas
      ref={canvasRef}
      width={400}
      height={48}
      style={{
        display: 'block',
        maxWidth: '100%',
        height: '48px',
      }}
    />
  );
};
