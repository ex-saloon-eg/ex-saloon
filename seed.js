// Initial catalogue. Used once to create data/db.json. After that, edit everything from /admin.
let n = 0;
const id = (p) => p + '_' + (++n);
const I = (cat, name, en, desc, price, mins, image, focus) => ({
  id: id('i'), cat, name, en, desc, price, mins, image: '/img/' + image + '.jpg', focus: focus || '50% 50%', active: true,
});

const items = [
  // ---------- قصات الشعر ----------
  I('service', 'حلاقة شعر', 'Haircut', 'قصة شعر رجالي على ذوقك، بالمقص أو الماكينة مع تحديد وتشطيب.', 80, 30, 'ir18', '50% 40%'),
  I('service', 'دقن', 'Beard', 'تشكيل وتهذيب وتحديد الدقن بالترمر والموس.', 70, 20, 'eg_shave', '55% 50%'),
  I('service', 'استشوار', 'Blow-Dry', 'استشوار وتصفيف الشعر لإطلالة مرتبة وحجم مظبوط.', 50, 20, 'ir14', '50% 40%'),
  I('service', 'كيرلي ويفي', 'Curly Wavy', 'تحديد وترتيب الشعر الكيرلي الويفي مع الحفاظ على الحركة الطبيعية.', 0, 45, 'ir20', '50% 30%'),
  I('service', 'ويفي', 'Wavy', 'تصفيف وتنعيم الشعر الويفي بشكل مرتب وناعم.', 0, 40, 'ir15', '50% 40%'),
  I('service', 'صبغة', 'Colour', 'صبغة شعر أو تغطية الشيب بخامات جيدة.', 0, 60, 'ir10', '50% 40%'),
  I('service', 'حلاقة أطفال', 'Kids Haircut', 'قصة للأطفال بصبر وهدوء، بالستايل اللي يختاره.', 0, 25, 'dubai', '50% 55%'),

  // ---------- الدقن ----------

  // ---------- الخدمات ----------

  // ---------- الباقات ----------
  I('package', 'حلاقة شعر + دقن', 'Haircut + Beard', 'باقة كاملة: حلاقة شعر ودقن مع بعض بسعر موفّر.', 150, 60, 'ir18', '50% 40%'),

  // ---------- المقصات ----------

  // ---------- الماكينات ----------
];

module.exports = {
  settings: {
    name: 'eX SALOON', nameEn: 'eX SALOON',
    tagline: 'حلاقة رجالية فاخرة',
    phone: '+20 10 07404888',
    whatsapp: '201007404888',
    address: 'العنوان هنا (عدّله من لوحة التحكم)',
    mapUrl: '',
    openTime: '11:00', closeTime: '23:30', slotMinutes: 30,
    closedDays: [5],           // 0=Sunday ... 5=Friday (يوم الإجازة)
    minutesPerClient: 25,      // used for the estimated waiting time
    queueOpen: true,
    depositPercent: 30,
    payOnArrival: true,
    depositEnabled: true,
    depositInstructions: 'حوّل العربون على إنستا باي أو فودافون كاش على الرقم +20 10 07404888 واكتب رقم العملية في الحجز.',
    heroTitle: 'فن الحلاقة .. على أصوله',
    heroText: 'قصات شعر ودقن واستشوار وصبغة وكيرلي، بإيد حلاقين شاطرين، في مكان يليق بيك.',
    instagram: '', facebook: '',
  },
  items,
  barbers: [
    { id: 'b_1', name: 'أبو مكة', title: 'حلاق', image: '', focus: '50% 50%', active: true },
    { id: 'b_2', name: 'أبو حمزة', title: 'حلاق', image: '', focus: '50% 50%', active: true },
  ],
  bookings: [],
  queue: [],
};
