// LogBuoy: profondita' legata allo scorrimento, versioni da GitHub, password facoltativa.
const CFG = Object.assign({
  profonditaMax: 40,
  passwordSha256: "",
}, window.LOGBUOY || {});

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* ------------------------------------------------------------------ */
/* profondita': ogni sezione ha data-depth; in mezzo si interpola      */
/* ------------------------------------------------------------------ */
const tappe = [...document.querySelectorAll("[data-depth]")];
function profonditaAttuale() {
  const centro = scrollY + innerHeight * 0.5;
  const punti = tappe.map((el, i) => {
    const r = el.getBoundingClientRect();
    const d = i === 0 ? -2.6 : Number(el.dataset.depth);   // in superficie la telecamera sta sopra l'acqua
    return { y: r.top + scrollY + r.height * 0.5, d };
  });
  if (centro <= punti[0].y) return punti[0].d;
  for (let i = 0; i < punti.length - 1; i++) {
    const a = punti[i], b = punti[i + 1];
    if (centro <= b.y) return a.d + (b.d - a.d) * ((centro - a.y) / (b.y - a.y));
  }
  return punti[punti.length - 1].d;
}
let inCoda = false;
function aggiorna() {
  inCoda = false;
  const d = profonditaAttuale();
  const m = Math.max(0, d);
  $("depth").textContent = Math.round(m);
  $("gaugeFill").style.height = `${Math.min(100, (m / CFG.profonditaMax) * 100)}%`;
  document.documentElement.classList.toggle("under", d > 0.6);
  window.dispatchEvent(new CustomEvent("lb-depth", { detail: d }));
}
const pianifica = () => { if (!inCoda) { inCoda = true; requestAnimationFrame(aggiorna); } };
addEventListener("scroll", pianifica, { passive: true });
addEventListener("resize", pianifica);
addEventListener("load", pianifica);
pianifica();

/* ------------------------------------------------------------------ */
/* versioni: le ultime due Release pubbliche, l'ultima in evidenza     */
/* ------------------------------------------------------------------ */
const MESI = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const data = (iso) => { const d = new Date(iso); return `${d.getDate()} ${MESI[d.getMonth()]} ${d.getFullYear()}`; };
const mb = (b) => `${(b / 1048576).toFixed(0)} MB`;

function note(md) {
  // markdown essenziale: elenchi, grassetto, codice
  const inl = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/`(.+?)`/g, "<code>$1</code>");
  const righe = String(md || "").split(/\r?\n/);
  let html = "", lista = false;
  for (const r of righe) {
    const t = r.trim();
    if (/^\*\*Installazione:\*\*/.test(t)) continue;   // gia' spiegato sotto
    if (/^[-*] /.test(t)) { if (!lista) { html += "<ul>"; lista = true; } html += `<li>${inl(t.slice(2))}</li>`; continue; }
    if (lista && /^\s{2,}[-*] /.test(r)) { html += `<li>${inl(r.trim().slice(2))}</li>`; continue; }
    if (lista && /^\s{2,}\S/.test(r)) { html = html.replace(/<\/li>$/, ` ${inl(t)}</li>`); continue; }  // a capo dentro un punto
    if (lista) { html += "</ul>"; lista = false; }
    if (t) html += `<p>${inl(t)}</p>`;
  }
  if (lista) html += "</ul>";
  return html;
}

function scheda(v, ultima) {
  return `<article class="rel ${ultima ? "latest" : "old"}">
    <div class="tag">${ultima ? "Ultima versione" : "Versione precedente"}</div>
    <h3>LogBuoy ${esc(v.versione)}</h3>
    <div class="date">Pubblicata il ${data(v.data)}</div>
    <button class="btn primary" type="button" data-scarica="${esc(v.versione)}">Scarica ${esc(v.versione)} <span class="size">${mb(v.dimensione)}</span></button>
    ${v.note ? `<div class="notes">${note(v.note)}</div>` : ""}
  </article>`;
}

let VERSIONI = [];
async function versioni() {
  const box = $("releases");
  try {
    const r = await fetch("versions.json", { cache: "no-store" });
    if (!r.ok) throw new Error(r.status);
    VERSIONI = (await r.json()).versioni || [];
    if (!VERSIONI.length) { box.innerHTML = `<p class="err">Non c'è ancora una versione pubblicata. Torna tra poco.</p>`; return; }
    box.innerHTML = VERSIONI.slice(0, 2).map((v, i) => scheda(v, i === 0)).join("");
    const u = VERSIONI[0];
    $("heroDownload").textContent = `Scarica LogBuoy ${u.versione}`;
    $("heroDownload").dataset.scarica = u.versione;
    $("heroMeta").textContent = `Per Windows 10 e 11, ${mb(u.dimensione)}. Serve la tua chiave di download.`;
  } catch {
    box.innerHTML = `<p class="err">Non riesco a leggere le versioni in questo momento. Riprova tra qualche minuto.</p>`;
  }
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-scarica]");
  if (!b || !VERSIONI.length) return;
  e.preventDefault();
  apriChiave(VERSIONI.find((v) => v.versione === b.dataset.scarica) || VERSIONI[0]);
});

/* ------------------------------------------------------------------ */
/* chiave di download: verifica, scarica il file cifrato, decifra      */
/* ------------------------------------------------------------------ */
const canonica = (k) => k.toUpperCase().replace(/[^A-Z0-9]/g, "");
const normMail = (m) => m.trim().toLowerCase();
const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const hex = (buf) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, "0")).join("");
async function impronta(m) {
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("LogBuoy|" + normMail(m)))).slice(0, 32);
}
// la chiave del file, sbloccata con chiave personale + mail; null se non valide
async function chiaveFile(v, m, chiave) {
  const acc = v.accesso || {}, voce = (acc.clienti || {})[await impronta(m)];
  if (!voce) return null;
  try {
    const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(`${canonica(chiave)}|${normMail(m)}`), "PBKDF2", false, ["deriveKey"]);
    const kek = await crypto.subtle.deriveKey({ name: "PBKDF2", salt: b64(voce.s), iterations: acc.iterazioni, hash: "SHA-256" }, base,
      { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
    const raw = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64(voce.iv) }, kek, b64(voce.k));
    return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
  } catch { return null; }
}
async function scaricaCifrato(v, avanzamento) {
  const r = await fetch(v.file);
  if (!r.ok || !r.body) throw new Error("download");
  const totale = v.dimensione || Number(r.headers.get("Content-Length")) || 0;
  const lettore = r.body.getReader(), pezzi = [];
  let letti = 0;
  for (;;) {
    const { done, value } = await lettore.read();
    if (done) break;
    pezzi.push(value); letti += value.length;
    if (totale) avanzamento(Math.min(99, Math.round((letti / totale) * 100)));
  }
  const tutto = new Uint8Array(letti);
  let p = 0; for (const c of pezzi) { tutto.set(c, p); p += c.length; }
  return tutto;
}
async function decifra(buf, k) {
  if (new TextDecoder().decode(buf.slice(0, 4)) !== "LBK2") throw new Error("formato");
  return crypto.subtle.decrypt({ name: "AES-GCM", iv: buf.slice(4, 16) }, k, buf.subarray(16));
}

let versioneScelta = null, occupato = false;
function apriChiave(v) {
  versioneScelta = v;
  $("keyTitle").textContent = `Scarica LogBuoy ${v.versione}`;
  $("keyErr").textContent = ""; $("keyState").textContent = ""; $("keyBar").hidden = true;
  let m = "", k = "";
  try { m = localStorage.getItem("lb-mail") || ""; k = localStorage.getItem("lb-chiave") || ""; } catch {}
  $("mailInput").value = m; $("keyInput").value = k;
  $("keyBox").hidden = false; document.body.style.overflow = "hidden";
  setTimeout(() => (m ? $("keyInput") : $("mailInput")).focus(), 30);
}
function chiudiChiave() { if (occupato) return; $("keyBox").hidden = true; document.body.style.overflow = ""; }
$("keyClose").addEventListener("click", chiudiChiave);
$("keyBox").addEventListener("click", (e) => { if (e.target === $("keyBox")) chiudiChiave(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("keyBox").hidden) chiudiChiave(); });
$("keyForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (occupato) return;
  const v = versioneScelta, m = $("mailInput").value.trim(), chiave = $("keyInput").value.trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m)) { $("keyErr").textContent = "Inserisci la tua mail."; $("mailInput").focus(); return; }
  if (canonica(chiave).length < 6) { $("keyErr").textContent = "Inserisci la tua chiave di download."; $("keyInput").focus(); return; }
  occupato = true; $("keyGo").disabled = true; $("keyErr").textContent = "";
  try {
    $("keyState").textContent = "Controllo mail e chiave…";
    const k = await chiaveFile(v, m, chiave);
    if (!k) {
      $("keyErr").textContent = "Mail o chiave non corrette. Usa la mail con cui ti sei registrato e la chiave che ti è stata data.";
      $("keyState").textContent = ""; $("keyInput").select(); return;
    }
    try { localStorage.setItem("lb-mail", m); localStorage.setItem("lb-chiave", chiave); } catch {}
    $("keyBar").hidden = false; $("keyFill").style.width = "0%";
    const buf = await scaricaCifrato(v, (pc) => { $("keyState").textContent = `Scarico… ${pc}%`; $("keyFill").style.width = pc + "%"; });
    $("keyState").textContent = "Sblocco il file…";
    const exe = await decifra(buf, k);
    const url = URL.createObjectURL(new Blob([exe], { type: "application/octet-stream" }));
    const a = document.createElement("a"); a.href = url; a.download = v.nome_exe || `LogBuoy-Setup-${v.versione}.exe`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    $("keyFill").style.width = "100%";
    $("keyState").textContent = `Fatto: ${a.download} è nei tuoi download.`;
  } catch {
    $("keyErr").textContent = "Il download non è riuscito. Controlla la connessione e riprova.";
    $("keyState").textContent = "";
  } finally {
    occupato = false; $("keyGo").disabled = false;
  }
});

/* ------------------------------------------------------------------ */
/* password facoltativa (config.js: passwordSha256)                    */
/* ------------------------------------------------------------------ */
async function sha256(s) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
function avvia() { versioni(); }
if (CFG.passwordSha256 && sessionStorage.getItem("lb-ok") !== CFG.passwordSha256) {
  const gate = $("gate");
  gate.hidden = false;
  document.body.style.overflow = "hidden";
  $("gatePw").focus();
  $("gateForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (await sha256($("gatePw").value) === CFG.passwordSha256.toLowerCase()) {
      try { sessionStorage.setItem("lb-ok", CFG.passwordSha256); } catch {}
      gate.hidden = true; document.body.style.overflow = ""; avvia();
    } else {
      $("gateErr").textContent = "Password non corretta.";
      $("gatePw").select();
    }
  });
} else {
  avvia();
}
