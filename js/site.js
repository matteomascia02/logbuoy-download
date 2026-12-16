// LogBuoy: profondita' legata allo scorrimento, versioni da GitHub, password facoltativa.
const CFG = Object.assign({
  repo: "matteomascia02/logbuoy-download",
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

function scheda(rel, ultima) {
  const file = (rel.assets || []).find((a) => /\.(exe|zip)$/i.test(a.name));
  const ver = rel.tag_name.replace(/^v/, "");
  const link = file ? file.browser_download_url : rel.html_url;
  return `<article class="rel ${ultima ? "latest" : "old"}">
    <div class="tag">${ultima ? "Ultima versione" : "Versione precedente"}</div>
    <h3>LogBuoy ${esc(ver)}</h3>
    <div class="date">Pubblicata il ${data(rel.published_at)}</div>
    <a class="btn primary" href="${esc(link)}" ${file ? "download" : ""}>Scarica ${esc(ver)}${file ? ` <span class="size">${mb(file.size)}</span>` : ""}</a>
    ${rel.body ? `<div class="notes">${note(rel.body)}</div>` : ""}
  </article>`;
}

async function versioni() {
  const box = $("releases");
  const pagina = `https://github.com/${CFG.repo}/releases`;
  try {
    const r = await fetch(`https://api.github.com/repos/${CFG.repo}/releases?per_page=10`, { headers: { Accept: "application/vnd.github+json" } });
    if (!r.ok) throw new Error(r.status);
    const tutte = (await r.json()).filter((x) => !x.draft && !x.prerelease)
      .sort((a, b) => new Date(b.published_at) - new Date(a.published_at));
    if (!tutte.length) { box.innerHTML = `<p class="err">Non c'è ancora una versione pubblicata. Torna tra poco.</p>`; return; }
    const [ultima, prec] = tutte;
    box.innerHTML = scheda(ultima, true) + (prec ? scheda(prec, false) : "");
    // pulsante in superficie: scarica direttamente l'ultima
    const file = (ultima.assets || []).find((a) => /\.(exe|zip)$/i.test(a.name));
    const ver = ultima.tag_name.replace(/^v/, "");
    $("heroDownload").textContent = `Scarica LogBuoy ${ver}`;
    if (file) { $("heroDownload").href = file.browser_download_url; $("heroDownload").setAttribute("download", ""); }
    $("heroMeta").textContent = `Per Windows 10 e 11${file ? `, ${mb(file.size)}` : ""}`;
  } catch {
    box.innerHTML = `<p class="err">Non riesco a leggere le versioni in questo momento. Le trovi tutte nella <a href="${pagina}">pagina delle versioni</a>.</p>`;
  }
}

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
