// Initial catalogue. Used once to create data/db.json. After that, edit everything from /admin.
let n = 0;
const id = (p) => p + '_' + (++n);
const I = (cat, name, en, desc, price, mins, image, focus) => ({
  id: id('i'), cat, name, en, desc, price, mins, image: '/img/' + image + '.jpg', focus: focus || '50% 50%', active: true,
});

const items = [
  // ---------- الخدمات والأسعار (الترتيب زي ما العميل بعته) ----------
  I('service', 'حلاقة شعر', 'Haircut', 'قصة شعر رجالي على ذوقك، بالمقص أو الماكينة مع تحديد وتشطيب.', 80, 30, 'gallery/g030', '50% 35%'),
  I('service', 'قص شعر + لحية', 'Haircut + Beard', 'قصة شعر وتحديد اللحية مع بعض في جلسة واحدة.', 150, 60, 'gallery/g017', '50% 35%'),
  I('service', 'دقن', 'Beard', 'تشكيل وتهذيب وتحديد الدقن بالترمر والموس.', 70, 20, 'eg_shave', '55% 50%'),
  I('service', 'حلاقة أطفال', 'Kids Haircut', 'قصة للأطفال بصبر وهدوء، بالستايل اللي يختاره.', 80, 25, 'gallery/g094', '50% 40%'),
  I('service', 'حلاقة كاملة', 'Full Shave', 'حلاقة كاملة بالموس مع كمادات ساخنة وتشطيب ناعم.', 200, 25, 'gallery/g093', '50% 40%'),
  I('service', 'استشوار', 'Blow-Dry', 'استشوار وتصفيف الشعر لإطلالة مرتبة وحجم مظبوط.', 50, 20, 'ir14', '50% 40%'),
  I('service', 'كيرلي ويفي', 'Curly Wavy', 'تحديد وترتيب الشعر الكيرلي الويفي مع الحفاظ على الحركة الطبيعية.', 0, 45, 'gallery/g001', '50% 35%'),
  I('service', 'ويفي', 'Wavy', 'تصفيف وتنعيم الشعر الويفي بشكل مرتب وناعم.', 0, 40, 'ir15', '50% 40%'),
  I('service', 'صبغة شعر', 'Hair Colour', 'صبغة شعر كاملة بخامات جيدة وتغطية شيب متساوية.', 100, 60, 'gallery/g037', '50% 40%'),
  I('service', 'صبغة لحية', 'Beard Colour', 'صبغة وتلوين اللحية بلون طبيعي متساوي.', 50, 30, 'gallery/g018', '50% 35%'),
  I('service', 'تنظيف بشرة كاملة', 'Full Facial Cleanse', 'تنظيف بشرة كامل للوجه مع ترتيب وتنضيف المسام.', 350, 45, 'gallery/g046', '50% 30%'),
  I('service', 'ماسك للوجه', 'Face Mask', 'ماسك منعش للوجه بعد الحلاقة أو التنظيف.', 50, 20, 'gallery/g086', '50% 30%'),
];

module.exports = {
  settings: {
    name: 'eX SALOON', nameEn: 'eX SALOON',
    tagline: 'حلاقة رجالية فاخرة',
    phone: '+20 10 07404888',
    whatsapp: '201007404888',
    address: 'العنوان هنا (عدّله من لوحة التحكم)',
    mapUrl: '',
    openTime: '12:00', closeTime: '02:00', slotMinutes: 30,
    closedDays: [],            // مفتوح كل أيام الأسبوع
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
