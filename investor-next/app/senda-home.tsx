/** Portada SENDA en el índice (/, /es, /nl): app, todas las funciones, la película y la verificación. */
import SendaHub from './senda-hub';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import './senda-home.css';

type Locale = 'en' | 'es' | 'nl';
type Proof = { core?: number; e2e?: number; relay?: number; sha?: string; generatedAt?: string };
function readProof(): Proof {
  const p = resolve(process.cwd(), 'public/senda/estado.json');
  try { return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : {}; } catch { return {}; }
}

const C = {
  es: {
    tag: 'SENDA · Sistema de Enrutamiento de Emergencia por canales alternativos',
    h1: 'Cuando cae la red, el mensaje sigue su camino.',
    lead: 'SENDA es la capa que coordina todo lo que puede mover un mensaje de emergencia: teléfonos cercanos, sonido, LoRa, satélite (con módem o mensajero satelital; el satélite directo al móvil aún no se ofrece en España ni en Países Bajos), drones y la red que quede en pie. Cifrado de extremo a extremo, abre en modo avión y no necesita servidores.',
    viaje: 'Cómo llega un mensaje sin cobertura', redundancia: 'Redundancia con plazo · cálculo exacto', p112: 'Para el 112 · capa de evidencia', europa: '10 casos para Europa', purple: 'Arena Purple Team · 5 defensas matemáticas', medir: 'Cómo mide: avisos DGT, radar 3D y eco', sinred: 'Sin red: alertas, ayuda y relé sin cobertura ni SIM', inteligencia: 'Inteligencia auditable: los que faltan, antenas falsas, IA que cita', sala: 'Sala de decisión (DANA real)', explain: 'Entender SENDA en 6 escenas', open: 'Abrir SENDA Campo', easy: 'Modo fácil (3 botones)', red: 'Red y satélites', proof: 'Verificación técnica', arbol: 'Árbol maestro · 10 correlaciones y veredicto físico',
    broadcastT: 'Especial Informativo: La Red de Emergencia que Defiende Vidas y Soberanía',
    broadcastMeta: '20:11 UTC · Formato Telediario · Locución Femenina (bf_emma / ef_dora) · Subtítulos ES / EN / NL',
    broadcastNote: 'Reportaje basado en hechos documentados de la DANA de Valencia (octubre 2024), el incendio de Bejís y el accidente múltiple de la A-12 en los Países Bajos (las fuentes de cada dato están en el repositorio). Las escenas de propagación y de malla son simulaciones calculadas por el núcleo de SENDA y se presentan como tales. SENDA genera formatos estándar (CAP 1.2, DATEX II); no tiene certificaciones oficiales.',
    broadcastVoiceEs: 'Locución en Español (ef_dora)',
    broadcastVoiceEn: 'Locución en Inglés (bf_emma)',
    rolesT: 'Suite de Demostración por Rol',
    rolesLead: 'SENDA conecta la estrategia soberana de los Estados, el rigor matemático de los ingenieros y la sencillez vital que necesita la ciudadanía en una emergencia.',
    roleDevT: 'Modo Desarrollador & Ingeniería (60 s)',
    roleDevDesc: 'Física de propagación (ITU-R P.838, P.526), códigos Reed-Solomon, cifrado WebCrypto y cientos de pruebas automáticas sobre el núcleo de código abierto.',
    roleCitT: 'Modo Ciudadano & Evacuación (60 s)',
    roleCitDesc: 'Diseñada para seguir funcionando sin cobertura una vez instalada (app Android o web guardada; pruebas de campo pendientes), mensajes cifrados que viajan como texto por cualquier vía, avisos de peligro con medida y 3 botones claros.',
    reelsT: 'Reels Verticales 9:16 para Redes Sociales',
    reelsLead: 'Píldoras audiovisuales en alta resolución y formato vertical para divulgación en TikTok, Instagram Reels, YouTube Shorts y X.',
    reel1T: 'Apagón Black-Sky',
    reel1Desc: 'Qué ocurre cuando cae toda la red eléctrica y cómo SENDA sigue moviendo mensajes por canales alternativos.',
    reel3T: 'Matemáticas que Salvan Vidas',
    reel3Desc: 'Atenuación por lluvia, difracción y códigos que reconstruyen mensajes: la física detrás de SENDA, en simulación.',
    finalT: 'La película final de SENDA · noviembre de 2026',
    finalNote: 'La película completa: la del 10 de noviembre con sus cifras puestas al día y el capítulo 2 con todo lo nuevo (radar de avisos, mensajes sin datos, chat, malla de conductores, simulador 3D, humo, drones, la ciencia de cada cálculo, la competencia y Europa). Narración en español con subtítulos y capítulos navegables. Las simulaciones están rotuladas como tales.',
    promoT: 'Película completa 2026: por qué existe SENDA, cómo funciona y qué está probado',
    promoNote: 'Unos 12 minutos. El origen del proyecto, los accidentes en España que lo motivan (Angrois, incendios de la sierra oeste, DANA, apagón, Adamuz y Gelida), el hueco que nadie cubre y todas las funciones civiles. Cada simulación la calcula fotograma a fotograma el mismo núcleo que pasan las pruebas automáticas. Locución en español; versión en inglés con subtítulos ES / EN / NL.',
    promoAltEs: 'Versión en español (MP4)',
    promoAltEn: 'Versión en inglés (MP4)',
    filmT: 'La película: qué es SENDA y qué ya funciona',
    filmNote: 'Locución original en inglés (bf_emma) y en español (ef_dora); subtítulos sincronizados en español, inglés y neerlandés. Todas las simulaciones y los renders 3D los calcula fotograma a fotograma el mismo código que ejecuta la app. Integración complementaria con el 112 bajo estándares abiertos CAP 1.2 y directivas de protección civil.',
    filmAlt: 'Cortes ejecutivos (90 s · 60 s · 30 s · vertical 9:16) y archivo doblado al español',
    rutaT: 'En la carretera: ruta protectora, cámaras, Países Bajos y DGT',
    rutaNote: 'Grabado fotograma a fotograma desde las páginas de la app, con el núcleo real y rótulos en inglés. Demostraciones de ingeniería basadas en modelos físicos de tráfico, visibilidad Koschmieder y coordinación vehicular bajo la directiva DATEX II.',
    rutaAlt: 'Versión doblada al español y 6 simulaciones explicadas individuales',
    rutaAltLang: 'es',
    gapT: 'El hueco que nadie cubre',
    gap: [['90 % → 40 %', 'usuarios con conexión estable en el apagón ibérico del 28-04-2025: la red cayó al agotarse las baterías de las antenas.', 'https://www.laecuaciondigital.com/actualidad/el-apagon-electrico-colapsa-redes-moviles-en-espana-y-portugal-el-28-de-abril/'], ['20:11', 'hora del ES-Alert en la DANA de Valencia (29-10-2024). La alerta oficial depende de la red celular.', 'https://www.eldebate.com/espana/comunidad-valenciana/20251204/principal-tecnico-emergencia-dana-sostiene-alert-retraso-diferenciar-valenciano-catalan_362211.html'], ['2030–2036', 'despliegue previsto del sistema europeo de comunicación crítica (EUCCS) para los intervinientes, no para la ciudadanía.', 'https://home-affairs.ec.europa.eu/news/enhancing-europes-capacity-react-preparing-european-critical-communication-system-2026-01-30_en']],
    radar: 'Radar de avisos en vivo',
    featT: 'Todo lo que hace, ya en la app',
    feats: [
      ['', 'Radar de avisos en vivo', 'Avisos oficiales de AEMET y MeteoAlarm, terremotos de USGS y EMSC, alertas GDACS y eventos de la NASA en un globo. SENDA detecta los nuevos y calcula a quién despertar alrededor: testigos, pasarelas y ayuda cercana.', '/senda/radar'],
      ['', 'El ciclo completo', 'Ve, previene, dirige, organiza, alerta, ayuda y gestiona: cada verbo con su demostración, y la malla de conductores que verifican accidentes y ayudan cuando el 112 lo pide.', '/senda/ciclo'],
      ['', 'Simulador 3D', 'Relieve y satélite reales: fuego con pocos datos, aire por capas, agua que sube, epicentro con seis móviles y vídeo de la progresión.', '/senda/simulador'],
      ['', 'Sin datos, pero no solo', 'Si tu móvil no tiene datos, otro móvil SENDA cercano con conexión lleva tu mensaje cifrado sin poder leerlo. Criptografía real en el navegador.', '/senda/viaje#desconocido'],
      ['📡', 'Sin Internet', 'Sonido entre móviles, archivo .senda, de mano en mano (DTN) y recibos infalsificables que borran las copias.', '/senda'],
      ['🧩', 'Un mensaje, muchos caminos', 'Fragmentos k-de-n (Reed-Solomon) repartidos entre portadores con probabilidad de entrega exacta.', '/senda/red'],
      ['🛰️', 'Red satelital por nivel de acceso', 'Satélite directo al móvil, Iridium, QO-100, Galileo SAR… con el hardware y la ley de cada uno.', '/senda/red'],
      ['🔋', 'Previsión de apagón', 'Cuándo y dónde se quedará la población sin cobertura y dónde colocar pasarelas antes.', '/senda/red'],
      ['🚆', 'Accidente ferroviario', 'Detección de impacto, aviso automático y separación de dos trenes en segundos (simulación).', '/senda/incidente'],
      ['🏢', 'Gemelo digital de edificios', 'Daños EMS-98, routers por planta, alertas dirigidas y cámara con mapa de calor.', '/senda/edificios'],
      ['🔏', 'Coordinación con firma', 'Organismo → credencial → alerta firmada → respuesta cifrada → cuadro por planta. Solo con tu consentimiento.', '/senda/organismo'],
      ['🛸', 'Drones', 'Misión de fachada para QGroundControl, identificación remota (Open Drone ID) y dron como mula de datos.', '/senda/red'],
      ['🏛️', 'Sala 112', 'Exportación CAP 1.2 y registro de auditoría encadenado que delata cualquier alteración.', '/senda/incidente'],
      ['♿', 'Accesible', 'Modo fácil de tres botones y revisión automática de accesibilidad en cada cambio.', '/senda'],
      ['📱', 'Android y ESP32', 'Baliza Bluetooth, escucha de balizas y barrido Wi-Fi; accesorio para mástil o dron.', 'https://github.com/abrahamhl/civic-relay/tree/master/apps/senda-android'],
      ['🖥️', 'Relé soberano', 'Relé autoalojable en Docker, ciego al contenido, que opera el propio organismo.', 'https://github.com/abrahamhl/civic-relay/tree/master/packages/senda-relay'],
      ['🌍', 'Ojo de SENDA', 'Globo en tiempo real: Iridium, Galileo y QO-100, los casos reales de España y la ruta de cada aviso hasta el 112, con elevación, distancia y latencia.', '/senda/ojo'],
      ['🔥', 'Incendio: avisar antes de que caiga la antena', 'Avance del fuego con viento y pendiente, cruzado con las antenas: hasta cuándo se puede avisar por la red móvil y por qué canal después.', '/senda/incendio'],
      ['🛤️', 'Vigilancia ferroviaria', 'Escalones en circuitos de vía (patrón Adamuz), geometría de vía con móviles, curvas sin supervisión y muros con lluvia.', '/senda/via'],
      ['👁️', 'Ver lo que no se ve', 'Probabilidad calibrada de personas por vivienda fusionando respuestas, teléfonos, wifi y golpes; «≥98 %» solo con dos fuentes.', '/senda/edificios'],
      ['📞', 'Llamada en red local', 'Voz y chat cifrados entre dos teléfonos en la misma red local, sin servidor: el arranque de la llamada (80–110 bytes) puede viajar por sonido. Probado en navegador; sin pruebas de campo. La cadena de voz por otros teléfonos está en investigación.', '/senda/llamada'],
      ['📡', 'Censo radio con dron', 'Personas por planta sin entrar: el dron escucha el Bluetooth de los teléfonos y SENDA cuenta dispositivos pese a las direcciones aleatorias, con margen honesto y sin identificar a nadie.', '/senda/dron'],
      ['🧭', 'Arquitectura del sistema', 'Sensores y radios → portadores → núcleo en el teléfono → apps → destinos. Seis escenarios animados y el estado real de cada pieza.', '/senda/arquitectura'],
      ['🔋', 'Batería de Internet', 'Reserva de red en el teléfono (hasta ~1 GB elegido por valor y frescura), biblioteca común entre vecinos y adónde ir para que salga el mensaje.', '/senda/reserva'],
      ['🚗', 'Ruta protectora', 'En carretera: aviso de frenada brusca a los coches que no la ven, SOS sin cobertura que llevan los coches que pasan, PK sin red y coordinación del accidente con puntos cívicos.', '/senda/carretera'],
      ['📷', 'Cámaras públicas', 'Solo las publicadas para reutilizarse: SENDA mide en ellas cuánto se ve (niebla) y si hay nieve, y avisa a quien se acerca. Nunca personas ni matrículas.', '/senda/camaras'],
      ['🇳🇱', 'España → Países Bajos', 'El mismo núcleo en toda la UE: 112 y DATEX II comunes; en Países Bajos, cruces rojas sobre los carriles, puentes móviles y avisos en neerlandés.', '/senda/paises'],
      ['🛣️', 'Infraestructura de la DGT', 'Paneles, cámaras, aforos y balizas V16: lo que los organismos viales publican se suma a SENDA, y DGT 3.0 por convenio dentro del marco legal DATEX II.', '/senda/dgt'],
      ['🎥', 'Visión de tráfico (vídeo real)', 'Vehículos detectados y seguidos en vídeo real: conteo por sentido, distancia, tiempo hasta alcanzarlos y contactos de la calzada contraria. Solo salen números.', '/senda/trafico'],
      ['🚗', 'Coches, cámaras y fuego', 'Cámaras oficiales de Caltrans y TfL contadas de verdad, satélite GOES y un modelo de tráfico por celdas con filtro de Kalman: cuándo avisar, qué tramo cerrar y cómo ver un atasco minutos antes. Modelo sin validación retrospectiva independiente.', '/senda/evacuacion'],
      ['📚', 'Incendios de referencia', '14 incendios reales con fuentes, 7 reconstruidos con satélite NOAA: velocidad del frente medida, validación fuera de muestra y la incertidumbre real que usan los avisos.', '/senda/referencias'],
      ['🌪️', 'Incendio en 3D con datos reales', 'Terreno Copernicus, Sentinel-2 y el modelo GFS del día: viento 3D sobre el relieve, pluma que aspira aire, humo y pavesas, cámaras con oclusión y coches como estación meteorológica. Vista cenital, inclinada u horizontal.', '/senda/fuego3d'],
      ['🔥', 'Seguimiento de incendio', 'Torres, cámaras y la brújula del móvil sitúan la columna; el satélite mide el perímetro y el avance; meteorología del incendio, criticidad, carreteras a cortar y avisos a los coches. Caso real: M-501, julio de 2026.', '/senda/fuego'],
      ['🚘', 'Coches conectados', 'Ley de Datos de la UE y avisos de seguridad de los coches (DFRS), con privacidad por diseño. La posición pasa de ~10 m a ~1-2 m sumando vía, aerogeneradores, Wi-Fi y otros coches.', '/senda/vehiculos'],
      ['👂', 'Sentidos ampliados', 'Ver los sonidos (golpes localizados con varios móviles), oír la radio como un detector de avalanchas y ver la respiración por Wi-Fi con placas de pocos euros.', '/senda/sentidos'],
      ['🌧️', 'Riadas y maremotos', 'Aviso por la subida aguas arriba con horas de margen donde no llueve (patrón DANA) y tiempo de llegada de un maremoto con evacuación vertical.', '/senda/agua'],
      ['🩹', 'Triaje para cualquiera', 'START paso a paso, qué hacer mientras llega la ayuda, a qué servicio avisar y un parte que cabe en un SMS.', '/senda/triaje'],
      ['🧭', 'Perdido en el monte', 'Posición sin señal con rumbos a aerogeneradores y antenas, estima por pasos, mapas guardados y SOS por satélite.', '/senda/monte'],
      ['🚁', 'Dron casa por casa', 'Ruta optimizada con cambios de batería y tablero de prioridad: personas probables por daño del edificio.', '/senda/barrido'],
      ['🎛️', 'Centro de Coordinación Integrado', 'Mapa de situación, cronología, fuentes con linaje, rutas SRLG, colas IndexedDB con revocación, roles fail-closed y exportación CAP Exercise.', '/senda/centro'],
      ['🕒', 'Visor Científico Temporal / 4D', 'Perímetros OBSERVADOS (GeoMAC 2018), planificación ARR vs CGR, cortes SRLG, vista 2D/3D y puerta experimental H2 (sin avisos públicos).', '/senda/visor'],
      ['🔬', 'Laboratorio de Teoremas Científicos y Física Matemática', 'Propagación A2G Al-Hourani, conectividad algebraica Fiedler λ₂(L), difracción Deygout ITU-R P.526, radar pasivo biestático y capacidad acústica ISO 9613-1.', '/science/'],
      ['🕸️', 'El tejido universal', 'Qué puede hacer cada aparato —teléfono, broker, pasarela LoRa, servidor— y cómo se compone una ruta que cambia de protocolo. La ruta se calcula en vivo y lo simulado se marca como simulado.', '/senda/tejido'],
    ],
    ojoT: 'Ojo de SENDA: qué satélite ve cada emergencia y cómo llega el aviso',
    ojoLead: 'Cada punto del globo es un satélite real de su constelación, calculado en tu navegador con el mismo código que usa el enrutador. Los puntos de colores sobre España son casos reales (o, en el incendio, un escenario de demostración). Al elegir uno, SENDA busca el satélite visible con mayor elevación, calcula la distancia y la latencia y traza la ruta del aviso hasta la sala del 112.',
    ojoPts: [['Iridium · órbita baja (cian)', '66 satélites a ~780 km que cubren todo el planeta. SENDA envía por ellos mensajes cifrados de hasta 340 B con un módem RockBLOCK.'], ['Galileo · órbita media (ámbar)', '24 satélites a 23 222 km: posición precisa y búsqueda y salvamento con enlace de retorno para radiobalizas.'], ['QO-100 · geoestacionario (violeta)', 'Fijo a 25,9° E y siempre visible desde España; radioaficionados con licencia, solo estados públicos firmados.'], ['Casos y módulos', 'Cada caso enlaza a su fuente y a los módulos de SENDA que habrían actuado: alertas firmadas, red multiportador, previsión de apagón, vías, edificios o incendio.']],
    ojoOpen: 'Abrir el Ojo de SENDA a pantalla completa',
    whoT: 'Para quién',
    who: [['Ciudadanía y víctimas', 'Un canal que sigue funcionando sin red. Nadie figura como víctima sin confirmación.'], ['Coordinadores', 'Imagen operativa por planta y por tren, y alertas dirigidas firmadas.'], ['Cuerpos y fuerzas de seguridad', 'Credenciales institucionales verificables y canales internos separados por organismo.'], ['Servicios de emergencia', 'Informes estructurados en CAP hacia el 112, con auditoría.'], ['Administraciones', 'Continuidad hasta EUCCS, soberanía del relé y código abierto auditable.'], ['Inversores', 'Núcleo difícil de replicar y retorno por licencias institucionales, integración y kits.']],
    vT: 'Verificado por máquina', vCore: 'pruebas del núcleo', vE2e: 'comprobaciones extremo a extremo con la red cortada', vRelay: 'pruebas del relé',
    next: 'Siguiente fase: pilotos de campo con teléfonos físicos y equipos de rescate, auditoría de seguridad independiente y certificación para compra pública.',
    research: 'Análisis de compras públicas y del hueco (con fuentes)',
  },
  en: {
    tag: 'SENDA · Emergency routing over alternative channels',
    h1: 'When the network falls, the message finds its way.',
    lead: 'SENDA is the layer that coordinates everything that can carry an emergency message: nearby phones, sound, LoRa, satellite (via a modem or satellite messenger; direct-to-phone satellite is not yet offered in Spain or the Netherlands), drones and whatever network still stands. End-to-end encrypted, opens in airplane mode and needs no servers.',
    viaje: 'How a message reaches someone with no signal (Spanish)', redundancia: 'Deadline redundancy · exact calculation', p112: 'For 112 · evidence layer (Spanish)', europa: '10 European cases (Spanish)', purple: 'Purple Team Arena · 5 propagation defenses (Spanish)', medir: 'How it measures: road alerts, 3D radio radar, echo (Spanish)', sinred: 'No network: alerts, help and relay without coverage or SIM (Spanish)', inteligencia: 'Auditable intelligence: missing people, rogue cells, AI that cites (Spanish)', sala: 'Decision room (real 2024 flood, Spanish)', explain: 'SENDA explained in 6 scenes (Spanish)', open: 'Open SENDA Field', easy: 'Easy mode (3 buttons)', red: 'Network & satellites', proof: 'Technical verification', arbol: 'Master Tree · 10 causal correlations & physical verdict (Spanish)',
    broadcastT: 'Breaking News Special: The Emergency Network Defending Lives and Sovereignty',
    broadcastMeta: '20:11 UTC · Broadcast News Format · Female Narration (bf_emma / ef_dora) · Subtitles ES / EN / NL',
    broadcastNote: 'Report based on documented facts from the Valencia floods (October 2024), the Bejís wildfire and the A-12 pile-up in the Netherlands (sources for each figure are in the repository). Propagation and mesh scenes are simulations computed by the SENDA core and are presented as such. SENDA produces standard formats (CAP 1.2, DATEX II); it holds no official certifications.',
    broadcastVoiceEs: 'Spanish Narration (ef_dora)',
    broadcastVoiceEn: 'English Narration (bf_emma)',
    rolesT: 'Role Demonstration Suite',
    rolesLead: 'SENDA unites sovereign state resilience, rigorous mathematical physics, and direct simplicity for citizens facing a blackout.',
    roleDevT: 'Developer & Engineering Mode (60 s)',
    roleDevDesc: 'Propagation physics (ITU-R P.838, P.526), Reed-Solomon codes, WebCrypto encryption and hundreds of automated tests on the open-source core.',
    roleCitT: 'Citizen & Evacuation Mode (60 s)',
    roleCitDesc: 'Designed to keep working without coverage once installed (Android app or saved web app; field tests pending), encrypted messages that travel as text over any channel, hazard reports with measurements and 3 clear buttons.',
    reelsT: 'Vertical 9:16 Reels for Social Media',
    reelsLead: 'High-resolution vertical media clips optimized for TikTok, Instagram Reels, YouTube Shorts and X.',
    reel1T: 'Black-Sky Grid Failure',
    reel1Desc: 'What happens when the whole power grid fails and how SENDA keeps moving messages over alternative channels.',
    reel3T: 'Mathematics Saving Lives',
    reel3Desc: 'Rain attenuation, diffraction and codes that rebuild messages: the physics behind SENDA, in simulation.',
    finalT: 'The final SENDA film · November 2026',
    finalNote: 'The complete film: the 10 November film with updated test figures plus chapter 2 with everything new (alert radar, messaging without data, chat, driver mesh, 3D simulator, smoke, drones, the science behind each calculation, competitors and Europe). Spanish narration with subtitles and navigable chapters. Simulations are labelled as such.',
    promoT: 'The full 2026 film: why SENDA exists, how it works and what is proven',
    promoNote: 'About 12 minutes. The origin of the project, the Spanish accidents behind it (Angrois, western-sierra wildfires, Valencia floods, blackout, Adamuz and Gelida), the gap nobody covers and every civil feature. Each simulation is computed frame by frame by the same core the automated tests run. English narration with ES / EN / NL subtitles; Spanish-narrated version available.',
    promoAltEs: 'Spanish version (MP4)',
    promoAltEn: 'English version (MP4)',
    filmT: 'The film: what SENDA is and what already works',
    filmNote: 'Original English narration (bf_emma) and Spanish narration (ef_dora); synchronised subtitles in Spanish, English and Dutch. Every simulation and 3D render is computed frame by frame by the same code the app runs. Complementary integration with emergency services under CAP 1.2 open standards and EU civil protection directives.',
    filmAlt: 'Executive short cuts (90 s · 60 s · 30 s · 9:16 vertical) and Spanish-voiced archive',
    rutaT: 'On the road: protective route, cameras, the Netherlands and the DGT',
    rutaNote: 'Recorded frame by frame from the app’s own pages, with the real core and English on-screen labels. Engineering demonstrations grounded in physical traffic flow models, Koschmieder visual range and vehicular coordination under DATEX II.',
    rutaAlt: 'Spanish-voiced version and 6 individual explained simulations',
    rutaAltLang: 'es',
    gapT: 'The gap nobody covers',
    gap: [['90% → 40%', 'users with a stable connection during the Iberian blackout of 28-04-2025: the network fell when the masts’ batteries ran out.', 'https://www.laecuaciondigital.com/actualidad/el-apagon-electrico-colapsa-redes-moviles-en-espana-y-portugal-el-28-de-abril/'], ['20:11', 'time of the ES-Alert during the Valencia floods (29-10-2024). Official alerts depend on the cellular network.', 'https://www.eldebate.com/espana/comunidad-valenciana/20251204/principal-tecnico-emergencia-dana-sostiene-alert-retraso-diferenciar-valenciano-catalan_362211.html'], ['2030–2036', 'planned rollout of the EU Critical Communication System (EUCCS), for first responders, not citizens.', 'https://home-affairs.ec.europa.eu/news/enhancing-europes-capacity-react-preparing-european-critical-communication-system-2026-01-30_en']],
    radar: 'Live alert radar',
    featT: 'Everything it does, already in the app',
    feats: [
      ['', 'Live alert radar', 'Official warnings from AEMET and MeteoAlarm, USGS and EMSC earthquakes, GDACS alerts and NASA events on a globe. SENDA spots the new ones and works out whom to wake nearby: witnesses, gateways and help close by.', '/senda/radar'],
      ['', 'The full cycle', 'Sees, prevents, directs, organises, alerts, helps and manages: each verb with its demo, and the mesh of drivers who verify crashes and help when 112 asks.', '/senda/ciclo'],
      ['', '3D simulator', 'Real terrain and satellite: fire from little data, the air in layers, rising water, an epicentre from six phones and a video of the progression.', '/senda/simulador'],
      ['', 'No data, not alone', 'If your phone has no data, a nearby SENDA phone with a connection carries your encrypted message without being able to read it. Real cryptography in the browser.', '/senda/viaje#desconocido'],
      ['📡', 'No Internet needed', 'Sound between phones, .senda files, hand-to-hand delivery (DTN) and unforgeable receipts that erase copies.', '/senda'],
      ['🧩', 'One message, many paths', 'k-of-n fragments (Reed-Solomon) spread across bearers with an exact delivery probability.', '/senda/red'],
      ['🛰️', 'Satellite network by access level', 'Direct-to-phone, Iridium, QO-100, Galileo SAR… with the hardware and legal limits of each.', '/senda/red'],
      ['🔋', 'Blackout forecast', 'When and where people will lose coverage, and where to place gateways beforehand.', '/senda/red'],
      ['🚆', 'Rail accident', 'Impact detection, automatic alert and two trains told apart in seconds (simulation).', '/senda/incidente'],
      ['🏢', 'Building digital twin', 'EMS-98 damage, routers per floor, targeted alerts and a camera heat map.', '/senda/edificios'],
      ['🔏', 'Signed coordination', 'Agency → credential → signed alert → encrypted reply → floor-by-floor board. Only with your consent.', '/senda/organismo'],
      ['🛸', 'Drones', 'Façade missions for QGroundControl, Remote ID (Open Drone ID) and drones as data mules.', '/senda/red'],
      ['🏛️', '112 control room', 'CAP 1.2 export and a hash-chained audit log that exposes any tampering.', '/senda/incidente'],
      ['♿', 'Accessible', 'Three-button easy mode and an automatic accessibility check on every change.', '/senda'],
      ['📱', 'Android & ESP32', 'Bluetooth beacon, beacon listening and Wi-Fi sweeps; an accessory for masts or drones.', 'https://github.com/abrahamhl/civic-relay/tree/master/apps/senda-android'],
      ['🖥️', 'Sovereign relay', 'Self-hosted Docker relay, content-blind, run by the agency itself.', 'https://github.com/abrahamhl/civic-relay/tree/master/packages/senda-relay'],
      ['🌍', 'SENDA Eye', 'Real-time globe: Iridium, Galileo and QO-100, Spain’s real cases and each alert’s route to 112, with elevation, distance and latency.', '/senda/ojo'],
      ['🔥', 'Wildfire: warn before the mast burns', 'Fire spread with wind and slope, crossed with phone masts: until when the mobile network can warn, and which channel to use after.', '/senda/incendio'],
      ['🛤️', 'Rail watch', 'Track-circuit steps (Adamuz pattern), track geometry from phones, unsupervised curves and walls under heavy rain.', '/senda/via'],
      ['👁️', 'Seeing the unseen', 'Calibrated probability of people per flat fusing replies, phones, Wi-Fi and knocks; “≥98 %” only with two sources.', '/senda/edificios'],
      ['📞', 'Local-network call', 'Encrypted voice and chat between two phones on the same local network, with no server: the call setup (80–110 bytes) can travel by sound. Tested in the browser; no field tests yet. Relaying voice through other phones is still research.', '/senda/llamada'],
      ['📡', 'Drone radio census', 'People per floor without going inside: the drone listens to phones’ Bluetooth and SENDA counts devices despite random addresses, with an honest margin and no identities.', '/senda/dron'],
      ['🧭', 'System architecture', 'Sensors and radios → bearers → on-phone core → apps → recipients. Six animated scenarios and the real status of every piece.', '/senda/arquitectura'],
      ['🔋', 'Internet battery', 'A network reserve inside the phone (up to ~1 GB chosen by value and freshness), a shared library between neighbours and where to go so the message gets out.', '/senda/reserva'],
      ['🚗', 'Protective route', 'On the road: hard-braking alerts for the cars that cannot see it, an SOS with no coverage carried by passing cars, kilometre point without network and coordination of the crash scene with civic points.', '/senda/carretera'],
      ['📷', 'Public cameras', 'Only cameras published for reuse: SENDA measures how far you can see (fog) and whether there is snow, and warns whoever is approaching. Never people or number plates.', '/senda/camaras'],
      ['🇳🇱', 'Spain → Netherlands', 'The same core across the EU: 112 and DATEX II are shared; in the Netherlands, red crosses over lanes, movable bridges and alerts in Dutch.', '/senda/paises'],
      ['🛣️', 'DGT roadside infrastructure', 'Message signs, cameras, traffic counters and V16 beacons: what transport agencies publish feeds SENDA, and DGT 3.0 by agreement within the DATEX II legal framework.', '/senda/dgt'],
      ['🎥', 'Traffic vision (real video)', 'Vehicles detected and tracked in real video: counts by direction, distance, time to reach them and contacts from the opposite carriageway. Only numbers leave.', '/senda/trafico'],
      ['🚗', 'Cars, cameras and fire', 'Official Caltrans and TfL cameras actually counted, GOES satellite and a cell transmission traffic model with a Kalman filter: when to warn, which section to close and how to see a jam minutes earlier. Model without independent retrospective validation.', '/senda/evacuacion'],
      ['📚', 'Reference wildfires', '14 real fires with sources, 7 reconstructed with NOAA satellites: measured front speed, out-of-sample validation and the real uncertainty used by warnings.', '/senda/referencias'],
      ['🌪️', 'Wildfire in 3D with real data', 'Copernicus terrain, Sentinel-2 and the GFS model of the day: 3D wind over the relief, a plume that draws air in, smoke and embers, cameras with terrain occlusion and cars as a weather station. Top-down, tilted or horizon view.', '/senda/fuego3d'],
      ['🔥', 'Wildfire tracking', 'Lookout towers, cameras and the phone compass locate the smoke column; satellites measure the perimeter and spread; fire weather, criticality, roads to close and warnings to cars. Real case: M-501, July 2026.', '/senda/fuego'],
      ['🚘', 'Connected cars', 'The EU Data Act and vehicle-generated safety warnings (DFRS), with privacy by design. Position goes from ~10 m to ~1-2 m by adding the road, wind turbines, Wi-Fi and other cars.', '/senda/vehiculos'],
      ['👂', 'Extended senses', 'See sounds (knocks located with several phones), hear radio like an avalanche transceiver and see breathing through Wi-Fi with boards costing a few euros.', '/senda/sentidos'],
      ['🌧️', 'Flash floods and tsunamis', 'Warning from the upstream rise, hours ahead where it is not raining (DANA pattern), and tsunami arrival times with vertical evacuation.', '/senda/agua'],
      ['🩹', 'Triage for anyone', 'Step-by-step START, what to do until help arrives, which service to alert and a report that fits in one SMS.', '/senda/triaje'],
      ['🧭', 'Lost in the mountains', 'Position without signal from bearings to wind turbines and masts, step counting, offline maps and satellite SOS.', '/senda/monte'],
      ['🚁', 'House-by-house drone', 'Optimised route with battery swaps and a priority board: likely people times building damage.', '/senda/barrido'],
      ['🎛️', 'Integrated Coordination Centre', 'Situation map, timeline, source lineage, SRLG routes, IndexedDB queue with revocation, fail-closed roles and CAP Exercise export.', '/senda/centro'],
      ['🕒', 'Temporal / 4D Scientific Viewer', 'OBSERVED perimeters (GeoMAC 2018), ARR vs CGR planning, SRLG failure cuts, 2D/3D projection and H2 experimental skill gate (no public alerts).', '/senda/visor'],
      ['🔬', 'Scientific Theorems & Mathematical Physics Lab', 'Al-Hourani A2G clutter physics, Fiedler algebraic connectivity λ₂(L), Deygout ITU-R P.526 diffraction, passive bistatic radar CRLB, and ISO 9613-1 acoustic capacity.', '/science/'],
      ['🕸️', 'The universal fabric', 'What each participant can actually do — phone, broker, LoRa gateway, server — and how a route that changes protocol is composed. The route is computed live and simulations are labelled as simulations.', '/senda/tejido'],
    ],
    ojoT: 'SENDA Eye: which satellite sees each emergency, and how the alert gets through',
    ojoLead: 'Every dot on the globe is a satellite of its constellation, computed in your browser with the same code the router uses. The coloured markers over Spain are real cases (the wildfire is a demonstration scenario). Pick one and SENDA finds the visible satellite with the highest elevation, computes distance and latency, and traces the alert’s route to the 112 control room.',
    ojoPts: [['Iridium · low orbit (cyan)', '66 satellites at ~780 km covering the whole planet. SENDA sends encrypted messages of up to 340 B through them with a RockBLOCK modem.'], ['Galileo · medium orbit (amber)', '24 satellites at 23,222 km: precise position and search and rescue with a return link for distress beacons.'], ['QO-100 · geostationary (violet)', 'Fixed at 25.9° E and always visible from Spain; licensed radio amateurs, signed public status only.'], ['Cases and modules', 'Each case links to its source and to the SENDA modules that would have acted: signed alerts, multi-bearer network, blackout forecast, rail, buildings or wildfire.']],
    ojoOpen: 'Open the SENDA Eye full screen',
    whoT: 'Who it is for',
    who: [['Citizens & victims', 'A channel that keeps working with no network. Nobody is listed as a victim without confirmation.'], ['Coordinators', 'A floor-by-floor and train-by-train operational picture, plus signed targeted alerts.'], ['Police & security forces', 'Verifiable institutional credentials and internal channels separated by agency.'], ['Emergency services', 'Structured CAP reports to the 112 room, with an audit trail.'], ['Public administrations', 'Continuity until EUCCS, a sovereign relay and auditable open source.'], ['Investors', 'A core that is hard to replicate, with revenue from institutional licences, integration and kits.']],
    vT: 'Machine-verified', vCore: 'core tests', vE2e: 'end-to-end checks with the network cut', vRelay: 'relay tests',
    next: 'Next phase: field pilots with physical phones and rescue teams, an independent security audit and public-procurement certification.',
    research: 'Public-procurement and gap analysis (with sources)',
  },
  nl: {
    tag: 'SENDA · Noodroutering via alternatieve kanalen',
    h1: 'Als het netwerk uitvalt, vindt het bericht zijn weg.',
    lead: 'SENDA is de laag die alles coördineert wat een noodbericht kan vervoeren: telefoons in de buurt, geluid, LoRa, satelliet (via een modem of satellietberichtapparaat; satelliet rechtstreeks naar de telefoon wordt in Spanje en Nederland nog niet aangeboden), drones en het netwerk dat nog overeind staat. End-to-end versleuteld, opent in vliegtuigmodus en heeft geen servers nodig.',
    viaje: 'Hoe een bericht iemand zonder bereik bereikt (Spaans)', redundancia: 'Deadline-redundantie · exacte berekening', p112: 'Voor 112 · bewijskracht (Spaans)', europa: '10 Europese cases (Spaans)', purple: 'Purple Team Arena · 5 propagatieverdedigingen (Spaans)', medir: 'Hoe het meet: verkeersmeldingen, 3D-radioradar, echo (Spaans)', sinred: 'Zonder netwerk: waarschuwingen, hulp en relay zonder bereik of simkaart (Spaans)', inteligencia: 'Controleerbare inlichtingen: vermisten, valse zendmasten, AI met bronvermelding (Spaans)', sala: 'Beslissingsruimte (echte overstroming, Spaans)', explain: 'SENDA uitgelegd in 6 scènes (Spaans)', open: 'SENDA Field openen', easy: 'Eenvoudige modus (3 knoppen)', red: 'Netwerk & satellieten', proof: 'Technische verificatie', arbol: 'Master Tree · 10 causale correlaties & fysiek oordeel (Spaans)',
    broadcastT: 'Speciale Nieuwsuitzending: Het Noodnetwerk dat Levens en Soevereiniteit Verdedigt',
    broadcastMeta: '20:11 UTC · Journaalformat · Vrouwelijke Voice-over (bf_emma / ef_dora) · Ondertitels ES / EN / NL',
    broadcastNote: 'Reportage gebaseerd op gedocumenteerde feiten over de overstromingen in Valencia (oktober 2024), de bosbrand in Bejís en het kettingongeval op de A-12 in Nederland (bronnen per gegeven staan in de repository). Verspreidings- en meshscènes zijn simulaties berekend door de SENDA-kern en worden ook zo gepresenteerd. SENDA levert standaardformaten (CAP 1.2, DATEX II); het heeft geen officiële certificeringen.',
    broadcastVoiceEs: 'Spaanse Voice-over (ef_dora)',
    broadcastVoiceEn: 'Engelse Voice-over (bf_emma)',
    rolesT: 'Demonstratiesuite per Rol',
    rolesLead: 'SENDA verbindt soevereine overheidsweerbaarheid, strikte mathematische fysica en directe eenvoud voor burgers in nood.',
    roleDevT: 'Ontwikkelaars- & Ingenieursmodus (60 s)',
    roleDevDesc: 'Propagatiefysica (ITU-R P.838, P.526), Reed-Solomon-codes, WebCrypto-versleuteling en honderden automatische tests op de opensourcekern.',
    roleCitT: 'Burgers- & Evacuatiemodus (60 s)',
    roleCitDesc: 'Ontworpen om zonder dekking te blijven werken zodra hij is geïnstalleerd (Android-app of opgeslagen webapp; veldtests nog niet gedaan), versleutelde berichten die als tekst via elk kanaal reizen, gevaarmeldingen met metingen en 3 duidelijke knoppen.',
    reelsT: 'Verticale 9:16 Reels voor Sociale Media',
    reelsLead: 'Audiovisuele snippets in hoge resolutie en verticaal formaat voor verspreiding op TikTok, Instagram Reels, YouTube Shorts en X.',
    reel1T: 'Black-Sky Stroomuitval',
    reel1Desc: 'Wat er gebeurt als het hele stroomnet uitvalt en hoe SENDA berichten via alternatieve kanalen blijft vervoeren.',
    reel3T: 'Wiskunde die Levens Redt',
    reel3Desc: 'Regendemping, diffractie en codes die berichten herstellen: de natuurkunde achter SENDA, in simulatie.',
    finalT: 'De definitieve SENDA-film · november 2026',
    finalNote: 'De volledige film: de film van 10 november met bijgewerkte testcijfers en hoofdstuk 2 met al het nieuwe (waarschuwingsradar, berichten zonder data, chat, bestuurdersnetwerk, 3D-simulator, rook, drones, de wetenschap achter elke berekening, concurrenten en Europa). Spaanse voice-over met ondertitels en hoofdstukken. Simulaties zijn als zodanig gelabeld.',
    promoT: 'De volledige film 2026: waarom SENDA bestaat, hoe het werkt en wat bewezen is',
    promoNote: 'Ongeveer 12 minuten. De oorsprong van het project, de Spaanse ongevallen erachter (Angrois, bosbranden in de westelijke sierra, overstromingen in Valencia, stroomstoring, Adamuz en Gelida), het gat dat niemand dekt en alle civiele functies. Elke simulatie wordt beeld voor beeld berekend door dezelfde kern die de automatische tests draaien. Engelse voice-over met ES / EN / NL-ondertitels.',
    promoAltEs: 'Spaanse versie (MP4)',
    promoAltEn: 'Engelse versie (MP4)',
    filmT: 'De film: wat SENDA is en wat al werkt',
    filmNote: 'Originele Engelse voice-over (bf_emma) en Spaanse voice-over (ef_dora); gesynchroniseerde ondertiteling in het Spaans, Engels en Nederlands. Elke simulatie en 3D-render wordt beeld voor beeld berekend door dezelfde code die de app draait. Aanvullende integratie met meldkamer 112 onder open CAP 1.2-standaarden en EU-richtlijnen voor civiele bescherming.',
    filmAlt: 'Korte versies (90 s · 60 s · 30 s · 9:16 verticaal) en Spaans ingesproken archief',
    rutaT: 'Op de weg: beschermende route, camera’s, Nederland en de DGT',
    rutaNote: 'Beeld voor beeld opgenomen vanaf de pagina’s van de app, met de echte kern en Engelse labels op het scherm. Technische demonstraties gebaseerd op fysische verkeersmodellen, Koschmieder-zichtbaarheid en voertuigcoördinatie onder DATEX II.',
    rutaAlt: 'Spaans ingesproken versie en 6 afzonderlijke uitgelegde simulaties',
    rutaAltLang: 'es',
    gapT: 'Het gat dat niemand dicht',
    gap: [['90% → 40%', 'gebruikers met een stabiele verbinding tijdens de Iberische stroomstoring van 28-04-2025: het netwerk viel uit toen de accu’s van de masten leeg raakten.', 'https://www.laecuaciondigital.com/actualidad/el-apagon-electrico-colapsa-redes-moviles-en-espana-y-portugal-el-28-de-abril/'], ['20:11', 'tijdstip van de ES-Alert bij de overstromingen in Valencia (29-10-2024). Officiële waarschuwingen hangen af van het mobiele netwerk.', 'https://www.eldebate.com/espana/comunidad-valenciana/20251204/principal-tecnico-emergencia-dana-sostiene-alert-retraso-diferenciar-valenciano-catalan_362211.html'], ['2030–2036', 'geplande uitrol van het Europese systeem voor kritieke communicatie (EUCCS), voor hulpverleners, niet voor burgers.', 'https://home-affairs.ec.europa.eu/news/enhancing-europes-capacity-react-preparing-european-critical-communication-system-2026-01-30_en']],
    radar: 'Live waarschuwingsradar',
    featT: 'Alles wat het doet, al in de app',
    feats: [
      ['', 'Live waarschuwingsradar', 'Officiële waarschuwingen van AEMET en MeteoAlarm, aardbevingen van USGS en EMSC, GDACS-meldingen en NASA-gebeurtenissen op een globe. SENDA ziet de nieuwe en berekent wie in de buurt gewekt wordt: getuigen, gateways en hulp dichtbij.', '/senda/radar'],
      ['', 'De volledige cyclus', 'Ziet, voorkomt, stuurt, organiseert, waarschuwt, helpt en beheert: elk werkwoord met een demo, en het netwerk van bestuurders die ongevallen bevestigen en helpen als 112 erom vraagt.', '/senda/ciclo'],
      ['', '3D-simulator', 'Echt terrein en satelliet: brand met weinig gegevens, de lucht in lagen, stijgend water, een epicentrum met zes telefoons en een video van het verloop.', '/senda/simulador'],
      ['', 'Geen data, niet alleen', 'Heeft je telefoon geen data, dan neemt een SENDA-telefoon in de buurt met verbinding je versleutelde bericht mee zonder het te kunnen lezen. Echte cryptografie in de browser.', '/senda/viaje#desconocido'],
      ['📡', 'Zonder internet', 'Geluid tussen telefoons, .senda-bestanden, van hand tot hand (DTN) en onvervalsbare ontvangstbewijzen die kopieën wissen.', '/senda'],
      ['🧩', 'Eén bericht, vele routes', 'k-van-n-fragmenten (Reed-Solomon) verdeeld over dragers met een exacte afleverkans.', '/senda/red'],
      ['🛰️', 'Satellietnetwerk per toegangsniveau', 'Direct-naar-telefoon, Iridium, QO-100, Galileo SAR… met de hardware en wettelijke grenzen van elk.', '/senda/red'],
      ['🔋', 'Voorspelling van black-outs', 'Wanneer en waar mensen hun dekking verliezen en waar vooraf gateways moeten komen.', '/senda/red'],
      ['🚆', 'Treinongeval', 'Detectie van de klap, automatisch alarm en twee treinen in seconden onderscheiden (simulatie).', '/senda/incidente'],
      ['🏢', 'Digitale tweeling van gebouwen', 'EMS-98-schade, routers per verdieping, gerichte waarschuwingen en een warmtebeeld via de camera.', '/senda/edificios'],
      ['🔏', 'Ondertekende coördinatie', 'Organisatie → bewijs → ondertekende waarschuwing → versleuteld antwoord → overzicht per verdieping. Alleen met jouw toestemming.', '/senda/organismo'],
      ['🛸', 'Drones', 'Gevelmissies voor QGroundControl, Remote ID (Open Drone ID) en drones als datakoerier.', '/senda/red'],
      ['🏛️', 'Meldkamer 112', 'CAP 1.2-export en een geketend auditlog dat elke manipulatie verraadt.', '/senda/incidente'],
      ['♿', 'Toegankelijk', 'Eenvoudige modus met drie knoppen en een automatische toegankelijkheidscontrole bij elke wijziging.', '/senda'],
      ['📱', 'Android & ESP32', 'Bluetooth-baken, bakens beluisteren en wifi-scans; een accessoire voor masten of drones.', 'https://github.com/abrahamhl/civic-relay/tree/master/apps/senda-android'],
      ['🖥️', 'Soevereine relay', 'Zelf gehoste Docker-relay, blind voor de inhoud, beheerd door de organisatie zelf.', 'https://github.com/abrahamhl/civic-relay/tree/master/packages/senda-relay'],
      ['🌍', 'SENDA-oog', 'Realtime wereldbol: Iridium, Galileo en QO-100, de echte Spaanse gevallen en de route van elk alarm naar 112, met elevatie, afstand en vertraging.', '/senda/ojo'],
      ['🔥', 'Natuurbrand: waarschuwen voordat de mast brandt', 'Vuurverspreiding met wind en helling, gekruist met gsm-masten: tot wanneer het mobiele netwerk kan waarschuwen en via welk kanaal daarna.', '/senda/incendio'],
      ['🛤️', 'Spoorbewaking', 'Sprongen in spoorstroomcircuits (Adamuz-patroon), spoorgeometrie via telefoons, bochten zonder bewaking en muren bij zware regen.', '/senda/via'],
      ['👁️', 'Zien wat je niet ziet', 'Gekalibreerde kans op mensen per woning uit antwoorden, telefoons, wifi en kloppen; “≥98 %” alleen met twee bronnen.', '/senda/edificios'],
      ['📞', 'Bellen via lokaal netwerk', 'Versleutelde spraak en chat tussen twee telefoons op hetzelfde lokale netwerk, zonder server: de gespreksopbouw (80–110 bytes) kan via geluid. Getest in de browser; nog geen veldtests. Spraak doorgeven via andere telefoons is nog onderzoek.', '/senda/llamada'],
      ['📡', 'Radiotelling met drone', 'Mensen per verdieping zonder naar binnen te gaan: de drone luistert naar Bluetooth van telefoons en SENDA telt apparaten ondanks willekeurige adressen, met eerlijke marge en zonder identiteiten.', '/senda/dron'],
      ['🧭', 'Systeemarchitectuur', 'Sensoren en radio’s → dragers → kern op de telefoon → apps → ontvangers. Zes geanimeerde scenario’s en de echte status van elk onderdeel.', '/senda/arquitectura'],
      ['🔋', 'Internetbatterij', 'Een netwerkreserve in de telefoon (tot ~1 GB gekozen op waarde en actualiteit), een gedeelde bibliotheek tussen buren en waar je heen moet zodat het bericht verstuurd wordt.', '/senda/reserva'],
      ['🚗', 'Beschermende route', 'Op de weg: waarschuwing bij hard remmen voor auto’s die het niet zien, een SOS zonder bereik die passerende auto’s meenemen, kilometerpunt zonder netwerk en coördinatie van het ongeval met burgerpunten.', '/senda/carretera'],
      ['📷', 'Openbare camera’s', 'Alleen camera’s die voor hergebruik zijn gepubliceerd: SENDA meet hoe ver je kunt zien (mist) en of er sneeuw ligt, en waarschuwt wie eraan komt. Nooit personen of kentekens.', '/senda/camaras'],
      ['🇳🇱', 'Spanje → Nederland', 'Dezelfde kern in de hele EU: 112 en DATEX II zijn gedeeld; in Nederland rode kruisen boven rijstroken, beweegbare bruggen en meldingen in het Nederlands.', '/senda/paises'],
      ['🛣️', 'Infrastructuur van de DGT', 'Matrixborden, camera’s, telpunten en V16-bakens: wat verkeersdiensten publiceren voedt SENDA, en DGT 3.0 via een overeenkomst binnen het wettelijk kader van DATEX II.', '/senda/dgt'],
      ['🎥', 'Verkeersbeeld (echte video)', 'Voertuigen gedetecteerd en gevolgd in echte video: tellingen per richting, afstand, tijd tot inhalen en tegenliggers op de andere rijbaan. Alleen getallen gaan eruit.', '/senda/trafico'],
      ['🚗', 'Auto’s, camera’s en vuur', 'Officiële camera’s van Caltrans en TfL echt geteld, GOES-satelliet en een celtransmissiemodel met Kalmanfilter: wanneer waarschuwen, welk wegvak afsluiten en een file minuten eerder zien. Model zonder onafhankelijke validatie achteraf.', '/senda/evacuacion'],
      ['📚', 'Referentiebranden', '14 echte branden met bronnen, 7 gereconstrueerd met NOAA-satellieten: gemeten frontsnelheid, validatie buiten de steekproef en de echte onzekerheid voor waarschuwingen.', '/senda/referencias'],
      ['🌪️', 'Bosbrand in 3D met echte data', 'Copernicus-terrein, Sentinel-2 en het GFS-model van die dag: 3D-wind over het reliëf, een rookpluim die lucht aanzuigt, rook en vliegvuur, camera’s met afscherming door het terrein en auto’s als weerstation.', '/senda/fuego3d'],
      ['🔥', 'Bosbrand volgen', 'Uitkijktorens, camera’s en het kompas van de telefoon bepalen de rookkolom; satellieten meten de omtrek en de voortgang; brandweer, ernst, af te sluiten wegen en waarschuwingen aan auto’s. Echte casus: M-501, juli 2026.', '/senda/fuego'],
      ['🚘', 'Verbonden auto’s', 'De EU-Dataverordening en veiligheidsmeldingen van auto’s (DFRS), met privacy by design. Positie van ~10 m naar ~1-2 m door weg, windturbines, wifi en andere auto’s te combineren.', '/senda/vehiculos'],
      ['👂', 'Uitgebreide zintuigen', 'Geluid zien (klopgeluiden gelokaliseerd met meerdere telefoons), radio horen als een lawinepieper en ademhaling zien via wifi met bordjes van een paar euro.', '/senda/sentidos'],
      ['🌧️', 'Overstromingen en tsunami’s', 'Waarschuwing op basis van de stijging stroomopwaarts, uren vooraf waar het niet regent (DANA-patroon), en aankomsttijden van een tsunami met verticale evacuatie.', '/senda/agua'],
      ['🩹', 'Triage voor iedereen', 'START stap voor stap, wat te doen tot er hulp komt, welke dienst te waarschuwen en een melding die in één sms past.', '/senda/triaje'],
      ['🧭', 'Verdwaald in de bergen', 'Positie zonder signaal via peilingen naar windturbines en masten, stappen tellen, offline kaarten en satelliet-SOS.', '/senda/monte'],
      ['🚁', 'Drone huis voor huis', 'Geoptimaliseerde route met batterijwissels en een prioriteitenbord: waarschijnlijke mensen maal schade aan het gebouw.', '/senda/barrido'],
      ['🎛️', 'Geïntegreerd Coördinatiecentrum', 'Situatiekaart, tijdlijn, bronherkomst, SRLG-routes, IndexedDB-wachtrij met intrekking, fail-closed rollen en CAP Exercise-export.', '/senda/centro'],
      ['🕒', 'Temporele / 4D Wetenschappelijke Viewer', 'OBSERVADO-perimeters (GeoMAC 2018), ARR vs CGR-planning, SRLG-uitval, 2D/3D-weergave en experimentele H2-poort (geen publieke alarmen).', '/senda/visor'],
      ['🔬', 'Wetenschappelijke Stellingen & Mathematische Fysica Lab', 'Al-Hourani A2G clutter-fysica, Fiedler algebraïsche connectiviteit λ₂(L), Deygout ITU-R P.526 diffractie, passieve bistatische radar CRLB en ISO 9613-1 akoestische capaciteit.', '/science/'],
      ['🕸️', 'Het universele weefsel', 'Wat elk deelnemer echt kan — telefoon, broker, LoRa-gateway, server — en hoe een route met wisselende protocollen wordt samengesteld. De route wordt live berekend en simulaties zijn als zodanig gelabeld.', '/senda/tejido'],
    ],
    ojoT: 'SENDA-oog: welke satelliet elke noodsituatie ziet en hoe het alarm aankomt',
    ojoLead: 'Elke stip op de wereldbol is een satelliet van zijn constellatie, berekend in je browser met dezelfde code als de router. De gekleurde markeringen boven Spanje zijn echte gevallen (de natuurbrand is een demonstratiescenario). Kies er een en SENDA zoekt de zichtbare satelliet met de hoogste elevatie, berekent afstand en vertraging en tekent de route van het alarm naar de 112-meldkamer.',
    ojoPts: [['Iridium · lage baan (cyaan)', '66 satellieten op ~780 km die de hele planeet dekken. SENDA stuurt er versleutelde berichten tot 340 B via met een RockBLOCK-modem.'], ['Galileo · middelhoge baan (amber)', '24 satellieten op 23.222 km: nauwkeurige positie en opsporing en redding met terugmeldkanaal voor noodbakens.'], ['QO-100 · geostationair (violet)', 'Vast op 25,9° O en altijd zichtbaar vanuit Spanje; zendamateurs met licentie, alleen ondertekende openbare statussen.'], ['Gevallen en modules', 'Elk geval linkt naar zijn bron en naar de SENDA-modules die zouden hebben ingegrepen: ondertekende alarmen, multidragernetwerk, black-outvoorspelling, spoor, gebouwen of natuurbrand.']],
    ojoOpen: 'SENDA-oog volledig scherm openen',
    whoT: 'Voor wie',
    who: [['Burgers & slachtoffers', 'Een kanaal dat zonder netwerk blijft werken. Niemand staat als slachtoffer zonder bevestiging.'], ['Coordinatoren', 'Een operationeel beeld per verdieping en per trein, en ondertekende gerichte waarschuwingen.'], ['Politie & veiligheidsdiensten', 'Verifieerbare institutionele bewijzen en interne kanalen per organisatie.'], ['Hulpdiensten', 'Gestructureerde CAP-meldingen naar de meldkamer, met audittrail.'], ['Overheden', 'Continuïteit tot EUCCS, een soevereine relay en controleerbare open source.'], ['Investeerders', 'Een moeilijk te kopiëren kern, met inkomsten uit institutionele licenties, integratie en kits.']],
    vT: 'Machinaal geverifieerd', vCore: 'kerntests', vE2e: 'end-to-end-controles met het netwerk uitgeschakeld', vRelay: 'relay-tests',
    next: 'Volgende fase: veldproeven met echte telefoons en reddingsteams, een onafhankelijke beveiligingsaudit en certificering voor overheidsaanbestedingen.',
    research: 'Analyse van overheidsaanbestedingen en het gat (met bronnen)',
  },
} as const;

/** Imagen real (captura de la propia página) y categoría de cada tarjeta, en el orden de `feats`. */
const FEAT_IMG = ['radar', 'ciclo', 'simulador', 'desconocido', 'o00-campo', 'o01-red-plan', 'o02-red-sat', 'o03-red-apagon', 'o04-incidente', 'o05-edificios', 'o06-organismo', 'o07-red-drones', 'o08-incidente-112', 'o09-accesible', 'o10-android', 'o11-rele', 'o12-ojo', 'o13-incendio', 'o14-via', 'o15-edificios-plantas', 'o16-llamada', 'o17-dron', 'o18-arquitectura', 'o19-reserva', 'o20-carretera', 'o21-camaras', 'o22-paises', 'o23-dgt', 'o24-trafico', 'o25-evacuacion', 'o26-referencias', 'o27-fuego3d', 'o28-fuego', 'o29-vehiculos', 'o30-sentidos', 'o31-agua', 'o32-triaje', 'o33-monte', 'o34-barrido', 'o35-centro', 'o36-visor', 'o37-ciencia', 'o18-arquitectura'];
const FEAT_CAT = ['live', 'platform', 'sim', 'comm', 'comm', 'comm', 'net', 'net', 'road', 'build', 'ops', 'drone', 'ops', 'app', 'dev', 'dev', 'net', 'fire', 'road', 'build', 'comm', 'drone', 'platform', 'comm', 'road', 'road', 'platform', 'road', 'road', 'fire', 'fire', 'fire', 'fire', 'road', 'sense', 'water', 'rescue', 'rescue', 'drone', 'ops', 'sci', 'sci', 'net'] as const;
const CAT_L: Record<string, Record<(typeof FEAT_CAT)[number], string>> = {
  es: { live: 'En vivo · datos reales', platform: 'Plataforma', sim: 'Simulador', comm: 'Comunicación sin red', net: 'Red y satélites', road: 'Carretera y transporte', build: 'Edificios y rescate', ops: 'Coordinación', drone: 'Drones', app: 'App', dev: 'Código abierto', fire: 'Incendios', sense: 'Sensores', water: 'Agua', rescue: 'Primeros auxilios y rescate', sci: 'Ciencia' },
  en: { live: 'Live · real data', platform: 'Platform', sim: 'Simulator', comm: 'Messaging without network', net: 'Network and satellites', road: 'Roads and transport', build: 'Buildings and rescue', ops: 'Coordination', drone: 'Drones', app: 'App', dev: 'Open source', fire: 'Wildfire', sense: 'Sensors', water: 'Water', rescue: 'First aid and rescue', sci: 'Science' },
  nl: { live: 'Live · echte gegevens', platform: 'Platform', sim: 'Simulator', comm: 'Berichten zonder netwerk', net: 'Netwerk en satellieten', road: 'Weg en vervoer', build: 'Gebouwen en redding', ops: 'Coördinatie', drone: 'Drones', app: 'App', dev: 'Open source', fire: 'Bosbranden', sense: 'Sensoren', water: 'Water', rescue: 'EHBO en redding', sci: 'Wetenschap' },
};

export default function SendaHome({ locale }: { locale: Locale }) {
  const c = C[locale] ?? C.en;
  const p = readProof();
  return (
    <section className="senda-home" aria-labelledby="senda-h1" lang={locale}>
      <div className="sh-hero sh-hero--video">
        <video className="sh-bgvideo" src="/media/senda-sala-es.mp4" poster="/media/senda-sala-poster-es.jpg" autoPlay muted loop playsInline preload="metadata" aria-hidden="true" tabIndex={-1} />
        <p className="sh-tag">{c.tag}</p>
        <h1 id="senda-h1">{c.h1}</h1>
        <p className="sh-lead">{c.lead}</p>
        <div className="sh-cta">
          <a className="sh-btn" href="/senda/explica">{c.explain}</a>
          <a className="sh-btn ghost" href="/senda/radar">{c.radar}</a>
          <a className="sh-btn ghost" href="/senda/sala">{c.sala}</a>
          <a className="sh-btn ghost" href="/senda/viaje">{c.viaje}</a>
          <a className="sh-btn ghost" href="/senda/medir">{c.medir}</a>
          <a className="sh-btn ghost" href="/senda/sinred">{c.sinred}</a>
          <a className="sh-btn ghost" href="/senda/inteligencia">{c.inteligencia}</a>
          <a className="sh-btn ghost" href="/senda/arbol">{c.arbol}</a>
          <a className="sh-btn ghost" href="/senda/redundancia">{c.redundancia}</a>
          <a className="sh-btn ghost" href="/senda/112">{c.p112}</a>
          <a className="sh-btn ghost" href="/senda/europa">{c.europa}</a>
          <a className="sh-btn ghost" href="/senda/purple">{c.purple}</a>
          <a className="sh-btn ghost" href="/senda">{c.open}</a>
          <a className="sh-btn ghost" href="/senda">{c.easy}</a>
          <a className="sh-btn ghost" href="/senda/red">{c.red}</a>
          <a className="sh-link" href="/senda/estado">{c.proof} →</a>
        </div>
      </div>

      <SendaHub locale={locale} />

      {/* ESPECIAL INFORMATIVO / BREAKING NEWS SPECIAL */}
      <div className="sh-broadcast" id="telediario">
        <div className="sh-broadcast-head">
          <span className="sh-broadcast-badge"><i aria-hidden="true"/> ESPECIAL SIMULADO · SIMULATED SPECIAL · NO ES EN DIRECTO</span>
          <span className="sh-broadcast-meta">{c.broadcastMeta}</span>
        </div>
        <h2 className="sh-h2" style={{ marginTop: '6px' }}>{c.broadcastT}</h2>
        <video
          id="senda-m95-broadcast-video"
          controls
          preload="metadata"
          playsInline
          poster="/media/m95/senda-m95-broadcast-special-poster.jpg"
          aria-label={c.broadcastT}
        >
          <source src={`/media/m95/senda-m95-broadcast-special-${locale === 'es' ? 'es' : 'en'}.mp4`} type="video/mp4"/>
          <track kind="subtitles" srcLang="es" label="Español" src="/media/m95/senda-m95-broadcast-special-es.vtt" default={locale === 'es'}/>
          <track kind="subtitles" srcLang="en" label="English" src="/media/m95/senda-m95-broadcast-special-en.vtt" default={locale === 'en'}/>
          <track kind="subtitles" srcLang="nl" label="Nederlands" src="/media/m95/senda-m95-broadcast-special-nl.vtt" default={locale === 'nl'}/>
        </video>
        <p className="sh-note">{c.broadcastNote}</p>
        <p className="sh-note">
          <a href="/media/m95/senda-m95-broadcast-special-es.mp4">{c.broadcastVoiceEs} (MP4)</a> ·{' '}
          <a href="/media/m95/senda-m95-broadcast-special-en.mp4">{c.broadcastVoiceEn} (MP4)</a>
        </p>

      </div>

      {/* DEMOSTRACIÓN POR ROL / ROLE DEMONSTRATION SUITE */}
      <div className="sh-film" id="roles">
        <h2 className="sh-h2">{c.rolesT}</h2>
        <p className="sh-lead">{c.rolesLead}</p>
        <div className="sh-roles-grid">
          <article className="sh-role-card">
            <h3>{c.roleDevT}</h3>
            <video
              controls
              preload="metadata"
              playsInline
              poster="/media/m95/senda-m95-role-developer-poster.jpg"
              aria-label={c.roleDevT}
            >
              <source src={`/media/m95/senda-m95-role-developer-${locale === 'es' ? 'es' : 'en'}.mp4`} type="video/mp4"/>
              <track kind="subtitles" srcLang="es" label="Español" src="/media/m95/senda-m95-role-developer-es.vtt" default={locale === 'es'}/>
              <track kind="subtitles" srcLang="en" label="English" src="/media/m95/senda-m95-role-developer-en.vtt" default={locale === 'en'}/>
              <track kind="subtitles" srcLang="nl" label="Nederlands" src="/media/m95/senda-m95-role-developer-nl.vtt" default={locale === 'nl'}/>
            </video>
            <p>{c.roleDevDesc}</p>
          </article>
          <article className="sh-role-card">
            <h3>{c.roleCitT}</h3>
            <video
              controls
              preload="metadata"
              playsInline
              poster="/media/m95/senda-m95-role-citizen-poster.jpg"
              aria-label={c.roleCitT}
            >
              <source src={`/media/m95/senda-m95-role-citizen-${locale === 'es' ? 'es' : 'en'}.mp4`} type="video/mp4"/>
              <track kind="subtitles" srcLang="es" label="Español" src="/media/m95/senda-m95-role-citizen-es.vtt" default={locale === 'es'}/>
              <track kind="subtitles" srcLang="en" label="English" src="/media/m95/senda-m95-role-citizen-en.vtt" default={locale === 'en'}/>
              <track kind="subtitles" srcLang="nl" label="Nederlands" src="/media/m95/senda-m95-role-citizen-nl.vtt" default={locale === 'nl'}/>
            </video>
            <p>{c.roleCitDesc}</p>
          </article>
        </div>
      </div>

      {/* REELS VERTICALES 9:16 PARA REDES SOCIALES */}
      <div className="sh-film" id="reels">
        <h2 className="sh-h2">{c.reelsT}</h2>
        <p className="sh-lead">{c.reelsLead}</p>
        <div className="sh-reels-grid">
          <article className="sh-reel-card">
            <h4>{c.reel1T}</h4>
            <video
              controls
              preload="metadata"
              playsInline
              poster="/media/m95/senda-m95-reel-blacksky-poster.jpg"
              aria-label={c.reel1T}
            >
              <source src={`/media/m95/senda-m95-reel-blacksky-${locale === 'es' ? 'es' : 'en'}.mp4`} type="video/mp4"/>
              <track kind="subtitles" srcLang="es" label="Español" src="/media/m95/senda-m95-reel-blacksky-es.vtt" default={locale === 'es'}/>
              <track kind="subtitles" srcLang="en" label="English" src="/media/m95/senda-m95-reel-blacksky-en.vtt" default={locale === 'en'}/>
              <track kind="subtitles" srcLang="nl" label="Nederlands" src="/media/m95/senda-m95-reel-blacksky-nl.vtt" default={locale === 'nl'}/>
            </video>
            <p>{c.reel1Desc}</p>
          </article>
          <article className="sh-reel-card">
            <h4>{c.reel3T}</h4>
            <video
              controls
              preload="metadata"
              playsInline
              poster="/media/m95/senda-m95-reel-math-poster.jpg"
              aria-label={c.reel3T}
            >
              <source src={`/media/m95/senda-m95-reel-math-${locale === 'es' ? 'es' : 'en'}.mp4`} type="video/mp4"/>
              <track kind="subtitles" srcLang="es" label="Español" src="/media/m95/senda-m95-reel-math-es.vtt" default={locale === 'es'}/>
              <track kind="subtitles" srcLang="en" label="English" src="/media/m95/senda-m95-reel-math-en.vtt" default={locale === 'en'}/>
              <track kind="subtitles" srcLang="nl" label="Nederlands" src="/media/m95/senda-m95-reel-math-nl.vtt" default={locale === 'nl'}/>
            </video>
            <p>{c.reel3Desc}</p>
          </article>
        </div>
      </div>

      <div className="sh-film" id="final">
        <h2>{c.finalT}</h2>
        <video id="senda-final-video" controls preload="metadata" playsInline poster="/media/senda-pelicula-final-poster.jpg" aria-label={c.finalT}>
          <source src="/media/senda-pelicula-final-es.mp4" type="video/mp4"/>
          <track kind="subtitles" srcLang="es" label="Español" src="/media/senda-pelicula-final-es.vtt" default={locale === 'es'}/>
          <track kind="chapters" srcLang="es" label="Capítulos" src="/media/senda-pelicula-final-capitulos.vtt"/>
        </video>
        <p className="sh-note">{c.finalNote}</p>
      </div>

      <div className="sh-film" id="promo">
        <h2>{c.promoT}</h2>
        <video
          id="senda-m96-promo-video"
          controls
          preload="metadata"
          playsInline
          poster="/media/m96/senda-m96-promo-poster.jpg"
          aria-label={c.promoT}
        >
          <source src={`/media/m96/senda-m96-promo-${locale === 'es' ? 'es' : 'en'}.mp4`} type="video/mp4"/>
          {locale === 'es' ? (
            <track kind="subtitles" srcLang="es" label="Español" src="/media/m96/senda-m96-promo-es-voz-es.vtt" default/>
          ) : (
            <>
              <track kind="subtitles" srcLang="es" label="Español" src="/media/m96/senda-m96-promo-es.vtt"/>
              <track kind="subtitles" srcLang="en" label="English" src="/media/m96/senda-m96-promo-en.vtt" default={locale === 'en'}/>
              <track kind="subtitles" srcLang="nl" label="Nederlands" src="/media/m96/senda-m96-promo-nl.vtt" default={locale === 'nl'}/>
            </>
          )}
        </video>
        <p className="sh-note">{c.promoNote}</p>
        <p className="sh-note">
          <a href="/media/m96/senda-m96-promo-es.mp4">{c.promoAltEs}</a> · <a href="/media/m96/senda-m96-promo-en.mp4">{c.promoAltEn}</a>
        </p>
      </div>

      <div className="sh-film" id="film">
        <h2>{c.filmT}</h2>
        <video
          id="senda-m95-film-video"
          controls
          preload="metadata"
          playsInline
          poster="/media/m95/senda-m95-film-poster.jpg"
          aria-label="SENDA: when the network falls. English narration with Spanish, English and Dutch subtitles."
        >
          <source src="/media/m95/senda-m95-film-en.mp4" type="video/mp4"/>
          <track kind="subtitles" srcLang="es" label="Español" src="/media/m95/senda-m95-film-es.vtt" default={locale === 'es'}/>
          <track kind="subtitles" srcLang="en" label="English" src="/media/m95/senda-m95-film-en.vtt" default={locale === 'en'}/>
          <track kind="subtitles" srcLang="nl" label="Nederlands" src="/media/m95/senda-m95-film-nl.vtt" default={locale === 'nl'}/>
        </video>
        <p className="sh-note">English narration · Subtítulos: Español · English · Nederlands</p>
        <p className="sh-note">{c.filmNote}</p>
        <details className="sh-alt">
          <summary>{c.filmAlt}</summary>
          <p className="sh-note">
            <a href="/media/m95/senda-m95-90s-en.mp4">90 s (MP4)</a> ·{' '}
            <a href="/media/m95/senda-m95-60s-en.mp4">60 s (MP4)</a> ·{' '}
            <a href="/media/m95/senda-m95-30s-en.mp4">30 s (MP4)</a> ·{' '}
            <a href="/media/m95/senda-m95-vertical-45s-en.mp4">9:16 Vertical 45 s (MP4)</a> ·{' '}
            <a href="/media/senda-film-es.mp4">Archivo v5 ES (MP4)</a>
          </p>
        </details>
      </div>

      <div className="sh-film" id="ruta">
        <h2>{c.rutaT}</h2>
        <video
          id="senda-m95-ruta-video"
          controls
          preload="metadata"
          playsInline
          poster="/media/m95/senda-m95-ruta-poster.jpg"
          aria-label="SENDA protective route on the road. English narration with Spanish, English and Dutch subtitles."
        >
          <source src="/media/m95/senda-m95-ruta-en.mp4" type="video/mp4"/>
          <track kind="subtitles" srcLang="es" label="Español" src="/media/m95/senda-m95-ruta-es.vtt" default={locale === 'es'}/>
          <track kind="subtitles" srcLang="en" label="English" src="/media/m95/senda-m95-ruta-en.vtt" default={locale === 'en'}/>
          <track kind="subtitles" srcLang="nl" label="Nederlands" src="/media/m95/senda-m95-ruta-nl.vtt" default={locale === 'nl'}/>
        </video>
        <p className="sh-note">English narration · Subtítulos: Español · English · Nederlands</p>
        <p className="sh-note">{c.rutaNote}</p>
        <details className="sh-alt" lang={c.rutaAltLang}>
          <summary>{c.rutaAlt}</summary>
          <p className="sh-note">
            <a href="/media/m95/senda-m95-sim-braking-en.mp4">Sim 1: Braking</a> ·{' '}
            <a href="/media/m95/senda-m95-sim-sos-en.mp4">Sim 2: SOS DTN</a> ·{' '}
            <a href="/media/m95/senda-m95-sim-wrongway-en.mp4">Sim 3: Wrong-way</a> ·{' '}
            <a href="/media/m95/senda-m95-sim-queue-en.mp4">Sim 4: Queue LWR</a> ·{' '}
            <a href="/media/m95/senda-m95-sim-visibility-en.mp4">Sim 5: Visibility</a> ·{' '}
            <a href="/media/m95/senda-m95-sim-proof-en.mp4">Sim 6: PCI Proof</a> ·{' '}
            <a href="/media/senda-ruta-es.mp4">Archivo v5 ES (MP4)</a>
          </p>
        </details>
      </div>

      <div className="sh-ojo" id="ojo">
        <h2 className="sh-h2">{c.ojoT}</h2>
        <p className="sh-lead">{c.ojoLead}</p>
        <div className="sh-ojo-pts">{c.ojoPts.map(([t, d]) => <div key={t}><b>{t}</b><p>{d}</p></div>)}</div>
        <iframe src={`/senda/ojo?embed=1${locale === 'es' ? '' : '&lang=en'}`} title={c.ojoT} loading="lazy"/>
        <p className="sh-note"><a href={`/senda/ojo${locale === 'es' ? '' : '?lang=en'}`}>{c.ojoOpen} →</a></p>
      </div>

      <h2 className="sh-h2">{c.gapT}</h2>
      <div className="sh-gap">{c.gap.map(([v, t, u]) => <a key={v} className="sh-fact" href={u} rel="noopener" target="_blank"><b>{v}</b><span>{t}</span></a>)}</div>

      <h2 className="sh-h2">{c.featT}</h2>
      <div className="sh-cards">{c.feats.map(([, t, d, h], n) => <a key={t} className="hub-card hub-card--big" href={h} {...(h.startsWith('http') ? { target: '_blank', rel: 'noopener' } : {})}><span className="hub-img"><img src={`/media/feat/${FEAT_IMG[n]}.jpg`} alt="" loading="lazy" width={640} height={400}/></span><span className="hub-tag">{(CAT_L[locale] ?? CAT_L.es)[FEAT_CAT[n]]}</span><strong>{t}</strong><span className="hub-d">{d}</span></a>)}</div>

      <h2 className="sh-h2">{c.whoT}</h2>
      <div className="sh-who">{c.who.map(([t, d]) => <div key={t} className="sh-w"><b>{t}</b><p>{d}</p></div>)}</div>

      <h2 className="sh-h2">{c.vT}</h2>
      <div className="sh-proof">
        <div><b>{p.core ?? '–'}/{p.core ?? '–'}</b><span>{c.vCore}</span></div>
        <div><b>{p.e2e ?? '–'}/{p.e2e ?? '–'}</b><span>{c.vE2e}</span></div>
        <div><b>{p.relay ?? '–'}/{p.relay ?? '–'}</b><span>{c.vRelay}</span></div>
      </div>
      <p className="sh-note">{c.next} <a href="https://github.com/abrahamhl/civic-relay/blob/master/docs/research/PROCUREMENT_GAP_2026.md">{c.research}</a>{p.sha ? <> · commit <code>{p.sha}</code></> : null}</p>
    </section>
  );
}
