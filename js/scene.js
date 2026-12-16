// LogBuoy: la discesa. Superficie con il pedagno, poi giu' lungo la sagola fino al fondale.
// La profondita' arriva da site.js (evento "lb-depth") ed e' legata allo scorrimento.
import * as THREE from "./three.module.min.js";

const canvas = document.getElementById("mare");
const riduci = matchMedia("(prefers-reduced-motion: reduce)").matches;
const piccolo = matchMedia("(max-width: 820px)").matches;

function webglOk() {
  try { const c = document.createElement("canvas"); return !!c.getContext("webgl2"); } catch { return false; }
}
if (!webglOk()) {
  document.documentElement.classList.add("no-3d");
} else {
  try { avvia(); } catch (e) { console.error(e); document.documentElement.classList.add("no-3d"); }
}

function avvia() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !piccolo, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, piccolo ? 1.25 : 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 900);
  const FONDO = -44;

  // ---------- colori ----------
  const C = {
    cieloBasso: new THREE.Color("#BFDDE8"), cieloAlto: new THREE.Color("#2F82A8"),
    nebbiaAria: new THREE.Color("#B7D7E2"),
    acquaChiara: new THREE.Color("#2C8FA6"), acquaMedia: new THREE.Color("#0E4A60"), acquaScura: new THREE.Color("#041A26"),
  };
  scene.fog = new THREE.FogExp2(C.nebbiaAria.clone(), 0.0022);

  // ---------- cielo ----------
  const cielo = new THREE.Mesh(
    new THREE.SphereGeometry(600, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { basso: { value: C.cieloBasso }, alto: { value: C.cieloAlto } },
      vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
      fragmentShader: `uniform vec3 basso; uniform vec3 alto; varying vec3 vP;
        void main(){ float h = clamp(normalize(vP).y*1.6, 0., 1.); gl_FragColor = vec4(mix(basso, alto, pow(h,.7)), 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
  );
  scene.add(cielo);

  // ---------- luci ----------
  const emi = new THREE.HemisphereLight("#E6F4F8", "#0B2A35", 1.25);
  scene.add(emi);
  const sole = new THREE.DirectionalLight("#FFF4E2", 2.2);
  sole.position.set(-20, 40, 12);
  scene.add(sole);

  // ---------- onde (stessa formula in JS e nello shader) ----------
  const ONDE = [
    [0.18, 0.35, 0.8, 1.0, 0.25], // ampiezza, frequenza, velocita', dirX, dirZ
    [0.10, 0.62, 1.3, -0.4, 1.0],
    [0.06, 1.15, 1.9, 0.9, -0.6],
  ];
  function onda(x, z, t) {
    let y = 0;
    for (const [a, f, v, dx, dz] of ONDE) {
      const l = Math.hypot(dx, dz);
      y += a * Math.sin((x * dx / l + z * dz / l) * f + t * v);
    }
    return y;
  }
  const glslOnde = ONDE.map(([a, f, v, dx, dz]) => {
    const l = Math.hypot(dx, dz), ux = (dx / l).toFixed(4), uz = (dz / l).toFixed(4);
    return `{ float k = (p.x*${ux} + p.y*${uz})*${f.toFixed(3)} + t*${v.toFixed(3)};
             y += ${a.toFixed(3)}*sin(k); float c = ${a.toFixed(3)}*${f.toFixed(3)}*cos(k);
             gx += c*${ux}; gz += c*${uz}; }`;
  }).join("\n");

  // ---------- superficie ----------
  const seg = piccolo ? 90 : 160;
  const acqua = new THREE.Mesh(
    new THREE.PlaneGeometry(420, 420, seg, seg),
    new THREE.ShaderMaterial({
      side: THREE.DoubleSide, transparent: true, fog: false,
      uniforms: {
        t: { value: 0 }, sole: { value: sole.position.clone().normalize() },
        nebbia: { value: new THREE.Color() }, densita: { value: 0.004 },
        profondo: { value: new THREE.Color("#0C566E") }, riflesso: { value: new THREE.Color("#9CCBDB") },
      },
      vertexShader: `uniform float t; varying vec3 vW; varying vec3 vN;
        void main(){
          vec3 pos = position; vec2 p = vec2(pos.x, -pos.y); float y = 0., gx = 0., gz = 0.;
          ${glslOnde}
          pos.z = y;
          vN = normalize(vec3(-gx, 1., -gz));
          vec4 w = modelMatrix * vec4(pos,1.); vW = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: `uniform vec3 sole; uniform vec3 nebbia; uniform float densita; uniform vec3 profondo; uniform vec3 riflesso;
        varying vec3 vW; varying vec3 vN;
        void main(){
          vec3 n = normalize(vN);
          vec3 v = normalize(cameraPosition - vW);
          float d = length(cameraPosition - vW);
          vec3 col; float alpha = 1.;
          if (cameraPosition.y > 0.) {
            float fres = pow(1. - max(dot(n, v), 0.), 2.2);
            col = mix(profondo, riflesso, clamp(fres*1.15, 0., 1.));
            float spec = pow(max(dot(reflect(-sole, n), v), 0.), 140.);
            col += vec3(1.,.95,.85) * spec * 1.6;
            alpha = .96;
          } else {
            // da sotto: la "finestra" luminosa sopra di te; di lato sfuma nel colore dell'acqua
            float su = clamp(dot(vec3(0.,1.,0.), -v) , 0., 1.);
            col = mix(nebbia*1.15, vec3(.80,.94,.97), smoothstep(.45, .97, su));
            col += vec3(.9,.97,1.) * pow(max(dot(n, normalize(sole)), 0.), 40.) * .25 * su;
          }
          float f = 1. - exp(-densita*densita*d*d);
          gl_FragColor = vec4(mix(col, nebbia, f), alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
  );
  acqua.rotation.x = -Math.PI / 2;
  scene.add(acqua);

  // ---------- pedagno ----------
  const pedagno = new THREE.Group();
  const arancio = new THREE.MeshStandardMaterial({ color: "#EE5F1B", roughness: 0.45, metalness: 0.0 });
  const corpo = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 2.3, 10, 24), arancio);
  pedagno.add(corpo);
  const fascia = new THREE.Mesh(new THREE.CylinderGeometry(0.352, 0.352, 0.24, 32, 1, true),
    new THREE.MeshStandardMaterial({ color: "#F4F8F9", roughness: 0.3, side: THREE.DoubleSide }));
  fascia.position.y = 0.78;
  pedagno.add(fascia);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.22, 20),
    new THREE.MeshStandardMaterial({ color: "#7A2E0A", roughness: 0.7 }));
  base.position.y = -1.55;
  pedagno.add(base);
  scene.add(pedagno);
  const PX = piccolo ? 1.25 : 2.9, PZ = piccolo ? 1.5 : 0;

  // ---------- sagola fino al fondale ----------
  const fondoSagola = new THREE.Vector3(PX + 1.4, FONDO + 0.6, PZ - 1.2);
  const curva = new THREE.CatmullRomCurve3([
    new THREE.Vector3(PX, -1.6, PZ),
    new THREE.Vector3(PX + 0.25, -10, PZ - 0.2),
    new THREE.Vector3(PX + 0.6, -22, PZ - 0.5),
    new THREE.Vector3(PX + 1.0, -33, PZ - 0.9),
    fondoSagola,
  ]);
  const sagola = new THREE.Mesh(new THREE.TubeGeometry(curva, 120, 0.028, 6, false),
    new THREE.MeshStandardMaterial({ color: "#E9F1F3", roughness: 0.8, emissive: "#3A6E7C", emissiveIntensity: 0.25 }));
  scene.add(sagola);
  // mulinello sul fondo
  const mulinello = new THREE.Group();
  const ruota = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.16, 28), arancio);
  ruota.rotation.z = Math.PI / 2;
  mulinello.add(ruota);
  const mozzo = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.3, 16), new THREE.MeshStandardMaterial({ color: "#2B3B42" }));
  mozzo.rotation.z = Math.PI / 2;
  mulinello.add(mozzo);
  mulinello.position.copy(fondoSagola).add(new THREE.Vector3(0, -0.15, 0));
  mulinello.rotation.y = 0.6;
  scene.add(mulinello);

  // ---------- fondale ----------
  const gFondo = new THREE.PlaneGeometry(260, 260, 80, 80);
  const pos = gFondo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i);
    pos.setZ(i, Math.sin(x * 0.12) * 0.7 + Math.cos(y * 0.09 + x * 0.05) * 0.9 + Math.sin(x * 0.7 + y * 0.6) * 0.12);
  }
  gFondo.computeVertexNormals();
  const fondo = new THREE.Mesh(gFondo, new THREE.MeshStandardMaterial({ color: "#5E7F7C", roughness: 1 }));
  fondo.rotation.x = -Math.PI / 2;
  fondo.position.y = FONDO;
  scene.add(fondo);
  // qualche roccia
  const matRoccia = new THREE.MeshStandardMaterial({ color: "#3E5A5C", roughness: 1, flatShading: true });
  const rocce = [[-3, -4, 2.2], [5.5, -6, 1.6], [-7, -9, 2.8], [2, -10, 1.2], [9, -3, 2.0], [-1, -2.5, 0.7]];
  for (const [x, z, s] of rocce) {
    const r = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 1), matRoccia);
    r.scale.set(1, 0.55, 0.9);
    r.position.set(x, FONDO + s * 0.25, z);
    r.rotation.set(Math.random(), Math.random() * 6, Math.random());
    scene.add(r);
  }

  // ---------- raggi di luce ----------
  const tex = (() => {
    const c = document.createElement("canvas"); c.width = 64; c.height = 256;
    const g = c.getContext("2d");
    const v = g.createLinearGradient(0, 0, 0, 256);
    v.addColorStop(0, "rgba(255,255,255,1)"); v.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = v; g.fillRect(0, 0, 64, 256);
    g.globalCompositeOperation = "destination-in";
    const h = g.createLinearGradient(0, 0, 64, 0);
    h.addColorStop(0, "rgba(0,0,0,0)"); h.addColorStop(.5, "rgba(0,0,0,1)"); h.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = h; g.fillRect(0, 0, 64, 256);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const raggi = [];
  const nRaggi = piccolo ? 6 : 10;
  for (let i = 0; i < nRaggi; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: tex, color: "#CFF3FA", transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    const w = 1.5 + Math.random() * 3, h = 26 + Math.random() * 14;
    m.scale.set(w, h, 1);
    m.position.set(-10 + Math.random() * 22, -h / 2 - 0.3, -6 + Math.random() * 7);
    m.userData = { fase: Math.random() * 6, base: 0.10 + Math.random() * 0.12, x0: m.position.x };
    scene.add(m); raggi.push(m);
  }

  // ---------- bolle ----------
  const nBolle = piccolo ? 70 : 150;
  const bolle = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8),
    new THREE.MeshStandardMaterial({ color: "#E2F6FA", roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.55, emissive: "#6FB9C9", emissiveIntensity: 0.25 }),
    nBolle);
  const datiBolle = [];
  const tmp = new THREE.Object3D();
  function nuovaBolla(b, sotto) {
    const vicino = Math.random() < 0.55;
    b.x = vicino ? PX + 0.6 + (Math.random() - 0.5) * 2 : -9 + Math.random() * 18;
    b.z = vicino ? PZ - 0.6 + (Math.random() - 0.5) * 2 : -7 + Math.random() * 8;
    b.y = sotto ? FONDO + Math.random() * 3 : FONDO + Math.random() * (Math.abs(FONDO) - 1);
    b.r = 0.03 + Math.random() * 0.09;
    b.v = 0.7 + Math.random() * 1.2 + b.r * 6;
    b.f = Math.random() * 6;
  }
  for (let i = 0; i < nBolle; i++) { const b = {}; nuovaBolla(b, false); datiBolle.push(b); }
  scene.add(bolle);

  // ---------- particelle in sospensione ----------
  const nNeve = piccolo ? 700 : 1800;
  const gNeve = new THREE.BufferGeometry();
  const pn = new Float32Array(nNeve * 3);
  for (let i = 0; i < nNeve; i++) {
    pn[i * 3] = -16 + Math.random() * 32;
    pn[i * 3 + 1] = FONDO + Math.random() * (Math.abs(FONDO) - 0.5);
    pn[i * 3 + 2] = -14 + Math.random() * 22;
  }
  gNeve.setAttribute("position", new THREE.BufferAttribute(pn, 3));
  const neve = new THREE.Points(gNeve, new THREE.PointsMaterial({ color: "#D7EEF2", size: 0.045, transparent: true, opacity: 0.55, depthWrite: false }));
  scene.add(neve);

  // ---------- profondita' e telecamera ----------
  let obiettivo = -2.6, prof = -2.6;  // negativo = sopra l'acqua
  window.addEventListener("lb-depth", (e) => { obiettivo = e.detail; if (riduci) disegna(0); });

  function ridimensiona() {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w / h < 0.8 ? 62 : 48;
    camera.updateProjectionMatrix();
  }
  addEventListener("resize", ridimensiona);
  ridimensiona();

  const tmpCol = new THREE.Color();
  let t = 0, ultimo = performance.now(), attivo = true;
  document.addEventListener("visibilitychange", () => { attivo = !document.hidden; if (attivo) { ultimo = performance.now(); requestAnimationFrame(ciclo); } });

  function disegna(dt) {
    if (!riduci) t += dt;
    prof += (obiettivo - prof) * Math.min(1, dt * 5 || 1);
    const sotto = prof > 0.05;
    document.documentElement.classList.toggle("under", prof > 0.6);

    // telecamera
    const cy = -prof;
    camera.position.set(0, cy, piccolo ? 11 : 9);
    const guardaGiu = sotto ? 0.9 + Math.min(1, prof / 40) * 1.8 : 0.55;
    camera.lookAt(piccolo ? 0.3 : 0.6, cy - guardaGiu, 0);

    // ambiente: colori e nebbia
    const k = THREE.MathUtils.clamp(prof / 40, 0, 1);
    if (sotto) {
      tmpCol.copy(C.acquaChiara).lerp(C.acquaMedia, Math.min(1, k * 1.8)).lerp(C.acquaScura, Math.max(0, (k - 0.45) / 0.55));
      scene.fog.color.copy(tmpCol);
      scene.fog.density = 0.045 + k * 0.03;
      renderer.setClearColor(tmpCol);
      sole.intensity = 2.2 * (1 - k * 0.8);
      emi.intensity = 1.25 * (1 - k * 0.55);
    } else {
      scene.fog.color.copy(C.nebbiaAria);
      scene.fog.density = 0.0022;
      sole.intensity = 2.2; emi.intensity = 1.25;
    }
    cielo.visible = !sotto;
    acqua.material.uniforms.t.value = t;
    acqua.material.uniforms.nebbia.value.copy(scene.fog.color);
    acqua.material.uniforms.densita.value = scene.fog.density;

    // pedagno che galleggia sull'onda
    const yOnda = onda(PX, PZ, t);
    const inclX = (onda(PX + 0.6, PZ, t) - onda(PX - 0.6, PZ, t)) * 0.6;
    const inclZ = (onda(PX, PZ + 0.6, t) - onda(PX, PZ - 0.6, t)) * 0.6;
    pedagno.position.set(PX, yOnda + 0.55, PZ);
    pedagno.rotation.set(inclZ + 0.03, 0.4, -inclX + 0.17);

    // raggi
    for (const r of raggi) {
      const u = r.userData;
      r.material.opacity = sotto ? u.base * (0.75 + 0.25 * Math.sin(t * 0.6 + u.fase)) * Math.max(0, 1 - k * 1.25) : 0;
      r.position.x = u.x0 + Math.sin(t * 0.15 + u.fase) * 0.6;
      r.lookAt(camera.position.x, r.position.y, camera.position.z);
      r.rotation.z = Math.sin(t * 0.2 + u.fase) * 0.06 + 0.12;
    }

    // bolle
    for (let i = 0; i < nBolle; i++) {
      const b = datiBolle[i];
      if (!riduci) b.y += b.v * dt;
      if (b.y > -0.25) nuovaBolla(b, true);
      tmp.position.set(b.x + Math.sin(t * 2 + b.f) * 0.06, b.y, b.z + Math.cos(t * 1.7 + b.f) * 0.06);
      const s = b.r * (1 + Math.max(0, b.y - FONDO) / 60);  // salendo si espandono
      tmp.scale.set(s, s * 0.9, s);
      tmp.updateMatrix();
      bolle.setMatrixAt(i, tmp.matrix);
    }
    bolle.instanceMatrix.needsUpdate = true;
    bolle.visible = sotto || prof > -1;
    neve.visible = sotto;
    if (!riduci) neve.rotation.y = t * 0.01;
    mulinello.children[0].rotation.x = t * 0.2;

    renderer.render(scene, camera);
  }

  function ciclo(ora) {
    if (!attivo) return;
    const dt = Math.min(0.05, (ora - ultimo) / 1000);
    ultimo = ora;
    disegna(dt);
    if (!riduci) requestAnimationFrame(ciclo);
  }
  requestAnimationFrame(ciclo);
}
