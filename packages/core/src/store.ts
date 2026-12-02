import { DeliveryAttemptSchema, type MessageEnvelope, type DeliveryAttempt } from '@civic-relay/schemas';
import { CryptoManager } from './crypto.js';
import { assertSameMessage, isExpired, parseUntrustedMessage } from './envelope.js';
import { get, set, createStore, UseStore } from 'idb-keyval';

export type DeliveryState = 'QUEUED' | 'ACKNOWLEDGED' | 'DELIVERED' | 'EXPIRED';
const DELIVERY_STATES: readonly DeliveryState[] = ['QUEUED', 'ACKNOWLEDGED', 'DELIVERED', 'EXPIRED'];

/**
 * Política de entrega efectiva (auditoría P1-2). `degraded` = se completó con menos rutas que el
 * objetivo por prioridad porque no había más rutas: la UI debe mostrarlo, no ocultarlo.
 */
export interface DeliveryPolicy {
  target: number;
  required: number;
  availableRoutes: number;
  degraded: boolean;
}

/** Sustituto en memoria de IndexedDB, solo para pruebas en Node (sin `indexedDB`). */
type KvForTests = { get: (key: string) => Promise<unknown> } | null;
let kvForTests: KvForTests = null;
export function setKvForTests(kv: KvForTests): void { kvForTests = kv; }

/**
 * Message store with IndexedDB persistence for offline-first capabilities.
 */
export class MessageStore {
  private readonly messages = new Map<string, MessageEnvelope>();
  private readonly states = new Map<string, DeliveryState>();
  private readonly acknowledgments = new Map<string, Set<string>>();
  private readonly policies = new Map<string, DeliveryPolicy>();
  private readonly idbStore?: UseStore;
  private writeChain: Promise<void> = Promise.resolve();
  private persistenceError: unknown = null;

  constructor(private readonly now: () => number = Date.now) {
    if (typeof indexedDB !== 'undefined') {
      this.idbStore = createStore('civic-relay-db', 'message-store');
    }
  }

  async loadFromStorage(): Promise<void> {
    const idb = this.idbStore;
    const kv = kvForTests;
    if (!idb && !kv) return;
    const read = <T>(key: string): Promise<T | undefined> =>
      (kv ? kv.get(key) : get<T>(key, idb as UseStore)) as Promise<T | undefined>;
    try {
      // A single atomic snapshot avoids torn writes between the messages/states/acks keys.
      // Legacy keys are read only for migration from the first demo version.
      const snapshot = await read<{
        messages: MessageEnvelope[];
        states: [string, DeliveryState][];
        acks: [string, string[]][];
      }>('snapshot');
      const storedMessages = snapshot?.messages ?? await read<MessageEnvelope[]>('messages');
      const storedStates = snapshot?.states ?? await read<[string, DeliveryState][]>('states');
      const storedAcks = snapshot?.acks ?? await read<[string, string[]][]>('acks');
      
      if (storedMessages) {
        for (const m of storedMessages) {
          // Never trust browser storage to upgrade a message into an official notice.
          try {
            const validated = parseUntrustedMessage(m, this.now());
            this.messages.set(validated.id, validated);
          } catch {
            console.warn('Ignoring invalid or untrusted local message');
          }
        }
      }
      // Auditoría P2-1: estados y ACKs se validan y se reconcilian con los mensajes cargados.
      // Un estado sin mensaje, un estado desconocido o un «entregado» sin ningún ACK no se cree.
      const ackEntries = new Map<string, Set<string>>();
      for (const entry of Array.isArray(storedAcks) ? storedAcks : []) {
        if (!Array.isArray(entry) || typeof entry[0] !== 'string' || !Array.isArray(entry[1])) continue;
        if (!this.messages.has(entry[0])) continue;
        ackEntries.set(entry[0], new Set(entry[1].filter((p): p is string => typeof p === 'string' && p.length > 0)));
      }
      const stateEntries = new Map<string, DeliveryState>();
      for (const entry of Array.isArray(storedStates) ? storedStates : []) {
        if (!Array.isArray(entry) || typeof entry[0] !== 'string') continue;
        if (!this.messages.has(entry[0]) || !DELIVERY_STATES.includes(entry[1])) continue;
        stateEntries.set(entry[0], entry[1]);
      }
      for (const [id, message] of this.messages) {
        const acks = ackEntries.get(id) ?? new Set<string>();
        let state = stateEntries.get(id) ?? 'QUEUED';
        if ((state === 'DELIVERED' || state === 'ACKNOWLEDGED') && acks.size === 0) state = 'QUEUED';
        if (state !== 'DELIVERED' && state !== 'EXPIRED' && isExpired(message, this.now())) state = 'EXPIRED';
        this.acknowledgments.set(id, acks);
        this.states.set(id, state);
      }
    } catch (e) {
      console.error('Failed to load MessageStore from IndexedDB', e);
      throw e;
    }
  }

  /**
   * Serialize immutable, coherent snapshots. A browser crash cannot leave an
   * acknowledged delivery state paired with stale message data across keys.
   * Real durability still requires browser power-loss tests.
   */
  private persist(): void {
    const db = this.idbStore;
    if (!db) return;
    const snapshot = {
      messages: Array.from(this.messages.values()),
      states: Array.from(this.states.entries()),
      acks: Array.from(this.acknowledgments.entries()).map(
        ([key, paths]) => [key, Array.from(paths)] as [string, string[]]
      ),
    };
    this.writeChain = this.writeChain.catch(() => undefined).then(async () => {
      await set('snapshot', snapshot, db);
      this.persistenceError = null;
    }).catch((error: unknown) => {
      this.persistenceError = error;
      console.error('Failed to persist MessageStore to IndexedDB', error);
    });
  }

  /** Caller must await this before reporting that a message is safely staged. */
  async flushPersistence(): Promise<void> {
    await this.writeChain;
    if (this.persistenceError) throw new Error('Local message persistence failed');
  }

  enqueue(input: unknown): MessageEnvelope {
    const message = parseUntrustedMessage(input, this.now());
    const existing = this.messages.get(message.id);
    if (existing) {
      assertSameMessage(existing, message);
      return structuredClone(existing);
    }

    if (isExpired(message, this.now())) throw new Error('Expired message rejected');

    // Delivery history is local bookkeeping, never trusted from the sender.
    message.deliveryHistory = [];
    this.messages.set(message.id, message);
    this.states.set(message.id, 'QUEUED');
    this.acknowledgments.set(message.id, new Set());
    
    this.persist();
    return structuredClone(message);
  }

  /** Experimental primitive wrapper; the demo does not claim live E2E encryption. */
  async encryptAndStore(message: MessageEnvelope, recipientPublicKey: string): Promise<void> {
    const encrypted = await CryptoManager.encryptMessage(message, recipientPublicKey);
    this.enqueue(encrypted);
  }

  /** Sender still owes delivery along at least one route for these states. */
  getQueued(): MessageEnvelope[] {
    this.cleanupExpired();
    return this.getAll().filter((message) => {
      const state = this.states.get(message.id);
      return state === 'QUEUED' || state === 'ACKNOWLEDGED';
    });
  }

  /**
   * Entregados con política degradada y aún vigentes: no están «en cola» (el recibo ya está probado),
   * pero se reintentan oportunistamente por rutas nuevas hasta cubrir el objetivo multipath.
   */
  getUpgradeable(): MessageEnvelope[] {
    this.cleanupExpired();
    return this.getAll().filter((message) =>
      this.states.get(message.id) === 'DELIVERED' && this.policies.get(message.id)?.degraded === true && !isExpired(message, this.now()));
  }

  getAll(): MessageEnvelope[] {
    return structuredClone(Array.from(this.messages.values()));
  }

  get(id: string): MessageEnvelope | undefined {
    const message = this.messages.get(id);
    return message ? structuredClone(message) : undefined;
  }

  getState(id: string): DeliveryState | undefined {
    this.cleanupExpired();
    return this.states.get(id);
  }

  hasAcknowledgment(messageId: string, transportId: string): boolean {
    return this.acknowledgments.get(messageId)?.has(transportId) ?? false;
  }

  getAcknowledgedPaths(messageId: string): string[] {
    return Array.from(this.acknowledgments.get(messageId) ?? []);
  }

  /** Internal receiver-Ack movement. A transport returning accepted is not enough. */
  recordDeliveryAttempt(messageId: string, attempt: DeliveryAttempt): void {
    const message = this.messages.get(messageId);
    if (!message) return;
    const validated = DeliveryAttemptSchema.parse(attempt);

    let changed = false;

    if (validated.status === 'DELIVERED') {
      this.acknowledgments.get(messageId)?.add(validated.transportId);
      const previous = message.deliveryHistory.findIndex(
        (item) => item.transportId === validated.transportId && item.status === 'DELIVERED'
      );
      if (previous >= 0) message.deliveryHistory[previous] = validated;
      else message.deliveryHistory.push(validated);
      const current = this.states.get(messageId);
      if (current !== 'DELIVERED' && current !== 'EXPIRED') {
        this.states.set(messageId, 'ACKNOWLEDGED');
      }
      changed = true;
    } else {
      message.deliveryHistory.push(validated);
      changed = true;
    }

    if (changed) this.persist();
  }

  setDeliveryPolicy(messageId: string, policy: DeliveryPolicy): void {
    if (this.messages.has(messageId)) this.policies.set(messageId, { ...policy });
  }

  getDeliveryPolicy(messageId: string): DeliveryPolicy | undefined {
    const p = this.policies.get(messageId);
    return p ? { ...p } : undefined;
  }

  /** Complete only after the receiver acknowledges at least the route count requested. */
  completeDelivery(messageId: string, requiredAcknowledgments: number): void {
    const id = this.messages.get(messageId)?.id;
    if (!id || this.states.get(id) === 'EXPIRED') return;
    if (!Number.isInteger(requiredAcknowledgments) || requiredAcknowledgments < 1) return; // nunca «entregado» con 0 ACK
    if ((this.acknowledgments.get(id)?.size ?? 0) >= requiredAcknowledgments) {
      if (this.states.get(id) !== 'DELIVERED') {
        this.states.set(id, 'DELIVERED');
        this.persist();
      }
    }
  }

  cleanupExpired(): number {
    let expired = 0;
    for (const [id, message] of this.messages) {
      const state = this.states.get(id);
      if (isExpired(message, this.now()) && state !== 'DELIVERED' && state !== 'EXPIRED') {
        this.states.set(id, 'EXPIRED');
        expired++;
      }
    }
    if (expired > 0) this.persist();
    return expired;
  }
}
