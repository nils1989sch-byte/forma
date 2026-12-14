# Nimmt die kurzen Hilfe-Videos für die Werkzeuge direkt aus Forma auf.
# Aufruf: python3 tests/record-tips.py [key ...]   (Forma muss unter http://localhost:8766 laufen)
import asyncio, os, sys, shutil, subprocess, math
from PIL import Image, ImageDraw
from playwright.async_api import async_playwright

URL = 'http://localhost:8766/index.html'
OUT = os.path.join(os.path.dirname(__file__), '..', 'app', 'tips')
TMP = '/tmp/tipframes'
W, H, FPS = 400, 250, 12
F = 'window.formwerk'

CURSOR_JS = r'''(() => {
  if (document.getElementById('fakeCur')) return;
  const c = document.createElement('div'); c.id = 'fakeCur';
  c.innerHTML = '<svg width="22" height="28" viewBox="0 0 22 28"><path d="M2 2l0 20 5.5-5 3.6 8.5 3.4-1.5-3.6-8.2 7.6-.3z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  c.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;pointer-events:none;transform:translate(-2px,-2px);display:none';
  const r = document.createElement('div'); r.id = 'fakeRip';
  r.style.cssText = 'position:fixed;z-index:99998;pointer-events:none;width:28px;height:28px;margin:-14px 0 0 -14px;border-radius:50%;border:3px solid #1f6feb;opacity:0';
  document.body.append(r, c);
  const s = document.createElement('style'); s.textContent = '#tipPop{display:none!important} *{caret-color:transparent}';
  document.head.appendChild(s);
})()'''

class Rec:
    def __init__(self, pg, key):
        self.pg, self.key, self.n = pg, key, 0
        self.dir = os.path.join(TMP, key); shutil.rmtree(self.dir, ignore_errors=True); os.makedirs(self.dir)
        self.region = None; self.cx = self.cy = None; self.last = None
    async def call(self, name, args=None):
        return await self.pg.evaluate(f'(a)=>{F}.api.call("{name}",a)', args or {})
    async def js(self, code, arg=None):
        return await self.pg.evaluate(code, arg)
    async def view_region(self, pad_top=58):
        b = await self.pg.locator('#c3d').first.bounding_box()
        w = b['width'] - 40; h = w * H / W
        if h > b['height'] - pad_top - 10: h = b['height'] - pad_top - 10; w = h * W / H
        self.region = {'x': b['x'] + (b['width'] - w) / 2, 'y': b['y'] + pad_top + (b['height'] - pad_top - h) / 2, 'width': w, 'height': h}
    async def el_region(self, sel, margin=6):
        b = await self.pg.locator(sel).first.bounding_box()
        self.region = {'x': b['x'] - margin, 'y': b['y'] - margin, 'width': b['width'] + 2 * margin, 'height': b['height'] + 2 * margin}
    async def frame(self, n=1):
        await self.js('() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))')
        p = os.path.join(self.dir, 'raw.jpg')
        await self.pg.screenshot(path=p, clip=self.region, type='jpeg', quality=90)
        im = Image.open(p).convert('RGB')
        # Seitenverhältnis halten, Rest mit Hintergrund auffüllen
        k = min(W / im.width, H / im.height)
        im = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
        bg = Image.new('RGB', (W, H), (243, 245, 248)); bg.paste(im, ((W - im.width) // 2, (H - im.height) // 2))
        for _ in range(n):
            bg.save(os.path.join(self.dir, f'f{self.n:04d}.jpg'), quality=92); self.n += 1
    async def hold(self, sec):
        await self.frame(max(1, round(sec * FPS)))
    async def cursor(self, x, y, show=True):
        self.cx, self.cy = x, y
        await self.js('([x,y,s]) => { const c=document.getElementById("fakeCur"); c.style.display=s?"block":"none"; c.style.left=x+"px"; c.style.top=y+"px"; }', [x, y, show])
    async def glide(self, x1, y1, sec=0.7, drag=False, real=True):
        x0, y0 = (self.cx, self.cy) if self.cx is not None else (x1 - 120, y1 + 60)
        n = max(2, round(sec * FPS))
        if real: await self.pg.mouse.move(x0, y0)
        if drag: await self.pg.mouse.down()
        for i in range(1, n + 1):
            t = i / n; e = t * t * (3 - 2 * t)
            x, y = x0 + (x1 - x0) * e, y0 + (y1 - y0) * e
            if real: await self.pg.mouse.move(x, y)
            await self.cursor(x, y); await self.frame()
        if drag: await self.pg.mouse.up(); await self.frame()
    async def click(self, x=None, y=None, real=True):
        if x is not None: await self.glide(x, y, 0.5, real=real)
        await self.js('([x,y]) => { const r=document.getElementById("fakeRip"); r.style.left=x+"px"; r.style.top=y+"px"; r.style.opacity=1; }', [self.cx, self.cy])
        if real: await self.pg.mouse.click(self.cx, self.cy)
        await self.frame(2)
        await self.js('() => { document.getElementById("fakeRip").style.opacity=0; }')
        await self.frame()
    async def click_el(self, sel):
        b = await self.pg.locator(sel).first.bounding_box()
        await self.click(b['x'] + b['width'] / 2, b['y'] + b['height'] / 2)
    async def scr(self, v):
        return await self.js('''(v)=>{const p=new window.formwerk.THREE.Vector3(...v).project(window.formwerk.camera); const r=window.formwerk.canvas.getBoundingClientRect(); return [r.left+(p.x+1)/2*r.width, r.top+(1-p.y)/2*r.height];}''', v)
    async def handle(self, kind, s=None):
        return await self.js('''([k,s])=>{const F=window.formwerk; F.handles.forEach(h=>h.mesh.updateMatrixWorld(true)); const h=F.handles.find(h=>h.kind===k && h.mesh.visible && (!s || JSON.stringify(h.s)===JSON.stringify(s))); if(!h) return null; const p=new F.THREE.Vector3(); h.mesh.getWorldPosition(p); p.project(F.camera); const r=F.canvas.getBoundingClientRect(); return [r.left+(p.x+1)/2*r.width, r.top+(1-p.y)/2*r.height];}''', [kind, s])
    async def anim(self, id, frm, to, sec=1.0, follow=None):
        n = max(2, round(sec * FPS))
        for i in range(1, n + 1):
            t = i / n; e = t * t * (3 - 2 * t)
            args = {'id': id}
            for k in to:
                a, b = frm[k], to[k]
                args[k] = [round(x + (y - x) * e, 3) for x, y in zip(a, b)] if isinstance(a, list) else round(a + (b - a) * e, 3)
            await self.call('update_object', args)
            if follow:
                p = await follow(); await self.cursor(*p)
            await self.frame()
    async def setv(self, code):
        await self.js(f'() => {{ {code} }}')
    def encode(self):
        out = os.path.join(OUT, f'{self.key}.webm')
        subprocess.run(['ffmpeg', '-y', '-v', 'error', '-framerate', str(FPS), '-i', os.path.join(self.dir, 'f%04d.jpg'),
                        '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '40', '-row-mt', '1', '-deadline', 'good', '-cpu-used', '4', '-pix_fmt', 'yuv420p', '-an', out], check=True)
        return os.path.getsize(out)

async def fresh(pg, result=False, view='iso'):
    await pg.evaluate(f'{F}.api.call("new_project",{{}})')
    await pg.evaluate(f'{F}.setTool && {F}.setTool("select")')
    await pg.evaluate(f'{F}.setLayout("3d")')
    chk = await pg.evaluate('document.querySelector("#resultChk").checked')
    if chk != result: await pg.click('#resultChk')
    await pg.evaluate("() => { const m=document.querySelector('#modal'); if(m) m.hidden=true; }")

async def zoom(r, center, radius, view='iso'):
    # Kamera auf einen Bereich ausrichten
    await r.js('''([c,rad,v])=>{const F=window.formwerk; F.setView(v); const T=F.THREE; const dir=F.camera.position.clone().sub(F.controls.target).normalize(); F.controls.target.set(...c); F.camera.position.copy(new T.Vector3(...c).addScaledVector(dir, rad*3.2)); F.controls.update(); F.requestRender && F.requestRender();}''', [center, radius, view])


async def zoom_result(r, f=0.75):
    m = await r.call('get_model', {})
    a, b = m['result']['min'], m['result']['max']
    c = [(a[i] + b[i]) / 2 for i in range(3)]
    rad = max(b[i] - a[i] for i in range(3)) * f
    await zoom(r, c, rad)

# ---------------------------------------------------------------- Clips
PRIM = {
  'box': ('box', [30, 20, 15], {}), 'rbox': ('box', [30, 20, 15], {'round': 4}), 'cylinder': ('cylinder', [24, 24, 20], {}),
  'sphere': ('sphere', [24, 24, 24], {}), 'cone': ('cone', [24, 24, 24], {}), 'wedge': ('wedge', [30, 20, 15], {}),
  'pyramid': ('pyramid', [26, 26, 20], {}), 'tube': ('tube', [26, 26, 20], {'wall': 3}), 'text': ('text', [40, 10, 4], {'text': 'Forma'}),
  'thread': ('thread', [10, 10, 24], {}),
}
async def clip_prim(r, key):
    t, size, extra = PRIM[key]
    await fresh(r.pg); await zoom(r, [0, 0, 12], 34); await r.view_region()
    await r.cursor(r.region['x'] + 20, r.region['y'] + 60); await r.hold(0.4)
    c = await r.scr([0, 0, 0]); await r.glide(c[0], c[1], 0.7, real=False)
    o = await r.call('add_shape', {'type': t, 'size': size, 'x': 0, 'y': 0, **extra})
    await r.js(f'()=>{F}.setSelection([{o["id"]}])')
    await r.click(real=False); await r.hold(0.6)
    h = await r.handle('height')
    if h:
        await r.glide(h[0], h[1], 0.5)
        await r.glide(h[0], h[1] - 70, 1.0, drag=True)
    hs = await r.handle('size', [1, 0, -1])
    if hs:
        await r.glide(hs[0], hs[1], 0.6)
        await r.glide(hs[0] + 60, hs[1] + 25, 1.0, drag=True)
    await r.cursor(0, 0, False); await r.hold(1.0)

HOLE = {'hole-hcyl': ('cylinder', [10, 10, 30], {}), 'hole-hbox': ('box', [12, 12, 30], {}), 'hole-htext': ('text', [30, 8, 2], {'text': 'B&K'}), 'hole-hthread': ('thread', [10, 10, 30], {})}
async def clip_hole(r, key):
    t, size, extra = HOLE[key]
    await fresh(r.pg); await zoom(r, [0, 0, 8], 34); await r.view_region()
    await r.call('add_shape', {'type': 'box', 'size': [44, 30, 14], 'x': 0, 'y': 0, 'color': '#2e86ab'})
    zb = 10 if t == 'text' else -5
    o = await r.call('add_shape', {'type': t, 'hole': True, 'size': size, 'x': 32, 'y': -18, 'z': zb if t == 'text' else 0, **extra})
    await r.js(f'()=>{F}.setSelection([{o["id"]}])'); await r.hold(0.6)
    follow = lambda: r.scr([0, 0, 15])
    p = await r.scr([32, -18, 15]); await r.glide(p[0], p[1], 0.5, real=False)
    await r.anim(o['id'], {'x': 32, 'y': -18, 'z': zb if t == 'text' else 0}, {'x': 0, 'y': 0, 'z': 11 if t == 'text' else -5}, 1.2, follow=follow)
    await r.cursor(0, 0, False); await r.hold(0.6)
    await r.js(f'()=>{F}.setSelection([])')
    await r.pg.click('#resultChk'); await r.hold(1.6)

async def clip_select(r, key):
    await fresh(r.pg); await zoom(r, [0, 0, 6], 40); await r.view_region()
    a = await r.call('add_shape', {'type': 'box', 'size': [20, 20, 12], 'x': -18, 'y': 0, 'color': '#e4572e'})
    b = await r.call('add_shape', {'type': 'cylinder', 'size': [18, 18, 14], 'x': 18, 'y': 0, 'color': '#2e86ab'})
    await r.hold(0.3)
    p = await r.scr([-18, 0, 12]); await r.click(p[0], p[1])
    await r.anim(a['id'], {'x': -18, 'y': 0}, {'x': -18, 'y': -14}, 0.9, follow=lambda: r.scr([-18, -14, 12]) if False else r.scr([-18, 0, 12]))
    await r.anim(a['id'], {'x': -18, 'y': -14}, {'x': -18, 'y': 0}, 0.7)
    s = await r.scr([-40, 30, 0]); e = await r.scr([40, -30, 0])
    await r.glide(s[0], s[1], 0.6)
    await r.glide(e[0], e[1], 1.2, drag=True)
    await r.cursor(0, 0, False); await r.hold(1.0)

async def clip_drill(r, key):
    await fresh(r.pg); await zoom(r, [0, 0, 6], 34); await r.view_region()
    await r.call('add_shape', {'type': 'box', 'size': [50, 30, 10], 'color': '#3bb273'})
    await r.js(f'()=>{F}.setTool("drill")'); await r.hold(0.3)
    for x in (-15, 15):
        p = await r.scr([x, 0, 10]); await r.glide(p[0], p[1], 0.7); await r.hold(0.3); await r.click()
    await r.cursor(0, 0, False); await r.js(f'()=>{F}.setTool("select")')
    await r.pg.click('#resultChk'); await r.hold(1.5)

async def clip_measure(r, key):
    await fresh(r.pg, result=True); await zoom(r, [0, 0, 6], 34, 'top'); await r.view_region()
    await r.call('add_shape', {'type': 'box', 'size': [50, 30, 10], 'color': '#7768ae'})
    await r.call('add_shape', {'type': 'cylinder', 'hole': True, 'size': [6, 6, 12], 'x': -14, 'z': -1})
    await r.call('add_shape', {'type': 'cylinder', 'hole': True, 'size': [6, 6, 12], 'x': 16, 'z': -1})
    await r.js(f'()=>{F}.setTool("measure")'); await r.hold(0.4)
    for x in (-14, 16):
        p = await r.scr([x, 0, 10]); await r.glide(p[0] + 4, p[1] + 3, 0.7); await r.hold(0.2); await r.click()
    await r.hold(0.4)
    p = await r.scr([25, -15, 10]); await r.glide(p[0] - 3, p[1] + 3, 0.7); await r.click()
    p = await r.scr([-25, -15, 10]); await r.glide(p[0] + 3, p[1] + 3, 0.8); await r.click()
    await r.cursor(0, 0, False); await r.hold(1.4)
    await r.js(f'()=>{F}.setTool("select")')

async def clip_pull(r, key):
    await fresh(r.pg); await zoom(r, [0, 0, 10], 36); await r.view_region()
    await r.call('add_shape', {'type': 'box', 'size': [44, 30, 14], 'color': '#2e86ab'})
    await r.js(f'()=>{F}.setTool("pull")'); await r.hold(0.3)
    a = await r.scr([-14, -9, 14]); b = await r.scr([4, 7, 14])
    await r.glide(a[0], a[1], 0.6)
    await r.glide(b[0], b[1], 1.0, drag=True); await r.hold(0.4)
    async def tip_of(p, n):
        a = await r.scr(p); b = await r.scr([p[0] + n[0], p[1] + n[1], p[2] + n[2]])
        dx, dy = b[0] - a[0], b[1] - a[1]; L = math.hypot(dx, dy) or 1
        return a, (dx / L, dy / L)
    a0, d = await tip_of([-5, -1, 14], [0, 0, 1])
    tx, ty = a0[0] + d[0] * 40, a0[1] + d[1] * 40
    await r.glide(tx, ty, 0.5)
    await r.glide(tx + d[0] * 60, ty + d[1] * 60, 1.2, drag=True); await r.hold(0.6)
    # ganze Seite ziehen
    f = await r.scr([22, 0, 7]); await r.glide(f[0], f[1], 0.6); await r.click()
    a1, d1 = await tip_of([22, 0, 7], [1, 0, 0])
    tx, ty = a1[0] + d1[0] * 40, a1[1] + d1[1] * 40
    await r.glide(tx, ty, 0.4)
    await r.glide(tx + d1[0] * 50, ty + d1[1] * 50, 1.0, drag=True)
    await r.cursor(0, 0, False); await r.js(f'()=>{F}.setTool("select")'); await r.hold(1.2)

async def clip_result(r, key):
    await fresh(r.pg); await zoom(r, [0, 0, 6], 32); await r.view_region()
    await r.call('add_shape', {'type': 'box', 'size': [44, 30, 12], 'round': 3, 'color': '#e4572e'})
    await r.call('add_shape', {'type': 'cylinder', 'hole': True, 'size': [10, 10, 16], 'x': -10, 'z': -2})
    await r.call('add_shape', {'type': 'box', 'hole': True, 'size': [12, 34, 6], 'x': 12, 'z': 8})
    await r.js(f'()=>{F}.setSelection([])'); await r.hold(1.0)
    for _ in range(2):
        await r.pg.click('#resultChk'); await r.hold(1.2)

async def clip_overhang(r, key):
    await fresh(r.pg, result=True); await zoom(r, [0, 0, 10], 34); await r.view_region()
    await r.call('add_shape', {'type': 'cylinder', 'size': [12, 12, 14], 'color': '#3bb273'})
    await r.call('add_shape', {'type': 'box', 'size': [44, 20, 5], 'z': 14, 'color': '#3bb273'})
    await r.hold(0.8)
    await r.pg.click('#overhangChk'); await r.hold(0.6)
    # Kamera langsam unter das Teil fahren
    for i in range(1, 25):
        t = i / 24
        await r.js('''(t)=>{const F=window.formwerk; const el=0.55-1.1*t; const az=-0.9; const R=120; F.controls.target.set(0,0,10); F.camera.position.set(R*Math.cos(el)*Math.cos(az), R*Math.cos(el)*Math.sin(az), 10+R*Math.sin(el)); F.controls.update(); F.requestRender&&F.requestRender();}''', t)
        await r.frame()
    await r.hold(1.6)

async def modal_then_3d(r, open_cmd, steps, view_center=[0, 0, 10], view_rad=40):
    await r.pg.evaluate(f'{F}.api.call ? 0 : 0')
    await r.js(f'''()=>{{ document.querySelector('[data-cmd="{open_cmd}"]').click(); }}''') if open_cmd else None
    await r.pg.wait_for_timeout(300)
    await r.el_region('#modalCard')
    await r.cursor(r.region['x'] + r.region['width'] * 0.8, r.region['y'] + r.region['height'] * 0.85)
    await r.hold(0.6)
    await steps()

async def clip_generators(r, key):
    await fresh(r.pg); await zoom(r, [0, 0, 8], 34)
    async def steps():
        await r.click_el('#modalCard [data-g="clip"]'); await r.hold(0.8)
        await r.click_el('#genGo')
        await r.cursor(0, 0, False); await r.js(f'()=>{F}.setSelection([])'); await r.view_region()
        await zoom(r, [0, 0, 6], 24); await r.hold(0.4)
        await r.pg.click('#resultChk'); await r.hold(1.6)
    await modal_then_3d(r, 'generators', steps)

def make_image(kind):
    im = Image.new('RGB', (600, 400), 'white'); d = ImageDraw.Draw(im)
    if kind == 'heart':
        d.ellipse((150, 80, 310, 240), fill='black'); d.ellipse((290, 80, 450, 240), fill='black'); d.polygon([(160, 190), (440, 190), (300, 350)], fill='black')
    elif kind == 'part':
        d.rounded_rectangle((80, 120, 520, 280), 60, fill='black'); d.ellipse((140, 170, 200, 230), fill='white'); d.ellipse((400, 170, 460, 230), fill='white'); d.rectangle((270, 150, 330, 250), fill='white')
    else:
        for i in range(12, 0, -1):
            v = int(255 * i / 12); d.ellipse((300 - i * 22, 200 - i * 15, 300 + i * 22, 200 + i * 15), fill=(v, v, v))
    p = f'/tmp/tip_{kind}.png'; im.save(p); return p

async def clip_import(r, key):
    kind = {'import-outline': 'heart', 'import-part': 'part', 'import-relief': 'relief'}[key]
    path = make_image(kind)
    await fresh(r.pg); await zoom(r, [0, 0, 4], 40)
    cmd = key
    async def steps():
        inp = '#relFile' if key == 'import-relief' else '#impFile'
        await r.pg.set_input_files(inp, path); await r.pg.wait_for_timeout(600)
        if key == 'import-part':
            await r.pg.uncheck('#impLargest') if await r.pg.is_checked('#impLargest') else None
            await r.pg.wait_for_timeout(300)
        await r.hold(1.2)
        await r.click_el('#relGo' if key == 'import-relief' else '#impGo')
        await r.cursor(0, 0, False); await r.js(f'()=>{F}.setSelection([])')
        await r.view_region()
        await zoom_result(r, 0.6)
        await r.pg.click('#resultChk'); await r.hold(2.0)
    await modal_then_3d(r, cmd, steps)

async def clip_sketch(r, key):
    await fresh(r.pg); await zoom(r, [0, 0, 30], 50)
    async def steps():
        await r.el_region('#skCanvas', 2)
        b = await r.pg.locator('#skCanvas').bounding_box()
        ox = await r.js('''()=>{return null}''')
        cx, cy = b['x'] + b['width'] / 2, b['y'] + b['height'] / 2
        await r.click_el('#skModes [data-m="revolve"]') if False else await r.js('''()=>document.querySelector('#skModes [data-m="revolve"]').click()''')
        pts = [(0, 140), (90, 140), (130, 40), (70, -60), (90, -150)]
        for dx, dy in pts:
            await r.click(cx + dx, cy + dy)
        await r.click(cx + 130, cy + 40)
        await r.pg.fill('#skR', '25'); await r.pg.press('#skR', 'Enter'); await r.hold(0.3)
        await r.click(cx + 70, cy - 60)
        await r.pg.fill('#skR', '15'); await r.pg.press('#skR', 'Enter')
        await r.pg.fill('#skParams [data-alt="hollow"]', '2'); await r.pg.press('#skParams [data-alt="hollow"]', 'Enter'); await r.hold(1.0)
        await r.el_region('#modalCard')
        await r.click_el('#skGo')
        await r.cursor(0, 0, False); await r.js(f'()=>{F}.setSelection([])'); await r.view_region()
        await zoom_result(r, 0.8)
        await r.pg.click('#resultChk'); await r.hold(2.0)
    await modal_then_3d(r, 'sketch', steps)

async def clip_lid(r, key):
    await fresh(r.pg)
    c = await r.call('add_shape', {'type': 'cylinder', 'size': [40, 40, 45], 'color': '#3bb273'})
    await r.js(f'()=>{F}.setSelection([{c["id"]}])')
    async def steps():
        await r.click_el('#modalCard [data-k="screwon"]'); await r.hold(0.6)
        await r.click_el('#lidGo')
        await r.cursor(0, 0, False); await r.js(f'()=>{F}.setSelection([])'); await r.view_region()
        await zoom_result(r, 0.62)
        await r.pg.click('#resultChk'); await r.hold(2.2)
    await modal_then_3d(r, 'lid', steps)

async def clip_mirror(r, key):
    await fresh(r.pg)
    w = await r.call('add_shape', {'type': 'wedge', 'size': [24, 16, 14], 'rotation': [0, 0, 20], 'x': -14, 'color': '#f2a541'})
    await r.js(f'()=>{F}.setSelection([{w["id"]}])'); await zoom(r, [0, 0, 7], 30)
    async def steps():
        await r.click_el('#mGo')
        await r.cursor(0, 0, False); await r.view_region(); await r.hold(2.0)
    await modal_then_3d(r, 'mirror', steps)

async def clip_pattern(r, key):
    await fresh(r.pg)
    await r.call('add_shape', {'type': 'cylinder', 'size': [30, 30, 4], 'color': '#7768ae'})
    c = await r.call('add_shape', {'type': 'cylinder', 'size': [6, 6, 10], 'x': 22, 'color': '#e4572e'})
    await r.js(f'()=>{F}.setSelection([{c["id"]}])'); await zoom(r, [0, 0, 4], 34)
    async def steps():
        await r.click_el('#pType [data-t="circle"]'); await r.hold(0.3)
        await r.pg.fill('#pN', '10'); await r.pg.select_option('#pC', 'zero'); await r.hold(0.6)
        await r.click_el('#pGo')
        await r.cursor(0, 0, False); await r.js(f'()=>{F}.setSelection([])'); await r.view_region(); await r.hold(2.0)
    await modal_then_3d(r, 'pattern', steps)

async def clip_split(r, key):
    await fresh(r.pg, result=True)
    s = await r.call('add_shape', {'type': 'sphere', 'size': [34, 34, 34], 'color': '#2e86ab'})
    await r.js(f'()=>{F}.setSelection([{s["id"]}])'); await zoom(r, [15, 0, 14], 36)
    async def steps():
        await r.click_el('#sGo')
        await r.cursor(0, 0, False); await r.js(f'()=>{F}.setSelection([])'); await r.view_region(); await r.hold(2.0)
    await modal_then_3d(r, 'split', steps)

async def clip_shell(r, key):
    await fresh(r.pg, result=True); await zoom(r, [0, 0, 14], 30); await r.view_region()
    c = await r.call('add_shape', {'type': 'box', 'size': [36, 26, 26], 'round': 4, 'edge_mode': 'vertical', 'color': '#e4572e'})
    await r.hold(0.8)
    for wall, op in [(3, 'top'), (3, 'top'), (1.5, 'top'), (1.5, 'none')]:
        await r.call('update_object', {'id': c['id'], 'shell': {'wall': wall, 'open': op}}); await r.hold(0.9)
    await r.call('update_object', {'id': c['id'], 'shell': {'wall': 2, 'open': 'top'}}); await r.hold(1.0)

async def clip_surface(r, key):
    await fresh(r.pg, result=True); await zoom(r, [0, 0, 20], 30); await r.view_region()
    c = await r.call('add_shape', {'type': 'cylinder', 'size': [36, 36, 40], 'color': '#8a8f96'})
    await r.call('update_object', {'id': c['id'], 'shell': {'wall': 2.5, 'open': 'top'}}); await r.hold(0.6)
    for n in (12, 24, 36, 48):
        await r.call('update_object', {'id': c['id'], 'ribs': {'n': n, 'depth': 1.2, 'style': 'rib', 'twist': 0}}); await r.hold(0.45)
    for tw in range(0, 121, 15):
        await r.call('update_object', {'id': c['id'], 'ribs': {'n': 48, 'depth': 1.2, 'style': 'rib', 'twist': tw}}); await r.frame(2)
    await r.hold(1.2)

async def clip_edges(r, key):
    await fresh(r.pg, result=True); await zoom(r, [0, 0, 8], 30); await r.view_region()
    c = await r.call('add_shape', {'type': 'box', 'size': [36, 26, 16], 'color': '#3bb273'})
    await r.hold(0.6)
    for i in range(0, 15):
        await r.call('update_object', {'id': c['id'], 'round': round(i * 0.45, 2)}); await r.frame(2)
    await r.call('update_object', {'id': c['id'], 'edge_type': 'chamfer'}); await r.hold(1.0)
    await r.call('update_object', {'id': c['id'], 'edge_type': 'round'}); await r.hold(0.8)

CLIPS = {**{k: clip_prim for k in PRIM}, **{k: clip_hole for k in HOLE},
         'tool-select': clip_select, 'tool-drill': clip_drill, 'tool-measure': clip_measure, 'tool-pull': clip_pull,
         'result': clip_result, 'overhang': clip_overhang, 'generators': clip_generators,
         'import-outline': clip_import, 'import-part': clip_import, 'import-relief': clip_import,
         'sketch': clip_sketch, 'lid': clip_lid, 'mirror': clip_mirror, 'pattern': clip_pattern, 'split': clip_split,
         'shell': clip_shell, 'surface': clip_surface, 'edges': clip_edges}

async def main(keys):
    os.makedirs(OUT, exist_ok=True)
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'])
        for key in keys:
            pg = await br.new_page(viewport={'width': 1280, 'height': 800})
            errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto(URL)
            await pg.wait_for_function('window.formwerk && !document.querySelector("#loading")', timeout=30000)
            await pg.evaluate("localStorage.setItem('forma.tips','false')")
            await pg.evaluate(CURSOR_JS)
            r = Rec(pg, key)
            try:
                await CLIPS[key](r, key)
                size = r.encode()
                print(f'{key}: {r.n} Bilder, {size // 1024} KB', ('FEHLER ' + '; '.join(errs)) if errs else '', flush=True)
            except Exception as e:
                print(f'{key}: ABBRUCH {e}', flush=True)
            await pg.close()
        await br.close()

if __name__ == '__main__':
    asyncio.run(main(sys.argv[1:] or list(CLIPS)))
