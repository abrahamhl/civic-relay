package eu.senda.field;

import java.net.URI;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;

/**
 * Servicios de Internet que la app web puede usar DENTRO de la app (versión play, con permiso INTERNET):
 * mapa, rutas, búsqueda y ortofotos oficiales. Todo lo demás sigue bloqueado (404).
 * En la versión base no hay permiso INTERNET: estas peticiones fallan solas y se usa el radar sin red.
 * Java puro: se prueba en la JVM (NetAllowTest).
 */
public final class NetAllow {
    private static final List<String> HOSTS = Arrays.asList(
        "tiles.openfreemap.org",          // mapa (OpenFreeMap, sin clave)
        "router.project-osrm.org",        // rutas en coche (OSRM de FOSSGIS, pruebas)
        "routing.openstreetmap.de",       // rutas a pie y en bici (FOSSGIS)
        "nominatim.openstreetmap.org",    // búsqueda (≤ 1 petición/s)
        "service.pdok.nl",                // ortofoto oficial de Países Bajos (PDOK, CC BY 4.0)
        "tms-pnoa-ma.idee.es",            // ortofoto oficial de España (PNOA, IGN, CC BY 4.0)
        "gibs.earthdata.nasa.gov",        // NASA GIBS: satélite del día, térmico, nubes, luces (sin restricciones)
        "tile.opentopomap.org",           // mapa topográfico (CC BY-SA)
        "etraffic.dgt.es",                // imágenes de las cámaras públicas de la DGT (solo lectura de JPG)
        "informo.madrid.es",              // imágenes de las cámaras de tráfico del Ayuntamiento de Madrid (datos abiertos)
        "api.tomtom.com",                 // TomTom Traffic Incident Details v5 (clave del propio usuario)
        "data.traffic.hereapi.com",       // HERE Traffic API v7 /incidents (clave del propio usuario)
        "overpass-api.de"                 // contornos de edificios de OpenStreetMap (ODbL) para el gemelo y el escáner 3D
    );
    /** Waze for Cities: solo el feed del Partner Hub (www.waze.com, rutas del feed de socios), no la web de Waze. */
    private static final String WAZE_HOST = "www.waze.com";
    /** Hosts compartidos: solo una ruta concreta (el relieve de AWS, no cualquier contenedor de S3). */
    private static final String S3_HOST = "s3.amazonaws.com", S3_PATH = "/elevation-tiles-prod/terrarium/";
    /**
     * API del relé SENDA (packages/senda-relay/server.mjs): solo estas rutas exactas, en cualquier host HTTPS
     * que el usuario u organismo configure. El contenido va cifrado extremo a extremo (el relé es ciego), y así
     * el MVP puede usar el relé elegido (Nostr público, VPS propio u organismo) sin recompilar el APK.
     * Los WebSocket Nostr (wss://…) no pasan por shouldInterceptRequest y solo dependen del permiso INTERNET.
     */
    private static final List<String> RELAY_PATHS = Arrays.asList("/sync", "/health", "/events", "/nostr-sync");
    private NetAllow() {}

    public static boolean allowed(String url) {
        if (url == null) return false;
        try {
            URI x = new URI(url.trim());
            if (!"https".equals(x.getScheme()) || x.getHost() == null || x.getUserInfo() != null) return false;
            if (x.getPort() != -1 && x.getPort() != 443) return false;
            String h = x.getHost().toLowerCase(Locale.ROOT);
            if (h.equals(WAZE_HOST)) {
                String p = x.getRawPath();
                if (p == null) return false;
                String low = p.toLowerCase(Locale.ROOT);
                if (low.contains("..") || low.contains("%2e") || low.contains("%2f") || low.contains("%5c") || low.contains("\\")) return false;
                return low.startsWith("/row-partnerhub-api/") || low.startsWith("/partnerhub-api/") || low.startsWith("/rtserver/web/th");
            }
            if (h.equals(S3_HOST)) {
                String p = x.getRawPath();
                if (p == null || !p.startsWith(S3_PATH)) return false;
                String low = p.toLowerCase(Locale.ROOT);
                return !low.contains("..") && !low.contains("%2e") && !low.contains("%2f") && !low.contains("%5c") && !low.contains("\\");
            }
            if (HOSTS.contains(h)) return true;
            String rp = x.getRawPath();
            return rp != null && x.getRawQuery() == null && x.getRawFragment() == null && RELAY_PATHS.contains(rp);
        } catch (java.net.URISyntaxException e) { return false; }
    }
}
