export const SEEK_SECONDS = { arrowleft: -5, arrowright: 5, arrowdown: -10, arrowup: 10, z: -10, x: 10 };
export const RATE_STEPS = { s: -1, d: 1 };

export function stepRate(rate, direction) {
  return Math.min(3, Math.max(0.5, Math.round((rate + direction * 0.1) * 100) / 100));
}

export function seekVideo(video, seconds) {
  const duration = Number.isFinite(video.duration) ? video.duration : Infinity;
  video.currentTime = Math.max(0, Math.min(duration, video.currentTime + seconds));
}
