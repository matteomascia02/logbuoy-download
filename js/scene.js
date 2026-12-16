// LogBuoy: la discesa. Superficie con il pedagno, poi giu' lungo la sagola fino al sub sul fondo.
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

  // ---------- il sub, in fondo, con il mulinello in mano ----------
  // Coordinate locali: x lungo il corpo (testa verso x piccola, pinne verso x grande), y = schiena.
  const sub = new THREE.Group();
  const muta = new THREE.MeshStandardMaterial({ color: "#2F4A57", roughness: 0.7 });
  const nero = new THREE.MeshStandardMaterial({ color: "#1D292E", roughness: 0.6 });
  const parte = (geo, mat, x, y, z, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.z = rz; sub.add(m); return m; };
  const tra = (a, b, r, mat) => {   // capsula da un punto a un altro (braccia)
    const d = new THREE.Vector3().subVectors(b, a), l = d.length();
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, Math.max(0.01, l - 2 * r), 6, 12), mat);
    m.position.copy(a).addScaledVector(d, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    sub.add(m); return m;
  };
  // testa, maschera, erogatore
  parte(new THREE.SphereGeometry(0.17, 20, 14), muta, 0.56, -0.04, 0);
  parte(new THREE.BoxGeometry(0.07, 0.13, 0.27), arancio, 0.42, -0.06, 0);
  parte(new THREE.BoxGeometry(0.02, 0.09, 0.21), new THREE.MeshStandardMaterial({ color: "#0B1A22", roughness: 0.1, metalness: 0.5 }), 0.385, -0.06, 0);
  parte(new THREE.CylinderGeometry(0.045, 0.045, 0.09, 12), nero, 0.44, -0.2, 0, Math.PI / 2);
  const bocca = new THREE.Vector3(0.4, -0.22, 0);
  // busto e jacket
  parte(new THREE.CapsuleGeometry(0.26, 0.78, 8, 18), muta, 1.15, 0, 0, Math.PI / 2);
  parte(new THREE.BoxGeometry(0.5, 0.05, 0.54), nero, 1.0, 0.22, 0);
  parte(new THREE.BoxGeometry(0.06, 0.06, 0.56), arancio, 0.82, 0.2, 0);
  // bombola con rubinetteria
  const acciaio = new THREE.MeshStandardMaterial({ color: "#C9D3D6", roughness: 0.35, metalness: 0.6 });
  parte(new THREE.CylinderGeometry(0.14, 0.14, 0.95, 20), acciaio, 1.08, 0.36, 0, Math.PI / 2);
  parte(new THREE.SphereGeometry(0.14, 20, 12), acciaio, 0.605, 0.36, 0);
  parte(new THREE.SphereGeometry(0.14, 20, 12), acciaio, 1.555, 0.36, 0);
  parte(new THREE.CylinderGeometry(0.05, 0.05, 0.14, 12), new THREE.MeshStandardMaterial({ color: "#4A5459", metalness: 0.7, roughness: 0.3 }), 0.55, 0.37, 0, Math.PI / 2);
  // gambe e pinne (le pinne battono piano)
  const pinne = [];
  for (const zz of [-0.13, 0.13]) {
    parte(new THREE.CapsuleGeometry(0.11, 0.72, 6, 12), muta, 1.98, -0.03, zz, Math.PI / 2);
    const caviglia = new THREE.Group();
    caviglia.position.set(2.38, -0.03, zz);
    const pala = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.025, 0.25), nero);
    pala.position.x = 0.3;
    const punta = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.027, 0.25), arancio);
    punta.position.x = 0.53;
    caviglia.add(pala, punta);
    sub.add(caviglia); pinne.push(caviglia);
  }
  // braccia: la destra tiene il mulinello, la sinistra lungo il corpo
  const mano = new THREE.Vector3(0.02, -0.12, -0.24);
  tra(new THREE.Vector3(0.78, -0.08, -0.24), mano, 0.075, muta);
  tra(new THREE.Vector3(0.78, -0.08, 0.24), new THREE.Vector3(1.28, -0.26, 0.3), 0.075, muta);
  const mulinello = new THREE.Group();
  const ruota = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.06, 24), arancio);
  ruota.rotation.x = Math.PI / 2;
  const mozzo = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.1, 12), nero);
  mozzo.rotation.x = Math.PI / 2;
  mulinello.add(ruota, mozzo);
  mulinello.position.copy(mano).add(new THREE.Vector3(-0.08, 0.02, 0));
  sub.add(mulinello);

  // posizione: a destra dei download, con la mano sulla sagola
  // computer: sub a destra della sagola; telefono: a sinistra, girato verso la sagola
  const manoMondo = piccolo ? new THREE.Vector3(PX - 0.2, FONDO + 1.1, PZ + 0.6) : new THREE.Vector3(PX + 1.2, FONDO + 2.6, PZ + 0.8);
  sub.scale.setScalar(piccolo ? 1.0 : 1.45);
  sub.rotation.set(0, piccolo ? Math.PI - 0.55 : 0.62, piccolo ? 0.06 : -0.06);
  sub.updateMatrixWorld();
  const offset = mulinello.position.clone().multiplyScalar(sub.scale.x).applyEuler(sub.rotation);
  sub.position.copy(manoMondo).sub(offset);
  const subY = sub.position.y;
  scene.add(sub);
  sub.updateMatrixWorld();
  // la torcia del sub: illumina lui e il fondale vicino
  const torcia = new THREE.PointLight("#BFEFF7", 9, 7, 1.6);
  torcia.position.copy(manoMondo).add(new THREE.Vector3(0.6, 0.9, 1.2));
  scene.add(torcia);
  const fascio = new THREE.SpotLight("#E8FBFF", 25, 12, 0.45, 0.7, 1.4);
  const testaMondo = sub.localToWorld(new THREE.Vector3(0.45, 0.0, 0));
  fascio.position.copy(testaMondo);
  fascio.target.position.copy(testaMondo).add(new THREE.Vector3(piccolo ? 2.2 : -2.2, -2.6, 0.4));
  scene.add(fascio, fascio.target);

  // ---------- sagola: dal pedagno al mulinello del sub ----------
  const curva = new THREE.CatmullRomCurve3([
    new THREE.Vector3(PX, -1.6, PZ),
    new THREE.Vector3(PX + 0.25, -10, PZ - 0.2),
    new THREE.Vector3(PX + 0.6, -22, PZ - 0.5),
    new THREE.Vector3(piccolo ? PX + 0.3 : PX + 1.0, -33, PZ - 0.3),
    manoMondo,
  ]);
  const sagola = new THREE.Mesh(new THREE.TubeGeometry(curva, 120, 0.028, 6, false),
    new THREE.MeshStandardMaterial({ color: "#E9F1F3", roughness: 0.8, emissive: "#3A6E7C", emissiveIntensity: 0.25 }));
  scene.add(sagola);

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
  const N_SUB = 22, boccaMondo = new THREE.Vector3();
  function nuovaBolla(b, sotto, i = 0) {
    if (i >= nBolle - N_SUB) {   // bolle del sub: partono dall'erogatore
      boccaMondo.copy(bocca); sub.localToWorld(boccaMondo);
      b.x = boccaMondo.x + (Math.random() - 0.5) * 0.12;
      b.z = boccaMondo.z + (Math.random() - 0.5) * 0.12;
      b.y = sotto ? boccaMondo.y - Math.random() * 1.2 : boccaMondo.y + Math.random() * (Math.abs(boccaMondo.y) - 1);
      b.r = 0.025 + Math.random() * 0.06;
      b.v = 0.9 + Math.random() * 1.1;
      b.f = Math.random() * 6;
      return;
    }
    const vicino = Math.random() < 0.55;
    b.x = vicino ? PX + 0.6 + (Math.random() - 0.5) * 2 : -9 + Math.random() * 18;
    b.z = vicino ? PZ - 0.6 + (Math.random() - 0.5) * 2 : -7 + Math.random() * 8;
    b.y = sotto ? FONDO + Math.random() * 3 : FONDO + Math.random() * (Math.abs(FONDO) - 1);
    b.r = 0.03 + Math.random() * 0.09;
    b.v = 0.7 + Math.random() * 1.2 + b.r * 6;
    b.f = Math.random() * 6;
  }
  for (let i = 0; i < nBolle; i++) { const b = {}; nuovaBolla(b, false, i); datiBolle.push(b); }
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
      if (b.y > -0.25) nuovaBolla(b, true, i);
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
    // il sub: galleggia appena e batte le pinne
    sub.position.y = subY + Math.sin(t * 0.7) * 0.05;
    pinne[0].rotation.z = Math.sin(t * 1.5) * 0.3;
    pinne[1].rotation.z = -Math.sin(t * 1.5) * 0.3;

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
