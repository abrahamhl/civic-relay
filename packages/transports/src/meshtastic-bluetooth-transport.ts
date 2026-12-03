import type {
  MessageEnvelope, TransportCapability
} from '@civic-relay/schemas';
import { ITransport, SendResult } from './base.js';

// Meshtastic GATT Service UUIDs
const MESHTASTIC_SERVICE_UUID = 'cb0b9a0b-a84c-4c0d-bdbb-442e3144ee30';
const TONUM_CHAR_UUID = 'cb0b9a0b-a84c-4c0d-bdbb-442e3144ee32';

/**
 * WebBluetooth transport for connecting to a Meshtastic LoRa node via GATT Proxy.
 *
 * Auditoría Manus P2-1 (fail-closed):
 *  - `isSupported()` comprueba solo si el navegador expone `navigator.bluetooth`.
 *  - `isAvailable()` exige una sesión GATT realmente conectada al servicio Meshtastic.
 *  - `send()` rechaza (`accepted: false`) si no hay conexión GATT activa; jamás finge
 *    haber aceptado un mensaje en un búfer inexistente.
 */
export class MeshtasticWebBluetoothTransport implements ITransport {
  readonly id = 'meshtastic-web-bt-1';
  readonly type = 'LOCAL_MESH';

  private device: any | null = null;
  private server: any | null = null;
  private service: any | null = null;
  private readonly bluetoothApi: any | null;
  private readonly declaredConnectedReliability: number;

  constructor(opts: { bluetoothApi?: any; declaredConnectedReliability?: number } = {}) {
    this.bluetoothApi = opts.bluetoothApi ?? null;
    this.declaredConnectedReliability = opts.declaredConnectedReliability ?? 0;
  }

  private getBluetooth(): any | null {
    if (this.bluetoothApi) return this.bluetoothApi;
    if (typeof navigator !== 'undefined' && (navigator as any).bluetooth) {
      return (navigator as any).bluetooth;
    }
    return null;
  }

  isSupported(): boolean {
    return this.getBluetooth() !== null;
  }

  isConnected(): boolean {
    return Boolean(this.device?.gatt?.connected && this.server && this.service);
  }

  async getCapabilities(): Promise<TransportCapability> {
    const connected = await this.isAvailable();
    return {
      transportId: this.id,
      transportType: 'LOCAL_MESH',
      available: connected,
      estimatedReliability: connected ? this.declaredConnectedReliability : 0,
      latency: connected ? 3000 : 0,
      energyCost: 'LOW',
      monetaryCost: 'FREE',
      bandwidth: 237, // LoRa Meshtastic payload limit (bytes)
      lastSeen: new Date().toISOString(),
    };
  }

  async isAvailable(): Promise<boolean> {
    return this.isConnected();
  }

  /**
   * Must be called from a user-initiated event handler (e.g., button click).
   */
  async connect(): Promise<boolean> {
    const bt = this.getBluetooth();
    if (!bt) {
      throw new Error('Web Bluetooth not supported in this browser.');
    }

    try {
      this.device = await bt.requestDevice({
        filters: [{ services: [MESHTASTIC_SERVICE_UUID] }],
      });

      this.server = await this.device.gatt.connect();
      this.service = await this.server.getPrimaryService(MESHTASTIC_SERVICE_UUID);
      return this.isConnected();
    } catch {
      this.device = null;
      this.server = null;
      this.service = null;
      return false;
    }
  }

  async disconnect(): Promise<void> {
    if (this.device && this.device.gatt?.connected) {
      this.device.gatt.disconnect();
    }
    this.device = null;
    this.server = null;
    this.service = null;
  }

  async send(message: MessageEnvelope): Promise<SendResult> {
    if (!this.isConnected() || !this.service) {
      return {
        accepted: false,
        error: 'NOT_CONNECTED_TO_MESHTASTIC_GATT',
      };
    }

    try {
      const encoder = new TextEncoder();
      const payload = encoder.encode(JSON.stringify(message));

      if (payload.length > 237) {
        return { accepted: false, error: 'Payload too large for single Meshtastic packet' };
      }

      const toNumChar = await this.service.getCharacteristic(TONUM_CHAR_UUID);
      await toNumChar.writeValue(payload);

      return { accepted: true };
    } catch (e: any) {
      return { accepted: false, error: e?.message ?? String(e) };
    }
  }
}
