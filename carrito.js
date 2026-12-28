// AranKo · carrito (bloque aparte: no toca el resto de la app)
"use strict";
(() => {
  const U = "-0b5c-4b2e-9a6f-a12a2c0d0001";
  const SVC = "7a1e0001" + U, ORD = "7a1e0002" + U, EST = "7a1e0003" + U;
  const C = { disp: null, orden: null, cola: Promise.resolve(), latido: 0, del: -1, izq: -1, der: -1, alerta: "O", ip: "" };
  let mision = 0, enMarcha = false, objetos = null;
  const pausa = (ms) => new Promise(r => setTimeout(r, ms));
  const conectado = () => !!C.orden;

  // ---------- Panel y botón ----------
  const panel = crear("section", "panel"); panel.id = "p-carrito";
  panel.innerHTML = `<div class="cab"><h2>Carrito</h2><button class="cerrar">Cerrar</button></div><div class="cuerpo">
    <div class="tarjeta"><div id="kEstado">Sin conectar.</div><div id="kDist" class="tenue"></div>
      <div class="botones"><button class="boton principal" id="kConectar">Conectar</button><button class="boton" id="kParar">PARAR</button></div>
      <div class="botones"><button class="boton principal" id="kBuscar">¿A qué objeto voy?</button></div></div>
    <div class="tarjeta"><strong>Calibrar</strong>
      <label for="kGiro">Milisegundos para girar 90°</label><input id="kGiro" type="number" min="100" max="3000" step="50">
      <label for="kVel">Velocidad (30 a 100)</label><input id="kVel" type="number" min="30" max="100" step="5">
      <div class="botones"><button class="boton" id="kProbarGiro">Probar giro 90° a la derecha</button></div></div>
    <p class="tenue">Voz: «busca objetos», «ve al florero», «para». Con el coche en marcha, un toque en la pantalla lo para.</p></div>`;
  document.body.appendChild(panel);
  panel.querySelector(".cerrar").addEventListener("click", cerrarPaneles);
  const boton = crear("button", "", "Carrito"); boton.id = "barCarrito";
  boton.addEventListener("click", (e) => { e.stopPropagation(); abrirPanel("carrito"); });
  $("barra").appendChild(boton);
  for (const [id, k, def] of [["kGiro", "carritoGiro", 500], ["kVel", "carritoVel", 55]]) {
    $(id).value = guardado.leer(k, def);
    $(id).addEventListener("change", () => guardado.poner(k, +$(id).value || def));
  }
  const giro90 = () => +$("kGiro").value || 500;
  const vel = () => Math.max(30, Math.min(100, +$("kVel").value || 55));
  const estado = (t) => texto($("kEstado"), t);

  // ---------- Bluetooth ----------
  function enviar(t) {
    if (!C.orden) return Promise.resolve();
    C.cola = C.cola.then(() => C.orden && C.orden.writeValueWithResponse(new TextEncoder().encode(t))).catch(() => {});
    return C.cola;
  }
  function recibir(ev) {
    const c = new TextDecoder().decode(ev.target.value).split(",");
    if (c[0] === "E") { C.del = +c[1]; C.alerta = c[6]; }
    else if (c[0] === "T") { C.izq = +c[1]; C.der = +c[2]; }
    else if (c[0] === "IP") C.ip = c[1];
    const cm = (x) => x < 0 ? "sin sensor" : x === 999 ? "libre" : x + " cm";
    texto($("kDist"), `Delante ${cm(C.del)} · izq. ${cm(C.izq)} · der. ${cm(C.der)}` + (C.ip ? ` · página: http://${C.ip}` : ""));
  }
  function perdido() {
    C.orden = null; clearInterval(C.latido); mision++; enMarcha = false; estado("Desconectado.");
  }
  async function conectar() {
    if (!navigator.bluetooth) { estado("Este navegador no tiene Bluetooth. Usa Chrome en el móvil."); return; }
    try {
      C.disp = await navigator.bluetooth.requestDevice({ filters: [{ name: "AranKo" }], optionalServices: [SVC] });
      C.disp.addEventListener("gattserverdisconnected", perdido);
      const s = await (await C.disp.gatt.connect()).getPrimaryService(SVC);
      const est = await s.getCharacteristic(EST);
      est.addEventListener("characteristicvaluechanged", recibir);
      await est.startNotifications();
      C.orden = await s.getCharacteristic(ORD);
      clearInterval(C.latido); C.latido = setInterval(() => enviar("H"), 400);
      estado("Conectado.");
    } catch (e) { estado("No he podido conectar: " + e.message); }
  }

  // ---------- Movimiento ----------
  function parar(aviso) {
    mision++; enMarcha = false; enviar("S");
    if (aviso) subtitular("sistema", aviso);
  }
  async function mover(i, d, ms, m) {
    if (m !== mision) return;
    await enviar(`D,${i},${d},${Math.round(ms)}`);
    await pausa(ms + 350);                        // quieto antes de la foto
  }
  const girar = (grados, m) => mover(Math.sign(grados) * vel(), -Math.sign(grados) * vel(), Math.abs(grados) / 90 * giro90(), m);
  const avanzar = (ms, m) => mover(vel(), vel(), ms, m);

  // ---------- Ver con Gemini ----------
  async function mirar(pregunta, esquema) {
    const foto = await hacerFoto();
    return llamarGemini({
      contents: [{ role: "user", parts: [{ text: pregunta }, { inlineData: { mimeType: "image/jpeg", data: foto } }] }],
      generationConfig: { responseMimeType: "application/json", responseSchema: esquema }
    }, 30000);
  }
  async function buscarObjetos() {
    if (!conectado()) { await decirYMostrar("Primero conecta el carrito, en el menú Carrito.", "triste"); return; }
    parar();
    subtitular("sistema", "Mirando…");
    try {
      const r = await mirar("Lista en español los objetos distintos a los que un pequeño robot podría acercarse (máximo 5). Nombres cortos. No identifiques personas.",
        { type: "OBJECT", properties: { objetos: { type: "ARRAY", items: { type: "STRING" } } }, required: ["objetos"] });
      objetos = (r.objetos || []).slice(0, 5);
    } catch (e) { anotar("sistema", e.message); return; }
    if (!objetos.length) { objetos = null; await decirYMostrar("No veo ningún objeto claro.", "triste"); return; }
    await decirYMostrar(`Veo ${objetos.join(", ")}. ${ajustes.nombre}, ¿a cuál voy?`, "contento");
  }

  async function irA(objetivo) {
    if (!conectado()) { await decirYMostrar("Primero conecta el carrito, en el menú Carrito.", "triste"); return; }
    parar(); const m = mision; enMarcha = true; objetos = null;
    enviar(("I,Voy: " + sinTildes(objetivo)).slice(0, 20));
    estado("Voy hacia: " + objetivo);
    await decirYMostrar(`Voy a por ${objetivo}.`, "contento");
    let giros = 0, rodeos = 0;
    const fin = async (frase, cara) => {
      if (m !== mision) return;
      enMarcha = false; enviar("S"); enviar("I,Parado"); estado(frase);
      await decirYMostrar(frase, cara);
    };
    try {
      for (let paso = 0; paso < 30 && m === mision; paso++) {
        const r = await mirar(`Foto de la cámara frontal de un robot pequeño. Objetivo: «${objetivo}». visible: si se ve. x: posición horizontal del centro del objetivo (0 izquierda, 1 derecha). cerca: true solo si está a menos de unos 20 cm.`,
          { type: "OBJECT", properties: { visible: { type: "BOOLEAN" }, x: { type: "NUMBER" }, cerca: { type: "BOOLEAN" } }, required: ["visible", "x", "cerca"] });
        if (m !== mision) return;
        if (C.del < 0) return await fin("No me llega el sensor delantero. Me paro.", "triste");
        const centrado = r.visible && Math.abs(r.x - 0.5) < 0.12;
        if (r.visible && r.cerca && centrado) return await fin(`He llegado: ${objetivo}.`, "contento");
        if (r.visible && !centrado) { await girar((r.x - 0.5) * 60, m); continue; }
        if (C.del < 20) {                          // algo delante que no es el objetivo
          if (++rodeos > 4) return await fin("No consigo rodear el obstáculo. Me paro.", "triste");
          if (Math.max(C.izq, C.der) < 25) return await fin("No veo sitio para esquivar. Me paro.", "triste");
          const lado = C.der >= C.izq ? 1 : -1;
          await girar(90 * lado, m); await avanzar(700, m); await girar(-90 * lado, m);
          continue;
        }
        if (!r.visible) {
          if (++giros > 8) return await fin(`No encuentro ${objetivo}.`, "triste");
          await girar(45, m); continue;
        }
        giros = 0;
        await avanzar(C.del > 50 ? 700 : 350, m);
      }
      await fin("He dado demasiados pasos sin llegar. Me paro.", "triste");
    } catch (e) {
      if (m === mision) { parar(); anotar("sistema", e.message); }
    }
  }

  // ---------- Voz, toques y botones ----------
  const limpiar = (t) => t.replace(/[.!?]+$/, "").trim();
  function elegido(t) {
    return objetos && objetos.find(o => { const n = sinTildes(o); return t.includes(n) || n.split(" ").some(p => p.length > 3 && t.includes(p)); });
  }
  ORDENES.unshift(
    { si: () => enMarcha || !!objetos, re: /^(para|parate|stop|quieto|detente|alto|dejalo)\b/, f: async () => { objetos = null; parar("Parado."); return true; } },
    { re: /\b(conecta(te)?( con| al)? (el )?(carrito|coche))\b/, f: async () => { abrirPanel("carrito"); subtitular("sistema", "Pulsa «Conectar»."); return true; } },
    { re: /\b(busca objetos|que objetos (ves|hay)|a que objeto vas|mira la mesa)\b/, f: async () => { await buscarObjetos(); return true; } },
    { si: () => !!objetos, re: /./, f: async (t) => { const o = elegido(t); if (!o) return false; irA(o); return true; } },
    { si: conectado, re: /^(ve|vete|anda|acercate) (a|al|hasta|hacia)\b/, f: async (t) => {
        irA(limpiar(t.replace(/^\w+ (al|a la|a el|a|hasta el|hasta la|hasta|hacia el|hacia la|hacia)\s+/, ""))); return true; } }
  );
  document.addEventListener("pointerdown", () => { if (enMarcha) parar("Parado."); }, true);
  document.addEventListener("visibilitychange", () => { if (document.hidden && enMarcha) parar(); });
  $("kConectar").addEventListener("click", conectar);
  $("kParar").addEventListener("click", () => { objetos = null; parar("Parado."); });
  $("kBuscar").addEventListener("click", async () => {
    desbloquearAudio(); cerrarPaneles();
    await buscarObjetos();
    if (objetos && !dialogo) { dialogo = true; bucleDialogo(); }   // escucha tu respuesta
  });
  $("kProbarGiro").addEventListener("click", () => { if (conectado()) girar(90, mision); else estado("Primero conecta."); });
})();
