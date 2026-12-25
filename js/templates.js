/* ESRD — แม่แบบแบบฟอร์มและชุดตัวเลือกมาตรฐาน (แก้ไขได้ในหน้าจัดการแบบฟอร์ม ไม่ต้องแก้โค้ด) */
var Presets = {
  diseases: ['โรคใบขาว', 'โรคแส้ดำ', 'โรคเหี่ยวเน่าแดง', 'โรคกอตะไคร้', 'โรคใบด่าง', 'โรคยอดบิด (Pokkah boeng)', 'โรคราสนิม', 'โรคใบจุดเหลือง'],
  insects: ['หนอนกออ้อย', 'ด้วงหนวดยาว', 'แมลงนูนหลวง', 'เพลี้ยแป้ง', 'เพลี้ยอ่อนขนปุย', 'ปลวก', 'เพลี้ยจักจั่นปีกลายจุดสีน้ำตาล', 'ไรแมงมุมอ้อย'],
  borers: ['หนอนกอลายจุดเล็ก', 'หนอนกอสีชมพู', 'หนอนกอสีขาว', 'หนอนกอลายใหญ่ (หนอนกอแถบลาย)', 'หนอนกอลายจุดใหญ่'],
  severity: ['0 - ไม่พบ', '1 - น้อย', '2 - ปานกลาง', '3 - รุนแรง', '4 - รุนแรงมาก'],
  stages: ['ระยะงอก (1 เดือน)', 'ระยะแตกกอ (3 เดือน)', 'ระยะย่างปล้อง (6 เดือน)', 'ระยะสุกแก่ (10-12 เดือน)', 'เก็บเกี่ยว']
};

var FormTemplates = {
  growth: {
    name: 'บันทึกการเจริญเติบโตอ้อย',
    description: 'สุ่มวัด 10 ต้นต่อแปลง คำนวณค่าเฉลี่ย SD และจำนวนตัวอย่างอัตโนมัติ',
    schema: { settings: { plot_required: true, use_layout: false }, fields: [
      { key: 'variety', label: 'พันธุ์', type: 'plotinfo', source: 'variety' },
      { key: 'age', label: 'อายุอ้อย', type: 'plotinfo', source: 'age' },
      { key: 'stalk_count', label: 'จำนวนลำต่อ 10 เมตรแถว', type: 'number', unit: 'ลำ', min: 0, decimals: 0, required: true, tag: 'growth' },
      { key: 'plants', label: 'ตัวอย่างรายต้น', type: 'samples', rows: 10, required: true, tag: 'growth', columns: [
        { key: 'height', label: 'ความสูง', unit: 'ซม.', decimals: 1, min: 0, max: 600 },
        { key: 'diameter', label: 'เส้นผ่านศูนย์กลางลำ', unit: 'มม.', decimals: 1, min: 0, max: 60 },
        { key: 'nodes', label: 'จำนวนข้อ', unit: 'ข้อ', decimals: 0, min: 0, max: 60 },
        { key: 'brix', label: 'ค่า Brix', unit: '%', decimals: 1, min: 0, max: 35 },
        { key: 'weight', label: 'น้ำหนักลำ', unit: 'กก.', decimals: 2, min: 0, max: 10 }
      ] },
      { key: 'height_mean', label: 'ความสูงเฉลี่ย', type: 'calc', formula: 'plants.height.mean', unit: 'ซม.', decimals: 1, tag: 'growth' },
      { key: 'brix_mean', label: 'Brix เฉลี่ย', type: 'calc', formula: 'plants.brix.mean', unit: '%', decimals: 1 },
      { key: 'note', label: 'หมายเหตุ', type: 'note' }
    ] }
  },
  pest: {
    name: 'สำรวจโรคและแมลงศัตรูอ้อย',
    description: 'บันทึกพิกัด ชนิดโรค/แมลง หนอนกอ 5 ชนิด ร้อยละการระบาดคำนวณอัตโนมัติ',
    schema: { settings: { plot_required: true, use_layout: false }, fields: [
      { key: 'gps', label: 'พิกัดจุดสำรวจ', type: 'gps', required: true },
      { key: 'variety', label: 'พันธุ์อ้อย', type: 'plotinfo', source: 'variety' },
      { key: 'age', label: 'อายุอ้อย', type: 'plotinfo', source: 'age' },
      { key: 'diseases', label: 'ชนิดโรคที่พบ', type: 'multiselect', options: Presets.diseases.slice(), tag: 'disease' },
      { key: 'insects', label: 'ชนิดแมลงศัตรูที่พบ', type: 'multiselect', options: Presets.insects.slice(), tag: 'pest' },
      { key: 'borers', label: 'หนอนกออ้อย (จำนวนต้นที่ถูกทำลาย แยกชนิด)', type: 'listcount', unit: 'ต้น', options: Presets.borers.slice(), tag: 'pest' },
      { key: 'surveyed', label: 'จำนวนต้นที่สำรวจ', type: 'number', unit: 'ต้น', min: 1, decimals: 0, required: true },
      { key: 'infested', label: 'จำนวนต้นที่พบการระบาด', type: 'number', unit: 'ต้น', min: 0, decimals: 0, required: true },
      { key: 'incidence', label: 'ร้อยละการระบาด', type: 'calc', formula: 'infested / surveyed * 100', unit: '%', decimals: 1, tag: 'incidence' },
      { key: 'severity', label: 'ระดับความรุนแรง', type: 'select', options: Presets.severity.slice(), required: true, tag: 'severity' },
      { key: 'photos', label: 'ภาพถ่ายความเสียหาย', type: 'photo', max: 4 },
      { key: 'note', label: 'หมายเหตุและข้อเสนอแนะ', type: 'note' }
    ] }
  },
  trial: {
    name: 'การทดลองพันธุ์และปุ๋ย',
    description: 'ผูกกับผังแปลงทดลอง กดแปลงย่อยเพื่อกรอกได้ทันที คำนวณผลผลิตตัน/ไร่',
    schema: { settings: { plot_required: true, use_layout: true }, fields: [
      { key: 'trt', label: 'ทรีตเมนต์ / ซ้ำ', type: 'treatment', required: true },
      { key: 'stage', label: 'ระยะการเก็บข้อมูล', type: 'select', options: Presets.stages.slice() },
      { key: 'germination', label: 'ความงอก', type: 'number', unit: '%', min: 0, max: 100, decimals: 1 },
      { key: 'height', label: 'ความสูงเฉลี่ย', type: 'number', unit: 'ซม.', min: 0, decimals: 1, tag: 'growth' },
      { key: 'stalks', label: 'จำนวนลำเก็บเกี่ยวต่อแปลงย่อย', type: 'number', unit: 'ลำ', min: 0, decimals: 0 },
      { key: 'plot_weight', label: 'น้ำหนักอ้อยต่อแปลงย่อย', type: 'number', unit: 'กก.', min: 0, decimals: 1 },
      { key: 'harvest_area', label: 'พื้นที่เก็บเกี่ยว', type: 'number', unit: 'ตร.ม.', min: 0, decimals: 1 },
      { key: 'yield', label: 'ผลผลิต', type: 'calc', formula: 'plot_weight / harvest_area * 1.6', unit: 'ตัน/ไร่', decimals: 2, tag: 'yield' },
      { key: 'brix', label: 'Brix', type: 'number', unit: '%', min: 0, max: 35, decimals: 1 },
      { key: 'pol', label: 'Pol', type: 'number', unit: '%', min: 0, decimals: 2 },
      { key: 'fiber', label: 'เส้นใย (Fiber)', type: 'number', unit: '%', min: 0, decimals: 2 },
      { key: 'ccs', label: 'CCS', type: 'number', min: 0, max: 25, decimals: 2, tag: 'quality' },
      { key: 'sugar_yield', label: 'ผลผลิตน้ำตาล', type: 'calc', formula: 'yield * ccs / 100', unit: 'ตัน CCS/ไร่', decimals: 2 },
      { key: 'note', label: 'หมายเหตุ / ข้อมูลเพิ่มเติม', type: 'note' }
    ] }
  },
  yield: {
    name: 'ประเมินผลผลิตอ้อย',
    description: 'ประเมินผลผลิตก่อนเก็บเกี่ยวจากการสุ่มตัดลำ',
    schema: { settings: { plot_required: true, use_layout: false }, fields: [
      { key: 'variety', label: 'พันธุ์', type: 'plotinfo', source: 'variety' },
      { key: 'age', label: 'อายุอ้อย', type: 'plotinfo', source: 'age' },
      { key: 'stalks_per_rai', label: 'จำนวนลำต่อไร่ (ประเมิน)', type: 'number', unit: 'ลำ', min: 0, decimals: 0, required: true },
      { key: 'stalk_weight', label: 'น้ำหนักเฉลี่ยต่อลำ', type: 'number', unit: 'กก.', min: 0, decimals: 2, required: true },
      { key: 'yield_est', label: 'ผลผลิตประเมิน', type: 'calc', formula: 'stalks_per_rai * stalk_weight / 1000', unit: 'ตัน/ไร่', decimals: 2, tag: 'yield' },
      { key: 'ccs', label: 'CCS (ถ้ามี)', type: 'number', min: 0, max: 25, decimals: 2, tag: 'quality' },
      { key: 'lodging', label: 'การหักล้ม', type: 'select', options: ['ไม่มี', 'เล็กน้อย', 'ปานกลาง', 'มาก'] },
      { key: 'photos', label: 'ภาพถ่ายแปลง', type: 'photo', max: 3 },
      { key: 'note', label: 'หมายเหตุ', type: 'note' }
    ] }
  }
};

var FIELD_TYPE_LABELS = {
  text: 'ข้อความ', number: 'ตัวเลข', date: 'วันที่', time: 'เวลา', datetime: 'วันที่และเวลา', select: 'ตัวเลือก (Dropdown)',
  multiselect: 'เลือกได้หลายข้อ (Checkbox)', checkbox: 'ใช่/ไม่ใช่', photo: 'รูปภาพ', gps: 'พิกัด GPS', note: 'หมายเหตุ (ข้อความยาว)',
  samples: 'ตารางเก็บข้อมูลรายต้น', treatment: 'ทรีตเมนต์และซ้ำ (จากผังแปลง)', calc: 'คำนวณอัตโนมัติ', plotinfo: 'ข้อมูลแปลงอัตโนมัติ',
  listcount: 'นับจำนวนแยกตามรายการ', section: 'หัวข้อแบ่งส่วน'
};
var FIELD_TAG_LABELS = { '': 'ไม่ระบุ', disease: 'ชนิดโรค', pest: 'ชนิดแมลง/ศัตรูพืช', severity: 'ระดับความรุนแรง', incidence: 'ร้อยละการระบาด',
  growth: 'การเจริญเติบโต', yield: 'ผลผลิต', quality: 'คุณภาพอ้อย' };
var PLOTINFO_SOURCES = { variety: 'พันธุ์', age: 'อายุอ้อย', crop_type: 'ประเภทอ้อย', code: 'รหัสแปลง', farmer: 'เกษตรกร', area_rai: 'พื้นที่ (ไร่)', plant_date: 'วันที่ปลูก' };
