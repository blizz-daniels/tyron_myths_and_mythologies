/** Converts unsigned height samples into world-space elevation. */
export function heightFromSample(sample: number, maximumSample: 255 | 65_535, minimumHeight: number, maximumHeight: number): number {
  if (!Number.isFinite(sample) || !Number.isFinite(minimumHeight) || !Number.isFinite(maximumHeight)) {
    throw new Error('Height conversion needs finite numeric inputs.');
  }
  const normalized = Math.min(1, Math.max(0, sample / maximumSample));
  return minimumHeight + normalized * (maximumHeight - minimumHeight);
}

export function chunkCoordinate(worldPosition: number, chunkSize: number): number {
  if (chunkSize <= 0) throw new Error('Chunk size must be positive.');
  return Math.floor(worldPosition / chunkSize);
}
