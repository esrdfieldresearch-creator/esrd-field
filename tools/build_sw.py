#!/usr/bin/env python3
"""สร้างรายการไฟล์ของแอปและเลขเวอร์ชันใน sw.js (ใช้ตอนพัฒนาเท่านั้น ผู้ใช้ทั่วไปไม่ต้องรัน)
เมื่อแก้ไขไฟล์แอปผ่านหน้าเว็บ GitHub ให้เปลี่ยนค่า VERSION ใน sw.js เองแทน (ดู docs/DEPLOY.md)"""
import hashlib, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INCLUDE_DIRS = ['css', 'js', 'vendor', 'fonts', 'icons']
EXCLUDE = re.compile(r'(\.map$|LICENSE|\.md$|\.txt$)')

files = ['./', 'index.html', 'manifest.webmanifest']
for d in INCLUDE_DIRS:
    for base, _, names in os.walk(os.path.join(ROOT, d)):
        for n in sorted(names):
            rel = os.path.relpath(os.path.join(base, n), ROOT).replace(os.sep, '/')
            if not EXCLUDE.search(rel):
                files.append(rel)
files = sorted(set(files), key=lambda x: (x != './', x))

h = hashlib.sha256()
for f in files:
    p = os.path.join(ROOT, 'index.html' if f == './' else f)
    with open(p, 'rb') as fh:
        h.update(f.encode() + fh.read())
version = 'esrd-' + h.hexdigest()[:10]

sw_path = os.path.join(ROOT, 'sw.js')
src = open(sw_path, encoding='utf-8').read()
src = re.sub(r"const VERSION = '[^']*';", "const VERSION = '%s';" % version, src)
listing = ',\n  '.join("'%s'" % f for f in files)
src = re.sub(r"const ASSETS = \[[^\]]*\];", "const ASSETS = [\n  %s\n];" % listing, src, flags=re.S)
open(sw_path, 'w', encoding='utf-8').write(src)
print(version, len(files), 'files')
