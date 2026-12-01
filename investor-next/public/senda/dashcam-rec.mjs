// Grabador de la dashcam por SEGMENTOS que escribe en disco mientras graba (antes todo el viaje quedaba en RAM
// y se guardaba al parar: 30 min a 2,5 Mbit/s ≈ 560 MB en memoria → el visor web de Android se cerraba).
//  · App Android: cada trozo de 1 s va directo a Descargas/SENDA por el puente nativo (fileBegin/Chunk/End).
//  · Navegador: cada segmento se descarga al cerrarse (en memoria como mucho un segmento).
// Si el móvil se apaga a mitad, se pierde como mucho el segmento abierto; los cerrados ya están en disco.
const b64 = (buf) => { let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000)); return btoa(s); };

function nativeSink(name, mime) {
  const N = window.SendaNative, id = N.fileBegin(name, mime);
  if (!id) throw new Error('no se pudo crear el archivo en Descargas/SENDA');
  let q = Promise.resolve(), ok = true, bytes = 0;
  return {
    write(blob) { q = q.then(async () => { if (!ok) return; const u = new Uint8Array(await blob.arrayBuffer()); bytes += u.length; ok = N.fileChunk(id, b64(u)); }); },
    async end() { await q; const where = ok ? N.fileEnd(id) : ''; return { ok: ok && !!where, where: where || '', bytes }; },
  };
}
function memorySink(name, mime) {
  const parts = []; let bytes = 0;
  return {
    write(blob) { parts.push(blob); bytes += blob.size; },
    async end() {
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob(parts, { type: mime })), download: name });
      document.body.appendChild(a); a.click(); a.remove(); parts.length = 0;
      return { ok: true, where: 'Descargas del navegador', bytes };
    },
  };
}

/**
 * @param {{stream:MediaStream, mime:string, bps:number, segmentS:number, baseName:string, onSegment?:Function, onError?:Function}} o
 */
export function createSegmentRecorder({ stream, mime, bps, segmentS, baseName, onSegment = () => {}, onError = () => {} }) {
  if (!(segmentS > 0)) throw new Error('segmentS debe ser > 0');
  const ext = (mime || '').includes('mp4') ? 'mp4' : 'webm';
  const native = typeof window.SendaNative?.fileBegin === 'function';
  const segs = []; const marks = []; let cur = null, rot = null, stopped = false;
  const t0 = Date.now();

  function open() {
    const idx = segs.length + 1, name = `${baseName}-p${String(idx).padStart(3, '0')}.${ext}`;
    const type = mime || `video/${ext}`;
    const sink = native ? nativeSink(name, type) : memorySink(name, type);
    const rec = new MediaRecorder(stream, { mimeType: mime || undefined, videoBitsPerSecond: bps });
    const seg = { idx, name, startMs: Date.now() - t0, endMs: null, bytes: 0, where: null, ok: null, marks: 0 };
    rec.ondataavailable = (e) => { if (e.data.size) sink.write(e.data); };
    rec.onerror = (e) => onError(e.error ?? e);
    const done = new Promise((res) => { rec.onstop = async () => { const r = await sink.end(); Object.assign(seg, { endMs: Date.now() - t0, bytes: r.bytes, where: r.where, ok: r.ok }); onSegment(seg); res(seg); }; });
    rec.start(1000);
    cur = { rec, seg, done }; segs.push(seg);
  }
  async function rotate() {
    if (stopped || !cur) return;
    const old = cur; open(); // el nuevo arranca antes de cerrar el viejo: el hueco entre segmentos es mínimo
    old.rec.stop(); await old.done;
  }
  open();
  rot = setInterval(() => { rotate().catch(onError); }, segmentS * 1000);

  return {
    get native() { return native; },
    get segments() { return segs; },
    get marks() { return marks; },
    get elapsedMs() { return Date.now() - t0; },
    /** Marca un momento (⚑, choque, aviso de Waze): queda en el índice con el segmento y el segundo dentro de él. */
    mark(reason, extra = {}) {
      const atMs = Date.now() - t0, s = cur?.seg;
      const m = { atMs, reason, segment: s?.name ?? null, offsetS: s ? +((atMs - s.startMs) / 1000).toFixed(1) : null, ...extra };
      marks.push(m); if (s) s.marks++;
      return m;
    },
    async stop() {
      if (stopped) return segs; stopped = true; clearInterval(rot);
      if (cur) { cur.rec.stop(); await cur.done; }
      return segs;
    },
    /** Índice del viaje: segmentos y marcas, para abrir el vídeo justo en el segundo marcado. */
    index(meta = {}) {
      return { schema: 'senda-dashcam-index/1', startedIso: new Date(t0).toISOString(), segmentS, native, mime, ...meta, segments: segs, marks };
    },
  };
}
