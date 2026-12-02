package eu.senda.field;

import android.app.Activity;
import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.ArrayList;
import android.view.WindowInsets;
import android.widget.FrameLayout;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;

/**
 * SENDA como aplicación: la app web completa (la misma que pasa las pruebas del núcleo) va DENTRO del APK
 * y se sirve desde assets/ con un origen HTTPS propio (OfflineAssets). No hace falta navegador, ni
 * conexión en el primer arranque, ni permiso de Internet: la app no puede hablar con ningún servidor.
 *
 * Lo que la web no puede hacer (baliza BLE, escucha de balizas, barrido Wi-Fi) lo hace la pantalla
 * nativa de radios (MainActivity). El puente solo permite ABRIRLA con una acción validada; encender
 * cualquier radio sigue exigiendo el toque del usuario allí.
 */
public final class AppActivity extends Activity {
    private WebView web;
    private static final int REQ_MIC = 41, REQ_GEO = 42, REQ_VOICE = 43, REQ_CAM = 44, REQ_BT = 45, REQ_PICK = 46, REQ_SCREEN = 47;
    private boolean screenHigh;
    private BleMailbox mailbox;
    private FileSaver saver;
    private RadioScan radio;
    private UsbSerialBridge usbBridge;
    private Runnable afterBt;
    private PermissionRequest pendingCam;
    private SpeechRecognizer recognizer;
    private PermissionRequest pendingMic;
    private GeolocationPermissions.Callback pendingGeo;
    private String pendingGeoOrigin;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);          // la app es JavaScript (módulos ES del núcleo)
        s.setDomStorageEnabled(true);          // IndexedDB / localStorage: buzón y reserva offline
        s.setAllowFileAccess(false);           // sin file://
        s.setAllowContentAccess(false);        // sin content://
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setMediaPlaybackRequiresUserGesture(true);
        s.setGeolocationEnabled(true);         // «Usar mi posición» en avisos: solo con permiso del usuario
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new Chrome());
        web.addJavascriptInterface(new Bridge(), "SendaNative");
        // Android 15 dibuja de borde a borde: sin esto la web queda bajo la hora y los botones del sistema.
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(5, 9, 12));
        web.setBackgroundColor(Color.rgb(5, 9, 12));
        root.addView(web);
        if (android.os.Build.VERSION.SDK_INT >= 35) root.setOnApplyWindowInsetsListener((v, insets) -> {
            android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            return WindowInsets.CONSUMED;
        });
        setContentView(root);
        if (b != null) web.restoreState(b); else web.loadUrl(OfflineAssets.START);
    }

    @SuppressWarnings("deprecation")
    @Override protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (req == REQ_SCREEN) { screenGranted(res, data); return; }
        if (req != REQ_PICK) return;
        if (res != RESULT_OK || data == null || data.getData() == null) { contactResult(new JSONObject()); return; }
        String[] cols = { android.provider.ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME, android.provider.ContactsContract.CommonDataKinds.Phone.NUMBER };
        try (android.database.Cursor c = getContentResolver().query(data.getData(), cols, null, null, null)) {
            if (c != null && c.moveToFirst()) contactResult(new JSONObject().put("name", c.getString(0)).put("phone", c.getString(1)));
            else contactResult(err("VACIO"));
        } catch (RuntimeException | org.json.JSONException e) { contactResult(err("LECTURA")); }
    }
    /** Caja negra: el usuario aceptó (o no) el aviso del sistema para grabar la pantalla. */
    private void screenGranted(int res, Intent data) {
        if (res != RESULT_OK || data == null) { screenPost("error", "Grabación de pantalla cancelada"); return; }
        Intent i = new Intent(this, ScreenRecordService.class).setAction(ScreenRecordService.ACTION_START)
                .putExtra(ScreenRecordService.EXTRA_CODE, res).putExtra(ScreenRecordService.EXTRA_DATA, data)
                .putExtra(ScreenRecordService.EXTRA_HIGH, screenHigh);
        try { startForegroundService(i); } catch (RuntimeException e) { screenPost("error", "Android no dejó grabar: " + e.getClass().getSimpleName()); }
    }
    private void screenPost(String event, String detail) {
        JSONObject o = new JSONObject();
        try { o.put("event", event).put("detail", detail); } catch (org.json.JSONException ignored) { }
        web.post(() -> web.evaluateJavascript("window.sendaScreenRec&&window.sendaScreenRec(" + o + ")", null));
    }
    private void contactResult(JSONObject o) { web.post(() -> web.evaluateJavascript("window.sendaContact&&window.sendaContact(" + o + ")", null)); }

    @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }

    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() { if (web.canGoBack()) web.goBack(); else super.onBackPressed(); }

    @Override protected void onDestroy() { setAlarm(false); if (recognizer != null) recognizer.destroy(); if (mailbox != null) mailbox.stop(); if (usbBridge != null) usbBridge.destroy(); web.destroy(); super.onDestroy(); }

    // ── Buzón Bluetooth cercano (móvil a móvil, también en modo avión con el Bluetooth encendido) ──
    private String[] btPerms() {
        if (Build.VERSION.SDK_INT >= 33) // + Wi-Fi cercano: necesario para medir distancia por tiempo de vuelo (Wi-Fi RTT)
            return new String[] { Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT, Manifest.permission.BLUETOOTH_ADVERTISE, Manifest.permission.NEARBY_WIFI_DEVICES };
        return Build.VERSION.SDK_INT >= 31
                ? new String[] { Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT, Manifest.permission.BLUETOOTH_ADVERTISE }
                : new String[] { Manifest.permission.ACCESS_FINE_LOCATION };
    }
    private void withBt(Runnable r) {
        for (String p : btPerms()) if (checkSelfPermission(p) != PackageManager.PERMISSION_GRANTED) { afterBt = r; requestPermissions(btPerms(), REQ_BT); return; }
        r.run();
    }
    private BleMailbox mailbox() {
        if (mailbox == null) mailbox = new BleMailbox(this, new BleMailbox.Listener() {
            @Override public void received(byte[] msg, String from) {
                try { p2pPost(new JSONObject().put("event", "received").put("b64", android.util.Base64.encodeToString(msg, android.util.Base64.URL_SAFE | android.util.Base64.NO_WRAP | android.util.Base64.NO_PADDING))); }
                catch (org.json.JSONException ignored) { }
            }
            @Override public void status(String text) { p2pEvent("status", text); }
            @Override public void sent(int ok, int total) {
                try { p2pPost(new JSONObject().put("event", "sent").put("ok", ok).put("total", total)); }
                catch (org.json.JSONException ignored) { }
            }
            @Override public void peers(java.util.List<BleMailbox.PeerInfo> discovered) {
                try {
                    JSONArray arr = new JSONArray();
                    for (BleMailbox.PeerInfo p : discovered) {
                        JSONObject item = new JSONObject().put("rssi", p.rssi);
                        if (p.beacon != null) {
                            item.put("beacon", android.util.Base64.encodeToString(p.beacon, android.util.Base64.URL_SAFE | android.util.Base64.NO_WRAP | android.util.Base64.NO_PADDING));
                        }
                        arr.put(item);
                    }
                    p2pPost(new JSONObject().put("event", "peers").put("peers", arr));
                } catch (org.json.JSONException ignored) { }
            }
        });
        return mailbox;
    }
    private void p2pEvent(String ev, String text) { try { p2pPost(new JSONObject().put("event", ev).put("text", text)); } catch (org.json.JSONException ignored) { } }
    private void p2pPost(JSONObject o) { web.post(() -> web.evaluateJavascript("window.sendaP2P&&window.sendaP2P(" + o + ")", null)); }

    // ── Aviso por voz: reconocimiento del propio Android, en español y prefiriendo el modo sin red. ──
    // Sin red solo funciona si el móvil tiene descargado el paquete de idioma; si no, el sistema devuelve error.
    private void startVoice() {
        if (!SpeechRecognizer.isRecognitionAvailable(this)) { voiceResult(err("NO_DISPONIBLE")); return; }
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, REQ_VOICE); return;
        }
        if (recognizer == null) {
            recognizer = SpeechRecognizer.createSpeechRecognizer(this);
            recognizer.setRecognitionListener(new RecognitionListener() {
                @Override public void onResults(Bundle r) {
                    ArrayList<String> list = r.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                    try { voiceResult(new JSONObject().put("alternatives", new JSONArray(list == null ? new ArrayList<String>() : list))); }
                    catch (org.json.JSONException e) { voiceResult(err("JSON")); }
                }
                @Override public void onError(int code) { voiceResult(err("ERROR_" + code)); }
                @Override public void onReadyForSpeech(Bundle p) { voiceResult(state("ESCUCHANDO")); }
                @Override public void onBeginningOfSpeech() {}
                @Override public void onRmsChanged(float v) {}
                @Override public void onBufferReceived(byte[] b) {}
                @Override public void onEndOfSpeech() { voiceResult(state("PROCESANDO")); }
                @Override public void onPartialResults(Bundle p) {}
                @Override public void onEvent(int t, Bundle p) {}
            });
        }
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "es-ES");
        i.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true);
        i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 5);
        recognizer.startListening(i);
    }
    private static JSONObject err(String code) { try { return new JSONObject().put("error", code); } catch (org.json.JSONException e) { return new JSONObject(); } }
    private static JSONObject state(String s) { try { return new JSONObject().put("state", s); } catch (org.json.JSONException e) { return new JSONObject(); } }
    private void voiceResult(JSONObject o) { web.post(() -> web.evaluateJavascript("window.sendaVoice&&window.sendaVoice(" + o + ")", null)); }

    private boolean openRadios(String uri) {
        try {
            NativeAction.parse(uri); // misma validación que un enlace senda:// llegado de fuera
        } catch (IllegalArgumentException e) {
            return false;
        }
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(uri), this, MainActivity.class);
        runOnUiThread(() -> startActivity(i));
        return true;
    }

    /**
     * Permisos del visor: solo para páginas de la propia app y solo tras el diálogo de Android.
     * Micrófono: lo usa «Escuchar por sonido» (módem acústico). Cámara: leer el QR de acceso. Ubicación: «Usar mi posición».
     */
    private final class Chrome extends WebChromeClient {
        @Override public void onPermissionRequest(PermissionRequest req) {
            boolean single = req.getResources().length == 1;
            boolean onlyAudio = single && PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(req.getResources()[0]);
            boolean onlyVideo = single && PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(req.getResources()[0]);
            if (!(onlyAudio || onlyVideo) || !OfflineAssets.isInApp(req.getOrigin().toString())) { req.deny(); return; }
            if (onlyVideo) { // cámara: solo para leer el QR de acceso en Ajustes
                if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) { req.grant(req.getResources()); return; }
                pendingCam = req;
                requestPermissions(new String[] { Manifest.permission.CAMERA }, REQ_CAM);
                return;
            }
            if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) { req.grant(req.getResources()); return; }
            pendingMic = req;
            requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, REQ_MIC);
        }

        @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback cb) {
            if (!OfflineAssets.isInApp(origin)) { cb.invoke(origin, false, false); return; }
            if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED) { cb.invoke(origin, true, false); return; }
            pendingGeo = cb; pendingGeoOrigin = origin;
            requestPermissions(new String[] { Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION }, REQ_GEO);
        }
    }

    @Override public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        super.onRequestPermissionsResult(code, perms, results);
        boolean ok = results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED;
        if (code == REQ_VOICE) { if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) startVoice(); else voiceResult(err("PERMISO_DENEGADO")); return; }
        if (code == REQ_BT) {
            boolean all = results.length > 0; for (int r : results) all &= r == PackageManager.PERMISSION_GRANTED;
            if (all && afterBt != null) afterBt.run(); else p2pEvent("status", "Sin permiso de Bluetooth: no se puede usar el buzón cercano");
            afterBt = null; return;
        }
        if (code == REQ_CAM && pendingCam != null) { if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) pendingCam.grant(pendingCam.getResources()); else pendingCam.deny(); pendingCam = null; return; }
        if (code == REQ_MIC && pendingMic != null) { if (ok) pendingMic.grant(pendingMic.getResources()); else pendingMic.deny(); pendingMic = null; }
        if (code == REQ_GEO && pendingGeo != null) { pendingGeo.invoke(pendingGeoOrigin, ok, false); pendingGeo = null; pendingGeoOrigin = null; }
    }

    // Incidencias de la DGT en vivo (DATEX II, CC BY). Solo este host; solo si la versión tiene Internet (play).
    // La base no tiene permiso de Internet: la descarga falla y la web usa la copia guardada.
    static final String LIVE_DGT_PATH = "/senda/live/dgt-incidencias.xml";
    private static final String DGT_URL = "https://nap.dgt.es/datex2/v3/dgt/SituationPublication/datex2_v37.xml";
    private WebResourceResponse liveDgt() {
        try {
            java.net.HttpURLConnection c = (java.net.HttpURLConnection) new java.net.URL(DGT_URL).openConnection();
            c.setConnectTimeout(15_000); c.setReadTimeout(30_000);
            if (c.getResponseCode() != 200) return new WebResourceResponse("text/plain", "utf-8", 502, "Bad Gateway", Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
            return new WebResourceResponse("text/xml", "utf-8", c.getInputStream());
        } catch (IOException | SecurityException e) {
            return new WebResourceResponse("text/plain", "utf-8", 503, "Unavailable", Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
        }
    }

    private final class Client extends WebViewClient {
        @Override public void onPageFinished(WebView view, String url) {
            super.onPageFinished(view, url);
            if ((AppActivity.this.getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
                view.evaluateJavascript("(function(){if(document.getElementById('senda-test-banner'))return;var d=document.createElement('div');d.id='senda-test-banner';d.textContent='COMPILACIÓN DE PRUEBAS · firma de campo no apta para distribución';d.style.cssText='position:fixed;left:0;right:0;bottom:0;z-index:2147483647;background:#ff5b6e;color:#180904;font:600 12px/1.4 system-ui,sans-serif;text-align:center;padding:6px 8px;pointer-events:none';document.body.appendChild(d);})()", null);
            }
        }
        @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
            if ((OfflineAssets.ORIGIN + LIVE_DGT_PATH).equals(req.getUrl().toString())) return liveDgt();
            if (NetAllow.allowed(req.getUrl().toString())) return null; // mapa, rutas, búsqueda, ortofotos: red normal (solo play tiene INTERNET)
            OfflineAssets.Asset a = OfflineAssets.resolve(req.getUrl().toString());
            if (a == null) return notFound();
            try {
                InputStream in = getAssets().open(a.path);
                String enc = a.mime.startsWith("text/") || a.mime.contains("json") || a.mime.contains("javascript") || a.mime.contains("svg") ? "utf-8" : null;
                return new WebResourceResponse(a.mime, enc, in);
            } catch (IOException e) {
                return notFound();
            }
        }

        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
            String url = req.getUrl().toString();
            if (url.startsWith("senda://")) { openRadios(url); return true; }
            if (ExternalLinks.allowed(url)) { // Waze, Google Maps, SMS y llamada: se abren en su propia app
                try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (android.content.ActivityNotFoundException ignored) { }
                return true;
            }
            return !OfflineAssets.isInApp(url); // cualquier otro destino se bloquea: la app no navega fuera
        }

        private WebResourceResponse notFound() {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", Collections.emptyMap(),
                new ByteArrayInputStream("no encontrado".getBytes(StandardCharsets.UTF_8)));
        }
    }

    private UsbSerialBridge usbBridge() {
        if (usbBridge == null) usbBridge = new UsbSerialBridge(this, new UsbSerialBridge.Listener() {
            @Override public void onData(String b64) {
                String quoted = JSONObject.quote(b64);
                web.post(() -> web.evaluateJavascript("window.sendaUsbSerial&&window.sendaUsbSerial(" + quoted + ")", null));
            }
            @Override public void onStatus(String event, String detail) {
                JSONObject o = new JSONObject();
                try { o.put("event", event).put("detail", detail); } catch (org.json.JSONException ignored) {}
                web.post(() -> web.evaluateJavascript("window.sendaUsbStatus&&window.sendaUsbStatus(" + o + ")", null));
            }
        });
        return usbBridge;
    }

    private Ringtone alarmTone; private int alarmPrevVol = -1;
    private void setAlarm(boolean on) {
        AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        if (!on) {
            if (alarmTone != null) { alarmTone.stop(); alarmTone = null; }
            if (am != null && alarmPrevVol >= 0) { try { am.setStreamVolume(AudioManager.STREAM_ALARM, alarmPrevVol, 0); } catch (SecurityException ignored) { } alarmPrevVol = -1; }
            return;
        }
        if (alarmTone != null && alarmTone.isPlaying()) return;
        Uri uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
        if (uri == null) uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
        alarmTone = RingtoneManager.getRingtone(this, uri);
        if (alarmTone == null) return;
        if (am != null) { try { int prev = am.getStreamVolume(AudioManager.STREAM_ALARM); am.setStreamVolume(AudioManager.STREAM_ALARM, am.getStreamMaxVolume(AudioManager.STREAM_ALARM), 0); alarmPrevVol = prev; } catch (SecurityException ignored) { /* modo No molestar: suena al volumen actual */ } }
        alarmTone.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
        if (Build.VERSION.SDK_INT >= 28) alarmTone.setLooping(true);
        alarmTone.play();
    }

    /** Puente mínimo hacia lo nativo. Cada método es un permiso: añadir solo lo imprescindible. */
    private final class Bridge {
        @JavascriptInterface public String info() {
            return "{\"app\":\"SENDA Android\",\"native\":true,\"offlineAssets\":true,\"radios\":[\"BLE_BEACON\",\"LOW_POWER_BEACON\",\"WIFI_SCAN\"],\"drive\":true,\"copilotBridge\":true,\"voice\":true,\"p2p\":\"BLE_GATT\",\"contactPicker\":true,\"fileSave\":true,\"screenRec\":true,\"radioScan\":true,\"usbOtgSerial\":true,\"alarm\":true}";
        }

        /** Lista adaptadores USB-serie conectados por OTG (CH340/CP210x/FTDI/CDC-ACM) sin revelar nº de serie. */
        /** Alarma tras un posible choque: tono de alarma del sistema, en bucle y al volumen máximo, para encontrar el móvil. */
        @JavascriptInterface public boolean alarm(boolean on) { runOnUiThread(() -> setAlarm(on)); return true; }
        @JavascriptInterface public String usbList() { return usbBridge().listDevicesJson(); }

        /** Abre el adaptador USB-OTG a 256000 8N1 y reenvía bytes a window.sendaUsbSerial(b64) → createFrameParser. */
        @JavascriptInterface public boolean usbOpen(int deviceId) { return usbBridge().open(deviceId); }

        /** Envía órdenes (p. ej. modo multiobjetivo RD-03D/LD2450) al radar conectado por USB-OTG. */
        @JavascriptInterface public boolean usbWrite(String b64) { return usbBridge().writeBase64(b64); }

        /** Cierra la conexión USB-OTG y detiene el hilo lector. */
        @JavascriptInterface public void usbClose() { if (usbBridge != null) usbBridge.close(); }

        /** Publica avisos y métricas físicas del Copiloto 5D hacia Android Auto y la notificación de ruta (sin PII). */
        @JavascriptInterface public boolean publishDriveState(String json) {
            return DriveHazards.publishFromBridgeJson(json, System.currentTimeMillis());
        }

        /** Abre la pantalla de radios con una acción senda://accion?… validada; el usuario confirma allí. */
        @JavascriptInterface public boolean openRadios(String uri) { return AppActivity.this.openRadios(uri); }

        /** Abre el buzón Bluetooth cercano (pide permisos la primera vez). */
        @JavascriptInterface public void p2pStart() { runOnUiThread(() -> withBt(() -> mailbox().start())); }

        /** Indica si el servidor GATT del buzón Bluetooth está abierto en este momento. */
        @JavascriptInterface public boolean p2pOpen() { return mailbox != null && mailbox.running(); }

        /** Actualiza la baliza compacta de 12 B (base64url) del buzón BLE sin direcciones MAC ni IDs propietarios. */
        @JavascriptInterface public boolean p2pBeacon(String b64) {
            final byte[] bytes;
            try { bytes = android.util.Base64.decode(b64, android.util.Base64.URL_SAFE | android.util.Base64.NO_WRAP | android.util.Base64.NO_PADDING); }
            catch (IllegalArgumentException e) { return false; }
            if (bytes.length != BleMailbox.ECHO_BEACON_BYTES) return false;
            runOnUiThread(() -> mailbox().setBeacon(bytes));
            return true;
        }

        /** Explora móviles SENDA cercanos (balizas de 12 B + RSSI) y los notifica por `window.sendaP2P`. */
        @JavascriptInterface public void p2pProbe() { runOnUiThread(() -> withBt(() -> mailbox().probe(3500))); }

        /** Entrega un sobre (base64url) a los móviles SENDA cercanos con el buzón abierto. */
        @JavascriptInterface public boolean p2pSend(String b64) {
            final byte[] bytes;
            try { bytes = android.util.Base64.decode(b64, android.util.Base64.URL_SAFE | android.util.Base64.NO_WRAP | android.util.Base64.NO_PADDING); }
            catch (IllegalArgumentException e) { return false; }
            if (bytes.length == 0 || bytes.length > MailboxFrames.MAX_BYTES) return false;
            runOnUiThread(() -> withBt(() -> mailbox().send(bytes, 8000)));
            return true;
        }

        /** Guardar archivos generados por la web (vídeo de la dashcam…) en Descargas/SENDA, por trozos base64. */
        @JavascriptInterface public String fileBegin(String name, String mime) {
            try { if (saver == null) saver = new FileSaver(AppActivity.this); return saver.begin(name, mime); } catch (Exception e) { return ""; }
        }
        @JavascriptInterface public boolean fileChunk(String id, String b64) {
            try { saver.chunk(id, b64); return true; } catch (Exception e) { return false; }
        }
        @JavascriptInterface public String fileEnd(String id) {
            try { return saver.end(id); } catch (Exception e) { return ""; }
        }

        /** Abre el selector de contactos del sistema (sin permiso de agenda: solo el contacto que el usuario elige). */
        @JavascriptInterface public void pickContact() {
            runOnUiThread(() -> {
                try { startActivityForResult(new Intent(Intent.ACTION_PICK, android.provider.ContactsContract.CommonDataKinds.Phone.CONTENT_URI), REQ_PICK); }
                catch (android.content.ActivityNotFoundException e) { contactResult(err("SIN_AGENDA")); }
            });
        }

        /** Caja negra: pide al sistema grabar la pantalla de SENDA (el usuario acepta el aviso de Android cada vez). */
        @JavascriptInterface public boolean screenRecStart(boolean high) {
            if (ScreenRecordService.recording) return false;
            screenHigh = high;
            ScreenRecordService.listener = AppActivity.this::screenPost;
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
                    requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, 0); // aviso visible mientras graba
                android.media.projection.MediaProjectionManager mpm = (android.media.projection.MediaProjectionManager) getSystemService(MEDIA_PROJECTION_SERVICE);
                try { startActivityForResult(mpm.createScreenCaptureIntent(), REQ_SCREEN); }
                catch (android.content.ActivityNotFoundException e) { screenPost("error", "Este móvil no permite grabar la pantalla"); }
            });
            return true;
        }
        /** Qué canales de radio tiene DE VERDAD este móvil (lo dice Android; el alcance real se mide en campo). */
        @JavascriptInterface public String radioCaps() {
            JSONObject o = new JSONObject();
            try {
                android.bluetooth.BluetoothManager bm = (android.bluetooth.BluetoothManager) getSystemService(BLUETOOTH_SERVICE);
                android.bluetooth.BluetoothAdapter a = bm == null ? null : bm.getAdapter();
                o.put("bt", a != null).put("btOn", a != null && a.isEnabled());
                if (a != null) {
                    o.put("leCodedPhy", a.isLeCodedPhySupported()).put("le2mPhy", a.isLe2MPhySupported())
                     .put("leExtAdv", a.isLeExtendedAdvertisingSupported()).put("leMaxAdvBytes", a.getLeMaximumAdvertisingDataLength());
                }
                o.put("wifiAware", getPackageManager().hasSystemFeature(PackageManager.FEATURE_WIFI_AWARE))
                 .put("wifiRtt", getPackageManager().hasSystemFeature(PackageManager.FEATURE_WIFI_RTT))
                 .put("wifiDirect", getPackageManager().hasSystemFeature(PackageManager.FEATURE_WIFI_DIRECT))
                 .put("uwb", Build.VERSION.SDK_INT >= 31 && getPackageManager().hasSystemFeature("android.hardware.uwb"))
                 .put("sdk", Build.VERSION.SDK_INT).put("model", Build.MANUFACTURER + " " + Build.MODEL);
            } catch (RuntimeException | org.json.JSONException e) { return "{}"; }
            return o.toString();
        }
        /** «Señales a tu alrededor»: Wi-Fi + Bluetooth cercanos, sin nombres ni direcciones → window.sendaRadio(json). */
        /** Laboratorio de administrador: identificadores reales en el barrido (solo en este móvil). */
        @JavascriptInterface public void radioLab(boolean on) { if (radio == null) radio = new RadioScan(AppActivity.this); radio.lab = on; }
        /** Eco GATT a un aparato visto (laboratorio): conecta sin emparejar, mide y desconecta. */
        @JavascriptInterface public void gattEcho(String id) {
            runOnUiThread(() -> withBt(() -> {
                if (radio == null) radio = new RadioScan(AppActivity.this);
                radio.gattEcho(id, o -> web.post(() -> web.evaluateJavascript("window.sendaEcho&&window.sendaEcho(" + o + ")", null)));
            }));
        }
        @JavascriptInterface public void radioScan() {
            runOnUiThread(() -> withBt(() -> {
                if (radio == null) radio = new RadioScan(AppActivity.this);
                radio.scan(o -> web.post(() -> web.evaluateJavascript("window.sendaRadio&&window.sendaRadio(" + o + ")", null)));
            }));
        }
        @JavascriptInterface public void screenRecStop() {
            runOnUiThread(() -> startService(new Intent(AppActivity.this, ScreenRecordService.class).setAction(ScreenRecordService.ACTION_STOP)));
        }
        @JavascriptInterface public boolean screenRecording() { return ScreenRecordService.recording; }

        @JavascriptInterface public void listen() { runOnUiThread(AppActivity.this::startVoice); }

        @JavascriptInterface public boolean openDrive() {
            runOnUiThread(() -> startActivity(new Intent(AppActivity.this, CarLinkActivity.class)));
            return true;
        }
    }
}
