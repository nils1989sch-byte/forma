// Klickbarer Ansichtswürfel (Flächen, Kanten, Ecken)
import * as THREE from 'three';

function faceTexture(label) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#f7f8fa'; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#c4cad3'; g.lineWidth = 4; g.strokeRect(2, 2, 124, 124);
  g.fillStyle = '#2a323d'; g.font = '600 22px "Segoe UI", system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(label, 64, 66);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export function createViewCube(host, mainCamera, mainTarget, onPick) {
  const canvas = document.createElement('canvas');
  host.prepend(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(104, 104, false);
  const scene = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-1.25, 1.25, 1.25, -1.25, 0.1, 20);
  // Reihenfolge BoxGeometry: +X, -X, +Y, -Y, +Z, -Z (vor der Drehung um X)
  const labels = ['RECHTS', 'LINKS', 'OBEN', 'UNTEN', 'VORNE', 'HINTEN'];
  const mats = labels.map((l) => new THREE.MeshBasicMaterial({ map: faceTexture(l) }));
  const geo = new THREE.BoxGeometry(1.3, 1.3, 1.3);
  const cube = new THREE.Mesh(geo, mats);
  cube.rotation.x = Math.PI / 2;
  scene.add(cube);
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: 0x8c96a3 }));
  edges.rotation.x = Math.PI / 2; scene.add(edges);
  const hover = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), new THREE.MeshBasicMaterial({ color: 0x1f6feb, transparent: true, opacity: 0.35, depthTest: false }));
  hover.visible = false; scene.add(hover);

  const ray = new THREE.Raycaster(); const v = new THREE.Vector2();
  const dirAt = (e) => {
    const r = canvas.getBoundingClientRect();
    v.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(v, cam);
    const hit = ray.intersectObject(cube)[0];
    if (!hit) return null;
    const p = hit.point;
    const d = new THREE.Vector3(
      Math.abs(p.x) > 0.4 ? Math.sign(p.x) : 0,
      Math.abs(p.y) > 0.4 ? Math.sign(p.y) : 0,
      Math.abs(p.z) > 0.4 ? Math.sign(p.z) : 0);
    return d;
  };
  canvas.addEventListener('pointermove', (e) => {
    const d = dirAt(e);
    hover.visible = !!d;
    if (d) {
      hover.position.copy(d).multiplyScalar(0.5);
      hover.scale.set(d.x ? 0.4 : 2.6, d.y ? 0.4 : 2.6, d.z ? 0.4 : 2.6).multiplyScalar(d.lengthSq() === 1 ? 1 : 0.55);
    }
    render();
  });
  canvas.addEventListener('pointerleave', () => { hover.visible = false; render(); });
  canvas.addEventListener('click', (e) => { const d = dirAt(e); if (d) onPick(d); });

  function render() {
    const dir = mainCamera.position.clone().sub(mainTarget).normalize();
    cam.position.copy(dir).multiplyScalar(5);
    cam.up.copy(mainCamera.up);
    cam.lookAt(0, 0, 0);
    renderer.render(scene, cam);
  }
  return { render };
}
