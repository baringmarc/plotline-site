/** Two-tap scoring (T10.3a; SPEC §4 "Scoring a game"): what a session plays to, and the winner's points it gives. */
export const SCORE_TARGETS = [11, 15, 21] as const
export type ScoreTarget = (typeof SCORE_TARGETS)[number]

/** A new session plays to 11. */
export const DEFAULT_TARGET: ScoreTarget = 11

export const isScoreTarget = (v: unknown): v is ScoreTarget => (SCORE_TARGETS as readonly unknown[]).includes(v)

/** The winner's points for the loser's: the target, or two more than the loser in a game that ran long. */
export const winnerPoints = (target: ScoreTarget, loser: number): number => Math.max(target, loser + 2)
