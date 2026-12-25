# ESRD Field Research

ระบบจัดการโครงการวิจัยและบันทึกข้อมูลภาคสนามอ้อย สำหรับหน่วยงานวิจัย ESRD
ใช้บริการฟรีทั้งหมด (GitHub Pages + Google Apps Script + Google Sheets) ใช้งานได้บน Android, iPhone, แท็บเล็ต และคอมพิวเตอร์ บันทึกข้อมูลได้แม้ไม่มีอินเทอร์เน็ต แล้วซิงค์เมื่อกลับมาออนไลน์

- **ทดลองใช้ทันที:** นำขึ้น GitHub Pages ตาม `docs/DEPLOY.md` ขั้นตอน A แล้วเข้าด้วยบัญชีตัวอย่าง (รหัสผ่าน `demo1234`)
- **ใช้งานจริง:** ทำต่อขั้นตอน B–D ใน `docs/DEPLOY.md`
- **สถาปัตยกรรมและฐานข้อมูล:** `docs/ARCHITECTURE.md`
- **ผลการทดสอบ:** `docs/TESTING.md` (รันเองได้ที่ `tests.html`)

## โครงสร้างไฟล์

```
esrd-field/
├── index.html                 หน้าแอป (ไฟล์เดียว ทุกเมนูทำงานในหน้านี้)
├── manifest.webmanifest       ข้อมูลสำหรับติดตั้งเป็นแอป (PWA)
├── sw.js                      Service Worker: เปิดแอปออฟไลน์ (เปลี่ยน VERSION ทุกครั้งที่แก้ไฟล์)
├── tests.html                 หน้าทดสอบระบบ (รันในเบราว์เซอร์)
├── css/app.css                หน้าตาทั้งหมด
├── js/
│   ├── config.js              ★ ไฟล์เดียวที่ต้องแก้: API_URL ของ Apps Script
│   ├── core.js                Business logic (สิทธิ์ ซิงค์ ตรวจข้อมูล) — เหมือน backend/Core.gs ทุกตัวอักษร
│   ├── memory-store.js        ตารางในหน่วยความจำ (โหมดเดโม/ทดสอบ)
│   ├── demo-server.js         เซิร์ฟเวอร์จำลอง + ข้อมูลตัวอย่างสมมติ (ใช้เมื่อ API_URL ว่าง)
│   ├── db.js                  IndexedDB + เข้ารหัส AES-GCM + ล็อกด้วยรหัสผ่าน
│   ├── api.js                 เรียก Apps Script และตรวจผลลัพธ์จริง
│   ├── sync.js                บันทึกในเครื่องก่อน + ซิงค์ + แก้ความขัดแย้ง
│   ├── auth.js                เข้าสู่ระบบออนไลน์/ออฟไลน์ + สิทธิ์ฝั่งหน้าจอ
│   ├── ui.js                  modal, toast, ฟอร์ม, เลือกพิกัด, รูปภาพ, กราฟ
│   ├── form-render.js         สร้างแบบฟอร์มจาก JSON + สูตรคำนวณ + ส่งออก
│   ├── data.js                ดึงข้อมูลจากเครื่อง
│   ├── templates.js           แม่แบบแบบฟอร์ม + ชุดตัวเลือก (โรค แมลง หนอนกอ 5 ชนิด)
│   ├── layout-gen.js          สร้างผัง RCBD / Split Plot / CRD / ทั่วไป
│   ├── util.js, icons.js      ฟังก์ชันช่วย วันที่ไทย สถิติ พื้นที่ ไอคอน
│   ├── app.js                 โครงหน้า เมนู router หน้าเข้าสู่ระบบ
│   └── views/                 11 เมนู: dashboard, projects, plots, layout, record, map,
│                              history, reports, forms, users, settings
├── vendor/                    Leaflet, Chart.js, SheetJS (เก็บในเครื่อง ใช้ออฟไลน์ได้)
├── fonts/                     IBM Plex Sans Thai
├── icons/                     ไอคอนแอป
├── backend/
│   ├── Code.gs                ★ วางใน Apps Script: Web App + Google Sheets/Drive + setup()
│   ├── Core.gs                ★ วางใน Apps Script: สำเนาของ js/core.js
│   └── appsscript.json        manifest (ไม่บังคับ)
├── worker/cloudflare-worker.js   ทางเลือก: ตัวกลาง Cloudflare (ไม่จำเป็น)
├── tests/                     ชุดทดสอบ (core-tests.js ใช้ใน tests.html; run-*.js สำหรับ Node.js)
├── tools/build_sw.py          สร้างรายการไฟล์ใน sw.js (สำหรับนักพัฒนา)
└── docs/                      ARCHITECTURE.md, DEPLOY.md, TESTING.md
```

## สิทธิ์ผู้ใช้งาน

| สิทธิ์ | ทำได้ |
|---|---|
| ผู้ดูแลระบบ (Admin) | จัดการทุกโครงการ ผู้ใช้งาน แม่แบบ และข้อมูลทั้งหมด |
| เจ้าของโครงการ (Project Owner) | สร้างโครงการ แปลง ผังแปลง แบบฟอร์ม และทีมของโครงการตนเอง |
| นักวิจัย (Researcher) | บันทึก แก้ไข/ลบบันทึกของตนเอง และดูข้อมูลเฉพาะโครงการที่ได้รับสิทธิ์ |
| ผู้ชม (Viewer) | ดูข้อมูลและรายงาน ส่งออกได้ แก้ไขไม่ได้ |

ผู้ใช้เข้าร่วมได้หลายโครงการ และไม่เห็นข้อมูลโครงการที่ไม่ได้รับอนุญาต (ตรวจที่เซิร์ฟเวอร์ทุกคำขอ)

## ใบอนุญาตของไลบรารี
Leaflet (BSD-2), Chart.js (MIT), SheetJS Community Edition (Apache-2.0), IBM Plex Sans Thai (SIL OFL 1.1), ไอคอน Lucide (ISC), แผนที่ © OpenStreetMap contributors (ODbL)
