/**
 * ESRD — Cloudflare Worker (ทางเลือกเสริม ไม่จำเป็นสำหรับการใช้งานปกติ)
 * --------------------------------------------------------------------------
 * ระบบหลักเรียก Google Apps Script ได้โดยตรงแล้ว (ใช้ Content-Type: text/plain ซึ่งไม่มี CORS preflight
 * และอ่านผลลัพธ์ JSON ได้จริง) ใช้ Worker นี้เฉพาะเมื่อ:
 *   - เครือข่ายหน่วยงานบล็อก script.google.com / script.googleusercontent.com
 *   - ต้องการจำกัดให้เรียกได้เฉพาะจากเว็บไซต์ GitHub Pages ของหน่วยงาน (ตรวจ Origin)
 *   - ต้องการ URL ที่สั้นและเปลี่ยนปลายทาง Apps Script ได้โดยไม่ต้องแก้แอป
 *
 * ติดตั้งผ่านเว็บ (ไม่ต้องใช้ command line): ดู docs/DEPLOY.md หัวข้อ "ทางเลือก: Cloudflare Worker"
 * ตั้งค่าตัวแปรใน Settings → Variables:
 *   GAS_URL        = https://script.google.com/macros/s/xxxxxxxx/exec
 *   ALLOWED_ORIGIN = https://ชื่อผู้ใช้.github.io   (ไม่มี / ท้าย และไม่ต้องใส่ชื่อ repo)
 * Cloudflare Workers แผนฟรี: 100,000 คำขอต่อวัน ไม่ต้องผูกบัตรเครดิต
 */
export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const allowed = (env.ALLOWED_ORIGIN || '').split(',').map((s) => s.trim()).filter(Boolean);
    const ok = allowed.includes(origin);
    const cors = {
      'Access-Control-Allow-Origin': ok ? origin : 'null',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
      'Vary': 'Origin'
    };
    const json = (obj, status) => new Response(JSON.stringify(obj), { status, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (!ok) return json({ ok: false, error: { code: 'FORBIDDEN_ORIGIN', message: 'ไม่อนุญาตให้เรียกจากเว็บไซต์นี้' } }, 403);
    if (request.method !== 'POST') return json({ ok: false, error: { code: 'METHOD', message: 'ใช้ POST เท่านั้น' } }, 405);
    if (!env.GAS_URL) return json({ ok: false, error: { code: 'CONFIG', message: 'ยังไม่ได้ตั้งค่า GAS_URL ใน Worker' } }, 500);

    const body = await request.text();
    if (body.length > 10 * 1024 * 1024) return json({ ok: false, error: { code: 'TOO_LARGE', message: 'ข้อมูลใหญ่เกิน 10 MB' } }, 413);

    try {
      const res = await fetch(env.GAS_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body, redirect: 'follow' });
      const text = await res.text();
      try { JSON.parse(text); } catch (e) {
        return json({ ok: false, error: { code: 'BAD_UPSTREAM', message: 'Apps Script ไม่ได้ตอบเป็น JSON — ตรวจการ Deploy (ผู้ที่มีสิทธิ์เข้าถึง: ทุกคน)' } }, 502);
      }
      return new Response(text, { status: 200, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
    } catch (e) {
      return json({ ok: false, error: { code: 'UPSTREAM_DOWN', message: 'เชื่อมต่อ Apps Script ไม่ได้' } }, 502);
    }
  }
};
