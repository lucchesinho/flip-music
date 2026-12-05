// O Flip Music em 3D, para o PC: plástico bege de PC dos anos 90. O corpo fica deitado com os quatro sliders de LED
// e a tampa em pé, inclinada, com a tela de tubo e o play. Flutua, inclina com o mouse e, no modo livre, gira na mão para ver atrás.
import * as THREE from '../../lib/three.module.js';
import { DIRECOES, FLUTUAR, TRILHA } from '../config/aparelho.js';

const CORPO = { w: 4.6, d: 3.4, h: 0.42 };
const TAMPA = { h: 3.1, e: 0.26, inclina: 0.3 }; // inclina: quanto a tampa deita para trás, em radianos
const coluna = (i) => -1.62 + i * 1.08; // x de cada slider
const PERTO = 1.05, FUNDO = -1.15; // z do valor 0 (perto de quem olha) e do valor 1
const PLAY = [0, 0.55]; // na tampa: x e altura
const CAMERA = { fov: 30, posicao: [0, 8.4, 12.8], alvo: [0, 1.0, 0.6], aspecto: 1.3 };
const LONGE = { x: 99, z: 99 }; // fora de qualquer trilha: onde() devolve null

function retangulo(w, d, r) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2 + r, -d / 2);
  s.lineTo(w / 2 - r, -d / 2);
  s.quadraticCurveTo(w / 2, -d / 2, w / 2, -d / 2 + r);
  s.lineTo(w / 2, d / 2 - r);
  s.quadraticCurveTo(w / 2, d / 2, w / 2 - r, d / 2);
  s.lineTo(-w / 2 + r, d / 2);
  s.quadraticCurveTo(-w / 2, d / 2, -w / 2, d / 2 - r);
  s.lineTo(-w / 2, -d / 2 + r);
  s.quadraticCurveTo(-w / 2, -d / 2, -w / 2 + r, -d / 2);
  return s;
}
/** Peça de plástico deitada, de cantos redondos e borda chanfrada: w em x, d em z, de y=0 a y=h. */
function bloco(w, d, h, r, bisel = 0.06) {
  const g = new THREE.ExtrudeGeometry(retangulo(w - 2 * bisel, d - 2 * bisel, r), { depth: h - 2 * bisel, bevelEnabled: true, bevelThickness: bisel, bevelSize: bisel, bevelSegments: 4, curveSegments: 10 });
  g.translate(0, 0, bisel);
  g.rotateX(-Math.PI / 2);
  return g;
}
function textura(w, h, desenhar) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  desenhar(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function sombraMacia() {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
    transparent: true, depthWrite: false, toneMapped: false,
    map: textura(256, 256, (g) => {
      const d = g.createRadialGradient(128, 128, 0, 128, 128, 128);
      for (const [p, a] of [[0, 0.7], [0.45, 0.5], [0.75, 0.15], [1, 0]]) d.addColorStop(p, `rgba(22,14,7,${a})`);
      g.fillStyle = d;
      g.fillRect(0, 0, 256, 256);
    }),
  }));
  m.rotation.x = -Math.PI / 2;
  m.position.set(0.3, -1.4, 0.2);
  m.scale.set(8, 6.5, 1);
  return m;
}

/** rodape: elemento que cobre a parte de baixo; o aparelho fica no meio do que sobra. */
export function criarCena(canvas, rodape) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const cena = new THREE.Scene(), grupo = new THREE.Group(), sombra = sombraMacia();
  cena.background = new THREE.Color('#3a332b');
  const luz = new THREE.DirectionalLight('#fff4e6', 2.2), contra = new THREE.DirectionalLight('#ffd9b0', 0.5);
  luz.position.set(-4, 9, 5);
  luz.castShadow = true;
  luz.shadow.mapSize.set(1024, 1024);
  Object.assign(luz.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 25 });
  luz.shadow.bias = -0.002;
  contra.position.set(6, 3, -4);
  cena.add(grupo, sombra, luz, contra, new THREE.HemisphereLight('#fff8ee', '#4a3d30', 0.9));

  const plastico = new THREE.MeshStandardMaterial({ color: '#e6dfcb', roughness: 0.5 });
  const peca = (geo, mat = plastico, sombras = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = sombras; return m; };

  // corpo deitado com os sliders
  grupo.add(peca(bloco(CORPO.w, CORPO.d, CORPO.h, 0.35, 0.08)));
  const vao = new THREE.MeshStandardMaterial({ color: '#4d473b', roughness: 0.9 });
  const leds = [], halos = [];
  const brilho = textura(64, 64, (g) => {
    const d = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    d.addColorStop(0, '#fff');
    d.addColorStop(0.3, '#ffffff99');
    d.addColorStop(1, '#ffffff00');
    g.fillStyle = d;
    g.fillRect(0, 0, 64, 64);
  });
  const bolinha = new THREE.SphereGeometry(0.13, 20, 12);
  DIRECOES.forEach((_, i) => {
    const sulco = peca(bloco(0.5, PERTO - FUNDO + 0.5, 0.06, 0.24, 0.02), vao, false);
    sulco.position.set(coluna(i), CORPO.h - 0.035, (PERTO + FUNDO) / 2);
    sulco.receiveShadow = true;
    grupo.add(sulco);
    for (let k = 0; k < TRILHA.luzes; k++) {
      const z = PERTO + (FUNDO - PERTO) * k / (TRILHA.luzes - 1);
      const led = peca(bolinha, new THREE.MeshStandardMaterial({ color: '#2e2a22', roughness: 0.25, emissive: '#fff', emissiveIntensity: 0 }), false);
      led.position.set(coluna(i), CORPO.h + 0.02, z);
      led.scale.y = 0.6;
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: brilho, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }));
      halo.position.set(coluna(i), CORPO.h + 0.12, z);
      halo.scale.setScalar(0.75);
      grupo.add(led, halo);
      leds.push(led);
      halos.push(halo);
    }
  });
  // grade do alto-falante e a marca em baixo relevo, na frente do corpo
  const furo = new THREE.CircleGeometry(0.035, 10), escuro = new THREE.MeshBasicMaterial({ color: '#6d6656' });
  for (let k = 0; k < 12; k++) {
    const f = new THREE.Mesh(furo, escuro);
    f.rotation.x = -Math.PI / 2;
    f.position.set(-2.05 + (k % 4) * 0.12, CORPO.h + 0.002, 1.32 + Math.floor(k / 4) * 0.12);
    grupo.add(f);
  }
  const marca = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.22), new THREE.MeshStandardMaterial({
    transparent: true, roughness: 0.6,
    map: textura(512, 80, (g) => {
      g.font = '700 54px Georgia, serif';
      g.textAlign = 'center';
      g.fillStyle = '#ffffffb0';
      g.fillText('FLIP MUSIC', 258, 60);
      g.fillStyle = '#7a7160';
      g.fillText('FLIP MUSIC', 256, 58);
    }),
  }));
  marca.rotation.x = -Math.PI / 2;
  marca.position.set(1.4, CORPO.h + 0.003, 1.46);
  grupo.add(marca);

  // dobradiça e tampa em pé
  const eixo = peca(new THREE.CylinderGeometry(0.17, 0.17, 3.6, 24), new THREE.MeshStandardMaterial({ color: '#b9b09a', roughness: 0.45 }));
  eixo.rotation.z = Math.PI / 2;
  eixo.position.set(0, CORPO.h + 0.05, -CORPO.d / 2 + 0.12);
  const tampa = new THREE.Group();
  tampa.position.copy(eixo.position);
  tampa.rotation.x = -TAMPA.inclina;
  const placa = bloco(CORPO.w, TAMPA.h, TAMPA.e, 0.35, 0.07);
  placa.rotateX(-Math.PI / 2);
  placa.translate(0, TAMPA.h / 2 + 0.08, 0.13);
  tampa.add(peca(placa));
  const moldura = new THREE.Mesh(new THREE.PlaneGeometry(4.0, 2.2), new THREE.MeshStandardMaterial({ color: '#b3aa92', roughness: 0.8 }));
  moldura.position.set(0, 2.05, 0.135);
  const tela = textura(512, 280, () => {});
  const vidro = new THREE.Mesh(new THREE.PlaneGeometry(3.74, 1.95), new THREE.MeshBasicMaterial({ map: tela, toneMapped: false }));
  vidro.position.set(0, 2.05, 0.14);
  const anel = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.04, 10, 48), new THREE.MeshStandardMaterial({ color: '#a39a82', emissive: '#fff1d6', emissiveIntensity: 0 }));
  anel.position.set(PLAY[0], PLAY[1], 0.14);
  anel.scale.y = 0.62;
  const luzinha = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), new THREE.MeshStandardMaterial({ color: '#5a2a20', emissive: '#ff5a3c', emissiveIntensity: 0 }));
  luzinha.position.set(1.95, PLAY[1], 0.15);
  // etiqueta de fábrica: atrás da tampa e embaixo do corpo
  const etiqueta = textura(512, 300, (g) => {
    g.fillStyle = '#f4f1e6';
    g.fillRect(0, 0, 512, 300);
    g.strokeStyle = '#4d4636';
    g.lineWidth = 6;
    g.strokeRect(10, 10, 492, 280);
    g.fillStyle = '#2b2620';
    g.textAlign = 'center';
    g.font = '700 64px Georgia, serif';
    g.fillText('FLIP MUSIC', 256, 88);
    g.font = '600 40px sans-serif';
    g.fillText('Fellas Inc.', 256, 150);
    g.font = '600 34px sans-serif';
    g.fillText('MADE IN BRAZIL', 256, 200);
    for (let k = 0; k < 46; k++) if ((k * 7) % 5 < 3) g.fillRect(126 + k * 5.6, 222, k % 3 ? 3 : 5, 50); // código de barras de enfeite
  });
  const adesivo = new THREE.MeshStandardMaterial({ map: etiqueta, roughness: 0.7 });
  const atras = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.29), adesivo);
  atras.position.set(0, 1.7, -0.136);
  atras.rotation.y = Math.PI;
  const embaixo = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.29), adesivo);
  embaixo.position.set(0, -0.004, 0.2);
  embaixo.rotation.x = Math.PI / 2;
  grupo.add(embaixo);
  tampa.add(moldura, vidro, anel, luzinha, atras);
  grupo.add(eixo, tampa);

  const cores = DIRECOES.map(() => '#fff'), forcas = new Float32Array(4 * TRILHA.luzes);
  let telaSuja = true;
  function desenharTela() {
    const g = tela.image.getContext('2d'), { width: w, height: h } = tela.image;
    const d = g.createLinearGradient(0, 0, 0, h);
    d.addColorStop(0, '#3b5468');
    d.addColorStop(1, '#1b2531');
    g.fillStyle = d;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#b9e3ff';
    g.font = '600 30px monospace';
    g.fillText('FLIP MUSIC', 24, 46);
    DIRECOES.forEach((_, i) => {
      let soma = 0;
      for (let k = 0; k < TRILHA.luzes; k++) soma += Math.min(1, forcas[i * TRILHA.luzes + k]);
      const bh = (h - 100) * soma / TRILHA.luzes;
      g.fillStyle = cores[i];
      if (bh > 0.5) g.fillRect(24 + i * 120, h - 24 - bh, 100, bh);
    });
    // linhas de tubo e o reflexo do vidro
    g.fillStyle = '#0000002e';
    for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 2);
    const r = g.createLinearGradient(0, 0, 0, h * 0.5);
    r.addColorStop(0, '#ffffff26');
    r.addColorStop(1, '#ffffff00');
    g.fillStyle = r;
    g.fillRect(0, 0, w, h * 0.5);
    tela.needsUpdate = true;
  }

  const camera = new THREE.PerspectiveCamera(CAMERA.fov, 1, 1, 60), alvo = new THREE.Vector3(...CAMERA.alvo);
  function ajustar() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    renderer.setSize(w, h, false);
    const livre = Math.max(h * 0.4, h - rodape.offsetHeight - 20);
    camera.aspect = w / h;
    camera.setViewOffset(w, h, 0, (h - livre) / 2, w, h);
    camera.position.set(...CAMERA.posicao).sub(alvo).multiplyScalar(Math.max(h / livre, CAMERA.aspecto / camera.aspect)).add(alvo);
    camera.lookAt(alvo);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
  const olheiro = new ResizeObserver(ajustar);
  olheiro.observe(canvas);
  olheiro.observe(rodape);
  ajustar();

  const raio = new THREE.Raycaster(), ponto = new THREE.Vector2(), inversa = new THREE.Matrix4(), v3 = new THREE.Vector3();
  const topo = new THREE.Plane(new THREE.Vector3(0, 1, 0), -CORPO.h);
  const parado = matchMedia('(prefers-reduced-motion: reduce)'), mouse = { x: 0, y: 0, ax: 0, ay: 0 };
  const naTela = (alvo3, r) => { alvo3.project(camera); return [r.left + (alvo3.x + 1) / 2 * r.width, r.top + (1 - alvo3.y) / 2 * r.height]; };
  const cena3 = {
    aparelho: {
      pintar(i, cor) { if (cores[i] !== cor) { cores[i] = cor; telaSuja = true; for (let k = 0; k < TRILHA.luzes; k++) leds[i * TRILHA.luzes + k].material.emissive.set(cor); } },
      acender(i, k, f) {
        const n = i * TRILHA.luzes + k;
        if (Math.abs(forcas[n] - f) > 0.03) telaSuja = true;
        forcas[n] = f;
        leds[n].material.emissiveIntensity = f * 2.4;
        halos[n].material.opacity = Math.min(1, f) * 0.8;
        halos[n].material.color.set(cores[i]);
      },
      centro(f) { anel.material.emissiveIntensity = f * 1.6; luzinha.material.emissiveIntensity = f * 3; },
    },
    /**
     * Converte o mouse para o ponto equivalente no disco antigo, para os controles de sempre (onde() e valorEm())
     * funcionarem: slider i de perto (0) para o fundo (1) vira a trilha i do centro para a borda.
     */
    tocado(x, y) {
      const r = canvas.getBoundingClientRect(), [px, py] = cena3.naTela();
      if (Math.hypot(x - px, y - py) < 34) return { x: 0, z: 0 };
      raio.setFromCamera(ponto.set((x - r.left) / r.width * 2 - 1, 1 - (y - r.top) / r.height * 2), camera);
      raio.ray.applyMatrix4(inversa.copy(grupo.matrixWorld).invert());
      if (!raio.ray.intersectPlane(topo, v3)) return LONGE;
      const i = DIRECOES.findIndex((_, i) => Math.abs(v3.x - coluna(i)) < 0.42);
      if (i < 0 || v3.z > PERTO + 0.4 || v3.z < FUNDO - 0.4) return LONGE;
      const t = (PERTO - v3.z) / (PERTO - FUNDO), d = TRILHA.inicio + (TRILHA.fim - TRILHA.inicio) * t, [dx, dz] = DIRECOES[i];
      return { x: dx * d, z: dz * d };
    },
    /** Sem trilha, o play na tampa; com trilha, na frente do slider dela. */
    naTela(i) {
      const r = canvas.getBoundingClientRect();
      if (i === undefined) return naTela(v3.set(PLAY[0], PLAY[1], 0.15).applyMatrix4(tampa.matrixWorld), r);
      return naTela(v3.set(coluna(i), CORPO.h, CORPO.d / 2 + 1.05).applyMatrix4(grupo.matrixWorld), r);
    },
    olhar(x, y) { mouse.ax = x; mouse.ay = y; },
    quadro(t, dt) {
      const k = Math.min(1, dt * 3.5), onda = parado.matches ? 0 : Math.sin(t / FLUTUAR.periodo * 2 * Math.PI);
      mouse.x += (mouse.ax - mouse.x) * k;
      mouse.y += (mouse.ay - mouse.y) * k;
      grupo.position.y = onda * FLUTUAR.altura;
      if (!livre) {
        // fixo: volta de frente pelo caminho mais curto
        giro.y = Math.atan2(Math.sin(giro.y), Math.cos(giro.y));
        giro.y -= giro.y * k * 1.2;
        giro.x -= giro.x * k * 1.2;
      }
      // de costas, os nomes e o play da página somem
      const frente = String(Math.max(0, Math.min(1, Math.cos(giro.y) * 3 - 1.5)) * Math.max(0, Math.min(1, 1.6 - giro.x * 2)));
      for (const el of soltos) { el.style.opacity = frente; el.style.visibility = frente === '0' ? 'hidden' : ''; }
      grupo.rotation.set(giro.x + mouse.y * FLUTUAR.inclinar * 0.7 + onda * 0.012, giro.y + mouse.x * FLUTUAR.inclinar, 0);
      grupo.updateMatrixWorld();
      sombra.material.opacity = 0.85 - onda * 0.1;
      if (telaSuja) { telaSuja = false; desenharTela(); }
      renderer.render(cena, camera);
    },
  };

  // livre: arrastar fora dos sliders e do play gira o aparelho na mão, e ele fica como você deixou; fixo: sempre de frente
  const botao = document.getElementById('giro');
  let livre = localStorage.getItem('giro') !== 'fixo';
  const mostrarGiro = () => { botao.textContent = livre ? 'Girar: livre' : 'Girar: fixo'; botao.setAttribute('aria-pressed', String(livre)); };
  botao.hidden = false;
  mostrarGiro();
  botao.onclick = () => { livre = !livre; localStorage.setItem('giro', livre ? 'livre' : 'fixo'); mostrarGiro(); };
  const giro = { x: 0, y: 0 }, soltos = [document.getElementById('nomes'), document.getElementById('tocar')];
  let arrasto = null;
  canvas.addEventListener('pointerdown', (e) => {
    if (!livre || e.button !== 0 || cena3.tocado(e.clientX, e.clientY) !== LONGE) return;
    arrasto = { id: e.pointerId, x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
    canvas.style.cursor = 'grabbing';
  });
  canvas.addEventListener('pointermove', (e) => {
    if (arrasto?.id !== e.pointerId) return;
    giro.y += (e.clientX - arrasto.x) * 0.01;
    giro.x = Math.max(-0.5, Math.min(1.1, giro.x + (e.clientY - arrasto.y) * 0.006));
    arrasto.x = e.clientX;
    arrasto.y = e.clientY;
  });
  const soltar = (e) => {
    if (arrasto?.id !== e.pointerId) return;
    arrasto = null;
    canvas.style.cursor = '';
  };
  canvas.addEventListener('pointerup', soltar);
  canvas.addEventListener('lostpointercapture', soltar);
  return cena3;
}
