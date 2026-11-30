export interface SatelliteTleRecord {
  name: string;
  sensorPayload: string;
  norad: number;
  line1: string;
  line2: string;
  colorHex: string;
}

export interface ParsedTle {
  name: string;
  norad: number;
  epoch: number;
  inc: number;
  raan: number;
  ecc: number;
  argp: number;
  M: number;
  nRevDay: number;
  checksumOk?: boolean;
  basis?: 'TLE_CHECKSUM_VALID' | 'ILLUSTRATIVE_ELEMENTS_NOT_REAL';
}

export interface ObserverLocation {
  lat: number;
  lon: number;
  altKm?: number;
}

export interface LookAnglesResult {
  elevationDeg: number;
  azimuthDeg: number;
  rangeKm: number;
  altitudeKm: number;
  orbitalSpeedKmS: number;
  rangeRateKmS: number;
  computeDopplerShiftHz: (carrierHz: number) => number;
  ecef: { x: number; y: number; z: number };
  disclaimer: string;
}

export declare const TLE_CHECKSUM_VALID: (line: string) => boolean;

export declare const ILLUSTRATIVE_TLES: Record<string, SatelliteTleRecord>;

export declare function parseTle(name: string, line1: string, line2: string, opts?: { allowIllustrative?: boolean }): ParsedTle;

export declare function propagateKeplerJ2(el: ParsedTle, timeMs: number): {
  x: number;
  y: number;
  z: number;
  altitudeKm: number;
  orbitalSpeedKmS: number;
};

export declare function gmst(timeMs: number): number;

export declare function lookAngles(
  el: ParsedTle,
  observer: ObserverLocation,
  timeMs: number,
  propagator?: typeof propagateKeplerJ2
): LookAnglesResult;
