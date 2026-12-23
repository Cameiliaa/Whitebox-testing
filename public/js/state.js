// Global Application State
function createScheduleDates() {
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  return Array.from({ length: 7 }, (_, offset) => {
    const date = new Date(today);
    date.setDate(date.getDate() + offset);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    return {
      key,
      label: new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'short' }).format(date),
      short: new Intl.DateTimeFormat('id-ID', { weekday: 'short', day: '2-digit', month: 'short' }).format(date).toUpperCase().replaceAll('.', '')
    };
  });
}

const AppState = {
  currentRole: 'PENYEWA', // 'PENYEWA' or 'ADMIN'
  adminRole: null,
  adminTab: 'bookings', // 'bookings', 'courts', 'products', 'facilities'
  selectedDateIndex: 0,
  adminSelectedDateIndex: 0,
  rescheduleTargetBookingId: null,
  rescheduleTargetSlot: null,
  hours: [
    '08:00 - 09:00', '09:00 - 10:00', '10:00 - 11:00', '11:00 - 12:00',
    '12:00 - 13:00', '13:00 - 14:00', '14:00 - 15:00', '15:00 - 16:00',
    '16:00 - 17:00', '17:00 - 18:00', '18:00 - 19:00', '19:00 - 20:00',
    '20:00 - 21:00', '21:00 - 22:00', '22:00 - 23:00'
  ],
  dates: createScheduleDates(),
  courts: [
    {
      id: 'court-1',
      name: 'Court 1 VIP Indoor',
      type: 'VIP Tournament Edition',
      spec: 'Karpet Vinyl PBSI Li-Ning Hijau · Full AC & LED 800 Lux · Ruang Duduk VIP',
      basePrice: 70000,
      isLocked: false
    },
    {
      id: 'court-2',
      name: 'Court 2 Standard Indoor',
      type: 'Standard Tournament',
      spec: 'Karpet Vinyl PBSI Yonex Hijau · Exhaust Blower Sirkulasi · LED 700 Lux',
      basePrice: 50000,
      isLocked: false
    },
    {
      id: 'court-3',
      name: 'Court 3 Training Indoor',
      type: 'Training & Regular',
      spec: 'Karpet Vinyl PBSI Victor Hijau · Plafon Tinggi 12m · Pencahayaan Merata',
      basePrice: 45000,
      isLocked: false
    }
  ],
  // Booked slots registry by Date + Court + Time
  bookedSlots: {},
  // Equipment Store Items
  products: [
    {
      id: 'prod-raket',
      name: 'Sewa Raket Pro',
      price: 15000,
      unit: 'unit / sesi',
      desc: 'High-end carbon graphite dengan senaran turnamen 28 lbs.',
      image: '/images/badminton_racket_pro_1790574262416.jpg'
    },
    {
      id: 'prod-kok',
      name: 'Beli Shuttlecock (1 Slop)',
      price: 90000,
      unit: 'slop (isi 12 kok)',
      desc: 'Kok bulu angsa pilihan standar PBSI, laju stabil dan tahan banting.',
      image: '/images/shuttlecock_slop_1790574273437.jpg'
    },
    {
      id: 'prod-air',
      name: 'Air Mineral 600ml',
      price: 5000,
      unit: 'botol dingin',
      desc: 'Air mineral dingin higienis untuk menjaga hidrasi selama tanding.',
      image: '/images/mineral_water_bottle_1790574285717.jpg'
    }
  ],
  // Venue Facilities
  facilities: [
    {
      id: 'fac-1',
      title: 'LED High-Glare 800 Lux',
      desc: 'Pencahayaan terstandarisasi turnamen tanpa silau dari segala sudut lapangan, aman untuk smash tinggi.',
      icon: 'sun-medium'
    },
    {
      id: 'fac-2',
      title: 'Shower Air Panas',
      desc: 'Kamar bilas bersih, terawat setiap jam, dilengkapi pemanas air dan loker penyimpanan berbobot.',
      icon: 'shower-head'
    },
    {
      id: 'fac-3',
      title: 'Free High-Speed WiFi',
      desc: 'Koneksi internet serat optik 100 Mbps di seluruh area penonton, ruang tunggu ber-AC, dan kafetaria.',
      icon: 'wifi'
    },
    {
      id: 'fac-4',
      title: 'Parkir Luas & Aman',
      desc: 'Area parkir sanggup menampung 40+ mobil dan 80 motor dengan pengawasan CCTV 24 jam dan petugas ramah.',
      icon: 'shield-check'
    }
  ],
  // Shopping Cart Items
  cart: [],
  // Admin verification queue
  adminBookings: [],
  uploadedProofData: ''
};

function applyVenueData(data) {
  for (const key of ['courts', 'products', 'facilities', 'hours', 'dates']) {
    if (!Array.isArray(data[key])) throw new Error(`Data ${key} dari server tidak valid.`);
  }
  if (!data.bookedSlots || typeof data.bookedSlots !== 'object' || Array.isArray(data.bookedSlots)) {
    throw new Error('Data ketersediaan jadwal dari server tidak valid.');
  }
  Object.assign(AppState, {
    courts: data.courts,
    products: data.products,
    facilities: data.facilities,
    hours: data.hours,
    dates: data.dates,
    bookedSlots: data.bookedSlots
  });
  AppState.selectedDateIndex = Math.min(AppState.selectedDateIndex, Math.max(0, AppState.dates.length - 1));
  return data;
}

async function loadVenueData(endpoint = '/api/venue') {
  const response = await fetch(endpoint, { credentials: 'same-origin', cache: 'no-store' });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || `Server gagal memuat data (${response.status}).`);
  return applyVenueData(result);
}

async function saveVenueCollection(collection, items) {
  const response = await fetch(`/api/admin/venue/${collection}`, {
    method: 'PUT',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items })
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || `Data ${collection} gagal disimpan.`);
  if (!Array.isArray(result[collection])) throw new Error(`Server tidak mengembalikan data ${collection} yang valid.`);
  AppState[collection] = result[collection];
  return result[collection];
}
