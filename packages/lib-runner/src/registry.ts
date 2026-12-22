
import { Session, type SessionOpts } from './session.js';

/** What sessions have in common, unless overridden when creating them. */
export type SessionDefaults = Omit<SessionOpts, 'id' | 'type'>;

export type CreateSessionOpts = Pick<SessionOpts, 'id' | 'type'>
  & Partial<Pick<SessionOpts, 'tools' | 'max_steps'>>;

/**
 * Owns every loaded session, whatever its type. Two instances of the same
 * session would run concurrent turns on the same history: sessions must only
 * be created through here.
 */
export class SessionRegistry {

  #defaults: SessionDefaults;
  #sessions: Map<string, Session> = new Map();
  #stopping: boolean = false;

  constructor(defaults: SessionDefaults) {
    this.#defaults = defaults;
  }

  get(id: string): Session | undefined {
    return this.#sessions.get(id);
  }

  /** Throws if the session is already loaded. */
  create(opts: CreateSessionOpts): Session {
    if (this.#sessions.has(opts.id)) {
      throw new Error(`session ${opts.id} is already loaded`);
    }
    const session = new Session({ ...this.#defaults, ...opts });
    if (this.#stopping) {
      session.stop();
    }
    this.#sessions.set(opts.id, session);
    return session;
  }

  /** To be called once a child session is over. */
  delete(id: string): void {
    this.#sessions.delete(id);
  }

  /** Resolves once no session has a turn in progress. */
  async idle(): Promise<void> {
    while (true) {
      const running = Array.from(this.#sessions.values()).filter(session => session.running);
      if (running.length === 0) {
        return;
      }
      await Promise.all(running.map(session => session.idle()));
    }
  }

  /**
   * Stops all sessions, including those created later, and waits for turns in
   * progress to end. Returns false if some did not within the given time.
   */
  async stop(timeout_ms: number): Promise<boolean> {
    this.#stopping = true;
    for (const session of this.#sessions.values()) {
      session.stop();
    }
    let timer: NodeJS.Timeout | undefined;
    const expired = new Promise<boolean>((resolve) => {
      timer = setTimeout(() => resolve(false), timeout_ms);
    });
    try {
      return await Promise.race([this.idle().then(() => true), expired]);
    } finally {
      clearTimeout(timer);
    }
  }

}
