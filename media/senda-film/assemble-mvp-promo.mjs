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
const BOX = { x: 635, y: 197, w: 1223, h: 686 }, FPS = 25, FADE = 0.45;
const inputs = ['-i', BASE], filters = [];
let last = '0:v', n = 0;
script.scenes.forEach((sc, i) => {
  const v = sc.visual; if (v.kind !== 'archive') return;
  const s = tl.scenes[i].start, e = tl.scenes[i].end, d = e - s;
  const src = path.join(repo, v.clip), avail = Math.min(v.dur, probe(src) - v.from);
  const rate = avail < d ? avail / d : 1; // más lento si falta metraje; si sobra, se recorta
  n++; inputs.push('-ss', String(v.from), '-t', String(Math.min(avail, d)), '-i', src);
  const zoom = `zoompan=z='1+0.04*on/${Math.round(d * FPS)}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${BOX.w}x${BOX.h}:fps=${FPS}`;
  filters.push(`[${n}:v]setpts=(PTS-STARTPTS)/${rate.toFixed(4)},fps=${FPS},scale=${BOX.w}:${BOX.h}:force_original_aspect_ratio=decrease:flags=lanczos,` +
    `pad=${BOX.w}:${BOX.h}:(ow-iw)/2:(oh-ih)/2:color=0x060b0f,${zoom},eq=saturation=0.9:contrast=1.03:brightness=-0.01,noise=alls=3:allf=t,` +
    `format=yuva420p,fade=t=in:st=0:d=${FADE}:alpha=1,fade=t=out:st=${(d - FADE).toFixed(3)}:d=${FADE}:alpha=1,setpts=PTS+${s.toFixed(3)}/TB[x${n}]`);
  filters.push(`[${last}][x${n}]overlay=${BOX.x}:${BOX.y}:eof_action=pass:format=auto[v${n}]`);
  last = `v${n}`;
  console.log(`${sc.id} · ${path.basename(src)} desde ${v.from}s · ${avail.toFixed(1)}s de metraje en ${d.toFixed(1)}s de escena${rate < 1 ? ` (velocidad ×${rate.toFixed(2)})` : ''}`);
});

const total = probe(BASE), TARGET_MB = Number(process.env.TARGET_MB || 95);
const vkbps = Math.floor((TARGET_MB * 8192) / total - 200); // 192 kb/s de audio y margen
const common = ['-filter_complex', filters.join(';'), '-map', `[${last}]`, '-c:v', 'libx264', '-preset', 'slow', '-b:v', `${vkbps}k`, '-pix_fmt', 'yuv420p'];
const plog = path.join(B, 'mvp-2pass');
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...inputs, ...common, '-pass', '1', '-passlogfile', plog, '-an', '-f', 'mp4', '/dev/null'], { stdio: 'inherit' });
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...inputs, ...common, '-pass', '2', '-passlogfile', plog,
  '-map', '0:a', '-map', '0:s?', '-c:a', 'copy', '-c:s', 'copy', '-metadata', 'title=SENDA · MVP de diciembre de 2026',
  '-metadata', 'comment=Película promocional. Escenas 3D ilustrativas con cifras del núcleo; extractos de grabaciones reales de la app. No es un ensayo de campo.',
  '-movflags', '+faststart', OUT], { stdio: 'inherit' });
for (const f of fs.readdirSync(B).filter((f) => f.startsWith('mvp-2pass'))) fs.rmSync(path.join(B, f));
for (const l of ['es', 'en']) fs.copyFileSync(path.join(B, `senda-mvp-promo-es.${l}.vtt`), OUT.replace(/\.mp4$/, `.${l}.vtt`));
const poster = OUT.replace(/\.mp4$/, '-poster.jpg');
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(tl.scenes.find((s) => s.id === 'm05').start + 6), '-i', OUT, '-frames:v', '1', '-q:v', '3', poster]);
console.log(`=> ${path.relative(repo, OUT)} (${(fs.statSync(OUT).size / 1048576).toFixed(1)} MB, ${total.toFixed(1)} s) + subtítulos es/en + póster`);
