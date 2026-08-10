/** Room accents. A room gets one at creation and it colors everything. */
export const ACCENTS = ["lime", "tangerine", "violet", "cyan"] as const;
export type Accent = (typeof ACCENTS)[number];
