// Muestra la bienvenida en cuanto llega el HTML (antes esperaba a cargar 31 módulos: LCP ~2,1–3,2 s en 4G).
// Quien ya tiene identidad la oculta app.mjs en boot(); el aviso «senda.hasIdentity» evita el destello.
try { if (localStorage.getItem('senda.hasIdentity') !== '1') document.getElementById('onboard').hidden = false; } catch (e) { /* sin almacenamiento: app.mjs decide */ }
