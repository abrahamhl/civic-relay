#!/usr/bin/env node
// Construye mvp-promo.json: película promocional del MVP de SENDA (diciembre de 2026), motor 3D cinema.html.
// Recorre el problema, los tres módulos del MVP (mensaje con eco por cualquier rebote, SOS, aviso → CAP),
// la ingeniería de la auditoría del 01-12-2026 y lo que falta, con extractos de grabaciones reales de la app
// (escenas `archive`, incrustadas por assemble-mvp-promo.mjs).
// Regla (CLAUDE.md §1): cada cifra se calcula aquí con el núcleo o se lee de un fichero medido; si algo no
// coincide con la narración, el script falla cerrado. Las simulaciones se declaran como SIMULATED.
// Uso: node build-mvp-promo.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), repo = path.resolve(here, '../..');
const die = (m) => { console.error(`[FATAL] ${m}`); process.exit(1); };
const check = (c, m) => { if (!c) die(`la narración no coincide con el código: ${m}`); };
const core = (p) => import(pathToFileURL(path.join(repo, 'packages/senda/src', p)).href);
const J = (f) => JSON.parse(fs.readFileSync(path.join(repo, f), 'utf8'));

// ───────── cifras medidas o calculadas ─────────
const estado = J('investor-next/public/senda/estado.json');
check(Number.isInteger(estado.core) && estado.core === estado.coreTotal, `estado.json núcleo ${estado.core}/${estado.coreTotal}`);
const CORE = estado.core;
const E2E = estado.historicalE2E?.passed; // ejecución guardada, no repetida en este build: se rotula así
check(Number.isInteger(E2E), 'estado.json sin historicalE2E');

const phys = await core('telecom-mathematical-physics.mjs');
const knife = phys.computeKnifeEdgeLossDb(phys.computeFresnelV(60, 5000, 5000, 299792458 / 868e6));
check(Math.round(knife) === 22, `cresta de 60 m: ${knife} dB («unos veintidós»)`);

const erasure = await core('erasure.mjs');
{ const msg = new TextEncoder().encode('SOS · planta 3 · dos personas atrapadas');
  const enc = erasure.encodeShards(msg, 6, 10);
  const keep = enc.shards.map((data, index) => ({ index, data })).filter((r) => ![1, 2, 5, 9].includes(r.index));
  check(Buffer.from(erasure.decodeShards(keep, { k: 6, len: enc.len })).equals(Buffer.from(msg)), 'Reed-Solomon 6 de 10 no reconstruye'); }

const echo = await core('echo-gateway.mjs');
check(echo.RING_SPECS.length === 4, `anillos de eco: ${echo.RING_SPECS.length} («cuatro anillos»)`);

const { planMultiBearer } = await core('bearers.mjs');
check(planMultiBearer(300, [{ id: 'PHONE_MESH' }, { id: 'SMS' }]).basis === 'SIMULATION', 'el plan sin p medidas no se declara SIMULATION');

const netTest = fs.readFileSync(path.join(repo, 'apps/senda-android/app/src/test/java/eu/senda/field/NetAllowTest.java'), 'utf8');
const NET_CHECKS = (netTest.match(/check\(!?NetAllow\.allowed/g) || []).length;
check(NET_CHECKS === 39, `NetAllowTest: ${NET_CHECKS} comprobaciones («treinta y nueve»)`);

const { f95p2 } = await core('rf-hud.mjs');
const F_EXACT = Math.round(f95p2(1) * 10) / 10, F_APPROX = 3 + 12 / 1; // 5 lugares → ν = 5 − 4 = 1
check(Math.abs(f95p2(1) - 199.5) < 1e-9 && F_EXACT === 199.5 && F_APPROX === 15, `F(2,1;0,95) = ${F_EXACT} frente a ${F_APPROX}`);

const pages = fs.readdirSync(path.join(repo, 'investor-next/public/senda')).filter((f) => f.endsWith('.html')).length;
check(pages >= 67, `páginas /senda: ${pages} («sesenta y siete páginas revisadas»)`);
const qa = J('audit/site-qa/site-qa-2026-12-01-despues.json');
check(JSON.stringify(qa).length > 0, 'falta el informe de QA');

// ───────── escenas ─────────
// L(es, en, say?) = una frase: subtítulo ES, subtítulo EN y, si hace falta, cómo la lee la voz.
const L = (es, en, say) => ({ es, en, say });
const T = (es, en) => ({ es, en });
const S = (id, claim, title, visual, lines, source) => ({ id, claim, title, visual, lines, source });
const ARCH = (clip, segments, note, extra = {}) => ({ kind: 'archive', clip, segments, note, ...extra });
const RINGS = echo.RING_SPECS.map((r) => ({ title: r.shortLabel.toUpperCase(), sub: !r.nominalRangeM || r.nominalRangeM[1] == null || r.nominalRangeM[1] === Infinity ? 'alcance global' : `${String(r.nominalRangeM[0]).replace('.', ',')}–${String(r.nominalRangeM[1]).replace('.', ',')} m nominales` }));

const scenes = [
  S('m01', 'OBSERVED', T('28 de abril de 2025 · Cuando cae la red', '28 April 2025 · When the network falls'), { kind: 'blackout' }, [
    L('Abril de 2025. La península ibérica se queda sin luz.', 'April 2025. The Iberian Peninsula loses power.'),
    L('Los móviles siguen mostrando cobertura, pero los mensajes no salen.', 'Phones still show coverage, but messages do not go out.'),
    L('Las antenas aguantan con sus baterías, y se apagan una a una.', 'Masts hold on with their batteries, and switch off one by one.'),
    L('Las apps de siempre necesitan Internet para enviar.', 'Everyday apps need the Internet to send.'),
    L('Y justo cuando más falta hace, la comunicación se corta.', 'And just when it is needed most, communication breaks.'),
    L('SENDA nace para ese momento.', 'SENDA is built for that moment.', 'Senda nace para ese momento.'),
  ], ['investor-film.json v01', 'docs/video/INVESTOR_FILM.md']),

  S('m02', 'OBSERVED', T('El mismo patrón, siempre', 'The same pattern, every time'), { kind: 'gap' }, [
    L('Detrás de cada emergencia, el mismo patrón.', 'Behind every emergency, the same pattern.'),
    L('La red cae después del suceso, no durante.', 'The network falls after the event, not during it.'),
    L('La alerta oficial viaja por la red móvil: justo lo que falla.', 'The official alert travels over the mobile network: exactly what fails.'),
    L('Los datos públicos que podrían avisar existen, pero casi nunca se cruzan.', 'The public data that could warn us exists, but is rarely cross-checked.'),
    L('Y un móvil que no responde no es una víctima: es un móvil sin camino.', 'And a phone that does not answer is not a victim: it is a phone without a path.'),
    L('Cada móvil ya lleva radios, altavoz, micrófono y sensores. Falta el software.', 'Phones already carry radios, mics and sensors. What is missing is software.'),
  ], ['investor-film.json v04']),

  S('m03', 'CALCULATED', T('SENDA · el producto mínimo de diciembre', 'SENDA · the December minimum viable product'), { kind: 'title' }, [
    L('SENDA es software. No es otra antena ni otra red.', 'SENDA is software. Not another mast, not another network.', 'Senda es software. No es otra antena ni otra red.'),
    L('Convierte lo que sigue vivo en un canal de emergencia.', 'It turns whatever is still alive into an emergency channel.'),
    L('Este mes queremos probarlo en móviles de España, Suecia, Alemania y Países Bajos.', 'The plan this month: real phones in Spain, Sweden, Germany, the Netherlands.'),
  ], ['docs/MVP_DICIEMBRE_2026.md']),

  S('m04', 'CALCULATED', T('Módulo 1 · El mensaje sale ya', 'Module 1 · The message leaves now'), { kind: 'phone', screens: ['e2e-13-modo-facil-ana.png', 'e2e-01-offline-home-ana.png'] }, [
    L('Primer módulo: el mensaje cifrado.', 'First module: the encrypted message.'),
    L('Escribes y pulsas enviar. No espera a tener cobertura.', 'You write and press send. It does not wait for coverage.'),
    L('Se cifra en tu propio móvil, con claves que nacen en él.', 'It is encrypted on your own phone, with keys born on it.'),
    L('Solo lo abre la persona a la que va dirigido.', 'Only the person it is addressed to can open it.'),
    L('Queda sellado y en cola, listo para salir por el primer camino que aparezca.', 'It stays sealed and queued, ready to leave by the first path that appears.'),
    L('Para enviarlo no hace falta SIM, ni datos, ni redes guardadas.', 'Sending it needs no SIM, no data and no saved networks.', 'Para enviarlo no hace falta sim, ni datos, ni redes guardadas.'),
    L('La entrega sí necesita un camino. Y ahí empieza la ingeniería.', 'Delivery does need a path. That is where the engineering begins.'),
  ], ['packages/senda/src/envelope.mjs', 'packages/senda/src/courier.mjs']),

  S('m05', 'CALCULATED', T('Eco por cualquier rebote', 'Echo through any bounce point'), { kind: 'rings', rings: RINGS }, [
    L('SENDA se hace eco de cualquier punto de rebote.', 'SENDA echoes through any bounce point.', 'Senda se hace eco de cualquier punto de rebote.'),
    L('A un paso, sonido o un código QR. A decenas de metros, Bluetooth.', 'One step away, sound or a QR code. At tens of metres, Bluetooth.', 'A un paso, sonido o un código cu erre. A decenas de metros, Bluetooth.'),
    L('Un desconocido con datos puede prestar su salida sin poder leer nada.', 'A stranger with data can lend their uplink without being able to read anything.'),
    L('Una Wi-Fi abierta o el móvil de un voluntario suben el sobre cifrado.', 'An open Wi-Fi or a volunteer’s phone uploads the sealed envelope.', 'Una güifi abierta o el móvil de un voluntario suben el sobre cifrado.'),
    L('Una persona que viaja puede llevarlo de mano en mano.', 'A travelling person can carry it hand to hand.'),
    L('Cuando llega, vuelve un recibo firmado que borra las copias en circulación.', 'On arrival, a signed receipt erases the copies still circulating.'),
    L('Son cuatro anillos de alcance, del metro al planeta, en el mismo motor.', 'Four reach rings, from one metre to the whole planet, in a single engine.'),
  ], ['packages/senda/src/echo-gateway.mjs (RING_SPECS)', 'packages/senda/src/stranger-gateway.mjs']),

  S('m06', 'CALCULATED', T('Un mensaje, muchos caminos · Reed‑Solomon', 'One message, many paths · Reed‑Solomon'), { kind: 'bearers' }, [
    L('No apostamos por un solo canal: cada mensaje se corta en fragmentos.', 'We never bet on one channel: every message is cut into fragments.'),
    L('Reed-Solomon añade repuestos: se envían diez y bastan seis cualesquiera.', 'Reed-Solomon adds spares: ten are sent and any six are enough.', 'Rid Solomon añade repuestos: se envían diez y bastan seis cualesquiera.'),
    L('Los fragmentos salen a la vez por todos los caminos disponibles.', 'The fragments leave at once over every available path.'),
    L('Si un camino muere, los demás bastan.', 'If one path dies, the others are enough.'),
    L('El plan de reparto calcula su probabilidad de entrega y dice de dónde sale.', 'The plan computes its delivery odds and states where they come from.'),
    L('Mientras esa probabilidad no esté medida en campo, se declara simulación.', 'Until that probability is measured in the field, it is declared a simulation.'),
    L('Las pruebas de este mes cambiarán los supuestos por medidas.', 'This month’s trials will replace assumptions with measurements.'),
  ], ['packages/senda/src/erasure.mjs', 'packages/senda/src/bearers.mjs (basis)', 'packages/senda/tests/bearers-basis.test.mjs']),

  S('m07', 'OBSERVED', T('Mensaje sin red, de móvil a móvil', 'Message with no network, phone to phone'),
    ARCH('investor-next/public/media/senda-demo/SENDA-demo-real-mensaje-sin-red.mp4', [{ from: 3.5, dur: 7.5, crop: [220, 150, 840, 472] }, { from: 11, dur: 3, crop: [660, 560, 420, 236] }], T('Dos ventanas en un mismo ordenador, con los papeles de España y Países Bajos. Grabación del 13-11-2026, claves de prueba.', 'Two windows on one computer, playing Spain and the Netherlands. Recorded 13-11-2026, test keys.')), [
    L('Esto es una grabación real de la app, con dos móviles lado a lado.', 'This is a real recording of the app, with two phones side by side.'),
    L('Se emparejan una vez, se cifra el mensaje y viaja como una línea de texto.', 'They pair once, the message is encrypted and travels as a single line of text.'),
    L('El otro móvil lo abre y comprueba que nadie lo ha cambiado.', 'The other phone opens it and checks that nobody changed it.'),
    L('Aquí la línea se pasó a mano: no es un ensayo de campo.', 'Here the line was passed by hand: this is not a field trial.'),
  ], ['investor-next/public/media/senda-demo/SENDA-demo-real-mensaje-sin-red.mp4']),

  S('m08', 'SIMULATED', T('Entre países · relés federados', 'Between countries · federated relays'), { kind: 'europe' }, [
    L('Entre países, la física manda: hace falta un puente en algún punto.', 'Between countries, physics rules: a bridge is needed somewhere.'),
    L('Basta con que cada extremo pase alguna vez por una pasarela, aunque no a la vez.', 'Each end only has to pass a gateway at some point, even at different times.'),
    L('Los relés de cada país se pasan los sobres sin poder abrirlos.', 'Each country’s relays pass the envelopes on without being able to open them.'),
    L('Lo hemos comprobado en laboratorio, con relés reales en un mismo ordenador.', 'We verified it in the lab, with real relays on a single computer.'),
    L('Y la auditoría encontró un fallo que lo habría roto en el móvil.', 'And the audit found a bug that would have broken it on the phone.'),
    L(`El filtro de red de Android bloqueaba el relé. Corregido: ${NET_CHECKS} comprobaciones.`, `Android’s network filter blocked the relay. Fixed: ${NET_CHECKS} checks.`, 'El filtro de red de Android bloqueaba el relé. Corregido: treinta y nueve comprobaciones.'),
    L('Sin ningún puente, SENDA no finge: guarda el sobre y espera la primera ventana.', 'With no bridge, SENDA does not pretend: it keeps the envelope and waits.', 'Sin ningún puente, Senda no finge: guarda el sobre y espera la primera ventana.'),
    L('Esa es la prueba de campo prevista para este mes, en cuatro países.', 'That is the field trial planned for this month, in four countries.'),
  ], ['packages/senda/scripts/tri-country-lab.mjs (SIMULATED_VALIDATED)', 'apps/senda-android/.../NetAllow.java', 'commit 120525c']),

  S('m09', 'CALCULATED', T('Física · la radio sobre una montaña', 'Physics · radio over a mountain'), { kind: 'ridge', knife, stat: `≈ ${Math.round(knife)} dB`, statCue: 3, statLabel: T('difracción en filo de cuchillo · relieve ilustrativo', 'knife-edge diffraction · illustrative terrain') }, [
    L('Una montaña no bloquea la radio del todo. La onda se curva sobre la cresta.', 'A mountain does not block radio completely. The wave bends over the ridge.'),
    L('Es la difracción, y SENDA la calcula sobre el relieve. Aquí, uno ilustrativo.', 'That is diffraction; SENDA computes it over terrain. This one is illustrative.', 'Es la difracción, y Senda la calcula sobre el relieve. Aquí, uno ilustrativo.'),
    L('Una cresta sesenta metros sobre la línea entre dos puntos a diez kilómetros', 'A ridge sixty metres above the line between two points ten kilometres apart'),
    L(`cuesta unos ${Math.round(knife)} decibelios a 868 megahercios.`, `costs about ${Math.round(knife)} decibels at 868 megahertz.`, 'cuesta unos veintidós decibelios a ochocientos sesenta y ocho megahercios.'),
    L('Saber la pérdida dice dónde un relé en lo alto recupera el enlace.', 'Knowing the loss tells you where a relay up high restores the link.'),
  ], ['packages/senda/src/telecom-mathematical-physics.mjs']),

  S('m10', 'CALCULATED', T('Módulos 2 y 3 · SOS y avisos firmados', 'Modules 2 and 3 · SOS and signed hazard reports'), { kind: 'zone', screens: ['e2e-11-coordinator-board.png'] }, [
    L('Segundo módulo, el SOS: estoy bien, necesito ayuda o estoy atrapado.', 'Second module, the SOS: I am fine, I need help, or I am trapped.'),
    L('Quien presta su conexión puede aceptar solo SOS, y pedirle menos cálculo.', 'Whoever lends their connection can accept SOS only, and ask it for less computation.'),
    L('Tercer módulo, el aviso de peligro: un vecino ve una calle inundada.', 'Third module, the hazard report: a neighbour sees a flooded street.'),
    L('Lo reporta con su posición, y el reporte va firmado.', 'They report it with their position, and the report is signed.'),
    L('Los reportes del mismo sitio se agrupan en un solo incidente.', 'Reports from the same place are grouped into a single incident.'),
    L('Se contrastan con fuentes públicas y se priorizan por gravedad.', 'They are cross-checked against public sources and prioritised by severity.'),
    L('Y salen en CAP 1.2, el formato de alertas que ya usan los organismos.', 'And they go out as CAP 1.2, the alert format agencies already use.', 'Y salen en cap uno punto dos, el formato de alertas que ya usan los organismos.'),
    L('Marcado como ejercicio hasta que exista un convenio.', 'Marked as an exercise until an agreement exists.'),
    L('SENDA prepara la decisión. Una persona la firma.', 'SENDA prepares the decision. A person signs it.', 'Senda prepara la decisión. Una persona la firma.'),
  ], ['packages/senda/src/stranger-gateway.mjs', 'packages/senda/src/hazard-reports.mjs', 'incidentToCap (Exercise)']),

  S('m11', 'OBSERVED', T('Del vecino al Centro', 'From the neighbour to the Centre'),
    ARCH('investor-next/public/media/senda-demo/SENDA-demo-real-avisos-centro.mp4', [{ from: 1, dur: 7, crop: [440, 280, 400, 225] }, { from: 17.5, dur: 3.5, crop: [22, 330, 740, 416] }], T('Grabación del 13-11-2026. Reportes de prueba generados para la grabación.', 'Recorded 13-11-2026. Test reports generated for the recording.')), [
    L('Grabación real: un vecino reporta una calle inundada, con posición y firma.', 'Real recording: a neighbour reports a flooded street, signed and located.'),
    L('El Centro verifica las firmas y descarta repetidos y falsos.', 'The Centre verifies the signatures and discards duplicates and fakes.'),
    L('Y prioriza primero a quien está atrapado.', 'And puts whoever is trapped first.'),
    L('Los reportes de esta grabación son de prueba.', 'The reports in this recording are test data.'),
  ], ['investor-next/public/media/senda-demo/SENDA-demo-real-avisos-centro.mp4']),

  S('m12', 'OBSERVED', T('Sala de decisión · DANA de 2024', 'Decision room · 2024 DANA floods'),
    ARCH('investor-next/public/media/senda-sala-es.mp4', [{ from: 2, dur: 9 }, { from: 18, dur: 6, crop: [760, 0, 680, 383] }], T('Grabación de /senda/sala con capas públicas de la DANA (Copernicus EMSR773). Marcada como ejercicio.', 'Recording of /senda/sala with public DANA layers (Copernicus EMSR773). Marked as an exercise.')), [
    L('Para un organismo, lo que convence es una pantalla de operador.', 'For an agency, what convinces is an operator screen.'),
    L('Esta es la sala de decisión, con capas públicas de la DANA de 2024.', 'This is the decision room, with public layers from the 2024 DANA floods.'),
    L('Procedencia e integridad a la vista, y el CAP listo para que una persona lo firme.', 'Provenance and integrity in plain sight, and the CAP ready for a person to sign.', 'Procedencia e integridad a la vista, y el cap listo para que una persona lo firme.'),
  ], ['investor-next/public/media/senda-sala-es.mp4', 'investor-next/public/senda/sala.html']),

  S('m13', 'SIMULATED', T('Lo que ya existe, conectado', 'What already exists, connected'), { kind: 'network' }, [
    L('Sin servidor único: entre países, relés federados aún por desplegar.', 'No single server: between countries, federated relays not yet deployed.'),
    L('Cuanta más gente lo use, más densa será la malla.', 'The more people use it, the denser the mesh will be.'),
    L('Lee fuentes abiertas: sismos de USGS y EMSC, y desastres de GDACS,', 'It reads open sources: earthquakes from USGS and EMSC, disasters from GDACS,', 'Lee fuentes abiertas: sismos de u ese ge ese y emsc, y desastres de gedacs,'),
    L('avisos meteorológicos de MeteoAlarm y tráfico de la DGT en DATEX II.', 'weather warnings from MeteoAlarm and DGT traffic in DATEX II.', 'avisos meteorológicos de meteoalarm y tráfico de la de ge te en dátex dos.'),
    L('Al volante, los avisos de delante se cruzan con la DGT y las balizas V16.', 'At the wheel, hazards ahead are checked against DGT and V16 beacons.', 'Al volante, los avisos de delante se cruzan con la de ge te y las balizas uve dieciséis.'),
    L('Las fuentes que se copian entre sí nunca cuentan como confirmación independiente.', 'Sources that copy each other never count as independent confirmation.'),
    L('Es la capa de arriba: no toca los sistemas de nadie.', 'It is the layer on top: it touches nobody’s systems.'),
  ], ['packages/senda/src/alert-watch.mjs', 'packages/senda/src/traffic-feeds.mjs', 'packages/senda/src/datex2.mjs']),

  S('m14', 'CALCULATED', T('Ingeniería · calibrar sin inventar', 'Engineering · calibrating without inventing'), { kind: 'fregion', fApprox: F_APPROX, fExact: F_EXACT, kUnit: 2.0, labApprox: 'F ≈ 15 · APROXIMACIÓN', subApprox: 'región demasiado pequeña', labExact: 'F = 199,5 · EXACTA', subExact: 'F de Snedecor (2, 1) al 95 % · rf-hud.mjs', labNone: 'NO MEDIDO', subNone: 'los −74 dBm supuestos se borraron', note: 'GEOMETRÍA ILUSTRATIVA · UMBRAL CALCULADO' }, [
    L('Medir con un móvil exige honestidad matemática.', 'Measuring with a phone demands mathematical honesty.'),
    L('El escáner sitúa emisores de radio por intensidad, tiempo de vuelo y eco.', 'The scanner locates radio emitters by signal strength, time of flight and echo.'),
    L('Cada posición lleva su región de confianza del noventa y cinco por ciento.', 'Every position carries its ninety-five per cent confidence region.'),
    L('La auditoría vio que esa región usaba una aproximación de la F de Snedecor.', 'The audit found that the region used an approximation of Snedecor’s F.', 'La auditoría vio que esa región usaba una aproximación de la efe de Snédecor.'),
    L(`Con cinco puntos de medida, el umbral exacto es ${String(F_EXACT).replace('.', ',')}; la aproximación daba ${F_APPROX}.`, `With five points, the exact threshold is ${F_EXACT}; the approximation gave ${F_APPROX}.`, 'Con cinco puntos de medida, el umbral exacto es ciento noventa y nueve coma cinco; la aproximación daba quince.'),
    L('Las regiones salían demasiado pequeñas. Ahora la fórmula es exacta y está probada.', 'The regions came out too small. Now the formula is exact and tested.'),
    L('Los valores sin fuente, como unos −74 dBm supuestos, se borraron.', 'Unsourced values, like an assumed −74 dBm, were removed.', 'Los valores sin fuente, como unos menos setenta y cuatro decibelios-milivatio supuestos, se borraron.'),
    L('Donde no hay medida, la app dice: no medido.', 'Where there is no measurement, the app says: not measured.'),
  ], ['packages/senda/src/rf-hud.mjs (f95p2)', 'packages/senda/tests/calibration-audit-rf.test.mjs', 'commit a355f19']),

  S('m15', 'SIMULATED', T('En carretera · testigos, no jueces', 'On the road · witnesses, not judges'),
    ARCH('investor-next/public/media/senda-malla-verificadores-es.mp4', [{ from: 10.8, dur: 14 }], T('Explicador animado con reloj simulado y parámetros de ejemplo. Módulo más allá del MVP de diciembre.', 'Animated explainer with a simulated clock and example parameters. Beyond the December MVP.'), { k: T('Archivo · explicador animado', 'Archive · animated explainer'), tag: T('EXPLICADOR ANIMADO · SIMULACIÓN CON PARÁMETROS DE EJEMPLO', 'ANIMATED EXPLAINER · SIMULATION WITH EXAMPLE PARAMETERS') }), [
    L('En carretera, igual: un accidente y testigos cercanos que confirman.', 'On the road, the same logic: a crash, and nearby witnesses who confirm.'),
    L('Nadie decide por el conductor, y cada confirmación queda auditada.', 'Nobody decides for the driver, and every confirmation is audited.'),
    L('El 112 recibe un caso contrastado, y es quien decide.', 'The 112 service receives a cross-checked case, and it decides.', 'El uno uno dos recibe un caso contrastado, y es quien decide.'),
  ], ['investor-next/public/media/senda-malla-verificadores-es.mp4']),

  S('m16', 'OBSERVED', T('Verificado por máquina · honesto con lo que falta', 'Machine-verified · honest about what is missing'),
    { kind: 'proof', core: CORE, e2e: E2E, agents: 0, labels: { es: ['pruebas del núcleo en verde', 'comprobaciones de extremo a extremo · ejecución guardada', 'medidas de campo, todavía'], en: ['core tests passing', 'end-to-end checks · saved run', 'field measurements so far'] } }, [
    L(`Cada cambio se comprueba por máquina: ${CORE} pruebas del núcleo en verde.`, `Every change is machine-checked: ${CORE} core tests passing.`, 'Cada cambio se comprueba por máquina: mil trescientas cuarenta y nueve pruebas del núcleo en verde.'),
    L('El 1 de diciembre de 2026, varios agentes de IA auditaron la app en paralelo.', 'On 1 December 2026, several AI agents audited the app in parallel.', 'El uno de diciembre de dos mil veintiséis, varios agentes de inteligencia artificial auditaron la app en paralelo.'),
    L('Primera vez guiada, mapas legibles, calibración exacta y páginas revisadas.', 'A guided first run, readable maps, exact calibration and every page reviewed.'),
    L('Y la bóveda de defensa quedó separada de la app civil.', 'And the defence vault is now separated from the civilian app.'),
    L('Lo que falta, lo decimos: todavía no hay ni una medida de campo.', 'What is missing, we say: there is not a single field measurement yet.'),
    L('Ni convenio con el 112, ni auditoría de seguridad independiente.', 'No agreement with 112, no independent security audit.', 'Ni convenio con el uno uno dos, ni auditoría de seguridad independiente.'),
    L('Diciembre es para eso: móviles reales, cuatro países, evidencia firmada.', 'December is for exactly that: real phones, four countries, signed evidence.'),
  ], ['investor-next/public/senda/estado.json', 'docs/CUMPLIMIENTO.md', 'PR #140']),

  S('m17', 'OBSERVED', T('Para que ningún mensaje se pierda', 'So that no message is lost'), { kind: 'cta', url: 'civic-relay-investor.vercel.app/senda', repo: 'github.com/abrahamhl/civic-relay' }, [
    L('SENDA. Para que ningún mensaje se pierda.', 'SENDA. So that no message is lost.', 'Senda. Para que ningún mensaje se pierda.'),
    L('Empieza por la guía de primera vez, en la dirección que ves en pantalla.', 'Start with the first-run guide, at the address on screen.'),
  ], ['investor-next/public/senda/primera-vez.html']),
];

for (const sc of scenes) if (sc.visual.kind === 'archive') check(fs.existsSync(path.join(repo, sc.visual.clip)), `falta el extracto ${sc.visual.clip}`);

const doc = {
  note: 'Película promocional del MVP de SENDA (diciembre de 2026). Generado por build-mvp-promo.mjs: no editar a mano. Las escenas archive se incrustan con assemble-mvp-promo.mjs.',
  flash: 0.35,
  tagline: { es: 'SENDA · mensajería de emergencia que se abre camino', en: 'SENDA · emergency messaging that finds its way' },
  voices: { es: { voice: 'ef_dora', lang: 'es', speed: 0.95 } },
  scenes: scenes.map((s) => ({
    id: s.id, claim: s.claim, source: s.source, title: s.title, visual: s.visual,
    es: s.lines.map((l) => l.es), en: s.lines.map((l) => l.en), es_say: s.lines.map((l) => l.say ?? l.es),
  })),
};
fs.writeFileSync(path.join(here, 'mvp-promo.json'), JSON.stringify(doc, null, 2) + '\n');
console.log(`mvp-promo.json: ${scenes.length} escenas · ${scenes.reduce((a, s) => a + s.lines.length, 0)} frases · núcleo ${CORE} · F exacta ${F_EXACT} frente a ${F_APPROX} · NetAllow ${NET_CHECKS} · cresta ${knife.toFixed(1)} dB`);
