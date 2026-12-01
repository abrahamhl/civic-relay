#!/usr/bin/env node
// Monta la película promocional del MVP: sobre el render 3D (render-cinema.mjs, SCRIPT=mvp-promo) incrusta, en el
// recuadro .archbox de cada escena `archive`, un EXTRACTO REAL de una grabación anterior de la app.
// El extracto se ajusta a la duración de la locución (se ralentiza o se recorta, nunca se inventa metraje),
// con un empuje de cámara lento, un etalonado suave y fundidos. Audio y subtítulos del render base se conservan.
// Uso: node assemble-mvp-promo.mjs   (antes: python3 voice.py mvp-promo es && SCRIPT=mvp-promo LANG_FILM=es node render-cinema.mjs)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), repo = path.resolve(here, '../..'), B = path.join(here, 'build');
const BASE = path.join(B, 'senda-mvp-promo-es.mp4');
const OUT = path.join(repo, 'investor-next/public/media/senda-mvp-promo-es.mp4');
const script = JSON.parse(fs.readFileSync(path.join(here, 'mvp-promo.json'), 'utf8'));
const tl = JSON.parse(fs.readFileSync(path.join(B, 'timings-mvp-promo-es.json'), 'utf8'));
const probe = (f) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString().trim());
if (!fs.existsSync(BASE)) throw new Error(`falta ${BASE}: ejecuta antes render-cinema.mjs`);

// Recuadro .archbox de cinema.html (página 1280×720 a 1,5×): left 422, top 92+38, 818×460, borde de 1 px.
const BOX = { x: 635, y: 197, w: 1222, h: 686 }, FPS = 25, FADE = 0.45;
const inputs = ['-i', BASE], filters = [];
let last = '0:v', n = 0;
// Parches de escena: tramos re-renderizados con render-cinema.mjs --chunk (p. ej. un rótulo corregido) que se
// superponen en su segundo exacto sin recodificar el máster. build/patches-mvp-promo-es.json = [{ file, start }].
const PJ = path.join(B, 'patches-mvp-promo-es.json');
for (const pt of fs.existsSync(PJ) ? JSON.parse(fs.readFileSync(PJ, 'utf8')) : []) {
  n++; inputs.push('-i', path.join(B, pt.file));
  filters.push(`[${n}:v]setpts=PTS-STARTPTS+${pt.start}/TB[p${n}]`, `[${last}][p${n}]overlay=0:0:eof_action=pass[pv${n}]`);
  last = `pv${n}`; console.log(`parche ${pt.file} desde ${pt.start}s`);
}
script.scenes.forEach((sc, i) => {
  const v = sc.visual; if (v.kind !== 'archive') return;
  const s = tl.scenes[i].start, e = tl.scenes[i].end, d = e - s, src = path.join(repo, v.clip);
  // Tramos con zoom guiado: cada uno recorta (en píxeles de la grabación) el elemento que nombra la locución.
  const segs = v.segments || [{ from: v.from, dur: v.dur }];
  const labels = segs.map((g) => {
    n++; inputs.push('-ss', String(g.from), '-t', String(g.dur), '-i', src);
    const crop = g.crop ? `crop=${g.crop[2]}:${g.crop[3]}:${g.crop[0]}:${g.crop[1]},` : '';
    filters.push(`[${n}:v]${crop}fps=${FPS},scale=${BOX.w}:${BOX.h}:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos,pad=${BOX.w}:${BOX.h}:(ow-iw)/2:(oh-ih)/2:color=0x060b0f,setsar=1,setpts=PTS-STARTPTS[s${n}]`);
    return `[s${n}]`;
  });
  const avail = segs.reduce((a, g) => a + g.dur, 0), rate = Math.min(1, avail / d); // más lento si falta metraje; nunca se inventa
  const zoom = `zoompan=z='1+0.025*on/${Math.round(d * FPS)}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${BOX.w}x${BOX.h}:fps=${FPS}`;
  filters.push(`${labels.join('')}concat=n=${segs.length}:v=1:a=0,setpts=(PTS-STARTPTS)/${rate.toFixed(4)},fps=${FPS},trim=duration=${d.toFixed(3)},${zoom},eq=saturation=0.92:contrast=1.03,noise=alls=3:allf=t,` +
    `format=yuva420p,fade=t=in:st=0:d=${FADE}:alpha=1,fade=t=out:st=${(d - FADE).toFixed(3)}:d=${FADE}:alpha=1,setpts=PTS+${s.toFixed(3)}/TB[x${i}]`);
  filters.push(`[${last}][x${i}]overlay=${BOX.x}:${BOX.y}:eof_action=pass:format=auto[v${i}]`);
  last = `v${i}`;
  console.log(`${sc.id} · ${path.basename(src)} · ${segs.length} tramo(s), ${avail.toFixed(1)} s de metraje en ${d.toFixed(1)} s${rate < 1 ? ` (velocidad ×${rate.toFixed(2)})` : ''}`);
});
// Cierre: el último plano (URL) se mantiene 3,5 s más y la música se funde a silencio (revisión independiente, hallazgo 19).
const HOLD = 3.5;
// El motor funde a negro en los últimos 1,8 s: se congela el plano de la URL de justo antes y se funde al final.
const BASE_D = probe(BASE), CUT = BASE_D - 1.8;
filters.push(`[${last}]split[vm][vt]`, `[vm]trim=end=${CUT.toFixed(3)},setpts=PTS-STARTPTS[vmain]`,
  `[vt]trim=start=${(CUT - 0.08).toFixed(3)}:end=${(CUT - 0.04).toFixed(3)},setpts=PTS-STARTPTS,loop=loop=-1:size=1,trim=duration=${(1.8 + HOLD).toFixed(3)},fade=t=out:st=${(0.8 + HOLD).toFixed(3)}:d=1[vtail]`,
  `[vmain][vtail]concat=n=2:v=1:a=0[vend]`);
last = 'vend';
const total = probe(BASE) + HOLD, TARGET_MB = Number(process.env.TARGET_MB || 95);
const vkbps = Math.floor((TARGET_MB * 8192) / total - 200); // 192 kb/s de audio y margen
const common = ['-filter_complex', filters.join(';'), '-map', `[${last}]`, '-c:v', 'libx264', '-preset', 'slow', '-b:v', `${vkbps}k`, '-pix_fmt', 'yuv420p'];
const plog = path.join(B, 'mvp-2pass');
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...inputs, ...common, '-pass', '1', '-passlogfile', plog, '-an', '-f', 'mp4', '/dev/null'], { stdio: 'inherit' });
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...inputs, ...common, '-pass', '2', '-passlogfile', plog,
  '-map', '0:a', '-map', '0:s?', '-af', `apad=pad_dur=${HOLD},afade=t=out:st=${(total - HOLD - 0.5).toFixed(2)}:d=${HOLD + 0.5}`, '-c:a', 'aac', '-b:a', '192k', '-c:s', 'copy', '-metadata', 'title=SENDA · MVP de diciembre de 2026',
  '-metadata', 'comment=Película promocional. Escenas 3D ilustrativas con cifras del núcleo; extractos de grabaciones reales de la app. No es un ensayo de campo.',
  '-movflags', '+faststart', OUT], { stdio: 'inherit' });
for (const f of fs.readdirSync(B).filter((f) => f.startsWith('mvp-2pass'))) fs.rmSync(path.join(B, f));
for (const l of ['es', 'en']) fs.copyFileSync(path.join(B, `senda-mvp-promo-es.${l}.vtt`), OUT.replace(/\.mp4$/, `.${l}.vtt`));
const poster = OUT.replace(/\.mp4$/, '-poster.jpg');
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(tl.scenes.find((s) => s.id === 'm05').start + 6), '-i', OUT, '-frames:v', '1', '-q:v', '3', poster]);
console.log(`=> ${path.relative(repo, OUT)} (${(fs.statSync(OUT).size / 1048576).toFixed(1)} MB, ${total.toFixed(1)} s) + subtítulos es/en + póster`);
