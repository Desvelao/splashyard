export const QUALITY_LEVELS = ['low', 'medium', 'high'] as const;
export type QualityLevel = (typeof QUALITY_LEVELS)[number];

export interface Quality {
  /** Highest number of canvas pixels per CSS pixel. */
  pixelRatio: number;
  /** Size of the shadow map, or 0 for no shadows. */
  shadowResolution: number;
  /** Share of particles that are created. */
  particles: number;
  /** Clouds and butterflies. */
  scenery: boolean;
}

export const QUALITY: Record<QualityLevel, Quality> = {
  low: { pixelRatio: 1, shadowResolution: 0, particles: 0.5, scenery: false },
  medium: { pixelRatio: 1.25, shadowResolution: 2048, particles: 1, scenery: true },
  high: { pixelRatio: 2, shadowResolution: 4096, particles: 1, scenery: true },
};
