// N1: sleeping through the night in a bed, and the protagonist's partner (docs/02_systems_spec.md
// §4.9, §6.5). Logic never carries these numbers.

export const REST = {
  bed: {
    /** A bed can be used from `fromMinute` until `toMinute` the next morning (game minutes of the day). */
    fromMinute: 19 * 60,
    toMinute: 4 * 60 + 30,
    /** Sleep ends at this minute of the morning. */
    wakeMinute: 5 * 60,
    /** How close (m, feet to the bed) and how near its floor (m) the player has to stand to use it. */
    reach: 2.2,
    floorReach: 1.4,
    /**
     * The night is not skipped: it is run, faster. Each fixed step of the sim runs this many game
     * minutes (the minute / hour / day hooks of every system, as the three days after a death do),
     * while the per-step hooks (zombies, the raid's waves) run once as usual. 390 minutes (22:30 to
     * 5:00) take some 78 steps: 1.3 s at x1.
     */
    minutesPerStep: 5,
    /** Health the player gets back per hour slept (besides the ordinary rest at home). */
    healPerHour: 5,
    /** MP: a player who has chosen to sleep and walks this far from the bed has got up again (m). */
    leaveDist: 4,
  },
  partner: {
    /** Names offered when she is named (data, not UI text); the first one (by the seed) is hers until then. */
    names: ['ユイ', 'アヤ', 'ミサキ', 'ハル', 'ナツミ', 'サクラ'] as const,
    /** Longest name the player may give (characters). */
    nameMax: 10,
    /** A little above the average of 3d4-2 (5.5). */
    stats: { ath: 6, kno: 6, spd: 7, sta: 6 },
    /** She starts with no job: the first job she is given is the player's choice (the tutorial asks for it). */
    job: 'idle' as const,
    morale: 70,
    /** Where she waits until she has a name: in front of the headquarters' door (m beyond the wall). */
    waitOut: 2.5,
    /** Her death: everyone's morale, on top of the usual loss of a comrade (COLONY.morale.death). */
    deathMorale: -20,
    /** Talking to her (E): how close (m). */
    reach: 2.4,
    /** The speech bubble over her head: within this distance of the player, at most this many characters. */
    bubbleRange: 30,
    bubbleChars: 20,
  },
} as const;
