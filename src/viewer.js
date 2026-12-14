// Eigenständige Ansicht für „Als Webseite teilen“: 3D-Modell drehen, Zeichnung ansehen, STL laden.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';

const D = window.FORMA_DATA;
const css = `*{box-sizing:border-box}body{margin:0;font:15px/1.4 system-ui,Segoe UI,sans-serif;background:#f3f5f8;color:#1b2129;display:flex;flex-direction:column;height:100vh}
header{display:flex;gap:12px;align-items:center;padding:10px 16px;background:#fff;border-bottom:1px solid #dde2e8;flex-wrap:wrap}
header h1{font-size:17px;margin:0 auto 0 0}header small{color:#6b7684}
button,a.btn{font:inherit;padding:6px 12px;border:1px solid #c9d0d9;border-radius:7px;background:#fff;color:inherit;text-decoration:none;cursor:pointer}
button.on{background:#1f6feb;border-color:#1f6feb;color:#fff}
main{flex:1;position:relative;min-height:0}#v3d,#sheet{position:absolute;inset:0}#sheet{overflow:auto;padding:16px;display:none;background:#e9edf2}
#sheet svg{display:block;width:100%;max-width:1200px;height:auto;margin:auto;background:#fff;box-shadow:0 2px 12px rgba(0,0,0,.15)}
footer{padding:6px 16px;font-size:12px;color:#6b7684;background:#fff;border-top:1px solid #dde2e8}`;
document.head.insertAdjacentHTML('beforeend', `<style>${css}</style>`);
document.body.innerHTML = `<header><h1>${esc(D.title)}</h1><small>${esc(D.info)}</small>
<button id="b3" class="on">3D</button><button id="bs">Zeichnung</button><a class="btn" id="dl">STL herunterladen</a></header>
<main><div id="v3d"></div><div id="sheet">${D.svg}</div></main><footer>Erstellt mit Forma · ${esc(D.date)} · Ziehen zum Drehen, Rad zum Zoomen</footer>`;
function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

const bin = Uint8Array.from(atob(D.stl), (c) => c.charCodeAt(0));
const blobUrl = URL.createObjectURL(new Blob([bin], { type: 'model/stl' }));
const dl = document.getElementById('dl'); dl.href = blobUrl; dl.download = (D.title || 'Bauteil').replace(/[^\w\- ]+/g, '_') + '.stl';

const host = document.getElementById('v3d');
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
host.appendChild(renderer.domElement);
const scene = new THREE.Scene();
THREE.Object3D.DEFAULT_UP.set(0, 0, 1);
const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 10000); camera.up.set(0, 0, 1);
scene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.6));
const dir = new THREE.DirectionalLight(0xffffff, 1.6); dir.position.set(1, -2, 3); scene.add(dir);
const geo = new STLLoader().parse(bin.buffer);
geo.computeVertexNormals(); geo.computeBoundingBox();
const bb = geo.boundingBox, c = bb.getCenter(new THREE.Vector3()), sz = bb.getSize(new THREE.Vector3());
const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x3a8fd6, roughness: 0.55, metalness: 0.05 }));
scene.add(mesh);
const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), new THREE.LineBasicMaterial({ color: 0x1b2129, transparent: true, opacity: 0.5 }));
scene.add(edges);
const R = Math.max(sz.x, sz.y, sz.z, 10);
const grid = new THREE.GridHelper(R * 3, 30, 0xb8c2cc, 0xdde2e8); grid.rotation.x = Math.PI / 2; grid.position.set(c.x, c.y, bb.min.z - 0.01); scene.add(grid);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(c); camera.position.set(c.x + R * 1.1, c.y - R * 1.5, c.z + R * 1.05); controls.update();
function resize() { const w = host.clientWidth, h = host.clientHeight; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();
renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });

const b3 = document.getElementById('b3'), bs = document.getElementById('bs');
b3.onclick = () => { b3.classList.add('on'); bs.classList.remove('on'); host.style.display = ''; document.getElementById('sheet').style.display = 'none'; resize(); };
bs.onclick = () => { bs.classList.add('on'); b3.classList.remove('on'); host.style.display = 'none'; document.getElementById('sheet').style.display = 'block'; };
