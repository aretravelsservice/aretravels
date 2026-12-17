import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const SERVICE_ACCOUNT_FILE = path.join(__dirname, 'firebase-service-account.json');
const FIRESTORE_COLLECTION = process.env.FIRESTORE_COLLECTION || 'are_travels';

const DEFAULT_DB = {
  settings: {
    brandName: 'ARE TRAVELS',
    tagline: 'YOUR JOURNEY, OUR PRIORITY',
    subTagline: 'Sab Kaam Ek Jagah • Fast & Trusted',
    announcement: 'ALL COUNTRIES APOSTILLE / ATTESTED • MEA • EMBASSY • STATE • IRCTC AUTHORISED AGENT',
    phone: '8018691810',
    whatsapp: '918018691810',
    landline: '03220-269071',
    email: 'aretravelsservice@gmail.com',
    address: 'Durgapur, Deulihat, Purba Medinipur, West Bengal - 721446',
    badges: ['PREMIUM', 'TRUSTED', 'OFFICIAL', 'IRCTC AUTHORISED'],
    adminUsername: 'admin',
    // Default password for quick setup; client can change it inside Admin Settings
    adminPassword: 'aretravels@2026'
  },
  slides: [
    {
      id: 'slide-1',
      title: 'Your Journey, Our Priority',
      subtitle: 'Domestic & International Flight Bookings, IRCTC Authorised Train Tickets & Worldwide Hotels',
      badge: 'PREMIUM TRAVEL PARTNER',
      ctaText: 'Book Now on WhatsApp',
      ctaLink: '#services',
      imageUrl: 'https://images.unsplash.com/photo-1436491865332-7a61a109cc05?auto=format&fit=crop&w=1600&q=80',
      active: true
    },
    {
      id: 'slide-2',
      title: 'All Countries Apostille & Visa',
      subtitle: 'MEA, Embassy & State Attestation, Tourist Visa, Passport Apply & PCC Clearance',
      badge: 'FAST & OFFICIAL',
      ctaText: 'Check Document List',
      ctaLink: '#checklists',
      imageUrl: 'https://images.unsplash.com/photo-1544620347-c4fd4a3d5957?auto=format&fit=crop&w=1600&q=80',
      active: true
    },
    {
      id: 'slide-3',
      title: 'International Career & Citizen Desk',
      subtitle: 'Europass CV, ATS Resume, Biometrics, Aadhaar & PAN Services — Sab Kaam Ek Jagah',
      badge: 'TRUSTED SINCE DAY ONE',
      ctaText: 'Enquire Now',
      ctaLink: '#enquiry',
      imageUrl: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=1600&q=80',
      active: true
    }
  ],
  services: [
    {
      id: 'srv-1',
      title: 'Flight Booking',
      subtitle: 'Domestic & International',
      category: 'Travel & Ticketing',
      badge: 'POPULAR',
      description: 'Best fares on domestic and international airlines with instant ticket confirmation and rescheduling support.',
      icon: 'Plane',
      active: true
    },
    {
      id: 'srv-2',
      title: 'Train Ticket',
      subtitle: 'IRCTC Authorised',
      category: 'Travel & Ticketing',
      badge: 'AUTHORISED',
      description: 'Confirmed Tatkal and general railway reservations through official IRCTC authorised counter.',
      icon: 'Train',
      active: true
    },
    {
      id: 'srv-3',
      title: 'Hotel Booking',
      subtitle: 'Worldwide',
      category: 'Travel & Ticketing',
      badge: '',
      description: 'Budget to luxury hotel stays across India and international destinations at competitive rates.',
      icon: 'Building2',
      active: true
    },
    {
      id: 'srv-4',
      title: 'Tourist Visa',
      subtitle: 'All Visa Apply',
      category: 'Visa & Passport',
      badge: 'FAST',
      description: 'Complete tourist & visit visa documentation, form filling, and appointment scheduling for all countries.',
      icon: 'Globe',
      active: true
    },
    {
      id: 'srv-5',
      title: 'Passport Apply',
      subtitle: 'New & Renewal',
      category: 'Visa & Passport',
      badge: 'POPULAR',
      description: 'Hassle-free fresh passport application, renewal, Tatkal booking, and PSK slot assistance.',
      icon: 'BookOpen',
      active: true
    },
    {
      id: 'srv-6',
      title: 'Embassy Appointment',
      subtitle: 'All Embassies',
      category: 'Visa & Passport',
      badge: '',
      description: 'Priority embassy & VFS slot booking with complete file verification before submission.',
      icon: 'Landmark',
      active: true
    },
    {
      id: 'srv-7',
      title: 'Apostille / Attested',
      subtitle: 'All Countries • MEA & State',
      category: 'Visa & Passport',
      badge: 'NEW',
      description: 'Official MEA Apostille, State HRD/Home Department, and Embassy attestation for degree, marriage & birth certificates.',
      icon: 'Stamp',
      active: true
    },
    {
      id: 'srv-8',
      title: 'PCC Apply',
      subtitle: 'Police Clearance',
      category: 'Visa & Passport',
      badge: '',
      description: 'Police Clearance Certificate (PCC) application and appointment booking for overseas employment & visas.',
      icon: 'ShieldCheck',
      active: true
    },
    {
      id: 'srv-9',
      title: 'All Biometrics Apply',
      subtitle: 'Biometric & Verification',
      category: 'Visa & Passport',
      badge: '',
      description: 'Complete biometric enrollment support for visa, passport, and official documentation.',
      icon: 'Fingerprint',
      active: true
    },
    {
      id: 'srv-10',
      title: 'Europass CV',
      subtitle: 'European Standard',
      category: 'Career & Docs',
      badge: 'PRO',
      description: 'Professionally formatted Europass CV tailored for European and Gulf job applications.',
      icon: 'FileText',
      active: true
    },
    {
      id: 'srv-11',
      title: 'ATS CV & Cover Letter',
      subtitle: 'Resume & Cover Letter',
      category: 'Career & Docs',
      badge: '',
      description: 'ATS-friendly resumes and custom cover letters designed to pass international recruiter screening.',
      icon: 'Briefcase',
      active: true
    },
    {
      id: 'srv-12',
      title: 'Aadhaar & PAN Card',
      subtitle: 'Update, Link & Apply',
      category: 'Citizen & Utility',
      badge: 'INSTANT',
      description: 'New PAN card apply, Aadhaar-PAN linking, demographic updates, and correction support.',
      icon: 'CreditCard',
      active: true
    },
    {
      id: 'srv-13',
      title: 'Electric Bill & Recharge',
      subtitle: 'Quick Payment • All Operators',
      category: 'Citizen & Utility',
      badge: '',
      description: 'Instant electricity bill payment and mobile/DTH recharge for all operators with receipt.',
      icon: 'Zap',
      active: true
    }
  ],
  checklists: [
    {
      id: 'chk-1',
      title: 'Passport (New / Renewal)',
      items: [
        'Aadhaar Card (Original + Copy)',
        'PAN Card or Voter ID',
        'Birth Certificate / 10th Marksheet (for ECR/ECNR)',
        'Old Passport (in case of Renewal)',
        'Active Mobile Number & Email ID'
      ]
    },
    {
      id: 'chk-2',
      title: 'Apostille / MEA Attestation',
      items: [
        'Original Certificate (Degree / Marriage / Birth)',
        'Passport Copy (Front & Back)',
        'Aadhaar Card Copy',
        '2 Passport Size Photographs'
      ]
    },
    {
      id: 'chk-3',
      title: 'PCC (Police Clearance)',
      items: [
        'Original Valid Passport',
        'Aadhaar Card / Current Address Proof',
        'Job Offer Letter or Visa Copy (if applicable)'
      ]
    },
    {
      id: 'chk-4',
      title: 'Tourist Visa',
      items: [
        'Valid Passport (min. 6 months validity)',
        'White Background Photographs (as per country size)',
        'Last 6 Months Bank Statement',
        'Confirmed Return Flight & Hotel Itinerary'
      ]
    }
  ],
  enquiries: []
};

let firestoreDb = null;

function initFirestore() {
  if (firestoreDb) return firestoreDb;

  let serviceAccount = null;

  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    try {
      serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
    } catch (err) {
      console.error('Invalid FIREBASE_SERVICE_ACCOUNT_JSON:', err.message);
    }
  } else if (
    process.env.FIREBASE_PROJECT_ID &&
    process.env.FIREBASE_CLIENT_EMAIL &&
    process.env.FIREBASE_PRIVATE_KEY
  ) {
    serviceAccount = {
      project_id: process.env.FIREBASE_PROJECT_ID,
      client_email: process.env.FIREBASE_CLIENT_EMAIL,
      private_key: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n')
    };
  } else if (fs.existsSync(SERVICE_ACCOUNT_FILE)) {
    try {
      serviceAccount = JSON.parse(fs.readFileSync(SERVICE_ACCOUNT_FILE, 'utf-8'));
    } catch (err) {
      console.error('Failed to read firebase-service-account.json:', err.message);
    }
  }

  if (!serviceAccount) {
    return null;
  }

  if (!getApps().length) {
    initializeApp({
      credential: cert(serviceAccount)
    });
  }

  firestoreDb = getFirestore();
  return firestoreDb;
}

export function isFirestoreEnabled() {
  return Boolean(initFirestore());
}

function getLocalSeedOrDefault() {
  if (fs.existsSync(DB_FILE)) {
    try {
      return JSON.parse(fs.readFileSync(DB_FILE, 'utf-8'));
    } catch {
      return DEFAULT_DB;
    }
  }
  return DEFAULT_DB;
}

function ensureLocalDb() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_FILE)) {
    fs.writeFileSync(DB_FILE, JSON.stringify(DEFAULT_DB, null, 2), 'utf-8');
  }
}

export async function ensureDb() {
  const fsDb = initFirestore();
  if (!fsDb) {
    ensureLocalDb();
    console.log('[DB] Firebase credentials not set yet — running on local data/db.json fallback');
    return;
  }

  const col = fsDb.collection(FIRESTORE_COLLECTION);
  const settingsRef = col.doc('settings');
  const settingsSnap = await settingsRef.get();

  if (!settingsSnap.exists) {
    const seed = getLocalSeedOrDefault();
    await writeDb(seed);
    console.log(`[DB] Seeded Firebase Firestore collection "${FIRESTORE_COLLECTION}"`);
  } else {
    console.log(`[DB] Connected to Firebase Firestore ("${FIRESTORE_COLLECTION}")`);
  }
}

export async function readDb() {
  const fsDb = initFirestore();
  if (!fsDb) {
    ensureLocalDb();
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    return JSON.parse(raw);
  }

  const col = fsDb.collection(FIRESTORE_COLLECTION);
  const [settingsSnap, slidesSnap, servicesSnap, checklistsSnap, enquiriesSnap] = await Promise.all([
    col.doc('settings').get(),
    col.doc('slides').get(),
    col.doc('services').get(),
    col.doc('checklists').get(),
    col.doc('enquiries').get()
  ]);

  return {
    settings: settingsSnap.exists ? settingsSnap.data() : DEFAULT_DB.settings,
    slides: slidesSnap.exists ? slidesSnap.data().items || [] : DEFAULT_DB.slides,
    services: servicesSnap.exists ? servicesSnap.data().items || [] : DEFAULT_DB.services,
    checklists: checklistsSnap.exists ? checklistsSnap.data().items || [] : DEFAULT_DB.checklists,
    enquiries: enquiriesSnap.exists ? enquiriesSnap.data().items || [] : DEFAULT_DB.enquiries
  };
}

export async function writeDb(data) {
  const fsDb = initFirestore();
  if (!fsDb) {
    ensureLocalDb();
    fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), 'utf-8');
    return;
  }

  const col = fsDb.collection(FIRESTORE_COLLECTION);
  const batch = fsDb.batch();

  batch.set(col.doc('settings'), data.settings || DEFAULT_DB.settings);
  batch.set(col.doc('slides'), { items: data.slides || [] });
  batch.set(col.doc('services'), { items: data.services || [] });
  batch.set(col.doc('checklists'), { items: data.checklists || [] });
  batch.set(col.doc('enquiries'), { items: data.enquiries || [] });

  await batch.commit();
}
