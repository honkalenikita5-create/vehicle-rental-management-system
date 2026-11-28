export type SupportTopicCategory = 'booking' | 'policies' | 'vehicles' | 'kyc' | 'hubs' | 'general';

export interface SupportActionLink {
  label: string;
  to: string;
}

export interface SupportQuickPrompt {
  id: string;
  label: string;
  query: string;
  category: SupportTopicCategory;
}

export interface SupportReply {
  id: string;
  category: SupportTopicCategory;
  title: string;
  answer: string;
  highlights: string[];
  links: SupportActionLink[];
  followUpPrompts: string[];
}

export interface SupportChatMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  timestamp: string;
  reply?: SupportReply;
}

export const SUPPORT_QUICK_PROMPTS: ReadonlyArray<SupportQuickPrompt> = [
  {
    id: 'prompt-booking',
    label: 'How booking works',
    query: 'How do I book a vehicle and track its status?',
    category: 'booking',
  },
  {
    id: 'prompt-cancel',
    label: 'Cancellation policy',
    query: 'What is the booking cancellation and refund policy?',
    category: 'policies',
  },
  {
    id: 'prompt-deposits',
    label: 'Deposits & FairFare GST',
    query: 'How do refundable security deposits and 18% GST work?',
    category: 'policies',
  },
  {
    id: 'prompt-vehicles',
    label: 'Vehicle features & EVs',
    query: 'What vehicle features, discounts, and EV options are available?',
    category: 'vehicles',
  },
];

interface KnowledgeTopic {
  id: string;
  category: SupportTopicCategory;
  title: string;
  keywords: ReadonlyArray<string>;
  phrases: ReadonlyArray<string>;
  answer: string;
  highlights: ReadonlyArray<string>;
  links: ReadonlyArray<SupportActionLink>;
  followUpPrompts: ReadonlyArray<string>;
}

const KNOWLEDGE_TOPICS: ReadonlyArray<KnowledgeTopic> = [
  {
    id: 'cancellation-refund',
    category: 'policies',
    title: 'Cancellation & Refund Policy',
    keywords: ['cancel', 'cancellation', 'refund', 'refunded', 'abort', 'reschedule'],
    phrases: ['cancel booking', 'free cancellation', 'get a refund', 'money back'],
    answer:
      'You can cancel any Pending or Approved booking free of charge directly from your Customer Dashboard before pickup handover starts.',
    highlights: [
      'Zero cancellation fee prior to hub handover confirmation.',
      'Completed simulated payments trigger automatic refund processing upon cancellation.',
      'Once pickup handover is confirmed, contact your pickup hub desk for schedule changes.',
    ],
    links: [{ label: 'Manage Bookings', to: '/dashboard' }],
    followUpPrompts: [
      'How do refundable security deposits work?',
      'How can I request a trip extension?',
    ],
  },
  {
    id: 'deposit-pricing-gst',
    category: 'policies',
    title: 'Security Deposits, FairFare & GST',
    keywords: [
      'deposit',
      'security',
      'gst',
      'tax',
      'price',
      'pricing',
      'cost',
      'fare',
      'fairfare',
      'discount',
      'discounts',
      'referral',
      'payment',
      'upi',
      'card',
      'addon',
      'addons',
      'add-on',
      'child',
      'dashcam',
      'fastag',
    ],
    phrases: ['security deposit', 'hidden charges', 'multi-day discount', 'extra driver', 'how much'],
    answer:
      'Every PRUVO quote uses transparent FairFare pricing: 18% GST is already included in the rental rate, and the refundable security deposit is shown upfront.',
    highlights: [
      'Security deposits are 100% refundable upon clean, on-time vehicle return at the hub.',
      'Automatic multi-day savings: 5% off base rental for 3–6 days, and 10% off for 7+ days.',
      'Optional add-ons: ISOFIX child seat (₹150/day), Dashcam + GPS (₹120/day), extra driver (₹350), and FASTag convenience pack (₹250).',
    ],
    links: [
      { label: 'Browse Fleet Rates', to: '/vehicles' },
      { label: 'Compare Vehicles', to: '/compare' },
    ],
    followUpPrompts: [
      'What is the late return grace period?',
      'What is the cancellation policy?',
    ],
  },
  {
    id: 'late-return-extension',
    category: 'policies',
    title: 'Late Returns & Trip Extensions',
    keywords: ['late', 'delay', 'delayed', 'grace', 'overtime', 'extend', 'extension', 'extra hour'],
    phrases: ['late return', 'grace window', 'extend my trip', 'return late'],
    answer:
      'Every rental includes a 1-hour return grace window. Beyond the grace hour, transparent late fees apply—or you can request a trip extension beforehand from your dashboard.',
    highlights: [
      '1-hour complimentary grace period after your scheduled return timestamp.',
      'After the grace window, late charges are 15% of the daily rental rate per chargeable hour (minimum ₹100/hr).',
      'Need more time? Use "Request Extension" on Approved or Active bookings inside your Customer Dashboard.',
    ],
    links: [{ label: 'Open Customer Dashboard', to: '/dashboard' }],
    followUpPrompts: [
      'How do refundable security deposits work?',
      'What are PRUVO hub operating hours?',
    ],
  },
  {
    id: 'kyc-licence-passport',
    category: 'kyc',
    title: 'KYC, Driving Licence & Pickup Passport',
    keywords: [
      'kyc',
      'licence',
      'license',
      'dl',
      'aadhaar',
      'aadhar',
      'document',
      'documents',
      'id',
      'verify',
      'verification',
      'passport',
      'odometer',
    ],
    phrases: ['what documents', 'driving licence', 'pickup passport', 'id proof'],
    answer:
      'Before picking up a vehicle, upload your Aadhaar Card and Indian Driving Licence in Profile KYC, and bring your physical licence for hub verification.',
    highlights: [
      'Mandatory KYC documents: Aadhaar Card and valid Indian Driving Licence uploaded under My Documents.',
      'At handover, staff and customer jointly record odometer, fuel level, accessories, and condition in the Digital Pickup Passport.',
      'Confirm your Pickup Passport in the Customer Dashboard to keep trip records transparent.',
    ],
    links: [
      { label: 'Open KYC & Profile', to: '/profile#kyc' },
      { label: 'View Dashboard Passports', to: '/dashboard' },
    ],
    followUpPrompts: [
      'How do I book a vehicle?',
      'Can I add an additional driver?',
    ],
  },
  {
    id: 'booking-steps-status',
    category: 'booking',
    title: 'Booking Flow & Live Status Tracking',
    keywords: [
      'book',
      'booking',
      'reserve',
      'reservation',
      'checkout',
      'receipt',
      'status',
      'pending',
      'confirmed',
      'picked up',
      'completed',
      'calendar',
      'dates',
      'availability',
    ],
    phrases: ['how to book', 'how do i book', 'book a car', 'booking status', 'step by step'],
    answer:
      'Select your pickup hub and rental dates, pick a vehicle with live availability, complete KYC & simulated checkout, and follow all 4 stages (Pending → Confirmed → Picked Up → Completed) on your dashboard.',
    highlights: [
      'Use the visual rental calendar on any Vehicle Details page to pick conflict-free pickup and return windows.',
      'Same-hub pickup and return keeps logistics predictable across active Indian hubs.',
      'Track live status progress, download agreements, and open GST-itemized receipts from your Customer Dashboard.',
    ],
    links: [
      { label: 'Explore Vehicles', to: '/vehicles' },
      { label: 'Customer Dashboard', to: '/dashboard' },
    ],
    followUpPrompts: [
      'What documents are needed for KYC?',
      'What is the cancellation policy?',
    ],
  },
  {
    id: 'vehicle-features-ev-smartfit',
    category: 'vehicles',
    title: 'Fleet Features, EVs & SmartFit AI',
    keywords: [
      'vehicle',
      'vehicles',
      'car',
      'cars',
      'suv',
      'suvs',
      'sedan',
      'hatchback',
      'luxury',
      'bike',
      'scooter',
      'van',
      'ev',
      'electric',
      'battery',
      'charging',
      'range',
      'feature',
      'features',
      'specs',
      'automatic',
      'manual',
      'petrol',
      'diesel',
      'cng',
      'hybrid',
      'seats',
      'seating',
      'luggage',
      'ac',
      'gps',
      'abs',
      'airbags',
      'smartfit',
      'recommend',
      'compare',
      'mileage',
    ],
    phrases: ['vehicle features', 'electric vehicle', 'ev range', 'which car', 'best vehicle'],
    answer:
      'PRUVO offers inspected Hatchbacks, Sedans, SUVs, Electric Vehicles, Luxury cars, Vans, Bikes, and Scooters with verified fuel, transmission, safety, and luggage specs.',
    highlights: [
      'Safety & comfort specs (AC, ABS, airbags, GPS, luggage capacity, engine/battery range) are listed on every vehicle card and detail page.',
      'EVs depart hubs charged to 80–100% with real-world range and fast-charging details included.',
      'Not sure what fits? Use SmartFit AI (9-factor trip matching) or compare up to 3 vehicles side-by-side.',
    ],
    links: [
      { label: 'Launch SmartFit AI', to: '/find-my-ride' },
      { label: 'Compare Vehicles', to: '/compare' },
      { label: 'Browse All Fleet', to: '/vehicles' },
    ],
    followUpPrompts: [
      'How does SmartFit AI pick vehicles?',
      'Are multi-day rental discounts available?',
    ],
  },
  {
    id: 'hubs-locations-contact',
    category: 'hubs',
    title: 'Pan-India Hubs, Timings & Roadside Help',
    keywords: [
      'hub',
      'hubs',
      'location',
      'locations',
      'city',
      'cities',
      'state',
      'states',
      'pan-india',
      'bengaluru',
      'mumbai',
      'pune',
      'hyderabad',
      'delhi',
      'gps',
      'nearby',
      'hours',
      'timing',
      'timings',
      'open',
      'breakdown',
      'emergency',
      'roadside',
      'phone',
      'contact',
      'human',
      'agent',
      'helpdesk',
    ],
    phrases: ['pickup hub', 'where are you located', 'hub hours', 'talk to human', 'roadside assistance'],
    answer:
      'PRUVO operates active self-drive pickup hubs across India using a State → City → Active Hub hierarchy, open daily 06:00 AM – 11:00 PM with 24×7 breakdown dispatch.',
    highlights: [
      'Only administrator-activated hubs with live fleet support are selectable for booking.',
      'Use "Use my current location" in the hub selector to sort active hubs by GPS distance.',
      'For custom corporate trips or hub team follow-up, submit an enquiry via Contact Support.',
    ],
    links: [
      { label: 'Filter Vehicles by Hub', to: '/vehicles' },
      { label: 'Contact Support Form', to: '/#contact' },
    ],
    followUpPrompts: [
      'How do I book a vehicle?',
      'What is the late return grace period?',
    ],
  },
];

const GREETING_PATTERNS = /^(hi|hello|hey|namaste|good\s*(morning|afternoon|evening)|hola)\b/i;
const THANKS_PATTERNS = /\b(thanks|thank you|thx|helpful|awesome|great)\b/i;

function scoreTopic(normalizedQuery: string, tokens: string[], topic: KnowledgeTopic): number {
  let score = 0;

  for (const phrase of topic.phrases) {
    if (normalizedQuery.includes(phrase)) {
      score += 6;
    }
  }

  for (const keyword of topic.keywords) {
    if (tokens.includes(keyword)) {
      score += 3;
    } else if (keyword.length >= 4 && normalizedQuery.includes(keyword)) {
      score += 2;
    }
  }

  return score;
}

export function generateSupportReply(rawQuery: string, replyId: string = 'reply-1'): SupportReply {
  const cleaned = rawQuery.trim();
  const normalized = cleaned.toLowerCase();
  const tokens = normalized
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  if (!cleaned) {
    return {
      id: replyId,
      category: 'general',
      title: 'How can PRUVO Support help?',
      answer:
        'Ask any question about booking steps, cancellations & deposits, KYC documents, or vehicle & EV features.',
      highlights: [
        'Bookings & live 4-stage tracking (Pending → Confirmed → Picked Up → Completed)',
        'FairFare 18% GST pricing, 100% refundable deposits & 1-hour return grace window',
        'Fleet specs, EV charging & SmartFit AI recommendations',
      ],
      links: [
        { label: 'Browse Fleet', to: '/vehicles' },
        { label: 'Customer Dashboard', to: '/dashboard' },
      ],
      followUpPrompts: SUPPORT_QUICK_PROMPTS.slice(0, 3).map((p) => p.query),
    };
  }

  let bestTopic: KnowledgeTopic | null = null;
  let bestScore = 0;

  for (const topic of KNOWLEDGE_TOPICS) {
    const score = scoreTopic(normalized, tokens, topic);
    if (score > bestScore) {
      bestScore = score;
      bestTopic = topic;
    }
  }

  if (bestTopic && bestScore > 0) {
    return {
      id: replyId,
      category: bestTopic.category,
      title: bestTopic.title,
      answer: bestTopic.answer,
      highlights: [...bestTopic.highlights],
      links: [...bestTopic.links],
      followUpPrompts: [...bestTopic.followUpPrompts],
    };
  }

  if (GREETING_PATTERNS.test(normalized)) {
    return {
      id: replyId,
      category: 'general',
      title: 'Welcome to PRUVO Support',
      answer:
        'Hello! I can answer questions about PRUVO self-drive bookings, cancellation & deposit policies, KYC requirements, and vehicle or EV features.',
      highlights: [
        'Try asking about booking steps, refundable deposits, or multi-day discounts.',
        'Need help choosing a car? Ask about SUVs, EVs, or SmartFit AI matching.',
      ],
      links: [
        { label: 'Explore Vehicles', to: '/vehicles' },
        { label: 'SmartFit AI', to: '/find-my-ride' },
      ],
      followUpPrompts: SUPPORT_QUICK_PROMPTS.slice(0, 3).map((p) => p.query),
    };
  }

  if (THANKS_PATTERNS.test(normalized)) {
    return {
      id: replyId,
      category: 'general',
      title: 'Happy to help',
      answer:
        'Glad I could assist! Feel free to ask another question anytime, or visit your Customer Dashboard to manage active bookings and Pickup Passports.',
      highlights: [],
      links: [{ label: 'Customer Dashboard', to: '/dashboard' }],
      followUpPrompts: [
        'How do I book a vehicle?',
        'What is the cancellation policy?',
      ],
    };
  }

  return {
    id: replyId,
    category: 'general',
    title: 'Here is what I can help with',
    answer:
      'I could not find an exact match for that question, but I can immediately help with PRUVO bookings, rental policies, KYC verification, or vehicle specs—or you can send a note to our hub team.',
    highlights: [
      'Booking & Tracking: visual calendar dates, extensions, and 4-stage booking progress',
      'Policies & Pricing: free pre-handover cancel, refundable deposits, 18% GST & 1-hr grace window',
      'Vehicles & Hubs: EV charging, SmartFit AI, side-by-side compare, and active Indian hubs',
    ],
    links: [
      { label: 'Contact Hub Support', to: '/#contact' },
      { label: 'Explore Vehicles', to: '/vehicles' },
    ],
    followUpPrompts: SUPPORT_QUICK_PROMPTS.map((p) => p.query),
  };
}

export function createInitialSupportMessages(nowIso: string = new Date().toISOString()): SupportChatMessage[] {
  return [
    {
      id: 'support-welcome',
      sender: 'assistant',
      text: 'Hi! Ask me anything about PRUVO bookings, cancellation & deposit policies, KYC verification, or vehicle and EV features.',
      timestamp: nowIso,
      reply: {
        id: 'reply-welcome',
        category: 'general',
        title: 'PRUVO Virtual Assistant',
        answer:
          'Hi! Ask me anything about PRUVO bookings, cancellation & deposit policies, KYC verification, or vehicle and EV features.',
        highlights: [],
        links: [],
        followUpPrompts: [],
      },
    },
  ];
}
