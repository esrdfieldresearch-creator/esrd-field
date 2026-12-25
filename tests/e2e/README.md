# ทดสอบบนเบราว์เซอร์ (สำหรับนักพัฒนา)
ต้องใช้ Python 3 + `pip install playwright` + `playwright install chromium`
1. เปิดเซิร์ฟเวอร์ที่โฟลเดอร์หลักของโปรเจกต์: `python3 -m http.server 8765`
2. รัน `python3 tests/e2e/full.py`, `python3 tests/e2e/extra.py`, `python3 tests/e2e/offline.py`
ทดสอบในโหมดเดโม (ปล่อย API_URL ใน js/config.js ว่างไว้)
