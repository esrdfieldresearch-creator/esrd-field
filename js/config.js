/**
 * ESRD — ค่าตั้งค่าของแอป (ไฟล์เดียวที่ต้องแก้ตอนติดตั้ง)
 *
 * API_URL: URL ของ Google Apps Script Web App ที่ลงท้ายด้วย /exec
 *   - เว้นว่าง ''  = โหมดเดโม (ข้อมูลตัวอย่าง เก็บในเบราว์เซอร์นี้เท่านั้น)
 *   - URL นี้ไม่ใช่ความลับ ความปลอดภัยมาจากการตรวจรหัสผ่านและสิทธิ์ที่เซิร์ฟเวอร์ทุกคำขอ
 *   - ห้ามใส่รหัสผ่านหรือ API Secret ใด ๆ ในไฟล์นี้ (repository เป็นสาธารณะ)
 */
window.ESRD_CONFIG = {
  API_URL: '',

  ORG_NAME: 'ESRD',
  AUTO_SYNC_MINUTES: 5,

  // แผนที่พื้นหลัง OpenStreetMap (ฟรี ต้องแสดงเครดิต และห้ามดาวน์โหลดจำนวนมากเพื่อใช้ออฟไลน์)
  TILE_URL: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  MAP_CENTER: [15.2, 101.2],
  MAP_ZOOM: 6
};
