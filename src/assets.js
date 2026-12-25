// Photo textures and sky from Poly Haven (public domain).
import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';

const BASE = 'https://dl.polyhaven.org/file/ph-assets';
const url = (name, map) => `${BASE}/Textures/jpg/1k/${name}/${name}_${map}_1k.jpg`;
const loader = new THREE.TextureLoader();

function tex(src, repeat, color) {
  const t = loader.load(src);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 8;
  return t;
}

// A physically based material with colour, bumps and shine from photographs.
export function photo(name, repeat = [1, 1], opts = {}) {
  return new THREE.MeshStandardMaterial({
    map: tex(url(name, 'diff'), repeat, true),
    normalMap: tex(url(name, 'nor_gl'), repeat),
    roughnessMap: tex(url(name, 'rough'), repeat),
    ...opts,
  });
}

const images = {};
function image(src) {
  return (images[src] ||= new Promise((done, fail) => {
    const i = new Image();
    i.crossOrigin = 'anonymous';
    i.onload = () => done(i);
    i.onerror = fail;
    i.src = src;
  }));
}

// Paint on real plywood: the wood grain shows through the colour.
export function painted(color, decorate, w = 1024, h = 1024, repeat = [1, 1]) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(...repeat);
  map.anisotropy = 8;
  const draw = (wood) => {
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#b8966a'; g.fillRect(0, 0, w, h);
    if (wood) for (let x = 0; x < w; x += 1024) for (let y = 0; y < h; y += 1024) g.drawImage(wood, x, y, 1024, 1024);
    if (color !== null) {
      g.globalAlpha = 0.82;
      g.fillStyle = `#${new THREE.Color(color).getHexString()}`;
      g.fillRect(0, 0, w, h);
      g.globalAlpha = 0.45; g.globalCompositeOperation = 'multiply';
      if (wood) g.drawImage(wood, 0, 0, w, h);
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    }
    decorate?.(g, w, h);
    map.needsUpdate = true;
  };
  draw(null);
  image(url('plywood', 'diff')).then(draw, () => {});
  return new THREE.MeshStandardMaterial({
    map, side: THREE.DoubleSide, roughness: 0.9,
    normalMap: tex(url('plywood', 'nor_gl'), repeat),
    roughnessMap: tex(url('plywood', 'rough'), repeat),
  });
}

// Real sky. Also lights the scene, and tells us where its sun is.
export function loadSky(scene, onSun) {
  new RGBELoader().load(`${BASE}/HDRIs/hdr/1k/kloofendal_48d_partly_cloudy_puresky_1k.hdr`, (hdr) => {
    hdr.mapping = THREE.EquirectangularReflectionMapping;
    scene.background = hdr;
    scene.environment = hdr;
    scene.environmentIntensity = 0.7;
    scene.backgroundIntensity = 0.85;
    const { data, width, height } = hdr.image;
    let best = 0, at = 0;
    for (let i = 0; i < data.length; i += 4) {
      const v = data[i] + data[i + 1] + data[i + 2]; // half floats sort like numbers when positive
      if (v > best) { best = v; at = i / 4; }
    }
    const lat = (0.5 - (Math.floor(at / width) + 0.5) / height) * Math.PI;
    const lon = ((at % width + 0.5) / width - 0.5) * Math.PI * 2;
    onSun(new THREE.Vector3(Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)));
  });
}
