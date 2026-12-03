// The few Cloudflare Workers runtime types the room server uses (instead of a dependency on
// @cloudflare/workers-types, whose globals clash with the DOM library of the game's tsconfig).

export interface WorkerSocket {
  send(data: string | ArrayBuffer | ArrayBufferView): void;
  close(code?: number, reason?: string): void;
  serializeAttachment(value: unknown): void;
  deserializeAttachment(): unknown;
}

export interface DurableObjectStorage {
  get(key: string): Promise<unknown>;
  put(key: string, value: unknown): Promise<void>;
  deleteAll(): Promise<void>;
  setAlarm(at: number): Promise<void>;
  deleteAlarm(): Promise<void>;
}

export interface DurableObjectState {
  readonly storage: DurableObjectStorage;
  acceptWebSocket(ws: WorkerSocket, tags?: string[]): void;
  getWebSockets(tag?: string): WorkerSocket[];
  blockConcurrencyWhile<T>(fn: () => Promise<T>): Promise<T>;
}

export interface DurableObjectStub {
  fetch(input: string | Request, init?: RequestInit): Promise<Response>;
}

export interface DurableObjectNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): DurableObjectStub;
}

declare global {
  /** Workers runtime: a connected pair of sockets (0 = client end, 1 = server end). */
  var WebSocketPair: { new (): { 0: WorkerSocket; 1: WorkerSocket } };
}
