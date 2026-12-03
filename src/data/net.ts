// Multiplayer (MP1): rates and sizes of the network layer (src/net). Room limits that the server
// also needs (members, grace periods) are in src/net/protocol.ts.

export const NET = {
  /** Snapshots of the moving world sent by the host per second (spec: 10..20 Hz). */
  snapshotHz: 15,
  /** Zombies farther than this (m) from every player, and neither chasing nor down, are refreshed every `farEvery`-th snapshot. */
  nearRange: 200,
  farEvery: 2,
  /** Guests send their pose and controls this often (Hz). */
  inputHz: 20,
  /** Guests draw the world this far (ms) behind the host's clock, so that two snapshots are always at hand. */
  interpDelayMs: 150,
  /** Longest a moving thing is extrapolated past its last record (ms) before it holds still. */
  extrapolateMs: 120,
  /** The slow part of the state (colony, base, research...) at most this often (s), and soon after a guest's command. */
  metaSeconds: 2,
  metaAfterCommandMs: 200,
  /** The strategic map's cell arrays: on a new day, a new area, and at least this often (s). */
  cellsSeconds: 60,
  /** Largest binary frame of a compressed state message (bytes). */
  chunkBytes: 60_000,
  /** Round-trip probes between a guest and the host (s). */
  pingSeconds: 2,
  /** Reconnecting after a dropped connection: delays between tries (ms); after the last one the guest gives up. */
  reconnectDelaysMs: [500, 1000, 2000, 3000, 5000, 5000, 5000, 5000],
  /** A guest whose game area this far (m) from the host is put next to the host when the world arrives. */
  joinOffset: 2.5,
  /** Remote bodies ease towards their latest pose at this rate (1/s) on the host. */
  peerSmoothing: 14,
  /** MP2: what the host's sim keeps about a guest's body goes back to it this often (Hz; at once when it has events). */
  selfHz: 10,
  /** MP2: after a guest asks for a weapon change (craft, the rack), its own weapon reports are set aside this long (ms). */
  gearHoldMs: 600,
  /** MP2: a guest draws its own bullets from its own copy at most this long (s); the host's record of them is not shown. */
  ownBulletSeconds: 0.6,
  /** MP2: a pin stays this long (s). */
  pinSeconds: 90,
  /** Byte counters for the status line and the e2e: averaged over this many seconds. */
  rateWindow: 5,
} as const;
