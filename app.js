// Visite de la maison Clarens — 4 niveaux, vues 3D / plan / visite à pied.
// Géométrie : polygones de murs extraits du PDF vectoriel (mètres, échelle 1:100).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';

const NIVEAUX = ['sous-sol', 'rez', 'etage1', 'combles'];
const ALTITUDE = { 'sous-sol': -2.45, rez: 0, etage1: 3.28, combles: 6.46 };
const NOM_NIVEAU = { 'sous-sol': 'Sous-sol', rez: 'Rez-de-chaussée', etage1: '1er étage', combles: 'Combles' };
const OEIL = 1.62;

const conteneur = document.getElementById('vue');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xeef1f4);

const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.05, 600);
const rendu = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
rendu.setPixelRatio(Math.min(devicePixelRatio, 2));
rendu.setSize(innerWidth, innerHeight);
rendu.shadowMap.enabled = true;
rendu.shadowMap.type = THREE.PCFSoftShadowMap;
conteneur.appendChild(rendu.domElement);

const orbite = new OrbitControls(camera, rendu.domElement);
orbite.enableDamping = true;
orbite.dampingFactor = 0.08;
orbite.maxPolarAngle = Math.PI * 0.495;
orbite.minDistance = 3;
orbite.maxDistance = 160;

const marche = new PointerLockControls(camera, rendu.domElement);
scene.add(marche.getObject ? marche.getObject() : camera);

// Safari sur iPad et iPhone n'a pas le verrouillage du pointeur : la visite
// doit alors se faire au doigt (glisser pour regarder, boutons pour marcher).
const pointeurSupporte = typeof document.body.requestPointerLock === 'function'
  && !new URLSearchParams(location.search).has('tactile');   // ?tactile=1 : force la visite au doigt (test)
let enVisite = false;

scene.add(new THREE.HemisphereLight(0xffffff, 0xc2bcb0, 1.25));
const soleil = new THREE.DirectionalLight(0xfff6e8, 1.15);
soleil.position.set(30, 48, 20);
soleil.castShadow = true;
soleil.shadow.mapSize.set(2048, 2048);
Object.assign(soleil.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 160 });
soleil.shadow.camera.updateProjectionMatrix();
soleil.shadow.bias = -0.0005;
scene.add(soleil);
const remplissage = new THREE.DirectionalLight(0xdfe8f5, 0.45);
remplissage.position.set(-26, 24, -28);
scene.add(remplissage);

const matMur = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 });
const matDalle = new THREE.MeshStandardMaterial({ color: 0xefeae1, roughness: 0.98, metalness: 0 });
const matPlafond = new THREE.MeshStandardMaterial({ color: 0xf6f4f0, roughness: 1, metalness: 0, side: THREE.DoubleSide });
const matAretes = new THREE.LineBasicMaterial({ color: 0xc9c2b6, transparent: true, opacity: 0.5 });

let niveaux = {};            // { nom: {donnees, groupe, altitude, murs} }
let reference = null;        // origine commune (celle du rez)
let hauteurMurs = 2.6;
let niveauActif = 'rez';
let mode = '3d';             // 3d | plan | visite
let pret = false;
let planDistance = 40;

const formes = {};           // cache des Shape THREE
const shape = (ring) => {
  const s = new THREE.Shape();
  ring.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  s.closePath();
  return s;
};

function decale(anneaux, dx, dy) {
  return anneaux.map((r) => r.map(([x, y]) => [x + dx, y + dy]));
}

function construireNiveau(nom, d) {
  const alt = ALTITUDE[nom];
  const dx = d.origine[0] - reference[0];
  const dy = d.origine[1] - reference[1];
  const groupe = new THREE.Group();
  groupe.position.y = alt;

  // dalle
  if (d.dalle && d.dalle.length) {
    const forme = shape(decale([d.dalle[0]], dx, dy)[0]);
    for (const trou of d.dalle.slice(1)) forme.holes.push(shape(decale([trou], dx, dy)[0]));
    const g = new THREE.ExtrudeGeometry(forme, { depth: 0.18, bevelEnabled: false, curveSegments: 1 });
    const m = new THREE.Mesh(g, matDalle);
    m.rotation.x = -Math.PI / 2;
    m.position.y = -0.18;
    m.receiveShadow = true;
    groupe.add(m);
  }

  // murs
  const murs = new THREE.Group();
  murs.name = 'murs';
  for (const poly of d.murs) {
    const anneaux = decale(poly, dx, dy);
    const forme = shape(anneaux[0]);
    for (let i = 1; i < anneaux.length; i++) forme.holes.push(shape(anneaux[i]));
    const g = new THREE.ExtrudeGeometry(forme, { depth: hauteurMurs, bevelEnabled: false, curveSegments: 1 });
    const m = new THREE.Mesh(g, matMur);
    m.castShadow = true; m.receiveShadow = true;
    m.rotation.x = -Math.PI / 2;
    murs.add(m);
    const a = new THREE.LineSegments(new THREE.EdgesGeometry(g, 28), matAretes);
    a.rotation.x = -Math.PI / 2;
    murs.add(a);

    // faces supérieures teintées : on voit l'épaisseur des murs en vue de dessus
    const cap = new THREE.ShapeGeometry(forme);
    const mc = new THREE.Mesh(cap, new THREE.MeshStandardMaterial({ color: 0xded7cb, roughness: 1 }));
    mc.rotation.x = -Math.PI / 2;
    mc.position.y = hauteurMurs + 0.001;
    mc.name = 'chapeau';
    murs.add(mc);
  }
  groupe.add(murs);

  // plafond translucide : donne la hauteur des pièces en visite
  const plafond = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), matPlafond.clone());
  plafond.visible = false;
  groupe.add(plafond);

  // étiquettes
  const noms = new THREE.Group();
  for (const p of d.pieces) {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = 'rgba(255,255,255,.88)';
    ctx.beginPath(); ctx.roundRect(6, 30, 500, 196, 24); ctx.fill();
    ctx.strokeStyle = 'rgba(29,34,38,.12)'; ctx.lineWidth = 3; ctx.stroke();
    ctx.textAlign = 'center'; ctx.fillStyle = '#1d2226';
    ctx.font = `600 ${p.nom.length > 16 ? 38 : 46}px -apple-system, "Segoe UI", Roboto, Arial`;
    ctx.fillText(p.nom, 256, 122);
    ctx.fillStyle = '#6b7480';
    ctx.font = '400 36px -apple-system, "Segoe UI", Roboto, Arial';
    const l = [];
    if (p.surface) l.push(`${p.surface.toString().replace('.', ',')} m²`);
    if (p.hauteur) l.push(`h ${p.hauteur.toString().replace('.', ',')} m`);
    ctx.fillText(l.join(' · '), 256, 176);
    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
    sp.scale.set(2.4, 1.2, 1);
    sp.position.set(p.x + dx, 1.7, -(p.y + dy));
    sp.renderOrder = 10;
    noms.add(sp);
  }
  groupe.add(noms);

  groupe.visible = false;
  scene.add(groupe);
  return { donnees: d, groupe, murs, noms, dx, dy, altitude: alt };
}

function appliquerHauteur(h) {
  hauteurMurs = h;
  for (const nom of Object.keys(niveaux)) {
    const n = niveaux[nom];
    const ancien = n.murs;
    const parent = n.groupe;
    parent.remove(ancien);
    ancien.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    const reconstruit = construireMursSeul(nom, n.donnees, n.dx, n.dy);
    parent.add(reconstruit);
    n.murs = reconstruit;
  }
}

function construireMursSeul(nom, d, dx, dy) {
  const murs = new THREE.Group();
  murs.name = 'murs';
  for (const poly of d.murs) {
    const anneaux = decale(poly, dx, dy);
    const forme = shape(anneaux[0]);
    for (let i = 1; i < anneaux.length; i++) forme.holes.push(shape(anneaux[i]));
    const g = new THREE.ExtrudeGeometry(forme, { depth: hauteurMurs, bevelEnabled: false, curveSegments: 1 });
    const m = new THREE.Mesh(g, matMur);
    m.castShadow = true; m.receiveShadow = true;
    m.rotation.x = -Math.PI / 2;
    murs.add(m);
    const a = new THREE.LineSegments(new THREE.EdgesGeometry(g, 28), matAretes);
    a.rotation.x = -Math.PI / 2;
    murs.add(a);
    const cap = new THREE.ShapeGeometry(forme);
    const mc = new THREE.Mesh(cap, new THREE.MeshStandardMaterial({ color: 0xded7cb, roughness: 1 }));
    mc.rotation.x = -Math.PI / 2;
    mc.position.y = hauteurMurs + 0.001;
    murs.add(mc);
  }
  return murs;
}

// --- collisions : point dans un polygone de mur ---
function dansPolygone(x, y, anneaux) {
  const [ext, ...trous] = anneaux;
  if (!dedans(x, y, ext)) return false;
  for (const t of trous) if (dedans(x, y, t)) return false;
  return true;
}
function dedans(x, y, ring) {
  let dedansFlag = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dedansFlag = !dedansFlag;
  }
  return dedansFlag;
}
function libre(x, z) {
  const n = niveaux[niveauActif];
  if (!n) return true;
  const px = x - n.dx, py = -(z) - n.dy;
  for (const poly of n.donnees.murs) if (dansPolygone(px, py, poly)) return false;
  return true;
}

// --- chargement ---
const info = document.getElementById('info');
Promise.all(NIVEAUX.map((n) => fetch(`./data/modele-${n}.json`).then((r) => r.json())))
  .then((liste) => {
    liste.forEach((d, i) => { niveaux[NIVEAUX[i]] = d; });
    reference = niveaux.rez.origine;
    for (const nom of NIVEAUX) niveaux[nom] = construireNiveau(nom, niveaux[nom]);
    construireSol();
    const qp = new URLSearchParams(location.search);
    afficherNiveau(qp.get('niveau') || 'rez');
    const vue = qp.get('vue') || '3d';
    cadrer(vue === 'plan' ? 'plan' : '3d');
    if (vue === 'plan') { mode = 'plan'; btnPlan.classList.add('actif'); btn3d.classList.remove('actif'); }
    if (vue === 'interieur') {
      mode = 'visite'; orbite.enabled = false;
      btnVisite.classList.add('actif'); btn3d.classList.remove('actif');
      const n = niveaux[niveauActif];
      const entree = n.donnees.pieces.find((p) => /ENTRÉE|HALL/i.test(p.nom)) || n.donnees.pieces[0];
      const grande = n.donnees.pieces.slice().sort((a, b) => (b.surface || 0) - (a.surface || 0))[0];
      for (const k of NIVEAUX) if (niveaux[k]) niveaux[k].noms.visible = false;
      camera.up.set(0, 1, 0);
      camera.position.set(entree.x + n.dx, ALTITUDE[niveauActif] + OEIL, -(entree.y + n.dy));
      camera.lookAt(grande.x + n.dx, ALTITUDE[niveauActif] + OEIL, -(grande.y + n.dy));
      document.getElementById('aide').textContent = 'vue à hauteur d\'œil';
      // même règle qu'au clic sur « Visite » : sans verrouillage du pointeur,
      // on passe à la marche au doigt
      if (!pointeurSupporte) {
        enVisite = true;
        const pad = document.getElementById('pas');
        if (pad) pad.style.display = 'grid';
        const dir = new THREE.Vector3();
        camera.getWorldDirection(dir);
        lacet = Math.atan2(-dir.x, -dir.z);
        tangage = Math.asin(Math.max(-1, Math.min(1, dir.y)));
        document.getElementById('aide').textContent = 'glisse pour regarder · boutons pour marcher';
      }
    }
    pret = true;
    window.__pret = true;
  });

function construireSol() {
  const b = niveaux.rez.donnees.bbox;
  const r = Math.max(b[2] - b[0], b[3] - b[1]) * 3;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(r, r),
    new THREE.MeshStandardMaterial({ color: 0xd9dee3, roughness: 1 }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = ALTITUDE['sous-sol'] - 0.2;
  m.receiveShadow = true;
  scene.add(m);
}

function afficherNiveau(nom) {
  niveauActif = nom;
  for (const k of NIVEAUX) if (niveaux[k]) niveaux[k].groupe.visible = (k === nom);
  document.querySelectorAll('.niveaux button').forEach((b) =>
    b.classList.toggle('actif', b.dataset.niv === nom));
  const d = niveaux[nom].donnees;
  const int = d.pieces.filter((p) => !p.nom.includes('TERRASSE'));
  const ter = d.pieces.filter((p) => p.nom.includes('TERRASSE'));
  const sInt = int.reduce((s, p) => s + (p.surface || 0), 0);
  const sTer = ter.reduce((s, p) => s + (p.surface || 0), 0);
  const alt = ALTITUDE[nom];
  info.innerHTML = `<b>${NOM_NIVEAU[nom]}</b> · altitude ${alt === 0 ? '±0,00' : (alt > 0 ? '+' : '') + alt.toString().replace('.', ',') + ' m'}<br>` +
    `<b>${int.length} pièces · ${sInt.toFixed(1).replace('.', ',')} m²</b>` +
    (sTer ? ` + ${sTer.toFixed(1).replace('.', ',')} m² de terrasses` : '') +
    `<br>${d.murs.length} blocs de mur · dalle ${d.surface_dalle.toString().replace('.', ',')} m²`;
  if (mode === 'plan') cadrer('plan');
}

function distanceVue() {
  const b = niveaux[niveauActif].donnees.bbox;
  const diag = Math.hypot(b[2] - b[0], b[3] - b[1]);
  return (diag / (2 * Math.tan((camera.fov * Math.PI) / 360))) * 1.05;
}

function cadrer(vue) {
  const d = distanceVue();
  const y = ALTITUDE[niveauActif];
  if (vue === 'plan') {
    // vue du dessus franche : OrbitControls ne sait pas viser le zénith,
    // on pilote donc la caméra à la main et la molette règle la distance
    orbite.enabled = false;
    planDistance = d;
    soleil.position.set(2, 60, 3);          // soleil au zénith : peu d'ombre en plan
    soleil.intensity = 0.55;
    camera.up.set(0, 0, -1);
    camera.position.set(0, y + d, 0);
    camera.lookAt(0, y, 0);
  } else {
    orbite.enabled = true;
    soleil.position.set(30, 48, 20);        // soleil rasant pour la vue 3D
    soleil.intensity = 1.15;
    camera.up.set(0, 1, 0);
    camera.position.set(d * 0.34, y + d * 0.78, d * 0.60);
    orbite.target.set(0, y + 0.5, 0);
    orbite.update();
  }
}

// --- interface ---
document.querySelectorAll('.niveaux button').forEach((b) =>
  b.addEventListener('click', () => { if (pret) afficherNiveau(b.dataset.niv); }));

const curseur = document.getElementById('hauteur');
const valH = document.getElementById('valH');
curseur.addEventListener('input', () => {
  valH.textContent = parseFloat(curseur.value).toFixed(2).replace('.', ',');
  if (pret) appliquerHauteur(parseFloat(curseur.value));
});

document.getElementById('noms').addEventListener('change', (e) => {
  for (const k of NIVEAUX) if (niveaux[k]) niveaux[k].noms.visible = e.target.checked;
});
document.getElementById('rotation').addEventListener('change', (e) => {
  orbite.autoRotate = e.target.checked;
  orbite.autoRotateSpeed = 0.7;
});

const btn3d = document.getElementById('btn3d');
const btnPlan = document.getElementById('btnDessus');
const btnVisite = document.getElementById('btnVisite');
const voile = document.getElementById('voile');
const cible = document.getElementById('cible');
const aide = document.getElementById('aide');
// consigne adaptée à l'appareil : le pincement à deux doigts remplace la molette
if (matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window) {
  aide.textContent = 'glisser pour tourner · deux doigts pour zoomer';
}

function sortirVisite() {
  mode = '3d'; orbite.enabled = true; enVisite = false;
  const pad = document.getElementById('pas');
  if (pad) pad.style.display = 'none';
  if (loupe) loupe.style.display = 'flex';
  btnVisite.classList.remove('actif'); btn3d.classList.add('actif');
  cible.style.display = 'none'; voile.style.display = 'none';
  aide.textContent = 'glisser pour tourner · molette pour zoomer';
  for (const k of NIVEAUX) if (niveaux[k]) niveaux[k].noms.visible = document.getElementById('noms').checked;
  cadrer('3d');
}

btn3d.addEventListener('click', () => {
  if (marche.isLocked) marche.unlock();
  enVisite = false;
  if (loupe) loupe.style.display = 'flex';
  const pad = document.getElementById('pas');
  if (pad) pad.style.display = 'none';
  cible.style.display = 'none';
  mode = '3d'; btn3d.classList.add('actif'); btnPlan.classList.remove('actif'); btnVisite.classList.remove('actif');
  orbite.enabled = true; cadrer('3d');
  aide.textContent = 'glisser pour tourner · molette pour zoomer';
});
btnPlan.addEventListener('click', () => {
  if (marche.isLocked) marche.unlock();
  enVisite = false;
  if (loupe) loupe.style.display = 'flex';
  const pad = document.getElementById('pas');
  if (pad) pad.style.display = 'none';
  cible.style.display = 'none';
  mode = 'plan'; btnPlan.classList.add('actif'); btn3d.classList.remove('actif'); btnVisite.classList.remove('actif');
  orbite.enabled = true; cadrer('plan');
  aide.textContent = 'vue du dessus · molette pour zoomer';
});
btnVisite.addEventListener('click', () => {
  mode = 'visite'; orbite.enabled = false; btnVisite.classList.add('actif'); btn3d.classList.remove('actif'); btnPlan.classList.remove('actif');
  voile.style.display = 'flex';
});

voile.addEventListener('click', () => {
  voile.style.display = 'none';
  cible.style.display = 'block';
  aide.textContent = 'Z Q S D pour marcher · Échap pour sortir';
  const n = niveaux[niveauActif];
  const entree = n.donnees.pieces.find((p) => /ENTRÉE|HALL/i.test(p.nom)) || n.donnees.pieces[0];
  const grande = n.donnees.pieces.slice().sort((a, b) => (b.surface || 0) - (a.surface || 0))[0];
  const y = ALTITUDE[niveauActif];
  for (const k of NIVEAUX) if (niveaux[k]) niveaux[k].noms.visible = false;
  camera.up.set(0, 1, 0);
  camera.position.set(entree.x + n.dx, y + OEIL, -(entree.y + n.dy));
  camera.lookAt(grande.x + n.dx, y + OEIL, -(grande.y + n.dy));
  if (pointeurSupporte) {
    if (loupe) loupe.style.display = 'none';
    marche.lock();
  } else {
    entrerVisiteTactile();
  }
});

marche.addEventListener('unlock', () => {
  if (mode === 'visite') { cible.style.display = 'none'; sortirVisite(); }
});

// --- déplacement à pied ---
const touches = {};
addEventListener('keydown', (e) => { touches[e.code] = true; });
addEventListener('keyup', (e) => { touches[e.code] = false; });

const horloge = new THREE.Clock();
const avant = new THREE.Vector3();
const cote = new THREE.Vector3();

function marcher(dt) {
  if (mode !== 'visite' || !(marche.isLocked || enVisite)) return;
  const vitesse = (touches.ShiftLeft ? 4.2 : 2.3) * dt;
  const av = ((touches.KeyW || touches.ArrowUp || touches.avant) ? 1 : 0)
           - ((touches.KeyS || touches.ArrowDown || touches.arriere) ? 1 : 0);
  const la = ((touches.KeyD || touches.ArrowRight || touches.droite) ? 1 : 0)
           - ((touches.KeyA || touches.ArrowLeft || touches.gauche) ? 1 : 0);
  if (!av && !la) return;

  camera.getWorldDirection(avant);
  avant.y = 0; avant.normalize();
  cote.crossVectors(avant, camera.up).normalize();

  let dx = (avant.x * av + cote.x * la) * vitesse;
  let dz = (avant.z * av + cote.z * la) * vitesse;
  const p = camera.position;
  const pas = 0.08;
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / pas));
  for (let i = 0; i < n; i++) {
    const sx = dx / n, sz = dz / n;
    if (libre(p.x + sx, p.z + sz)) { p.x += sx; p.z += sz; }
    else if (libre(p.x + sx, p.z)) { p.x += sx; }
    else if (libre(p.x, p.z + sz)) { p.z += sz; }
  }
}

addEventListener('wheel', (e) => {
  if (mode !== 'plan') return;
  planDistance = Math.min(160, Math.max(6, planDistance * (1 + Math.sign(e.deltaY) * 0.1)));
  const y = ALTITUDE[niveauActif];
  camera.position.set(0, y + planDistance, 0);
  camera.lookAt(0, y, 0);
}, { passive: true });

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  rendu.setSize(innerWidth, innerHeight);
});

// --- loupe : zoom par boutons, valable pour tous les périphériques ---
const loupe = document.getElementById('loupe');

function zoomer(facteur) {
  if (mode === 'plan') {
    planDistance = Math.min(160, Math.max(6, planDistance * facteur));
    const y = ALTITUDE[niveauActif];
    camera.position.set(0, y + planDistance, 0);
    camera.lookAt(0, y, 0);
    return;
  }
  if (mode !== '3d') return;
  const centre = orbite.target;
  const dir = camera.position.clone().sub(centre);
  const d = dir.length();
  const nd = Math.min(160, Math.max(1.5, d * facteur));
  if (Math.abs(nd - d) < 1e-4) return;
  dir.multiplyScalar(nd / d);
  camera.position.copy(centre.clone().add(dir));
  orbite.update();
}

function tenir(bouton, action) {
  if (!bouton) return;
  let retard = null, repet = null;
  const arreter = () => { clearTimeout(retard); clearInterval(repet); retard = repet = null; };
  const lancer = (e) => {
    e.preventDefault();
    action();
    retard = setTimeout(() => { repet = setInterval(action, 60); }, 260);
  };
  bouton.addEventListener('touchstart', lancer, { passive: false });
  bouton.addEventListener('touchend', arreter);
  bouton.addEventListener('touchcancel', arreter);
  bouton.addEventListener('mousedown', lancer);
  bouton.addEventListener('mouseup', arreter);
  bouton.addEventListener('mouseleave', arreter);
  bouton.addEventListener('contextmenu', (e) => e.preventDefault());
}
tenir(document.getElementById('zoom-plus'), () => zoomer(0.85));
tenir(document.getElementById('zoom-moins'), () => zoomer(1 / 0.85));

// molette et pincement à deux doigts : OrbitControls s'en charge déjà.
// On empêche seulement Safari de zoomer la page à la place de la scène.
addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });

// --- visite au doigt (iPad, iPhone, Android sans verrouillage du pointeur) ---

let lacet = 0, tangage = 0;

function entrerVisiteTactile() {
  mode = 'visite';
  orbite.enabled = false;
  enVisite = true;
  cible.style.display = 'none';
  voile.style.display = 'none';
  const pad = document.getElementById('pas');
  if (pad) pad.style.display = 'grid';
  if (loupe) loupe.style.display = 'none';
  aide.textContent = 'glisse pour regarder · boutons pour marcher';
  camera.getWorldDirection(avant);
  lacet = Math.atan2(-avant.x, -avant.z);
  tangage = Math.asin(Math.max(-1, Math.min(1, avant.y)));
}

function regarder(dx, dy) {
  lacet -= dx * 0.005;
  tangage = Math.max(-1.2, Math.min(1.2, tangage - dy * 0.005));
  const c = Math.cos(tangage);
  camera.lookAt(
    camera.position.x - Math.sin(lacet) * c,
    camera.position.y + Math.sin(tangage),
    camera.position.z - Math.cos(lacet) * c
  );
}

function brancherVisiteTactile() {
  const toile = rendu.domElement;
  let doigt = null;
  toile.addEventListener('touchstart', (e) => {
    if (mode !== 'visite' || !enVisite) return;
    const t = e.changedTouches[0];
    doigt = { x: t.clientX, y: t.clientY };
  }, { passive: true });
  toile.addEventListener('touchmove', (e) => {
    if (!doigt || mode !== 'visite' || !enVisite) return;
    const t = e.changedTouches[0];
    regarder(t.clientX - doigt.x, t.clientY - doigt.y);
    doigt = { x: t.clientX, y: t.clientY };
  }, { passive: true });
  toile.addEventListener('touchend', () => { doigt = null; }, { passive: true });

  for (const [id, nom] of [['pas-avant', 'avant'], ['pas-arriere', 'arriere'],
                           ['pas-gauche', 'gauche'], ['pas-droite', 'droite']]) {
    const b = document.getElementById(id);
    if (!b) continue;
    const poser = (v) => (e) => { e.preventDefault(); touches[nom] = v; };
    b.addEventListener('touchstart', poser(true), { passive: false });
    b.addEventListener('touchend', poser(false), { passive: false });
    b.addEventListener('touchcancel', poser(false), { passive: false });
    b.addEventListener('mousedown', poser(true));
    b.addEventListener('mouseup', poser(false));
    b.addEventListener('mouseleave', poser(false));
  }
}
brancherVisiteTactile();

function boucle() {
  requestAnimationFrame(boucle);
  const dt = Math.min(horloge.getDelta(), 0.05);
  marcher(dt);
  if (mode === '3d') orbite.update();
  rendu.render(scene, camera);
}
boucle();
