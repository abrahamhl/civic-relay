// @ts-check
/**
 * Guía contextual, perfiles de entrada y arquitectura en 4 pilares de la app SENDA.
 * Fuente única para ordenar la interfaz (divulgación progresiva) sin ocultar límites ni inventar datos.
 * Cero dependencias externas: ejecutable en Node, navegador y WebView offline.
 */
import { MODULES, RANK } from './app-catalog.mjs';

/** @typedef {'REAL' | 'CALCULO' | 'SIMULACION'} BasisKind */
/** @typedef {'comunicar' | 'moverse' | 'entorno' | 'mando'} PillarId */
/** @typedef {'core' | 'lab' | 'ops' | 'doc'} TierKind */

/**
 * 4 pilares en lenguaje cotidiano para ordenar toda la plataforma.
 * @type {readonly { id: PillarId, title: string, lead: string, color: string }[]}
 */
export const PILLARS = Object.freeze([
  {
    id: 'comunicar',
    title: 'Comunicar sin red',
    lead: 'Mensajes cifrados, SOS en 1 toque, llamadas locales y envío por Bluetooth, sonido o archivo.',
    color: '#ff5b6e',
  },
  {
    id: 'moverse',
    title: 'Carretera y ruta segura',
    lead: 'Copiloto físico en tiempo real, mapa sin cobertura, cámara asistida y rutas evitando agua o cortes.',
    color: '#0a84ff',
  },
  {
    id: 'entorno',
    title: 'Alertar y ver el entorno',
    lead: 'Avisos ciudadanos firmados en 10 segundos, cámaras públicas oficiales y radar de personas.',
    color: '#fbbf24',
  },
  {
    id: 'mando',
    title: 'Coordinar, simular y ciencia',
    lead: 'Sala de decisión 112, gemelos 4D sobre desastres reales, física abierta y verificación automática.',
    color: '#34d399',
  },
]);

/**
 * 4 perfiles de entrada para adaptar lenguaje, primeros pasos y módulos sugeridos.
 * No sustituye los roles criptográficos (app-roles.mjs): ordena la portada para quien entra.
 */
export const PROFILES = Object.freeze([
  {
    id: 'ciudadano',
    label: 'Ciudadano y familia',
    tagline: 'Lo esencial si falla la cobertura o hay una emergencia cerca',
    explain: 'Empieza por lo práctico: avisar a los tuyos en un toque, enviar mensajes cifrados sin Internet, reportar un peligro con privacidad y buscar una ruta segura.',
    primary: { label: 'Abrir comunicación sin red', href: '/senda', hint: 'Crea tu clave privada en el teléfono y prueba el modo fácil de 3 botones.' },
    pages: ['index', 'mensaje', 'reportar', 'ruta', 'llamada', 'triaje'],
  },
  {
    id: 'carretera',
    label: 'En carretera',
    tagline: 'Asistencia física en ruta, cámara con IA y avisos de tráfico reales',
    explain: 'Pensado para el coche, bici o peatón: calcula agarre y frenada sin red, proyecta incidencias oficiales sobre el mapa o la cámara y registra la caja negra.',
    primary: { label: 'Abrir Copiloto 5D', href: '/senda/copiloto', hint: 'Prueba los escenarios físicos y los avisos en 1 toque en menos de 30 segundos.' },
    pages: ['copiloto', 'conducir', 'alrededor', 'ruta', 'carretera', 'camaras'],
  },
  {
    id: 'mando',
    label: 'Emergencias / 112',
    tagline: 'Sala de decisión, priorización de avisos y evaluación N0–N5',
    explain: 'Ordena el caos en una emergencia: agrupa reportes firmados, distingue rumor de dato oficial, muestra zonas aisladas reales y exige firma humana para alertar.',
    primary: { label: 'Abrir Sala de decisión', href: '/senda/sala', hint: 'Recorre los 5 pasos de decisión sobre los datos reales de la DANA de Valencia.' },
    pages: ['sala', 'comite', 'centro', 'radar', 'edificios', 'aislamiento'],
  },
  {
    id: 'ciencia',
    label: 'Ciencia e ingeniería',
    tagline: 'Código abierto, modelos 4D con datos reales y pruebas verificables',
    explain: 'Explora la física y la criptografía ejecutándose en vivo en tu navegador: satélites TLE reales, propagación RF, gemelos 4D y el registro de pruebas automáticas.',
    primary: { label: 'Entender SENDA en 6 escenas', href: '/senda/explica', hint: 'Cada gráfica y cada sonido salen directamente del núcleo de cálculo.' },
    pages: ['explica', 'demo', 'incendio4d', 'dana4d', 'tren4d', 'estado'],
  },
]);

/**
 * Recorridos guiados paso a paso ("Empieza por aquí").
 */
export const JOURNEYS = Object.freeze([
  {
    id: 'emergencia-60s',
    profile: 'ciudadano',
    duration: '2 min',
    title: 'Comunicación y auxilio sin cobertura',
    goal: 'Comprueba cómo cifrar un aviso, enviarlo sin Internet y reportar un peligro sin exponer datos personales.',
    steps: [
      { page: 'index', title: 'SOS y mensajes de mano en mano', detail: 'Crea tu identidad local y prueba el modo fácil de 3 botones.' },
      { page: 'mensaje', title: 'Mensaje corto cifrado (≤ 160 car.)', detail: 'Empareja dos contactos y cifra un mensaje listo para SMS, sonido o satélite.' },
      { page: 'reportar', title: 'Aviso ciudadano con difuminado local', detail: 'Prepara un reporte firmado Ed25519 borrando EXIF y caras en el dispositivo.' },
      { page: 'ruta', title: 'Camino evitando agua y peligros', detail: 'Traza una ruta segura y evita zonas inundadas observadas.' },
    ],
  },
  {
    id: 'conduccion-inteligente',
    profile: 'carretera',
    duration: '3 min',
    title: 'Conducción asistida y radar de entorno',
    goal: 'Descubre qué calcula SENDA en tiempo real para prevenir colisiones y compartir avisos sin red.',
    steps: [
      { page: 'copiloto', title: 'Física de agarre, frenada y aquaplaning', detail: 'Cambia entre lluvia, niebla o paso inundado y observa el límite seguro.' },
      { page: 'conducir', title: 'Mapa de ruta, carriles y herramientas', detail: 'Explora radar de señales, caja negra y avisos de corredor DGT/NDW.' },
      { page: 'alrededor', title: 'Cámara aumentada del entorno', detail: 'Visualiza incidencias oficiales y radares cercanos según GPS y brújula.' },
    ],
  },
  {
    id: 'coordinacion-datos',
    profile: 'mando',
    duration: '4 min',
    title: 'Del dato real a una alerta firmada por personas',
    goal: 'Observa cómo se fusionan satélite, tráfico y avisos ciudadanos manteniendo el control humano.',
    steps: [
      { page: 'sala', title: 'Sala de decisión · DANA real', detail: 'Cambia de lente operativa y completa el flujo hasta el borrador CAP 1.2.' },
      { page: 'comite', title: 'Comité N0–N5', detail: 'Verifica reportes ciudadanos hasta la puerta humana de alerta N5.' },
      { page: 'centro', title: 'Centro de coordinación', detail: 'Importa avisos firmados, descarta falsos y prioriza personas atrapadas.' },
      { page: 'aislamiento', title: 'Zonas incomunicadas', detail: 'Calcula qué calles perdieron acceso a hospitales y servicios.' },
    ],
  },
  {
    id: 'ciencia-viva',
    profile: 'ciencia',
    duration: '5 min',
    title: 'Cómo funciona por dentro (código vivo)',
    goal: 'Recorre la historia técnica, los gemelos 4D y las pruebas verificadas por máquina.',
    steps: [
      { page: 'explica', title: 'SENDA explicado en capítulos', detail: 'Módem acústico, satélites TLE reales y transmisión multifragmento.' },
      { page: 'viaje', title: 'De Arnhem a San Martín sin red', detail: 'Sigue un paquete cifrado por todas las capas hasta el destinatario.' },
      { page: 'incendio4d', title: 'Incendio 4D · datos reales', detail: 'Relieve Copernicus, Sentinel-2 y evolución atmosférica en 3D.' },
      { page: 'estado', title: 'Verificación automática', detail: 'Consulta las pruebas ejecutadas y los límites todavía por validar en campo.' },
    ],
  },
]);

/** @type {Record<BasisKind, { label: string, tone: string, note: string }>} */
export const BASIS_META = Object.freeze({
  REAL: { label: 'Código y datos reales en local', tone: 'mint', note: 'Ejecuta lógica criptográfica o datos oficiales verificados en este dispositivo.' },
  CALCULO: { label: 'Cálculo físico en vivo', tone: 'sky', note: 'Calculado en tiempo real por el núcleo sobre parámetros declarados o del mapa.' },
  SIMULACION: { label: 'Simulación / escenario de prueba', tone: 'sun', note: 'Escenario demostrativo declarado; no representa una red física validada ni conecta con el 112.' },
});

/**
 * Helper compacto para construir fichas de guía.
 * @param {PillarId} pillar
 * @param {TierKind} tier
 * @param {BasisKind} basis
 * @param {string} plainTitle
 * @param {string} summary
 * @param {readonly [string, string, string]} steps
 * @param {string} limit
 * @param {string} next
 */
const g = (pillar, tier, basis, plainTitle, summary, steps, limit, next) =>
  Object.freeze({ pillar, tier, basis, plainTitle, summary, steps, limit, next });

/**
 * Ficha explicativa y paso a paso para cada pantalla pública e interna de SENDA.
 * @type {Readonly<Record<string, ReturnType<typeof g>>>}
 */
export const GUIDES = Object.freeze({
  app: g('comunicar', 'core', 'REAL', 'Portal principal de SENDA',
    'Centro de entrada ordenado por perfil: elige si vienes como ciudadano, conductor, emergencias o perfil técnico y sigue una ruta guiada.',
    ['Elige arriba tu perfil para filtrar lo más útil para ti.', 'Abre un recorrido guiado de 2–5 minutos si es tu primera visita.', 'Usa Módulos para buscar cualquier herramienta o abrir Ajustes si tienes credencial.'],
    'Los candados de acceso ordenan la interfaz por rol y no sustituyen el cifrado.', 'index'),

  index: g('comunicar', 'core', 'REAL', 'SENDA Campo · Mensajes y SOS sin red',
    'Aplicación principal para crear tu identidad cifrada local, pulsar «Estoy bien / Necesito ayuda» en un toque y mover mensajes sin cobertura. «🔐 cifrado»: solo lo abre tu contacto. «🔒 reforzado»: además, aunque un día te roben el móvil, los mensajes de días anteriores que guardaron otros teléfonos ya no se pueden abrir (se activa solo tras el primer intercambio).',
    ['Crea tu identidad local con tu nombre (la clave privada nunca sale de aquí).', 'Añade un contacto en «Contactos» y pulsa «Verificar»: comparad en persona o por llamada el número de 60 cifras; si coincide, nadie se ha puesto en medio.', 'En «Transferir», elige enviar por Bluetooth, sonido, paquete .senda, SMS o red SENDA.'],
    'El envío entre países sin Internet necesita un enlace real (relé, satélite o pasarela); la app no sustituye al 112.', 'mensaje'),

  mensaje: g('comunicar', 'core', 'REAL', 'Mensaje corto cifrado (≤ 160 caracteres)',
    'Empareja dos teléfonos con código de seguridad y transforma mensajes en líneas cortas cifradas que viajan por SMS, sonido, LoRa o papel.',
    ['Pulsa «Copiar mi código» y emparéjate (puedes abrir dos pestañas para probarlo).', 'Escribe un mensaje corto y pulsa «Cifrar y preparar».', 'Copia o emite por sonido la línea y ábrela en el otro lado verificando firma y rechazo de repetidos.'],
    'Criptografía real en tu navegador; para larga distancia sin Internet hace falta un portador físico como satélite o SMS.', 'reportar'),

  llamada: g('comunicar', 'core', 'REAL', 'Llamada de voz sin Internet',
    'Establece voz y chat cifrados entre móviles cercanos arrancando la conexión por sonido (80–110 bytes) sin servidor central.',
    ['Genera la oferta de llamada en un dispositivo.', 'Transfiere la oferta compacta por sonido o texto al segundo dispositivo.', 'Acepta la respuesta para abrir el canal de voz local WebRTC.'],
    'Requiere enlace directo o cadena de voz entre dispositivos cercanos; el paso acústico depende del micrófono y ruido ambiental.', 'avisos'),

  avisos: g('entorno', 'core', 'REAL', 'Avisos de peligro y nivel de río',
    'Permite reportar peligros con posición y firma Ed25519 en 160 caracteres, además de medir la subida de un río con dos marcas en una foto.',
    ['Elige el tipo de peligro y activa tu posición (o carga un ejemplo simulado).', 'Opcional: carga una foto en «Medir el nivel del agua» y toca marca alta, baja y agua.', 'Genera el reporte firmado e impórtalo en el bloque inferior para ver cómo se agrupan duplicados.'],
    'Nunca emite alertas públicas oficiales; los pesos de corroboración son hipótesis calibrables en campo.', 'centro'),

  reportar: g('entorno', 'core', 'REAL', 'Reportar peligro en 10 segundos',
    'Envía un aviso ciudadano con privacidad por diseño: elimina metadatos EXIF y permite difuminar caras o matrículas localmente antes de compartir.',
    ['Selecciona qué peligro estás viendo y si necesitas llamar al 112.', 'Adjunta una foto y pasa el dedo para tapar caras o matrículas en tu propio móvil.', 'Firma el paquete en local o compártelo por código corto si no tienes red.'],
    'Sin conexión y sin relé cercano, el aviso queda guardado en tu cola local hasta encontrar salida.', 'ruta'),

  triaje: g('comunicar', 'core', 'CALCULO', 'Guía de primeros auxilios (START)',
    'Asistente paso a paso para priorizar heridos según el protocolo START mientras llega ayuda y resumir el parte en un mensaje corto.',
    ['Responde en pantalla a las preguntas básicas de respiración, pulso y consciencia.', 'Consulta qué maniobra segura aplicar mientras esperas asistencia.', 'Copia el resumen compacto listo para enviar por SMS o radio.'],
    'Guía informativa de apoyo; ante riesgo vital inmediato llama siempre al 112.', 'monte'),

  monte: g('comunicar', 'core', 'CALCULO', 'Orientación perdido en el monte',
    'Estima tu posición sin cobertura usando rumbos visuales a referencias (aerogeneradores o antenas), cuenta pasos y prepara un SOS compacto.',
    ['Marca referencias visibles y apunta su dirección aproximada.', 'Introduce pasos o desplazamiento estimado para acotar tu área.', 'Prepara el texto de emergencia compacto con coordenadas.'],
    'La precisión depende del error de tu brújula y estimación visual.', 'copiloto'),

  conducir: g('moverse', 'core', 'CALCULO', 'SENDA Drive · Mapa, cámara y radar',
    'Navegación de conducción con avisos de corredor DGT/NDW, radares oficiales, cámara asistida con IA, dashcam, caja negra y radar de señales.',
    ['Busca un destino o mueve el mapa y activa las capas en el botón lateral.', 'Abre «Herramientas» para probar Cámara con IA, Caja negra o Radar de señales.', 'Usa el botón naranja «+» para reportar un peligro en la vía o simular la alarma de choque.'],
    'Las distancias de cámara y el detector de choque usan valores de referencia sin calibración de tu coche concreto.', 'alrededor'),

  escaner: g('moverse', 'core', 'CALCULO', 'Escáner 3D · radio a través de la cámara',
    'Sitúa en 3D los routers Wi-Fi y aparatos Bluetooth a tu alrededor midiendo desde varios sitios (intensidad, y tiempo de vuelo Wi-Fi RTT cuando el router lo admite), con las paredes del edificio y una ficha por aparato.',
    ['Calibra tu paso y el campo de visión de la cámara en «Calibración».', 'Camina despacio 3–4 m en forma de L y usa «Medir aquí» en cada parada.', 'Toca un aparato para ver tipo, distancia medida, método, movimiento y su región de incertidumbre.'],
    'El móvil mide intensidad o tiempo de vuelo, no dirección: con un solo punto de medida no hay posición; la altura no se mide y las paredes interiores no se conocen.', 'edificios'),

  alrededor: g('moverse', 'core', 'REAL', 'Alrededor · Cámara aumentada del entorno',
    'Superpone sobre la cámara del móvil incidencias DGT/NDW, radares, cámaras públicas y avisos SENDA según tu GPS y brújula.',
    ['Pulsa «Abrir la cámara» y concede acceso a cámara y ubicación.', 'Filtra capas arriba (incidencias, radares, cámaras) y cambia el alcance.', 'Toca cualquier marcador o consulta la pestaña «Dispositivos» abajo.'],
    'Los dispositivos Bluetooth/Wi-Fi van en lista sin dirección porque Android no expone su ángulo.', 'copiloto'),

  copiloto: g('moverse', 'core', 'CALCULO', 'Copiloto 5D · Física en directo',
    'Calcula en tu dispositivo reserva de agarre (círculo de Kamm), distancia de parada, límite de aquaplaning y avisos directos a conductores cercanos.',
    ['Cambia entre los escenarios rápidos («Lluvia y curva», «Niebla», «Paso inundado») o usa sensores reales.', 'Observa cómo cambian velocidad máxima segura, frenada total y el horizonte de 600 m.', 'Explora «Entorno» para avisar en 1 toque o «Calibrar» para validar avisos reales.'],
    'Los escenarios rápidos son simulaciones declaradas; el conductor mantiene siempre la responsabilidad del vehículo.', 'conducir'),

  drive: g('moverse', 'core', 'REAL', 'SENDA Drive nativo (Android)',
    'Modo de arranque automático en coche integrado exclusivamente en la aplicación Android.',
    ['Instala el APK desde /senda/descargas en un teléfono Android.', 'Concede el permiso de reconocimiento de actividad física en la app.', 'Conecta por Bluetooth al vehículo o inicia marcha para activar la vigilancia.'],
    'Requiere la app nativa Android; no está disponible dentro de un navegador web estándar.', 'conducir'),

  carretera: g('moverse', 'core', 'SIMULACION', 'Ruta protectora y frenadas en cadena',
    'Demuestra cómo un aviso de frenada brusca o SOS sin red puede propagarse entre vehículos para evitar colisiones secundarias.',
    ['Inicia el escenario de frenada o corte en carretera.', 'Compara la reacción sin aviso frente a la difusión vehículo a vehículo.', 'Consulta las opciones de señalización y entrega por paso de coches.'],
    'Modelo de tráfico en escenario declarado; no existe conexión bidireccional con Waze ni Google Maps.', 'ruta'),

  ruta: g('moverse', 'core', 'REAL', 'Ruta segura (calles OSM y agua observada)',
    'Planifica rutas en coche, bici o a pie evitando zonas inundadas observadas por satélite y avisos ciudadanos, con envío a Maps o Waze.',
    ['Toca el mapa para fijar Origen y Destino (o añade zonas a evitar).', 'Activa o desactiva evitar agua observada (Copernicus EMSR773) y avisos.', 'Compara las rutas alternativas y ábrelas en Google Maps o Waze si necesitas guiado giro a giro.'],
    'Cobertura actual de grafo local centrada en l\'Horta Sud; tiempos de viaje sin datos de tráfico en tiempo real.', 'camaras'),

  sala: g('mando', 'ops', 'REAL', 'Sala de decisión · DANA l\'Horta Sud',
    'Pantalla de operador sobre datos reales de Copernicus EMSR773 y OpenStreetMap: cambia de lente por cuerpo y firma un borrador CAP 1.2.',
    ['Elige arriba a la izquierda la lente de tu cuerpo (Bomberos, 112, Guardia Civil, Sanitarios…).', 'Activa capas en el mapa para ver calles con agua, puentes y servicios esenciales.', 'Recorre los 5 pasos de la derecha hasta generar el borrador CAP marcado como EJERCICIO.'],
    'Ejercicio demostrativo sobre datos históricos reales; no conecta con ninguna sala 112.', 'comite'),

  comite: g('mando', 'ops', 'REAL', 'Comité N0–N5 · Verificación y puerta humana',
    'Evalúa reportes ciudadanos por niveles de confianza (N0 a N5), genera cadenas de auditoría SHA-256 y bloquea cualquier alerta sin firma humana N5.',
    ['Revisa los reportes entrantes en el panel izquierdo y su nivel de corroboración.', 'Pulsa solicitar verificación para evaluar consenso y fuentes externas.', 'Comprueba que la puerta pública N5 permanece bloqueada hasta autorización humana expresa.'],
    'Herramienta de flujo y auditoría local; no tiene autoridad ni conexión con sistemas públicos de alerta.', 'centro'),

  centro: g('mando', 'ops', 'REAL', 'Centro de coordinación integrado',
    'Consola operativa que recibe reportes SND3, valida firmas criptográficas, descarta duplicados o falsificaciones, prioriza atrapados y exporta CAP.',
    ['Pega reportes firmados SND3 (o carga los de ejemplo desde Avisos).', 'Pulsa procesar para verificar firmas, agrupar por ubicación y priorizar.', 'Exporta el parte estructurado CAP 1.2 (marcado como ejercicio restringido).'],
    'Requiere convenio institucional para integrarse en un centro de emergencias real.', 'visor'),

  consola: g('mando', 'ops', 'REAL', 'Consola geoespacial y muro de vídeo',
    'Reúne globo 3D, capas satelitales, incidencias fusionadas y muro de fuentes visuales públicas en una vista de situación.',
    ['Selecciona el modo visual (calor, columnas o globo) y una región.', 'Inspecciona las capas de eventos y fuentes asociadas.', 'Revisa los paneles de detalle para ver procedencia y marcas temporales.'],
    'Combina datos públicos en caché y capas de demostración según disponibilidad de red.', 'ojo'),

  radar: g('entorno', 'ops', 'REAL', 'Radar de avisos globales en vivo',
    'Visualiza en el globo avisos de AEMET/MeteoAlarm, sismos USGS/EMSC, alertas GDACS y eventos NASA para calcular pasarelas cercanas.',
    ['Explora los eventos cargados sobre el mapa o actualiza fuentes si tienes red.', 'Selecciona un evento para inspeccionar radio afectado y fuentes.', 'Revisa cómo SENDA calcula qué nodos vecinos deberían activarse en modo relé.'],
    'En modo offline usa la última instantánea guardada en el dispositivo.', 'atlas'),

  incidente: g('mando', 'ops', 'SIMULACION', 'Panel de coordinación · Accidente ferroviario',
    'Simula la detección de impacto en dos trenes y muestra cómo los reportes cifrados ayudan a distinguir y separar ambos focos.',
    ['Lanza el escenario ferroviario de prueba.', 'Observa cómo se fusionan los reportes de pasajeros y sensores de movimiento.', 'Revisa el parte estructurado y exportación CAP de ejercicio.'],
    'Simulación de incidente basada en modelos cinemáticos y protocolos del repositorio.', 'tren4d'),

  explorador: g('mando', 'lab', 'REAL', 'Explorador 3D del terreno y luz solar',
    'Visualiza cualquier punto sobre relieve real, altura de edificios e iluminación solar astronómica directamente en el navegador.',
    ['Elige una ubicación predefinida o desplázate por el mapa 3D.', 'Ajusta la hora del día para comprobar sombras solares reales.', 'Inspecciona edificios y relieve antes de evaluar cobertura o riesgos.'],
    'Depende del detalle disponible en las teselas de elevación y edificios públicos.', 'incendio4d'),

  camaras: g('entorno', 'ops', 'REAL', 'Cámaras públicas y visibilidad física',
    'Consulta cámaras públicas oficiales (DGT, Madrid, Euskadi, Rijkswaterstaat) con cálculo de niebla/visibilidad sin identificar personas ni matrículas.',
    ['Selecciona una cámara pública del catálogo con licencia verificada.', 'Observa la imagen fechada y la estimación de visibilidad atmosférica.', 'Comprueba su posición respecto a corredores de carretera.'],
    'Solo incluye fuentes abiertas permitidas; nunca realiza reconocimiento facial ni lectura de matrículas.', 'dgt'),

  trafico: g('entorno', 'ops', 'REAL', 'Visión de tráfico sobre vídeo real',
    'Demuestra detección y seguimiento vehicular sobre vídeo de muestra midiendo conteos, distancia y velocidad relativa sin exportar imágenes personales.',
    ['Reproduce la secuencia de vídeo procesada.', 'Observa los contadores por sentido y distancias estimadas.', 'Verifica que solo se producen métricas numéricas agregadas.'],
    'Demostración sobre vídeo de referencia preprocesado.', 'vehiculos'),

  dgt: g('entorno', 'ops', 'REAL', 'Infraestructura vial DGT (DATEX II)',
    'Muestra qué datos abiertos de tráfico, paneles, cámaras y balizas puede ingerir SENDA respetando el estándar europeo DATEX II.',
    ['Explora los distintos tipos de activos viales cargados.', 'Filtra incidencias por tipo o severidad.', 'Comprueba los metadatos de procedencia oficial CC BY.'],
    'Usa instantáneas abiertas o descargas autorizadas; la integración en tiempo real DGT 3.0 requiere convenio.', 'paises'),

  vehiculos: g('moverse', 'ops', 'CALCULO', 'Coches conectados y fusión de posición',
    'Explica cómo combinar sensores del vehículo, vía, referencias y otros coches mejora la localización bajo la Ley de Datos de la UE.',
    ['Activa las fuentes de corrección disponibles en el panel.', 'Observa cómo se estrecha el margen de error estimado de ~10 m a ~1–2 m.', 'Consulta los límites de privacidad por diseño.'],
    'Modelo de fusión demostrativo sobre escenarios declarados.', 'roadsafe'),

  roadsafe: g('moverse', 'ops', 'REAL', 'RoadSafe · Prevención de accidentes secundarios',
    'Análisis sobre 652 224 accidentes reales de 5 países europeos con simuladores de alerta temprana y detención en arcén.',
    ['Explora las estadísticas reales comparadas por ubicación en la vía.', 'Prueba los simuladores de detención en arcén y aviso a vehículos posteriores.', 'Consulta la metodología y límites documentados por país.'],
    'Estadísticas históricas verificadas con SHA-256; simuladores de alerta sin despliegue físico en carretera.', 'conducir'),

  via: g('mando', 'ops', 'SIMULACION', 'Vigilancia ferroviaria',
    'Analiza escalones en circuitos de vía, geometría estimada desde dispositivos embarcados y comportamiento de muros bajo lluvia.',
    ['Selecciona uno de los escenarios de anomalía en vía.', 'Ajusta parámetros de lluvia o velocidad.', 'Comprueba qué umbrales dispararían una inspección preventiva.'],
    'Modelado preventivo de investigación; sin conexión a señalización ferroviaria real.', 'tren4d'),

  atlas: g('entorno', 'ops', 'REAL', 'Atlas histórico y alertas mundiales',
    'Mapa con línea de tiempo sobre incendios GOES reales, alertas mundiales GDACS e incidencias DATEX II de España y Países Bajos.',
    ['Elige el caso (Mundial GDACS, España DGT, Países Bajos NDW o incendio GOES).', 'Dibuja un área circular o mide distancias en el mapa.', 'Mueve la línea de tiempo y exporta el GeoJSON con procedencia en cada punto.'],
    'Las capas offline muestran instantáneas fechadas con SHA-256.', 'ojo'),

  ojo: g('mando', 'lab', 'REAL', 'Ojo de SENDA · Satélites TLE reales',
    'Calcula en el navegador órbitas reales (Iridium, Galileo, QO-100) con TLE de AMSAT y traza elevación y latencia para casos reales.',
    ['Selecciona una constelación y un punto de emergencia en el globo.', 'Observa qué satélite real tiene mayor elevación en este instante.', 'Revisa distancia oblicua, latencia y limitaciones legales de cada red.'],
    'El acceso satelital directo requiere módem o licencia según constelación.', 'red'),

  incendio4d: g('mando', 'lab', 'REAL', 'Incendio 4D · San Martín 2026',
    'Reconstruye el incendio de San Martín de Valdeiglesias en 3D con relieve Copernicus, imágenes Sentinel-2 y evolución de humo.',
    ['Pulsa reproducir o mueve la barra temporal por fechas del incendio.', 'Rota la cámara en 3D y cambia capas de terreno o daño.', 'Compara la evolución observada por satélite con el modelo atmosférico.'],
    'El modelo de propagación sin calibración de combustible en campo se marca como aproximación.', 'dana4d'),

  dana4d: g('mando', 'lab', 'REAL', 'DANA 4D · Valencia 2024',
    'Modelo hidrodinámico 2D sobre relieve real de la DANA de 2024 comparado con la mancha de agua observada por Copernicus EMSR773.',
    ['Avanza la línea temporal para ver la evolución de la lámina de agua.', 'Activa la comparación frente al perímetro real observado por satélite.', 'Revisa los índices CSI y las advertencias sobre celeridad del frente.'],
    'Validación retrospectiva de investigación; tiempos de llegada declarados no fiables como alarma.', 'tren4d'),

  tren4d: g('mando', 'lab', 'REAL', 'Tren 4D · Reconstrucción Adamuz 2026',
    'Cronología segundo a segundo, diagrama espacio-tiempo y física del frenado basada en fuentes públicas contrastadas.',
    ['Recorre la línea temporal de sucesos y compara discrepancias entre fuentes.', 'Inspecciona la distancia de frenado calculada según velocidad declarada.', 'Revisa la simulación etiquetada de cómo habría actuado SENDA.'],
    'Sin masas publicadas no se calcula energía; coordenadas basadas en fuentes abiertas citadas.', 'personas'),

  personas: g('entorno', 'core', 'REAL', 'Radar de personas (mmWave 24 GHz por USB)',
    'Conecta un sensor RD-03D/LD2450 por USB o abre una grabación real para seguir hasta 3 personas mediante filtro de Kalman y calibrar con cinta métrica.',
    ['Abre una grabación de ejemplo si no tienes el sensor conectado por USB.', 'Activa la vista PPI y observa el seguimiento sin intercambio de identidad en cruces.', 'Prueba la herramienta de calibración o la práctica de campo exportable con SHA-256.'],
    'Web Serial requiere Chrome/Edge de escritorio o puente USB-OTG en la app Android; sin hardware conectado usa grabaciones.', 'sentidos'),

  incendio: g('mando', 'lab', 'SIMULACION', 'Incendio forestal · Antes de caer la antena',
    'Cruza el avance de un incendio con la ubicación de antenas móviles para estimar cuándo se perderá la cobertura celular.',
    ['Ajusta viento, pendiente o punto de ignición en el escenario.', 'Observa en qué minuto queda comprometida la cobertura móvil.', 'Identifica qué canales alternativos permanecen disponibles después.'],
    'Escenario modelado; requiere mapas de combustible y validación de campo.', 'fuego'),

  fuego: g('mando', 'lab', 'REAL', 'Seguimiento de incendio (caso M-501)',
    'Combina triangulación de torres/cámaras, perímetros satelitales y motor `fire-nowcast` para estimar llegada a carreteras.',
    ['Explora las capas de torres, cámaras y perímetros del caso.', 'Prueba el módulo nowcast con reportes horarios para estimar cortes de vía.', 'Comprueba cómo el modelo separa observaciones de estimaciones.'],
    'Sin viento medido solo estima zona de cabeza; los umbrales de corte requieren decisión oficial.', 'fuego3d'),

  fuego3d: g('mando', 'lab', 'REAL', 'Incendio 3D con viento y atmósfera',
    'Combina relieve Copernicus, Sentinel-2, modelo meteorológico GFS, columna convectiva de Briggs y pavesas en un visor 3D.',
    ['Cambia entre vista cenital, inclinada u horizontal.', 'Ajusta la capa atmosférica y el instante temporal.', 'Lee los avisos de calibración y límite predictivo del modelo.'],
    'Sin calibración local de combustible el modelo es una guía física experimental, no un pronóstico certificado.', 'referencias'),

  agua: g('mando', 'lab', 'SIMULACION', 'Riadas aguas arriba y maremotos',
    'Demuestra la ventaja temporal de avisar desde estaciones aguas arriba cuando todavía no llueve en la zona afectada.',
    ['Lanza el escenario de crecida aguas arriba o maremoto.', 'Compara la hora de aviso temprano frente al umbral local tardío.', 'Consulta las opciones de evacuación vertical y aviso firmado.'],
    'Simulación didáctica basada en tiempos de propagación hidrológica declarados.', 'agua-nl'),

  'agua-nl': g('mando', 'ops', 'REAL', 'Agua en Países Bajos (Rijkswaterstaat)',
    'Muestra 28 días de medidas y previsión oficial en 25 estaciones reales de Rijkswaterstaat con propagación de onda entre estaciones.',
    ['Elige una estación o tramo fluvial en los Países Bajos.', 'Compara los niveles medidos con la previsión oficial cargada.', 'Consulta las reglas de atención propias de SENDA (distintas a alarmas oficiales).'],
    'Instantánea fechada de estaciones; las reglas de atención de SENDA no sustituyen alertas oficiales.', 'aislamiento'),

  aislamiento: g('mando', 'ops', 'REAL', 'Aislamiento por inundación (DANA)',
    'Calcula qué cruces secos quedan sin ruta hacia hospitales, centros de salud, bomberos o policía cruzando Copernicus EMSR773 y calles OSM.',
    ['Explora las bolsas aisladas calculadas sobre el mapa.', 'Consulta qué servicios esenciales perdieron acceso directo.', 'Revisa los límites de detección satelital dentro de cascos urbanos densos.'],
    'Cálculo exacto sobre la instantánea satelital; en zonas urbanas densas el satélite pudo subestimar lámina de agua.', 'radio'),

  edificios: g('mando', 'lab', 'SIMULACION', 'Gemelo digital 3D de edificios',
    'Visualiza plantas afectadas, daños EMS-98, alertas dirigidas por vivienda y probabilidad calibrada de ocupantes fusionando señales.',
    ['Rota el edificio 3D y selecciona una planta.', 'Envía o simula respuestas de residentes y lecturas de baliza.', 'Comprueba cómo la regla exige dos fuentes independientes antes de marcar alta certeza.'],
    'Escenario de demostración; en emergencia real depende de balizas físicas o respuestas confirmadas.', 'dron'),

  evacuacion: g('mando', 'lab', 'REAL', 'Coches, cámaras y fuego (tráfico LWR)',
    'Cruza conteos reales de cámaras Caltrans/TfL, satélite GOES y un modelo de tráfico por celdas para anticipar atascos durante evacuaciones.',
    ['Selecciona un corredor de referencia.', 'Simula el cierre de un carril o avance del frente.', 'Observa con cuántos minutos de antelación aparece el cuello de botella.'],
    'El modelo LWR utiliza parámetros de flujo declarados.', 'roadsafe'),

  red: g('mando', 'lab', 'CALCULO', 'Red multiportador y previsión de apagón',
    'Simula fragmentación Reed-Solomon k-de-n, fallos correlacionados entre canales y dónde situar pasarelas antes de agotar baterías de antenas.',
    ['Activa o desactiva portadores (móvil, satélite, LoRa, vecinos, sonido).', 'Observa la probabilidad de entrega resultante y su sensibilidad a fallos comunes.', 'Explora el cálculo de colocación de pasarelas durante un apagón por horas.'],
    'Las tasas de éxito base sin ensayo de campo proceden de parámetros declarados.', 'radio'),

  radio: g('mando', 'lab', 'CALCULO', 'Planificador de radio sobre relieve real',
    'Calcula enlaces punto a punto y difracción ITU-R P.526 sobre terreno real (Copernicus DEM GLO-30) en la cuenca del Poyo.',
    ['Coloca o mueve emisor, repetidor y receptor sobre el relieve.', 'Observa el perfil topográfico y la zona de Fresnel despejada o bloqueada.', 'Identifica dónde un repetidor elevado restablece línea de vista.'],
    'Modelo de terreno desnudo (sin vegetación ni edificios); requiere comprobación con medida de campo.', 'mulas'),

  mulas: g('mando', 'lab', 'REAL', 'Autobuses como mulas de datos (EMT València)',
    'Simula el transporte físico de mensajes cifrados aprovechando rutas y horarios reales de autobuses urbanos cuando cae la red móvil.',
    ['Selecciona dos barrios de la ciudad.', 'Ejecuta la simulación sobre la tabla real de conexiones EMT.', 'Comprueba en cuántos minutos salta el mensaje de un autobús a otro.'],
    'Simulación de enrutamiento oportunista usando horarios reales como base.', 'reserva'),

  reserva: g('comunicar', 'core', 'CALCULO', 'Batería de Internet (reserva offline)',
    'Ayuda a conservar hasta ~1 GB de información crítica (mapas, guías, avisos) optimizando valor y frescura para sobrevivir días sin red.',
    ['Revisa los bloques recomendados para tu perfil y capacidad.', 'Observa cómo la optimización prioriza datos útiles dentro del límite de tamaño.', 'Localiza dónde acudir si necesitas un punto cercano con salida a red.'],
    'Las ubicaciones de salida dependen de mapas y directorios previamente descargados.', 'viaje'),

  dron: g('mando', 'lab', 'SIMULACION', 'Censo radio con dron (Open Drone ID)',
    'Modela cómo un dron sobrevolando un edificio estima dispositivos Bluetooth por planta respetando direcciones aleatorias y privacidad.',
    ['Lanza una pasada del dron alrededor de las plantas del edificio.', 'Observa el conteo estimado con su margen de incertidumbre honesto.', 'Verifica que no se almacenan ni identifican identidades personales.'],
    'Simulación sin vuelo real; la atenuación en hormigón varía notablemente en campo.', 'barrido'),

  barrido: g('mando', 'lab', 'CALCULO', 'Dron casa por casa · Ruta optimizada',
    'Calcula recorridos con cambios de batería priorizando viviendas según probabilidad de ocupantes y nivel de daño.',
    ['Ajusta la autonomía de batería del dron y la prioridad de daños.', 'Genera la secuencia óptima de visitas y puntos de recambio.', 'Compara la cobertura lograda frente a un barrido secuencial simple.'],
    'Planificador teórico de rutas sujeto a meteorología y normativa aeronáutica real.', 'sentidos'),

  viaje: g('mando', 'lab', 'CALCULO', 'De Arnhem a San Martín sin datos',
    'Recorre paso a paso el viaje completo de un mensaje cifrado desde un móvil con red hasta un familiar sin cobertura.',
    ['Escribe un mensaje de prueba y cífralo en vivo en el paso 1.', 'Activa o desactiva canales de última milla para ver si llega.', 'Observa cómo el mismo mensaje se transforma en SMS, radio, sonido o luz.'],
    'Ejecuta cifrado y enrutamiento reales en tu navegador sobre un escenario geográfico fijo.', 'ciclo'),

  sentidos: g('mando', 'lab', 'CALCULO', 'Sentidos ampliados (acústica y Wi-Fi)',
    'Visualiza cómo localizar golpes con varios teléfonos, modelar señales de rescate y detectar respiración mediante cambios en señal Wi-Fi.',
    ['Prueba el localizador de golpes o la visualización de señal.', 'Ajusta la separación entre sensores y observa el margen de error.', 'Revisa qué hardware real hace falta para cada técnica.'],
    'Requiere placas dedicadas o múltiples móviles sincronizados; no funciona con Wi-Fi estándar de consumo sin CSI.', 'simulador'),

  simulador: g('mando', 'lab', 'CALCULO', 'Simulador 3D · Fuego, agua y sismo',
    'Entorno 3D interactivo sobre terreno real para probar propagación de fuego, subida de agua o triangulación sísmica.',
    ['Elige entre Fuego, Agua o Sismo en la barra superior.', 'Modifica parámetros físicos e inicia la simulación.', 'Rota la escena y compara la evolución paso a paso.'],
    'Herramienta de exploración física con parámetros declarados.', 'visor'),

  ciclo: g('mando', 'core', 'CALCULO', 'El ciclo completo en 7 verbos',
    'Resume la misión de SENDA en 7 acciones interactivas y muestra la malla de conductores verificadores en carretera.',
    ['Haz clic en cada verbo de la rueda para ver qué hace SENDA y qué módulo lo ejecuta.', 'Desplázate a «La malla de verificadores» y pulsa los pasos del accidente.', 'Comprueba cómo la máquina de estados protege el consentimiento del conductor.'],
    'La simulación de carretera ilustra la lógica real de `drive-autostart.mjs` y `hazard-reports.mjs`.', 'explica'),

  visor: g('mando', 'lab', 'REAL', 'Visor Científico Temporal / 4D',
    'Compara perímetros reales observados (GeoMAC 2018), planificación ARR frente a CGR, cortes SRLG y experimentos de predicción.',
    ['Selecciona un incendio histórico observado (Camp, Carr, Woolsey).', 'Conmuta entre capas de planificación ARR/CGR y vista 2D/3D.', 'Comprueba qué pronósticos experimentales quedan cuarentenados por la puerta de calidad.'],
    'Los pronósticos experimentales que no superan la línea base quedan marcados y nunca emiten alertas.', 'vuelo'),

  vuelo: g('mando', 'lab', 'REAL', 'Sobrevuelo 3D real · Langtang, Nepal',
    'Reconstrucción 3D con relieve DEM y pares Sentinel-2 antes/después del colapso glaciar de Langtang.',
    ['Navega o reproduce la ruta de sobrevuelo 3D.', 'Compara las imágenes satelitales previas y posteriores al evento.', 'Inspecciona los cambios topográficos documentados.'],
    'Visualización histórica sobre datos Sentinel-2 y DEM reales.', 'explica'),

  demo: g('mando', 'core', 'REAL', 'Demo guiada de 3 minutos',
    'Ejecuta en vivo la demostración criptográfica de SENDA (emparejamiento, cifrado en 160 car., rechazo de manipulación y reportes firmados) junto a grabaciones reales.',
    ['Pulsa «Ejecutar la demostración» para correr WebCrypto paso a paso en tu navegador.', 'Mira los tres vídeos cortos reales de Mensaje, Avisos→Centro y Atlas.', 'Revisa la lista honesta de lo que todavía falta validar en campo.'],
    'Demuestra el software real en el navegador; las pruebas de campo físicas siguen pendientes.', 'explica'),

  medir: g('mando', 'core', 'CALCULO', 'Cómo mide SENDA',
    'Explica con piezas vivas cómo SENDA avisa antes (DGT y balizas V16 medidas) y cómo sitúa aparatos por intensidad, tiempo de vuelo y eco acústico, con el mismo código que la app.',
    ['Mira las barras del capítulo 01: avisos del feed real antes y después de la corrección.', 'En 02 toca el plano o pulsa «Recorrido en L» y cambia a tiempo de vuelo para comparar.', 'En 03 mueve la distancia y pulsa «Emitir»; quita el termómetro para ver el intervalo.'],
    'Los capítulos 02 y 03 son simulaciones con el cálculo real; solo el 01 son datos medidos.', 'escaner'),

  inteligencia: g('mando', 'lab', 'CALCULO', 'Inteligencia auditable',
    'Cinco capacidades de investigación con dictamen analítico normalizado (ICD 203, Almirantazgo, cadena SHA-256): los que faltan por captura-recaptura, antenas falsas, IA que cita su fuente, campañas coordinadas y grafo de evidencia.',
    ['En 01 mueve los canales y pulsa Estimar: compara el intervalo con la verdad simulada.', 'En 02 quita y pon la antena clonada; en 03 comprueba la extracción de la IA.', 'En 05 añade la cámara de la DGT y después el tuit contradictorio; mira la cadena de dictámenes.'],
    'Escenarios simulados; los límites de uso los fija un comité certificado. Nada identifica ni rastrea personas.', 'arbol'),

  arbol: g('mando', 'core', 'CALCULO', 'Árbol maestro: 10 correlaciones causales',
    'Conecta las 6 ramas troncales de SENDA en 10 correlaciones matemáticas en vivo (frente→antenas, clon RF→cuarentena, tomografía×agua, censo HLL deconvolucionado, onda LWR×frenada, reloj Marzullo, linaje ATMS, batería×promesas, terreno×lluvia y puerta física C10).',
    ['Alterna entre los 4 escenarios arriba (DANA, Corredor, Auditoría de 10 trampas y Control negativo).', 'Toca cualquier arco C01–C10 en el grafo o en la lista izquierda y mueve sus deslizadores.', 'Pulsa «Inyectar trampa de falso positivo» y activa «Modo Ciencia» para auditar las puertas y ladrillos previos.'],
    'Ejecuta el núcleo real en el navegador sobre escenarios declarados (SIMULACIÓN); C10 mantiene bloqueado el estado operativo hasta validar con ≥ 2 móviles físicos, SHA del APK y ledger PCI anclado.', 'sinred'),

  sinred: g('mando', 'core', 'CALCULO', 'Sin red: el móvil sigue sirviendo',
    'Qué hace un móvil sin Internet, cobertura ni SIM: recibir y comprobar alertas oficiales firmadas (y su retirada), pedir ayuda, hacer de relé y portador, esperar días a la familia con citas secretas y dibujar el mapa del apagón con los acuses.',
    ['En 01 mira qué puede hacer este móvil y qué le falta.', 'En 02 pulsa Emitir, A se cruza con B, Retirarla, Retirada falsa y Pasan 3 h.', 'En 03 sube los puntos de siembra y compara el tiempo con la predicción; en 06 pulsa Comprobar.'],
    'Criptografía real; las redes de móviles, apagones y vías son simulaciones declaradas. Falta medir alcance Bluetooth y sonido y la batería en móviles concretos.', 'mensaje'),

  'primera-vez': g('mando', 'core', 'SIMULACION', 'Primera vez con SENDA',
    'Recorrido de 4 pasos para quien no conoce SENDA: para qué existe, tres cosas que puedes hacer ya y un ejercicio seguro de mensaje sin red.',
    ['Lee el paso 1: el problema que resuelve SENDA cuando falla la red.', 'Haz el ejercicio «avisa a Lucía»: el cifrado y el rechazo de un mensaje alterado son reales.', 'En el último paso crea tu identidad o abre «SENDA explicado».'],
    'El transporte del ejercicio es una simulación declarada: no se envía nada ni se llama a nadie, y no está conectado al 112.', 'explica'),

  explica: g('mando', 'core', 'REAL', 'SENDA explicado en 8 capítulos',
    'Experiencia visual de referencia («El ojo, El camino, El mando, Los sentidos, Drones, Sinestesia, Plataforma, Europa») con conmutador Guía / Ciencia.',
    ['Recorre los capítulos de arriba a abajo pulsando cada pieza interactiva.', 'Usa el botón «Guía / Ciencia» arriba para alternar entre explicación llana y ecuaciones MathML.', 'Prueba el módem por sonido y el paso real de la ISS en el capítulo de Sinestesia.'],
    'Cada cálculo es real en el navegador; los escenarios de emergencia son demostraciones educativas.', 'estado'),

  tejido: g('mando', 'core', 'CALCULO', 'El tejido universal: cómo cruza un mensaje',
    'Explica en lenguaje llano y en modo Ciencia cómo un aviso puede pasar por HTTP, MQTT y LoRa sin que todos los aparatos tengan SENDA. La página ejecuta el planificador real en tu navegador.',
    ['Deja la configuración por defecto y observa la ruta phone → broker → lora → field.', 'Marca «Exigir transformaciones sin pérdida»: la ruta se rechaza porque MQTT → LoRa puede perder detalle.', 'Marca el tramo LoRa como simulado con la puerta de evidencia activa y después desactívala para ver la diferencia entre modelo y conexión.'],
    'El plan es un cálculo sobre capacidades declaradas; no es una medición de radio ni de campo. Las probabilidades son de escenario (SIMULATION).', 'red'),

  arquitectura: g('mando', 'doc', 'REAL', 'Arquitectura del sistema',
    'Mapa técnico completo desde sensores y radios hasta portadores, núcleo en el teléfono, aplicaciones y salidas estándar.',
    ['Recorre los 6 escenarios animados del flujo de datos.', 'Inspecciona qué módulo de `packages/senda/src` implementa cada capa.', 'Comprueba el estado de madurez de cada interfaz.'],
    'Documenta la arquitectura del software; las integraciones externas requieren convenios.', 'estado'),

  paper: g('mando', 'doc', 'REAL', 'Paper V · Incendios y viento 3D',
    'Documento científico interactivo sobre el modelo atmosférico 3D, conservación de masa y validación frente a incendios observados.',
    ['Lee las secciones metodológicas y supuestos físicos.', 'Inspecciona las gráficas y métricas reproducibles.', 'Contrastarlo con las pruebas de validación en `referencias`.'],
    'Informe técnico abierto sin revisión por pares externa todavía.', 'referencias'),

  referencias: g('mando', 'doc', 'REAL', '14 incendios de referencia y 7 GOES',
    'Catálogo verificado de incendios reales utilizados para calibrar velocidades de frente e incertidumbre de aviso fuera de muestra.',
    ['Explora los 14 casos documentados con sus fuentes primarias.', 'Inspecciona los 7 casos reconstruidos con detecciones NOAA GOES.', 'Consulta los márgenes de error medidos fuera de muestra.'],
    'La validación sobre 7 casos GOES no garantiza comportamiento idéntico en todo tipo de vegetación.', 'estado'),

  paises: g('mando', 'doc', 'REAL', 'España y Países Bajos (marco UE)',
    'Compara cómo el mismo núcleo de SENDA se adapta a 112, DGT/AEMET en España y NDW/Rijkswaterstaat en Países Bajos bajo DATEX II y CAP.',
    ['Revisa las fuentes oficiales de cada país y sus licencias.', 'Compara la señalización vial específica (carriles NL, puentes móviles).', 'Comprueba qué integraciones son abiertas frente a las que exigen convenio.'],
    'Las fuentes abiertas funcionan sin convenio; los canales privados institucionales no están conectados.', 'estado'),

  estado: g('mando', 'core', 'REAL', 'Verificación y estado de la versión',
    'Tablero transparente con las pruebas automáticas ejecutadas al compilar esta versión, SHA del commit y todo lo que queda por medir en campo.',
    ['Revisa los contadores exactos de pruebas unitarias, defensa, relé y web.', 'Comprueba qué pruebas de navegador no corren dentro del build de Vercel.', 'Descarga `estado.json` o `release-provenance.json` para auditar el commit exacto.'],
    'Los tests automáticos verdes acreditan el código, nunca sustituyen ensayos físicos ni certificaciones.', 'app'),

  plataforma: g('mando', 'ops', 'REAL', 'Plataforma, canales y API abierta',
    'Resume los puntos de integración para desarrolladores y organismos: capas GeoJSON, OpenAPI local, formatos .senda y relés autoalojables.',
    ['Consulta los endpoints y formatos estándar disponibles.', 'Revisa cómo desplegar un relé soberano ciego al contenido.', 'Explora los esquemas y contratos de evidencia.'],
    'Diseñado para interoperar como capa superior sin alterar sistemas heredados.', 'organismo'),

  organismo: g('mando', 'ops', 'REAL', 'Organismos · Anclas y credenciales',
    'Herramienta de administración para emitir y firmar credenciales institucionales y anclas de confianza sin servidor.',
    ['Importa o inspecciona una solicitud de coordinador.', 'Firma una credencial verificable localmente con la clave del organismo.', 'Entrega la credencial por QR o archivo al terminal autorizado.'],
    'Solo para uso de coordinación autorizado en ejercicios; requiere gestión segura de la clave raíz.', '112'),

  '112': g('mando', 'ops', 'REAL', 'Para el 112 · Capa suplementaria verificable',
    'Muestra qué puede aportar SENDA a un centro de emergencias y qué no: evidencia con SHA-256, borrador CAP 1.2 de ejercicio y estados de entrega sin ticks falsos.',
    ['Lee el aviso superior: SENDA no llama al 112 ni sustituye a ES-Alert.', 'Recorre el caso CAP 1.2 Exercise/Restricted y comprueba la auditoría del paquete.', 'Revisa los estados de entrega (guardado, entregado, recibo verificado) y las cinco limitaciones declaradas.'],
    'Capa de software suplementaria en ejercicio; no hay convenio, certificación ENS ni integración operativa con el 112.', 'europa'),

  europa: g('mando', 'doc', 'REAL', '10 casos para Europa · Brechas y encaje',
    'Portafolio de diez problemas complejos y no resueltos (carretera, protección civil, comunicaciones degradadas) con lo que SENDA sí demuestra y lo que queda por validar.',
    ['Elige un caso y lee el problema, el estado del arte y la brecha declarada.', 'Comprueba qué parte está implementada y probada en el repositorio.', 'Anota los requisitos humanos o institucionales que faltan (piloto, convenio, hardware).'],
    'Documento de investigación y encaje; no acredita contratos, pilotos ni financiación concedida.', 'redundancia'),

  redundancia: g('mando', 'lab', 'SIMULACION', 'Redundancia con plazo (laboratorio)',
    'Calcula cómo repartir fragmentos k-de-n de un mensaje entre satélite, LTE, Bluetooth y sonido para maximizar la probabilidad de reconstruirlo antes de un plazo.',
    ['Ajusta k, el presupuesto de fragmentos y el plazo.', 'Compara el reparto exacto con el voraz y el uniforme.', 'Simula una llegada y comprueba si el mensaje se reconstruye.'],
    'Las probabilidades de cada portador son un escenario declarado, no medidas de una red real.', 'descargas'),

  purple: g('mando', 'core', 'SIMULACION', 'Arena Purple Team · Producto y Propagación',
    'Cinco auditorías matemáticas cerradas Red ↔ Blue sobre enlace inter-época, túneles wormhole, vampiros energéticos Reed-Solomon, eclipse de lápidas y equilibrio Minimax frente a interferencia selectiva.',
    ['Elige uno de los 5 motores PT01–PT05 en la columna izquierda.', 'Compara en vivo el impacto Red frente al escudo matemático Blue.', 'Pulsa «Probar control benigno» para verificar 0 falsas alarmas bajo condiciones normales.'],
    'Gemelo digital determinista en memoria (basis: SIMULATION); cero emisión RF ofensiva y cámara anecoica pendiente.', 'sinred'),

  descargas: g('comunicar', 'core', 'REAL', 'Descargar SENDA Android (APK)',
    'Página oficial para instalar la app Android (versión Base sin permiso de Internet y versión Play con Android Auto) verificando su SHA-256.',
    ['Elige entre APK Base (100 % offline) o Play (con mapas/red).', 'Comprueba la huella SHA-256 publicada junto al archivo.', 'Instala y abre SENDA; las funciones Web y Bluetooth P2P vienen empaquetadas dentro.'],
    'Compilación experimental firmada para pruebas de campo; sin publicación comercial ni homologación.', 'app'),
});

/**
 * Devuelve la ficha de guía de una página (normalizada sin `.html` ni barras).
 * @param {string} page
 */
export function getGuide(page) {
  const clean = String(page || 'app').replace(/^\/+|\/+$/g, '').replace(/^senda\/?/, '').replace(/\.html$/, '') || 'index';
  return GUIDES[clean] || GUIDES.app;
}

/**
 * Filtra módulos del catálogo por pilar y nivel de rol actual.
 * @param {PillarId | 'all'} pillar
 * @param {string} role
 * @param {readonly typeof MODULES[number][]} [mods]
 */
export function modulesByPillar(pillar, role, mods = MODULES) {
  const rank = RANK[role] ?? 0;
  return mods.filter((m) => {
    const info = GUIDES[m.page];
    const okPillar = pillar === 'all' || info?.pillar === pillar;
    const okRole = rank >= RANK[m.minRole];
    return okPillar && okRole;
  });
}

/**
 * Devuelve recomendaciones ordenadas para un perfil de entrada, separando accesibles y restringidas.
 * @param {string} profileId
 * @param {string} role
 */
export function recommendForProfile(profileId, role) {
  const prof = PROFILES.find((p) => p.id === profileId) || PROFILES[0];
  const rank = RANK[role] ?? 0;
  const items = prof.pages
    .map((p) => MODULES.find((m) => m.page === p))
    .filter(Boolean)
    .map((m) => ({
      mod: m,
      guide: GUIDES[m.page],
      unlocked: rank >= RANK[m.minRole],
    }));
  return { profile: prof, items };
}
