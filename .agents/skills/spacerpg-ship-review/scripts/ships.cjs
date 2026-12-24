// Render ship models from fixed viewpoints under the game's lights and measure them.
// Adapted from crossFire's crossfire-motion-review/scripts/motion.cjs.
const fs = require('node:fs');
const path = require('node:path');
const {parseArgs} = require('node:util');
const {chromium} = require('playwright');

const root = path.resolve(__dirname, '../../../..');
const esbuild = require(path.join(root, 'node_modules/esbuild'));
const usage = 'ships.cjs --out NEW_DIR [--module file.ts] [name ...]\n' +
  '  without --module a name is modelType or carrier:design, e.g. interceptor carrier:stealth\n' +
  '  with --module the file must export SHIPS: [{id, build(): THREE.Object3D}] and a name is an id (default: all)';
const {values: opts, positionals: names} = parseArgs({
  allowPositionals: true, options: {out: {type: 'string'}, module: {type: 'string'}, faction: {type: 'string'}},
});

async function main() {
  if (!opts.out || (!opts.module && !names.length)) throw Error(usage);
  if (fs.existsSync(opts.out)) throw Error('Choose a fresh output directory');
  const entry = `
    import * as T from 'three';
    import { ShipModelBuilder as B } from './src/game/shipModelBuilder';
    ${opts.module ? `import { SHIPS } from ${JSON.stringify(path.resolve(opts.module))};` : 'const SHIPS = null;'}
    window.kit = { T, B, SHIPS };`;
  const {outputFiles} = await esbuild.build({
    stdin: {contents: entry, resolveDir: root, loader: 'ts'}, bundle: true, write: false, format: 'iife', logLevel: 'error',
    alias: {three: path.join(root, 'node_modules/three')},
  });
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--enable-unsafe-swiftshader'],
  });
  try {
    const page = await browser.newPage({serviceWorkers: 'block'});
    page.on('console', m => { if (m.type() === 'error' || /Could not load/.test(m.text())) console.error(m.text().slice(0, 300)); });
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== 'http://ships.local') return route.abort();
      if (url.pathname === '/') return route.fulfill({contentType: 'text/html', body: '<!doctype html><body></body>'});
      const file = path.join(root, 'public', decodeURIComponent(url.pathname));
      return file.startsWith(path.join(root, 'public') + path.sep) && fs.existsSync(file)
        ? route.fulfill({path: file}) : route.fulfill({status: 404, body: ''});
    });
    await page.goto('http://ships.local/');
    await page.addScriptTag({content: outputFiles[0].text});
    const {sheet, report} = await page.evaluate(async ({names, faction}) => {
      const {T, B, SHIPS} = window.kit;
      let loading = 0;
      T.DefaultLoadingManager.onStart = () => { loading = 1; };
      T.DefaultLoadingManager.onLoad = () => { loading = 0; };
      const list = SHIPS
        ? (names.length ? names.map(n => SHIPS.find(s => s.id === n) || (() => { throw Error('No ship ' + n); })()) : SHIPS)
          .map(s => ({id: s.id, type: s.modelType, object: s.build()}))
        : names.map(n => {
          const [type, design] = n.split(':');
          return {id: n, type, object: B.createShipMesh(type, faction, undefined, design)};
        });
      // The builder shows boxes first and swaps in the OBJ when it arrives. Wait for that, not the fallback.
      for (let quiet = 0, i = 0; quiet < 5 && i < 200; i++) {
        await new Promise(r => setTimeout(r, 60));
        quiet = loading ? 0 : quiet + 1;
      }
      const w = 300, h = 240, label = 26;
      const views = [['top', [0, 1, 0]], ['side', [1, 0, 0]], ['front', [0, 0, 1]], ['three-quarter', [.75, .55, 1]], ['follow camera', null]];
      const canvas = document.createElement('canvas');
      canvas.width = views.length * w; canvas.height = list.length * (h + label);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#0b1020'; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.font = '13px sans-serif';
      const renderer = new T.WebGLRenderer({antialias: true, preserveDrawingBuffer: true});
      renderer.setSize(w, h);
      const report = [];
      list.forEach(({id, type, object}, row) => {
        const scene = new T.Scene();
        scene.background = new T.Color(0x030712);
        // Same lights as ThreeCanvas.tsx, "4. Lighting".
        scene.add(new T.AmbientLight(0x404050, 1.2));
        const key = new T.DirectionalLight(0xffffff, 2); key.position.set(100, 150, 100);
        const fill = new T.DirectionalLight(0x38bdf8, .8); fill.position.set(-100, -50, -100);
        scene.add(key, fill, object);
        object.updateMatrixWorld(true);
        const box = new T.Box3(), mats = new Set(), v = [new T.Vector3(), new T.Vector3(), new T.Vector3()];
        let meshes = 0, triangles = 0, degenerate = 0, reach = 0;
        object.traverseVisible(o => {
          if (!o.isMesh) return;
          meshes++;
          [].concat(o.material).forEach(m => mats.add(m));
          const p = o.geometry.attributes.position, idx = o.geometry.index, n = idx ? idx.count : p.count;
          for (let i = 0; i < n; i += 3) {
            v.forEach((q, k) => { q.fromBufferAttribute(p, idx ? idx.getX(i + k) : i + k).applyMatrix4(o.matrixWorld);
              if (!Number.isFinite(q.lengthSq())) throw Error('Invalid vertex in ' + id);
              box.expandByPoint(q); reach = Math.max(reach, Math.hypot(q.x, q.z)); });
            triangles++;
            if (v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])).length() < 1e-6) degenerate++;
          }
        });
        if (box.isEmpty()) throw Error('No visible mesh in ' + id);
        const size = box.getSize(new T.Vector3()), centre = box.getCenter(new T.Vector3());
        const r3 = x => +x.toFixed(2);
        report.push({id, size: size.toArray().map(r3), centre: centre.toArray().map(r3), reach: r3(reach), meshes,
          materials: mats.size, triangles, degenerate,
          ...(type && {hullRadius: B.getHullRadius(type), shieldRadius: B.getShieldRadius(type), insideShield: reach < B.getShieldRadius(type)})});
        const y = row * (h + label);
        const span = Math.max(size.x, size.y, size.z) * .58;
        views.forEach(([name, dir], col) => {
          let camera;
          if (dir) {
            camera = new T.OrthographicCamera(-span * w / h, span * w / h, span, -span, .01, 400);
            if (name === 'top') camera.up.set(0, 0, 1);
            camera.position.fromArray(dir).setLength(100).add(centre);
            camera.lookAt(centre);
          } else {
            camera = new T.PerspectiveCamera(60, w / h, .1, 1000); // behind and above, as the desktop follow camera frames it
            camera.position.set(0, 12, -22); camera.lookAt(0, 1.5, 0);
          }
          renderer.render(scene, camera);
          ctx.drawImage(renderer.domElement, col * w, y + label);
          ctx.fillStyle = '#9fb3c8';
          ctx.fillText(col ? name : `${id}   ${triangles} tris   ${size.toArray().map(x => x.toFixed(1)).join(' x ')}   ${name}`, col * w + 8, y + 17);
        });
      });
      return {sheet: canvas.toDataURL('image/png').split(',')[1], report};
    }, {names, faction: opts.faction || 'federation'});
    fs.mkdirSync(opts.out, {recursive: true});
    fs.writeFileSync(path.join(opts.out, 'ships.png'), Buffer.from(sheet, 'base64'));
    fs.writeFileSync(path.join(opts.out, 'report.json'), JSON.stringify(report, null, 2));
    console.table(report.map(r => ({...r, size: r.size.join(' x '), centre: r.centre.join(', ')})));
  } finally { await browser.close(); }
}
main().catch(err => { console.error(err.message); process.exitCode = 1; });
