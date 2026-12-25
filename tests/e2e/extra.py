import asyncio, json
from playwright.async_api import async_playwright
res = []
def check(n, c, i=''): res.append(c); print(('  ✓ ' if c else '  ✗ ') + n + ('' if c else '  → ' + str(i)))
async def login(page, code, pw='demo1234'):
    await page.goto('http://localhost:8765/index.html'); await page.wait_for_selector('#login-form'); await page.wait_for_timeout(1200)
    await page.fill('#login-code', code); await page.fill('#login-pw', pw); await page.click('#login-btn')
    await page.wait_for_selector('#app:not([hidden])', timeout=20000); await page.wait_for_function('!Sync.state.running'); await page.wait_for_timeout(500)
async def sync(page):
    await page.evaluate("Sync.run({silent:true})"); await page.wait_for_timeout(200); await page.wait_for_function('!Sync.state.running')
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 1280, 'height': 860})
        page = await ctx.new_page(); errs = []
        page.on('pageerror', lambda e: errs.append(str(e))); page.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await login(page, 'admin')
        # เพิ่มผู้ใช้
        await page.evaluate("location.hash='#/users'"); await page.wait_for_selector('#u-body table')
        await page.click('#u-new'); await page.fill('.modal [name=emp_code]', 'E4001'); await page.fill('.modal [name=name]', 'ทดสอบ เพิ่มผู้ใช้')
        await page.select_option('.modal [name=role]', 'researcher'); pw = await page.input_value('#u-pw')
        await page.click('.modal-foot .btn-primary'); await page.wait_for_selector('code.big', timeout=8000)
        await page.wait_for_timeout(1200); n = await page.locator('#u-body tbody tr').count()
        check('ผู้ดูแลเพิ่มผู้ใช้ใหม่ได้และแสดงรหัสเริ่มต้น', n == 6, n)
        await page.click('.modal-head [data-close]')
        # เพิ่มเข้าทีมโครงการ PEST
        pest = await page.evaluate("Local.list('project').filter(p=>p.code==='PEST-69')[0].id")
        await page.evaluate("location.hash='#/projects'"); await page.wait_for_selector(f'[data-team="{pest}"]')
        await page.click(f'[data-team="{pest}"]'); await page.wait_for_selector('#tm-add', timeout=8000)
        uid = await page.evaluate("[...document.querySelectorAll('#tm-user option')].filter(o=>o.textContent.indexOf('E4001')>=0)[0].value")
        await page.select_option('#tm-user', uid); await page.select_option('#tm-role', 'researcher'); await page.click('#tm-add'); await page.wait_for_timeout(1200)
        mem = await page.evaluate(f"Data.members('{pest}').some(m => m.emp_code === 'E4001' && m.role === 'researcher')")
        check('เพิ่มสมาชิกเข้าทีมโครงการได้ (ออนไลน์)', mem)
        await page.click('.modal-head [data-close]')
        # แก้แบบฟอร์ม: เพิ่มช่องตัวเลือก
        await page.evaluate("id => App.setProject(id)", pest)
        await page.evaluate("location.hash='#/forms'"); await page.wait_for_timeout(500)
        await page.evaluate("document.querySelector('[data-act=edit][data-type=form]').click()"); await page.wait_for_selector('.builder')
        await page.select_option('#b-type', 'select'); await page.click('#b-add'); await page.wait_for_selector('#fe-label')
        await page.fill('#fe-label', 'Weather condition'); await page.fill('#fe-opts', 'แดดจัด\nเมฆมาก\nฝนตก')
        await page.click('.modal-wrap:last-child .modal-foot .btn-primary'); await page.wait_for_timeout(300)
        await page.click('.modal-foot .btn-primary:has-text("บันทึกแบบฟอร์ม")'); await page.wait_for_timeout(600); await sync(page)
        f = await page.evaluate(f"(() => {{ const f = Data.forms('{pest}').filter(x=>x.name.indexOf('สำรวจ')>=0)[0]; return {{v: f.version, has: f.schema.fields.some(x=>x.key==='weather_condition'), dirty: f._dirty}}; }})()")
        check('ตัวสร้างแบบฟอร์ม: เพิ่มช่องใหม่ บันทึก และซิงค์ (version เพิ่ม)', f['has'] and f['v'] == 2 and not f['dirty'], f)
        # นำเข้า GeoJSON
        gj = {"type": "FeatureCollection", "features": [
            {"type": "Feature", "properties": {"code": "PS-01"}, "geometry": {"type": "Polygon", "coordinates": [[[99.63, 13.96], [99.632, 13.96], [99.632, 13.962], [99.63, 13.962], [99.63, 13.96]]]}},
            {"type": "Feature", "properties": {"code": "NEW-GJ", "farmer": "นายใหม่ ทดสอบ"}, "geometry": {"type": "Polygon", "coordinates": [[[99.64, 13.97], [99.641, 13.97], [99.641, 13.971], [99.64, 13.971], [99.64, 13.97]]]}}]}
        open('/home/claude/e2e/plots.geojson', 'w').write(json.dumps(gj))
        await page.evaluate("location.hash='#/plots'"); await page.wait_for_selector('#btn-geojson'); await page.click('#btn-geojson')
        await page.set_input_files('#gj-file', '/home/claude/e2e/plots.geojson'); await page.wait_for_selector('#gj-apply')
        await page.screenshot(path='/home/claude/e2e/70-geojson.png')
        await page.click('#gj-apply'); await page.wait_for_timeout(800); await sync(page)
        g = await page.evaluate(f"(() => {{ const ps = Data.plots('{pest}'); const a = ps.filter(p=>p.code==='PS-01')[0], b = ps.filter(p=>p.code==='NEW-GJ')[0]; return {{upd: !!(a && a.boundary), created: !!b, rai: b && b.area_rai, dirty: (a&&a._dirty)||(b&&b._dirty)}}; }})()")
        check('นำเข้า GeoJSON: อัปเดตขอบเขตแปลงเดิม + สร้างแปลงใหม่ + คำนวณพื้นที่ไร่', g['upd'] and g['created'] and g['rai'] and g['rai'] > 5 and not g['dirty'], g)
        await page.evaluate("Auth.logout()"); await page.wait_for_selector('#login-form')
        # ---- ผู้ใช้ใหม่: บังคับเปลี่ยนรหัสผ่าน
        await login(page, 'E4001', pw)
        await page.wait_for_selector('#cp-old', timeout=8000)
        await page.fill('#cp-old', pw); await page.fill('#cp-new', 'Field-New-2026'); await page.fill('#cp-new2', 'Field-New-2026')
        await page.click('.modal-foot .btn-primary'); await page.wait_for_timeout(1500); await sync(page)
        n2 = await page.evaluate("Local.list('project').map(p=>p.code).join(',')")
        check('ผู้ใช้ใหม่ถูกบังคับเปลี่ยนรหัสผ่าน แล้วเห็นเฉพาะโครงการที่ถูกเพิ่ม (PEST-69)', n2 == 'PEST-69', n2)
        # ออฟไลน์ล็อกอินด้วยรหัสใหม่
        await page.evaluate("Auth.logout()"); await page.wait_for_selector('#login-form')
        await ctx.set_offline(True)
        await page.fill('#login-code', 'E4001'); await page.fill('#login-pw', 'Field-New-2026'); await page.click('#login-btn')
        await page.wait_for_selector('#app:not([hidden])', timeout=15000)
        n3 = await page.evaluate("Local.list('project').length")
        check('เข้าสู่ระบบแบบออฟไลน์ด้วยรหัสผ่านใหม่ และเปิดข้อมูลเดิมได้', n3 == 1, n3)
        await page.evaluate("Auth.logout()"); await page.wait_for_selector('#login-form')
        await page.fill('#login-code', 'E2001'); await page.fill('#login-pw', 'demo1234'); await page.click('#login-btn'); await page.wait_for_timeout(1500)
        t = await page.evaluate("[...document.querySelectorAll('.toast')].map(t=>t.innerText).join(' | ')")
        check('ออฟไลน์: บัญชีที่ไม่เคยใช้บนเครื่องนี้เข้าไม่ได้ พร้อมคำอธิบาย', 'ครั้งแรก' in t, t)
        await ctx.set_offline(False)
        # ---- admin ยกเลิก session ของผู้ใช้ → ผู้ใช้ต้องเข้าสู่ระบบซ้ำเพื่อซิงค์ โดยข้อมูลไม่หาย
        await login(page, 'E4001', 'Field-New-2026')
        uid4 = await page.evaluate("Local.uid")
        rv = await page.evaluate(f"""(async () => {{ const l = await DemoServer.handle({{action:'auth.login', payload:{{emp_code:'admin', password:'demo1234'}}}});
            const r = await DemoServer.handle({{action:'users.revokeSessions', token: l.data.token, payload:{{user_id: '{uid4}'}}}}); return r.ok; }})()""")
        check('ผู้ดูแลระบบ (จากอีกเครื่อง) สั่งออกจากระบบทุกอุปกรณ์ของผู้ใช้', rv)
        await page.evaluate("Local.meta.settings.autoSync = false")
        pest4 = await page.evaluate("Local.list('project')[0].id")
        await page.evaluate("id => location.hash='#/record?plot=' + Data.plots(id)[0].id", pest4); await page.wait_for_selector('[data-k=surveyed]')
        await page.fill('[data-k=surveyed]', '40'); await page.fill('[data-k=infested]', '4')
        await page.evaluate("document.querySelector('details.gps-manual').open = true")
        await page.fill('[data-gps-lat=gps]', '13.97'); await page.fill('[data-gps-lng=gps]', '99.64'); await page.click('label.seg-opt:has-text("1 - น้อย")')
        await page.click('#r-save'); await page.wait_for_selector('.saved')
        await page.evaluate("Sync.run({silent:true})"); await page.wait_for_function('!Sync.state.running'); await page.wait_for_timeout(400)
        st = await page.evaluate("({need: Local.meta.needsReauth, pending: Sync.counts().pending, banner: !document.getElementById('banner').hidden})")
        check('token ถูกยกเลิก → แจ้งให้เข้าสู่ระบบซ้ำ ข้อมูลรอซิงค์ไม่หาย', st['need'] and st['pending'] == 1 and st['banner'], st)
        await page.click('#btn-reauth'); await page.wait_for_selector('#reauth-pw'); await page.fill('#reauth-pw', 'Field-New-2026')
        await page.click('.modal-foot .btn-primary'); await page.wait_for_timeout(1500); await page.wait_for_function('!Sync.state.running')
        st2 = await page.evaluate("({need: Local.meta.needsReauth, pending: Sync.counts().pending})")
        check('เข้าสู่ระบบซ้ำในแอป แล้วซิงค์ข้อมูลที่ค้างสำเร็จ', not st2['need'] and st2['pending'] == 0, st2)
        print('errors:', errs or 'none'); print(f'{sum(res)}/{len(res)} ผ่าน')
        await b.close()
asyncio.run(main())
