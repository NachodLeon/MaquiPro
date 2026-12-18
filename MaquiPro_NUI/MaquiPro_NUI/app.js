// MAQUIPRO · MÓDULO CONTRATISTAS (completado)
// Conserva el diseño HTML/CSS. Solo se añade lógica en JavaScript.
// Todas las acciones son simuladas: nunca controles maquinaria real.
const $ = id => document.getElementById(id);

/* =====================================================================
   PARTE C · ACCIONES UNIFICADAS
   Voz, gestos y botones llaman a executeAction(acción, origen).
   ===================================================================== */
const ACTIONS = {
  "Abrir puerta":     "Acceso de carga: apertura registrada.",
  "Cerrar puerta":    "Acceso de carga: cierre registrado.",
  "Iniciar carga":    "Operación de carga iniciada.",
  "Pausar operación": "Operación pausada.",
  "Detener equipos":  "Orden de parada registrada.",
  "Confirmar tarea":  "Tarea confirmada.",
  "Cancelar acción":  "Última acción cancelada."
};
const simState = { puerta: "cerrada", operacion: "parada" }; // estado simulado
let tasks = [];
let nextTaskId = 1;

function notify(message) {
  const toast = $("toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => toast.classList.remove("show"), 2400);
}

function renderTasks() {
  $("taskCount").textContent = `${tasks.length} ${tasks.length === 1 ? "tarea" : "tareas"}`;
  const list = $("taskList");
  list.innerHTML = "";
  if (!tasks.length) {
    list.innerHTML = '<p class="hint">Todavía no hay tareas registradas. Utiliza la voz, los gestos o los botones de prueba.</p>';
    return;
  }
  // La más reciente arriba
  [...tasks].reverse().forEach(t => {
    const row = document.createElement("div");
    row.className = "taskrow" + (t.done ? " done" : "");
    const check = document.createElement("input");
    check.type = "checkbox";
    check.checked = t.done;
    check.title = "Marcar como completada";
    check.addEventListener("change", () => { t.done = check.checked; renderTasks(); });
    const text = document.createElement("span");
    text.textContent = `${t.action} · ${t.source}`;
    const time = document.createElement("span");
    time.className = "tasktime";
    time.textContent = t.time;
    row.append(check, text, time);
    list.appendChild(row);
  });
}

function lastPendingTask() {
  for (let i = tasks.length - 1; i >= 0; i--) {
    const t = tasks[i];
    if (!t.done && t.action !== "Confirmar tarea" && t.action !== "Cancelar acción") return t;
  }
  return null;
}

function executeAction(action, source = "Interfaz") {
  if (!(action in ACTIONS)) { notify("Acción no válida"); return false; }
  let message = ACTIONS[action];

  switch (action) {
    case "Abrir puerta": simState.puerta = "abierta"; break;
    case "Cerrar puerta": simState.puerta = "cerrada"; break;
    case "Iniciar carga": simState.operacion = "cargando"; break;
    case "Pausar operación": simState.operacion = "pausada"; break;
    case "Detener equipos": simState.operacion = "detenida"; break;
    case "Confirmar tarea": {
      const p = lastPendingTask();
      if (p) { p.done = true; message = `Tarea confirmada: ${p.action}.`; }
      else message = "No hay ninguna tarea pendiente de confirmar.";
      break;
    }
    case "Cancelar acción": {
      const p = lastPendingTask();
      if (p) { p.done = true; p.action += " (cancelada)"; message = "Última acción cancelada."; }
      else message = "No hay ninguna acción que cancelar.";
      break;
    }
  }

  tasks.push({
    id: nextTaskId++,
    action,
    source,
    time: new Date().toLocaleTimeString("es-ES"),
    done: action === "Confirmar tarea" || action === "Cancelar acción"
  });
  renderTasks();
  notify(message);
  return true;
}

document.querySelectorAll("[data-action]").forEach(b =>
  b.addEventListener("click", () => executeAction(b.dataset.action, "Botón")));

document.querySelectorAll(".tab").forEach(tab => tab.addEventListener("click", () => {
  document.querySelectorAll(".tab").forEach(t => t.classList.toggle("active", t === tab));
  document.querySelectorAll(".modepanel").forEach(p => p.classList.remove("active"));
  const voice = tab.dataset.tab === "voice";
  $(voice ? "voicePanel" : "handsPanel").classList.add("active");
  // Privacidad: cada sensor se apaga al salir de su modo
  if (voice) stopCamera(); else stopVoice();
}));

/* =====================================================================
   PARTE A · VOZ (Web Speech API)
   ===================================================================== */
const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
const micBtn = $("micBtn");
let recognizer = null;
let listening = false;   // lo que quiere el usuario
let micBlocked = false;

// Frases admitidas (ya normalizadas: minúsculas, sin tildes)
const VOICE_COMMANDS = [
  { action: "Abrir puerta",     phrases: ["abrir puerta", "abrir la puerta", "abre la puerta", "abre puerta"] },
  { action: "Cerrar puerta",    phrases: ["cerrar puerta", "cerrar la puerta", "cierra la puerta", "cierra puerta"] },
  { action: "Iniciar carga",    phrases: ["iniciar carga", "iniciar la carga", "inicia la carga", "empezar carga"] },
  { action: "Pausar operación", phrases: ["pausar operacion", "pausar la operacion", "pausa la operacion", "pausar"] },
  { action: "Detener equipos",  phrases: ["detener maquina", "detener la maquina", "detener equipos", "detener los equipos", "deten la maquina", "parar maquina", "parar la maquina"] },
  { action: "Confirmar tarea",  phrases: ["confirmar tarea", "confirmar la tarea", "confirma la tarea", "confirmar"] },
  { action: "Cancelar acción",  phrases: ["cancelar accion", "cancelar la accion", "cancelar"] }
];

function normalize(text) {
  return text.toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")  // quita tildes
    .replace(/[^a-z0-9ñ ]/g, " ")                        // quita puntuación
    .replace(/\s+/g, " ").trim();                        // espacios sobrantes
}

// Devuelve la acción si coincide exactamente UNA orden; si no, null.
function interpretVoice(transcript) {
  const padded = ` ${normalize(transcript)} `;
  const found = VOICE_COMMANDS
    .filter(c => c.phrases.some(p => padded.includes(` ${p} `)))
    .map(c => c.action);
  if (found.length === 1) return { action: found[0] };
  return { action: null, reason: found.length > 1 ? "Comando ambiguo: di solo una orden." : "Comando no reconocido." };
}

function setVoiceUI(statusText, active) {
  $("voiceStatus").textContent = statusText;
  micBtn.classList.toggle("listening", active);
  micBtn.setAttribute("aria-pressed", active ? "true" : "false");
  micBtn.setAttribute("aria-label", active ? "Detener reconocimiento de voz" : "Activar reconocimiento de voz");
  $("stateVoice").textContent = active ? "Voz: micrófono activo (escuchando)" : "Voz: " + (micBlocked ? "no disponible" : "detenida");
}

if (!SpeechRec) {
  micBlocked = true;
  setVoiceUI("Tu navegador no admite reconocimiento de voz.", false);
  $("voiceTranscript").textContent = "Prueba con Chrome o Edge. Mientras tanto puedes usar los botones de acción.";
} else {
  recognizer = new SpeechRec();
  recognizer.lang = "es-ES";
  recognizer.continuous = true;      // sigue escuchando varias órdenes
  recognizer.interimResults = true;  // muestra el texto mientras hablas

  recognizer.onstart = () => setVoiceUI("Escuchando…", true);

  recognizer.onresult = event => {
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const res = event.results[i];
      const text = res[0].transcript.trim();
      $("voiceTranscript").textContent = `«${text}»`;
      if (!res.isFinal) continue;           // solo se ejecutan resultados finales
      const { action, reason } = interpretVoice(text);
      if (action) {
        executeAction(action, "Voz");
        $("voiceStatus").textContent = `Escuchando… · Último comando: ${action}`;
      } else {
        $("voiceStatus").textContent = `Escuchando… · ${reason}`;
        notify(reason);
      }
    }
  };

  recognizer.onerror = event => {
    const errors = {
      "not-allowed": "Permiso de micrófono denegado. Actívalo en el navegador o usa los botones.",
      "service-not-allowed": "El navegador no permite el servicio de voz. Usa los botones.",
      "audio-capture": "No se encuentra ningún micrófono en este equipo.",
      "network": "El reconocimiento de voz necesita conexión a internet en este navegador.",
      "no-speech": "No se ha oído nada. Vuelve a intentarlo."
    };
    const msg = errors[event.error] || `Error de reconocimiento: ${event.error}`;
    if (["not-allowed", "service-not-allowed", "audio-capture"].includes(event.error)) {
      listening = false;
      micBlocked = event.error !== "no-speech";
    }
    $("voiceTranscript").textContent = msg;
    notify(msg);
  };

  recognizer.onend = () => {
    // Chrome corta la escucha continua tras un silencio: se reanuda si el usuario no la ha parado
    if (listening) {
      try { recognizer.start(); return; } catch (e) { listening = false; }
    }
    setVoiceUI("Reconocimiento detenido. Pulsa para activarlo.", false);
  };
}

function startVoice() {
  if (!recognizer) { notify("Reconocimiento de voz no disponible en este navegador."); return; }
  micBlocked = false;
  listening = true;
  try { recognizer.start(); } catch (e) { /* ya estaba iniciado */ }
}

function stopVoice() {
  if (!recognizer || !listening) return;
  listening = false;
  recognizer.stop();
}

micBtn.addEventListener("click", () => (listening ? stopVoice() : startVoice()));

/* =====================================================================
   PARTE B · GESTOS CON MEDIAPIPE HAND LANDMARKER
   ===================================================================== */
const MP_VERSION = "0.10.14";
const MP_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}`;
const MODEL_URL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

// Parámetros de detección (explicados en la documentación)
const G = {
  ANALYSIS_INTERVAL_MS: 66,  // ~15 análisis por segundo, no todos los fotogramas
  COOLDOWN_MS: 1500,         // espera tras ejecutar una orden
  HOLD_MS: 700,              // mantener un gesto estático
  TWO_HANDS_HOLD_MS: 500,    // manos juntas (orden de parada)
  SWIPE_WINDOW_MS: 600,      // ventana para medir el deslizamiento
  SWIPE_MIN_DX: 0.22,        // 22 % del ancho de la imagen
  SWIPE_MAX_DY: 0.15,        // desplazamiento casi horizontal
  STILL_MAX_MOVE: 0.06       // la muñeca casi quieta en gestos estáticos
};

const GESTURES = {
  SWIPE_LEFT:  { label: "Deslizar derecha → izquierda", action: "Abrir puerta" },
  SWIPE_RIGHT: { label: "Deslizar izquierda → derecha", action: "Cerrar puerta" },
  OPEN_HAND:   { label: "Mano abierta",                 action: "Iniciar carga" },
  TWO_HANDS:   { label: "Manos juntas / cruzadas",      action: "Detener equipos" },
  THUMB_UP:    { label: "Pulgar arriba",                action: "Confirmar tarea" },
  FIST:        { label: "Puño cerrado",                 action: "Pausar operación" }
};

const HAND_CONNECTIONS = [
  [0,1],[1,2],[2,3],[3,4], [0,5],[5,6],[6,7],[7,8], [5,9],[9,10],[10,11],[11,12],
  [9,13],[13,14],[14,15],[15,16], [13,17],[0,17],[17,18],[18,19],[19,20]
];

const video = $("cameraVideo");
const canvas = $("handCanvas");
const ctx = canvas.getContext("2d");
let handLandmarker = null;
let stream = null;
let rafId = null;
let lastVideoTime = -1;
let lastAnalysis = 0;

// Estado del reconocedor de gestos
const gs = { history: [], candidate: null, since: 0, wrist: null, lastFired: null, cooldownUntil: 0 };

/* ---------- Geometría de la mano ----------
   MediaPipe da x en la imagen original. El vídeo se ve en espejo (CSS scaleX(-1)),
   así que para hablar de izquierda/derecha "de la pantalla" se usa x' = 1 - x. */
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function toScreen(landmarks) {
  const p = landmarks.map(l => ({ x: 1 - l.x, y: l.y }));
  const size = Math.max(dist(p[0], p[9]), 1e-6); // muñeca → nudillo medio: escala de la mano
  return { p, size };
}
// Dedo extendido: la punta está claramente más lejos de la muñeca que su articulación PIP
const extended = (h, tip, pip) => dist(h.p[tip], h.p[0]) > dist(h.p[pip], h.p[0]) * 1.15;
// Dedo doblado: la punta queda más cerca de la muñeca que la PIP
const folded = (h, tip, pip) => dist(h.p[tip], h.p[0]) < dist(h.p[pip], h.p[0]);
const FINGERS = [[8, 6], [12, 10], [16, 14], [20, 18]];

function thumbOut(h) {
  return dist(h.p[4], h.p[5]) > 0.45 * h.size && dist(h.p[4], h.p[17]) > dist(h.p[3], h.p[17]);
}
function thumbUp(h) {
  const p = h.p;
  return thumbOut(h) && p[4].y < p[3].y && p[3].y < p[2].y && p[4].y < p[5].y - 0.3 * h.size;
}
function staticPose(h) {
  const fourFolded = FINGERS.every(([t, j]) => folded(h, t, j));
  if (thumbUp(h) && fourFolded) return "THUMB_UP";
  if (FINGERS.every(([t, j]) => extended(h, t, j))) return "OPEN_HAND";
  if (fourFolded && !thumbOut(h)) return "FIST";
  return null;
}
function bbox(h) {
  const xs = h.p.map(q => q.x), ys = h.p.map(q => q.y);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}
/* Criterio "manos juntas / cruzadas":
   1) hay dos manos, 2) sus rectángulos envolventes se tocan o se solapan,
   3) el punto medio entre ambas está en la zona central (x 0.3–0.7, y 0.2–0.9),
   4) se mantiene 500 ms (evita activaciones al cruzarse por casualidad). */
function handsTogether(a, b) {
  const A = bbox(a), B = bbox(b), m = 0.02;
  const overlap = A.minX - m <= B.maxX && B.minX - m <= A.maxX && A.minY - m <= B.maxY && B.minY - m <= A.maxY;
  const mx = (A.minX + A.maxX + B.minX + B.maxX) / 4;
  const my = (A.minY + A.maxY + B.minY + B.maxY) / 4;
  return overlap && mx > 0.3 && mx < 0.7 && my > 0.2 && my < 0.9;
}

/* ---------- Reconocimiento por fotograma ---------- */
function analyzeHands(handsRaw, now) {
  if (!handsRaw.length) {
    gs.history = []; gs.candidate = null; gs.lastFired = null;
    return { text: "No se detecta ninguna mano. Colócala frente a la cámara.", ok: false };
  }
  const cooling = now < gs.cooldownUntil;
  const a = toScreen(handsRaw[0]);

  // 1) Dos manos juntas: prioridad máxima porque es la orden de parada
  if (handsRaw.length > 1) {
    gs.history = [];
    const b = toScreen(handsRaw[1]);
    return holdGesture(handsTogether(a, b) ? "TWO_HANDS" : null, a.p[0], now, G.TWO_HANDS_HOLD_MS, cooling, 2);
  }

  // 2) Deslizamiento: posición x de la muñeca dentro de una ventana de tiempo
  gs.history.push({ t: now, x: a.p[0].x, y: a.p[0].y });
  while (gs.history.length && now - gs.history[0].t > G.SWIPE_WINDOW_MS) gs.history.shift();
  const first = gs.history[0];
  const dx = a.p[0].x - first.x, dy = Math.abs(a.p[0].y - first.y);
  if (Math.abs(dx) >= G.SWIPE_MIN_DX && dy <= G.SWIPE_MAX_DY) {
    const key = dx < 0 ? "SWIPE_LEFT" : "SWIPE_RIGHT";
    gs.history = []; gs.candidate = null;
    if (cooling) return { text: `${GESTURES[key].label} detectado · espera un momento (tiempo de seguridad).`, ok: false };
    return fire(key, now);
  }

  // 3) Gestos estáticos con una mano
  return holdGesture(staticPose(a), a.p[0], now, G.HOLD_MS, cooling, 1);
}

function holdGesture(key, wrist, now, holdMs, cooling, nHands) {
  if (!key) {
    gs.candidate = null; gs.lastFired = null; // gesto soltado: se podrá repetir
    return { text: `${nHands === 2 ? "Dos manos" : "Mano"} detectada${nHands === 2 ? "s" : ""}. Ningún gesto reconocido.`, ok: false };
  }
  const g = GESTURES[key];
  if (key === gs.lastFired) return { text: `${g.label} ya ejecutado. Baja la mano o cambia de gesto para repetirlo.`, ok: true };

  const moved = gs.wrist && key !== "TWO_HANDS" && dist(wrist, gs.wrist) > G.STILL_MAX_MOVE;
  if (key !== gs.candidate || moved) { gs.candidate = key; gs.since = now; gs.wrist = wrist; }
  const progress = Math.min(1, (now - gs.since) / holdMs);

  if (progress < 1) return { text: `Gesto: ${g.label} · mantenlo… ${Math.round(progress * 100)} %`, ok: true };
  if (cooling) return { text: `${g.label} detectado · espera un momento (tiempo de seguridad).`, ok: true };
  return fire(key, now);
}

function fire(key, now) {
  const g = GESTURES[key];
  gs.cooldownUntil = now + G.COOLDOWN_MS;
  gs.lastFired = key.startsWith("SWIPE") ? null : key;
  gs.candidate = null;
  executeAction(g.action, "Gesto");
  return { text: `✓ ${g.label} → ${g.action}`, ok: true };
}

/* ---------- Dibujo de landmarks ---------- */
function drawHands(handsRaw) {
  // El canvas cubre la caja; el vídeo usa object-fit: cover → se replica ese recorte
  const cw = canvas.clientWidth, ch = canvas.clientHeight;
  if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
  ctx.clearRect(0, 0, cw, ch);
  const vb = video.getBoundingClientRect(), sb = canvas.getBoundingClientRect();
  const vw = video.videoWidth, vh = video.videoHeight;
  if (!vw || !vh) return;
  const scale = Math.max(vb.width / vw, vb.height / vh);
  const ox = (vb.left - sb.left) + (vb.width - vw * scale) / 2;
  const oy = (vb.top - sb.top) + (vb.height - vh * scale) / 2;
  const px = l => ({ x: ox + l.x * vw * scale, y: oy + l.y * vh * scale });

  handsRaw.forEach(hand => {
    ctx.strokeStyle = "#f2b51d"; ctx.lineWidth = 3;
    HAND_CONNECTIONS.forEach(([i, j]) => {
      const a = px(hand[i]), b = px(hand[j]);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    });
    hand.forEach((l, i) => {
      const p = px(l);
      ctx.fillStyle = i === 0 ? "#d94d4d" : "#ffffff";
      ctx.beginPath(); ctx.arc(p.x, p.y, i === 0 ? 6 : 4, 0, Math.PI * 2); ctx.fill();
    });
  });
}

/* ---------- Bucle de análisis ---------- */
function loop() {
  rafId = requestAnimationFrame(loop);
  const now = performance.now();
  // Solo se analiza si hay fotograma nuevo y han pasado ~66 ms (rendimiento)
  if (video.readyState < 2 || video.currentTime === lastVideoTime || now - lastAnalysis < G.ANALYSIS_INTERVAL_MS) return;
  lastVideoTime = video.currentTime;
  lastAnalysis = now;

  const result = handLandmarker.detectForVideo(video, now);
  const hands = result.landmarks || [];
  drawHands(hands);
  const feedback = analyzeHands(hands, now);
  $("handStatus").textContent = `● Cámara activa · ${feedback.text}`;
}

/* =====================================================================
   PARTE C (guía) · CÁMARA Y PRIVACIDAD
   ===================================================================== */
async function loadHandLandmarker() {
  if (handLandmarker) return handLandmarker;
  const { FilesetResolver, HandLandmarker } = await import(`${MP_URL}/vision_bundle.mjs`);
  const vision = await FilesetResolver.forVisionTasks(`${MP_URL}/wasm`);
  const options = delegate => ({
    baseOptions: { modelAssetPath: MODEL_URL, delegate },
    runningMode: "VIDEO",
    numHands: 2
  });
  try {
    handLandmarker = await HandLandmarker.createFromOptions(vision, options("GPU"));
  } catch (e) {
    handLandmarker = await HandLandmarker.createFromOptions(vision, options("CPU")); // equipos sin GPU
  }
  return handLandmarker;
}

function setCameraUI(on) {
  $("startCamera").disabled = on;
  $("stopCamera").disabled = !on;
  video.hidden = !on;
  video.style.display = on ? "" : "none"; // styles.css fuerza display:block en el vídeo
  canvas.hidden = !on;
  $("cameraPlaceholder").hidden = on;
  $("stateCamera").textContent = on ? "Cámara: ACTIVA (solo se analiza en este navegador)" : "Cámara: apagada";
}

async function startCamera() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    $("handStatus").textContent = window.isSecureContext
      ? "Este navegador no permite usar la cámara. Usa los botones de acción."
      : "La cámara solo funciona en https o en localhost (usa Live Server). Mientras tanto, usa los botones.";
    return;
  }
  $("startCamera").disabled = true;
  try {
    $("handStatus").textContent = "Cargando el modelo de MediaPipe…";
    await loadHandLandmarker();
  } catch (e) {
    console.error(e);
    $("startCamera").disabled = false;
    $("handStatus").textContent = "No se pudo cargar MediaPipe (¿sin conexión?). Usa los botones de acción.";
    return;
  }
  try {
    $("handStatus").textContent = "Solicitando permiso de cámara…";
    stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" }, // resolución reducida
      audio: false
    });
  } catch (e) {
    $("startCamera").disabled = false;
    const msgs = {
      NotAllowedError: "Permiso de cámara denegado. Puedes seguir usando la voz o los botones.",
      NotFoundError: "No se ha encontrado ninguna cámara en este equipo. Usa la voz o los botones.",
      NotReadableError: "La cámara está siendo usada por otra aplicación."
    };
    $("handStatus").textContent = msgs[e.name] || `No se pudo activar la cámara (${e.name}).`;
    notify($("handStatus").textContent);
    return;
  }
  video.srcObject = stream;
  await video.play();
  setCameraUI(true);
  Object.assign(gs, { history: [], candidate: null, lastFired: null, cooldownUntil: 0 });
  lastVideoTime = -1;
  $("handStatus").textContent = "● Cámara activa · buscando manos…";
  notify("Cámara activada");
  loop();
}

function stopCamera() {
  if (rafId) cancelAnimationFrame(rafId);
  rafId = null;
  if (stream) stream.getTracks().forEach(track => track.stop()); // libera la cámara de verdad
  const wasOn = !!stream;
  stream = null;
  video.srcObject = null;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  setCameraUI(false);
  $("handStatus").textContent = "Cámara apagada. La activación requiere permiso del usuario.";
  if (wasOn) notify("Cámara detenida");
}

$("startCamera").addEventListener("click", startCamera);
$("stopCamera").addEventListener("click", stopCamera);
// Si se cierra o se oculta la página, se apagan los sensores
window.addEventListener("pagehide", () => { stopCamera(); stopVoice(); });
document.addEventListener("visibilitychange", () => { if (document.hidden) stopCamera(); });

setCameraUI(false);
renderTasks();

/* =====================================================================
   AMPLIACIÓN OPTATIVA · VISOR 3D (Three.js)
   ===================================================================== */
(async function init3D() {
  const canvas3d = $("threeCanvas");
  if (!canvas3d) return;
  let THREE;
  try {
    THREE = await import("https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js");
  } catch (e) {
    console.warn("Three.js no disponible", e);
    return;
  }

  const renderer = new THREE.WebGLRenderer({ canvas: canvas3d, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x223344, 1.1));
  const sun = new THREE.DirectionalLight(0xffffff, 1.2);
  sun.position.set(5, 8, 4);
  scene.add(sun);

  const yellow = new THREE.MeshStandardMaterial({ color: 0xf2b51d, roughness: 0.55 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1a2b3d, roughness: 0.8 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x7fa6c4, roughness: 0.2, metalness: 0.3 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x8a959e, metalness: 0.6, roughness: 0.4 });
  const box = (w, h, d, mat, x, y, z, parent) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };

  const excavator = new THREE.Group();
  scene.add(excavator);
  // Orugas
  box(3.2, 0.6, 0.7, dark, 0, 0.3, 1.0, excavator);
  box(3.2, 0.6, 0.7, dark, 0, 0.3, -1.0, excavator);
  // Superestructura giratoria
  const upper = new THREE.Group();
  upper.position.y = 0.75;
  excavator.add(upper);
  box(2.6, 0.9, 2.0, yellow, -0.3, 0.45, 0, upper);           // cuerpo
  box(0.9, 1.0, 0.9, yellow, 0.45, 1.4, 0.45, upper);         // cabina
  box(0.7, 0.7, 0.02, glass, 0.45, 1.45, 0.91, upper);        // cristal
  box(0.9, 0.6, 1.8, dark, -1.4, 0.7, 0, upper);              // contrapeso
  // Brazo (pluma + balancín + pala)
  const boom = new THREE.Group();
  boom.position.set(0.9, 0.9, -0.4);
  boom.rotation.z = 0.7;
  upper.add(boom);
  box(2.4, 0.3, 0.3, yellow, 1.2, 0, 0, boom);
  const stick = new THREE.Group();
  stick.position.set(2.4, 0, 0);
  stick.rotation.z = -1.9;
  boom.add(stick);
  box(1.8, 0.25, 0.25, yellow, 0.9, 0, 0, stick);
  const bucket = new THREE.Group();
  bucket.position.set(1.8, 0, 0);
  bucket.rotation.z = -0.6;
  stick.add(bucket);
  box(0.6, 0.5, 0.7, steel, 0.25, 0, 0, bucket);
  excavator.position.x = -0.6;

  const DEFAULT = { angle: 0.7, distance: 9, height: 3.2 };
  const view = { ...DEFAULT, autoRotate: false };

  function resize() {
    const w = canvas3d.clientWidth, h = canvas3d.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  function render() {
    if (view.autoRotate) view.angle += 0.01;
    camera.position.set(Math.sin(view.angle) * view.distance, view.height, Math.cos(view.angle) * view.distance);
    camera.lookAt(0, 1, 0);
    renderer.render(scene, camera);
    requestAnimationFrame(render);
  }

  // Arrastrar con el ratón o el dedo para girar
  let dragX = null;
  canvas3d.addEventListener("pointerdown", e => { dragX = e.clientX; canvas3d.setPointerCapture(e.pointerId); });
  canvas3d.addEventListener("pointermove", e => {
    if (dragX === null) return;
    view.angle -= (e.clientX - dragX) * 0.01;
    dragX = e.clientX;
  });
  canvas3d.addEventListener("pointerup", () => { dragX = null; });

  $("rotate3d").addEventListener("click", () => {
    view.autoRotate = !view.autoRotate;
    $("rotate3d").textContent = view.autoRotate ? "Parar giro" : "Rotar";
  });
  $("zoomIn3d").addEventListener("click", () => { view.distance = Math.max(5, view.distance - 1); });
  $("zoomOut3d").addEventListener("click", () => { view.distance = Math.min(16, view.distance + 1); });
  $("reset3d").addEventListener("click", () => {
    Object.assign(view, DEFAULT, { autoRotate: false });
    $("rotate3d").textContent = "Rotar";
  });

  window.addEventListener("resize", resize);
  resize();
  render();
})();
