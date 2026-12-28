import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import { mockExperiences } from '@/entities/experience/api/mockData';
import {
  ExperienceSchema,
  DiscountCodeSchema,
  TourPackageSchema,
  type Experience,
  type ExperienceAvailability
} from '@/entities/experience/model/schemas';
import { supabase, isSupabaseConfigured } from '@/shared/api/supabaseClient';
import { safeReadStorage, safeWriteStorage } from '@/shared/lib/storageSafe';
import { uploadDataUrlToStorage } from '@/shared/lib/supabaseStorage';
import {
  isObsoleteTour,
  normalizeCapacity,
  generateUniqueExperienceSlug,
  mergeCloudExperiences
} from '@/shared/lib/catalogSync';

export type SiteContentKey =
  | 'main_content'
  | 'experiences_catalog'
  | 'gallery_images'
  | 'discount_codes'
  | 'tour_packages';

export interface PersistResult {
  ok: boolean;
  error?: string;
  warning?: string;
}

export interface Passenger {
  fullName: string;
  documentType: 'rut' | 'passport' | 'dni';
  documentNumber: string;
  documentId?: string;
  age?: number | string;
  phone?: string;
  emergencyContact?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  medicalConditions?: string;
}

export interface Booking {
  id: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  customerRut?: string;
  customerDocumentType?: 'rut' | 'passport';
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  medicalConditions?: string;
  invoiceType?: 'boleta' | 'factura';
  billingDetails?: {
    businessName?: string;
    rut?: string;
    activity?: string;
    address?: string;
  };
  experienceTitle: string;
  experienceSlug?: string;
  bookingDate: string;
  pax: number;
  totalPrice: number;
  cartItems?: any[];
  status: 'pending' | 'confirmed' | 'cancelled';
  source: 'automatic' | 'manual' | 'whatsapp';
  paymentMethod?: 'webpay' | 'transfer' | 'cash' | 'manual' | 'whatsapp';
  buyOrder?: string;
  authorizationCode?: string;
  cardLast4?: string;
  paymentTypeCode?: string;
  installmentsNumber?: number;
  transactionDate?: string;
  transbankToken?: string;
  notes?: string;
  passengers?: Passenger[];
  createdAt: string;
}

export interface ServiceItem {
  id: string;
  title: string;
  subtitle: string;
  coverImage: string;
  description: string[];
  targetAudience: string;
  characteristics: string[];
  gallery: string[];
}

export interface Advisor {
  id: string;
  name: string;
  role: string;
  image: string;
  bio: string;
}

export interface GatewaySettings {
  transbank: {
    environment: 'INTEGRATION' | 'PRODUCTION';
    isEnabled: boolean;
  };
  bankTransfer: {
    bankName: string;
    accountType: string;
    accountNumber: string;
    accountRut: string;
    accountHolder: string;
    notificationEmail: string;
    instructions: string;
    isEnabled: boolean;
  };
  emailNotifications: {
    smtpConfigured: boolean;
    adminEmail: string;
    sendVoucherToCustomer: boolean;
  };
}

export interface LegalInfo {
  businessName: string;
  rut: string;
  sernaturRegistry: string;
  sernaturUrl: string;
  addressLegal: string;
  city: string;
  region: string;
  legalRepresentative: string;
  supportEmail: string;
  emergencyPhone: string;
  insurancePolicy: string;
}

export interface TransportServiceCard {
  id: string;
  badge: string;
  featuredBadge?: string;
  title: string;
  description: string;
  icon?: string;
  imageUrl?: string;
  features: string[];
  buttonText: string;
  buttonStyle?: 'solid' | 'outline';
  whatsAppTag?: string;
}

export interface TransportQuickQuoteContent {
  eyebrow: string;
  title: string;
  description: string;
  buttonText: string;
}

export interface TransportSectionContent {
  badge: string;
  title: string;
  description: string;
  quickQuote?: TransportQuickQuoteContent;
  services: TransportServiceCard[];
}

export interface DestinationItem {
  id: string;
  slug?: string;
  name: string;
  subtitle: string;
  tag: string;
  badge?: string;
  zone: string;
  zoneId: string;
  image: string;
  description: string;
  highlights: string[];
  climate: string;
  bestSeason: string;
  altitude: string;
  showInHome?: boolean;
  featured?: boolean;
}

export interface ListingPageContent {
  heroImage: string;
  heroBadge: string;
  heroTitle: string;
  heroSubtitle: string;
  destinationsBadge: string;
  destinationsTitle: string;
  destinationsSubtitle: string;
  catalogTitle: string;
  catalogSubtitle: string;
  corporateBanner: {
    badge: string;
    title: string;
    description: string;
    buttonText: string;
    ctaLink?: string;
  };
}

export interface FooterContent {
  brandDescription: string;
  operationTagline: string;
  mobileTagline: string;
}

export interface SectionContent {
  home: {
    hero: {
      title: string;
      subtitle: string;
      videoUrl: string;
      posterImage?: string;
      ctaText?: string;
      ctaLink?: string;
    };
    featured?: {
      title: string;
      subtitle: string;
    };
    services: {
      title: string;
      description: string;
      ctaText?: string;
      items: ServiceItem[];
    };
    destinations: {
      badge?: string;
      title: string;
      description: string;
      ctaBadge?: string;
      ctaTitle?: string;
      ctaDescription?: string;
      ctaButtonText?: string;
    };
    packagesSection?: {
      badge: string;
      title: string;
      description: string;
    };
    gallerySection?: {
      badge: string;
      title: string;
      description: string;
    };
    reviews: {
      title: string;
      description: string;
      elfsightWidgetId: string;
    };
    transport?: TransportSectionContent;
  };
  about: {
    heroTitle: string;
    heroSubtitle: string;
    heroImage?: string;
    historyTitle: string;
    historySubtitle: string;
    historyText1: string;
    historyText2: string;
    historyImage: string;
    mission: string;
    vision: string;
    qualityTitle?: string;
    qualitySubtitle?: string;
    qualityText?: string;
    accreditations: {
      sernatur: {
        text: string;
        subtext: string;
        imageUrl: string;
      };
      marcaChile: {
        text: string;
        subtext: string;
        imageUrl: string;
      };
    };
    advisorsTitle: string;
    advisorsSubtitle: string;
    advisors: Advisor[];
  };
  destinations?: DestinationItem[];
  listing?: ListingPageContent;
  footer?: FooterContent;
  contact: {
    phone: string;
    whatsappNumber: string;
    whatsappMessage: string;
    email: string;
    address: string;
    instagramUrl: string;
    tripadvisorUrl: string;
    facebookUrl?: string;
  };
  legal: LegalInfo;
  gateway: GatewaySettings;
}

export const DEFAULT_TRANSPORT_SERVICES: TransportServiceCard[] = [
  {
    id: 'trans-1',
    badge: 'Aeropuerto Santiago (SCL)',
    title: 'Traslados Aeropuerto VIP',
    description: 'Recogida y retorno puntual en el Aeropuerto Internacional de Santiago (SCL) hacia hoteles de Santiago, Centros de Ski y Costa Central.',
    icon: 'bi-airplane-engines',
    imageUrl: '',
    features: [
      'Monitoreo de vuelo en tiempo real',
      'Recepción personalizada con letrero',
      'Asistencia completa con equipaje'
    ],
    buttonText: 'Cotizar Traslado',
    buttonStyle: 'outline',
    whatsAppTag: 'Traslado Aeropuerto'
  },
  {
    id: 'trans-2',
    badge: 'Jornada Completa / Media Jornada',
    featuredBadge: 'MÁS SOLICITADO',
    title: 'Disposición Cordillera & Viñas',
    description: 'Vehículo y chofer privado a tu propio ritmo para visitar Farellones, Cajón del Maipo, Termas de Colina, viñas y costa central.',
    icon: 'bi-car-front-fill',
    imageUrl: '',
    features: [
      'Circuitos a Farellones, Maipo y Casablanca',
      'Flexibilidad total en paradas y tiempos',
      'Chofer profesional con conocimiento local'
    ],
    buttonText: 'Cotizar Disposición',
    buttonStyle: 'solid',
    whatsAppTag: 'Disposición Cordillera y Viñas'
  },
  {
    id: 'trans-3',
    badge: 'Empresas & Grupos Privados',
    title: 'Corporativo & Delegaciones',
    description: 'Logística de movilidad integral para convenciones, matrimonios de destino, productoras audiovisuales y viajes de incentivo.',
    icon: 'bi-people-fill',
    imageUrl: '',
    features: [
      'Vans ejecutivas y tracción 4x4',
      'Facturación formal electrónica para empresas',
      'Pólizas colectivas de asistencia'
    ],
    buttonText: 'Cotizar Corporativo',
    buttonStyle: 'outline',
    whatsAppTag: 'Transporte Corporativo'
  }
];

export const DEFAULT_TRANSPORT_QUICK_QUOTE: TransportQuickQuoteContent = {
  eyebrow: 'Reserva Directa',
  title: 'Cotiza tu Traslado al Instante',
  description: 'Indícanos tu origen, destino y las paradas que necesites. Te responderemos en minutos con la mejor tarifa y disponibilidad asegurada.',
  buttonText: 'Cotizar'
};

export const DEFAULT_TRANSPORT_SECTION: TransportSectionContent = {
  badge: 'MOVILIDAD PRIVADA & CONFORT',
  title: 'Transporte Exclusivo & Traslados Cordilleranos',
  description: 'Conectamos el Aeropuerto Internacional de Santiago (SCL) y los principales destinos de Chile Central con conductores profesionales, puntualidad rigurosa y vehículos acondicionados para montaña.',
  quickQuote: DEFAULT_TRANSPORT_QUICK_QUOTE,
  services: DEFAULT_TRANSPORT_SERVICES
};

export const DEFAULT_DESTINATIONS: DestinationItem[] = [
  {
    id: 'dest-cordillera-santiago',
    name: 'Cordillera de Santiago & Farellones',
    subtitle: 'Miradores, Nieve y Atardeceres Andinos',
    tag: 'Cordillera Central',
    zone: 'Cordillera Central',
    zoneId: 'centro',
    image: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=1200&q=80',
    description: 'El macizo cordillerano que corona la capital. Pueblos de montaña como Farellones y centros invernales como El Colorado ofrecen desde excursiones panorámicas y atardeceres mágicos hasta esquí, snowboard y diversión en la nieve.',
    highlights: ['Andes Panorámico y Miradores', 'Atardeceres Sunset con Picnic', 'Centros de Esquí & Snowboard', 'Parque Farellones'],
    climate: 'Mediterráneo de altura y clima alpino',
    bestSeason: 'Todo el año (Nieve en invierno, trekking y sunsets en verano)',
    altitude: '2.300 m - 3.200 m',
    showInHome: true,
    featured: true
  },
  {
    id: 'dest-cajon-maipo',
    name: 'Cajón del Maipo',
    subtitle: 'Termas, Rafting y Aventura Andina',
    tag: 'Aventura & Bienestar',
    zone: 'Cordillera Central',
    zoneId: 'centro',
    image: 'https://images.unsplash.com/photo-1540555700478-4be289fbecef?auto=format&fit=crop&w=1200&q=80',
    description: 'El gran cañón cordillerano esculpido por el río Maipo. Un oasis de aventura con pozas termales minerales en Valle de Colina, adrenalina en rápidos clase IV, rutas en motos de nieve y cielos prístinos para la astronomía.',
    highlights: ['Termas Valle de Colina', 'Rafting en Río Maipo', 'Tour Astronómico', 'Motos de Nieve y Cuatrimotos'],
    climate: 'Mediterráneo cordillerano',
    bestSeason: 'Todo el año',
    altitude: '900 m - 2.500 m',
    showInHome: true,
    featured: false
  },
  {
    id: 'dest-valparaiso-vina',
    name: 'Valparaíso & Costa',
    subtitle: 'Patrimonio de la Humanidad y Brisa Marina',
    tag: 'Costa Central',
    zone: 'Costa Central',
    zoneId: 'centro',
    image: 'https://images.unsplash.com/photo-1589394815804-964ed0be2eb5?auto=format&fit=crop&w=1200&q=80',
    description: 'El Océano Pacífico en su máxima expresión cultural. Cerros pintorescos con funiculares centenarios y murales en Valparaíso, playas y elegancia en Viña del Mar, y el rincón poético de Isla Negra frente al oleaje.',
    highlights: ['Cerros Alegre y Concepción', 'Reloj de Flores de Viña del Mar', 'Casa Museo Neruda en Isla Negra', 'Bahía de Algarrobo'],
    climate: 'Mediterráneo costero templado',
    bestSeason: 'Todo el año',
    altitude: '0 m - 120 m',
    showInHome: true,
    featured: false
  },
  {
    id: 'dest-vinas',
    name: 'Valles Vitivinícolas',
    subtitle: 'Maipo, Casablanca y Cavas Centenarias',
    tag: 'Vino & Gastronomía',
    zone: 'Valles Centrales',
    zoneId: 'centro',
    image: 'https://images.unsplash.com/photo-1506377247377-2a5b3b417ebb?auto=format&fit=crop&w=1200&q=80',
    description: 'Las denominaciones de origen más prestigiosas de Chile a minutos de la capital. Desde las legendarias cavas subterráneas de Concha y Toro y Santa Rita en el Valle del Maipo, hasta los blancos y espumantes de clima frío del Valle de Casablanca y fincas familiares boutique como Alyan.',
    highlights: ['Viña Concha y Toro & Casillero del Diablo', 'Viña Santa Rita y Museo Andino', 'Ruta de tres viñas en Casablanca', 'Atardeceres en Viña Alyan'],
    climate: 'Mediterráneo con brisas marinas y suelos aluviales',
    bestSeason: 'Todo el año (Vendimia en marzo y abril)',
    altitude: '200 m - 600 m',
    showInHome: true,
    featured: true
  },
  {
    id: 'dest-santiago',
    name: 'Santiago Capital',
    subtitle: 'Historia Colonial y Vanguardia Moderna',
    tag: 'Cultura Urbana',
    zone: 'Valle Central',
    zoneId: 'centro',
    image: 'https://images.unsplash.com/photo-1578852612716-854e527abf50?auto=format&fit=crop&w=1200&q=80',
    description: 'La vibrante capital chilena en toda su dimensión. Recorridos a pie por su casco fundacional, el Palacio de La Moneda, paseos en bus de dos pisos Hop-on Hop-off, vuelos en helicóptero y el icónico Templo Bahá’í con vista panorámica a la cordillera.',
    highlights: ['Palacio de La Moneda y Cerro Santa Lucía', 'Bus Hop-On Hop-Off', 'Sobrevuelo en Helicóptero', 'Templo Bahá’í & Cousiño Macul'],
    climate: 'Mediterráneo templado cálido',
    bestSeason: 'Todo el año',
    altitude: '570 m',
    showInHome: true,
    featured: false
  },
  {
    id: 'dest-portillo',
    name: 'Portillo & Alta Montaña',
    subtitle: 'El mítico centro de esquí y la laguna color esmeralda',
    tag: 'Alta Cordillera',
    zone: 'Alta Cordillera',
    zoneId: 'centro',
    image: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=1200&q=80',
    description: 'En plena frontera con Argentina, la Cuesta Caracoles conduce a la legendaria Laguna del Inca y al histórico Hotel Portillo, cuna de los deportes de invierno en Sudamérica y rodeado de picos de más de 4.000 metros.',
    highlights: ['Laguna del Inca y leyenda incaica', 'Hotel Portillo histórico', 'Cuesta de los Caracoles', 'Picnic andino gourmet'],
    climate: 'Alpino de alta montaña',
    bestSeason: 'Todo el año',
    altitude: '2.800 m',
    showInHome: false,
    featured: false
  }
];

const PRIVATE_SERVICE_IMAGES = [
  '/images/servicios/privadas/trekking-volcan-privado.jpg',
  '/images/servicios/privadas/valparaiso-privado.jpg',
  '/images/servicios/privadas/nieve-andes-privado.jpg',
  '/images/servicios/privadas/vina-privada.jpg'
];

const GROUP_SERVICE_IMAGES = [
  '/images/servicios/grupales/ski-andes-grupal.jpg',
  '/images/servicios/grupales/vina-grupal.jpg',
  '/images/servicios/grupales/rafting-rio-grupal.jpg',
  '/images/servicios/grupales/santiago-city-tour-grupal.jpg'
];

const CUSTOM_SERVICE_IMAGES = [
  '/images/servicios/medida/planificacion-ruta-medida.jpg',
  '/images/servicios/medida/team-building-araucarias.jpg',
  '/images/servicios/medida/paddleboard-lago-volcan.jpg'
];

const ALLY_SERVICE_IMAGES = [
  '/images/servicios/aliados/cuatrimotos-andes-aliado.jpg',
  '/images/servicios/aliados/helicoptero-santiago-aliado.jpg',
  '/images/servicios/aliados/navegacion-volcan-aliado.jpg'
];

const TRANSPORT_SERVICE_IMAGES = [
  '/images/servicios/transporte/flota-transporte-privado.jpg'
];

const LEGACY_SERVICE_PLACEHOLDER_IDS = [
  'photo-1506744038136-46273834b3fb',
  'photo-1510798831971-661eb04b3739',
  'photo-1454496522488-7a8e488e8606',
  'photo-1501785888041-af3ef285b470',
  'photo-1464822759023-fed622ff2c3b'
];

const isLegacyPlaceholderUrl = (url?: string): boolean => {
  if (!url || typeof url !== 'string') return false;
  return LEGACY_SERVICE_PLACEHOLDER_IDS.some((id) => url.includes(id));
};

const upgradeLegacyServiceItems = (items?: ServiceItem[]): ServiceItem[] => {
  if (!Array.isArray(items) || items.length === 0) {
    return JSON.parse(JSON.stringify(DEFAULT_CONTENT.home.services.items));
  }
  return items.map((item) => {
    if (item && (item.id === 'privadas' || /experiencias privadas/i.test(item.title || ''))) {
      const hasLegacyCover = !item.coverImage || isLegacyPlaceholderUrl(item.coverImage);
      const hasLegacyGallery = !Array.isArray(item.gallery) ||
        item.gallery.length === 0 ||
        item.gallery.every((u) => isLegacyPlaceholderUrl(u));
      return {
        ...item,
        coverImage: hasLegacyCover ? PRIVATE_SERVICE_IMAGES[0] : item.coverImage,
        gallery: hasLegacyGallery ? [...PRIVATE_SERVICE_IMAGES] : item.gallery
      };
    }
    if (item && (item.id === 'grupales' || /experiencias grupales/i.test(item.title || ''))) {
      const hasLegacyCover = !item.coverImage || isLegacyPlaceholderUrl(item.coverImage);
      const hasLegacyGallery = !Array.isArray(item.gallery) ||
        item.gallery.length === 0 ||
        item.gallery.every((u) => isLegacyPlaceholderUrl(u));
      return {
        ...item,
        coverImage: hasLegacyCover ? GROUP_SERVICE_IMAGES[0] : item.coverImage,
        gallery: hasLegacyGallery ? [...GROUP_SERVICE_IMAGES] : item.gallery
      };
    }
    if (item && (item.id === 'medida' || /experiencias a medida/i.test(item.title || ''))) {
      const hasLegacyCover = !item.coverImage || isLegacyPlaceholderUrl(item.coverImage);
      const hasLegacyGallery = !Array.isArray(item.gallery) ||
        item.gallery.length === 0 ||
        item.gallery.every((u) => isLegacyPlaceholderUrl(u));
      return {
        ...item,
        coverImage: hasLegacyCover ? CUSTOM_SERVICE_IMAGES[0] : item.coverImage,
        gallery: hasLegacyGallery ? [...CUSTOM_SERVICE_IMAGES] : item.gallery
      };
    }
    if (item && (item.id === 'aliado' || /experiencias con aliados/i.test(item.title || ''))) {
      const hasLegacyCover = !item.coverImage || isLegacyPlaceholderUrl(item.coverImage);
      const hasLegacyGallery = !Array.isArray(item.gallery) ||
        item.gallery.length === 0 ||
        item.gallery.every((u) => isLegacyPlaceholderUrl(u));
      return {
        ...item,
        coverImage: hasLegacyCover ? ALLY_SERVICE_IMAGES[0] : item.coverImage,
        gallery: hasLegacyGallery ? [...ALLY_SERVICE_IMAGES] : item.gallery
      };
    }
    if (item && (item.id === 'transporte' || /transporte personalizado|transporte privado/i.test(item.title || ''))) {
      const hasLegacyCover = !item.coverImage || isLegacyPlaceholderUrl(item.coverImage);
      const hasLegacyGallery = !Array.isArray(item.gallery) ||
        item.gallery.length === 0 ||
        item.gallery.every((u) => isLegacyPlaceholderUrl(u));
      return {
        ...item,
        coverImage: hasLegacyCover ? TRANSPORT_SERVICE_IMAGES[0] : item.coverImage,
        gallery: hasLegacyGallery ? [...TRANSPORT_SERVICE_IMAGES] : item.gallery
      };
    }
    return item;
  });
};

const DEFAULT_CONTENT: SectionContent = {
  home: {
    hero: {
      title: 'WAMANI',
      subtitle: 'Ecoturismo desde Chile',
      videoUrl: '/hero-video.mp4',
      posterImage: '/hero-poster.jpg',
      ctaText: 'Ver Expediciones',
      ctaLink: '#destinos'
    },
    featured: {
      title: 'Tours Destacados',
      subtitle: 'Explora nuestras experiencias más exclusivas y cotizadas'
    },
    services: {
      title: 'Nuestros Servicios',
      description: 'Ofrecemos diferentes formatos de experiencias diseñadas bajo un estándar común de calidad, seguridad y respeto por el entorno natural y social.',
      ctaText: 'Conoce Todos los Formatos & Cotiza a Medida',
      items: [
        {
          id: 'privadas',
          title: 'Experiencias Privadas',
          subtitle: 'Exclusividad Total',
          coverImage: PRIVATE_SERVICE_IMAGES[0],
          description: [
            'Las Experiencias Privadas WAMANI están orientadas a pasajeros que desean recorrer un destino a su propio ritmo, con un servicio exclusivo para su grupo y una planificación ajustada a sus intereses y tiempos.',
            'Este formato permite una experiencia más personalizada, con mayor libertad en horarios, paradas y enfoque del recorrido, siempre con acompañamiento profesional y coordinación previa.'
          ],
          targetAudience: 'Familias, parejas, grupos privados y viajeros que buscan una experiencia personalizada',
          characteristics: [
            'Servicio exclusivo para el grupo contratado',
            'Planificación previa del itinerario',
            'Flexibilidad en tiempos y recorridos',
            'Acompañamiento de guía certificado',
            'Posibilidad de integrar transporte privado'
          ],
          gallery: [...PRIVATE_SERVICE_IMAGES]
        },
        {
          id: 'grupales',
          title: 'Experiencias Grupales',
          subtitle: 'Aventuras Compartidas',
          coverImage: GROUP_SERVICE_IMAGES[0],
          description: [
            'Las Experiencias Grupales WAMANI están orientadas a viajeros que desean conocer destinos relevantes en compañía de otros pasajeros, manteniendo un estándar de organización, ritmo adecuado y acompañamiento profesional.',
            'Cada salida es planificada con anticipación y operada con grupos reducidos, priorizando la calidad de la experiencia, la interpretación del entorno y una coordinación clara durante toda la jornada.',
            'Nota: Las salidas grupales están sujetas a confirmación según mínimo operativo.'
          ],
          targetAudience: 'Viajeros individuales, parejas y grupos pequeños de amigos',
          characteristics: [
            'Grupos reducidos',
            'Itinerarios definidos y planificados',
            'Guía certificado durante la experiencia',
            'Coordinación antes, durante y después del servicio'
          ],
          gallery: [...GROUP_SERVICE_IMAGES]
        },
        {
          id: 'medida',
          title: 'Experiencias a Medida',
          subtitle: 'Tu Propia Ruta',
          coverImage: CUSTOM_SERVICE_IMAGES[0],
          description: [
            'Las Experiencias a Medida WAMANI están orientadas principalmente a empresas, organizaciones, universidades y establecimientos educacionales que requieren experiencias planificadas en función de objetivos claros, perfiles de grupo y contextos específicos.',
            'Diseñamos propuestas personalizadas que integran naturaleza, territorio y actividades colaborativas, adecuando el formato, duración y contenidos según las necesidades de cada institución.',
            'Este servicio también puede ser solicitado por grupos privados con requerimientos particulares.'
          ],
          targetAudience: 'Empresas, organizaciones, universidades, institutos, colegios con enfoque en educación al aire libre, equipos de trabajo y grupos privados con objetivos específicos',
          characteristics: [
            'Jornadas de team building',
            'Actividades de integración y cohesión de equipos',
            'Experiencias de reconocimiento y bonificación',
            'Salidas académicas y formativas en terreno',
            'Programas educativos al aire libre'
          ],
          gallery: [...CUSTOM_SERVICE_IMAGES]
        },
        {
          id: 'aliado',
          title: 'Experiencias con Aliados',
          subtitle: 'Red de Excelencia',
          coverImage: ALLY_SERVICE_IMAGES[0],
          description: [
            'Las Experiencias con Aliados WAMANI corresponden a una red de propuestas desarrolladas junto a emprendedores, proyectos locales y proveedores especializados que ofrecen experiencias de alto valor en ámbitos culturales, artísticos, naturales y territoriales.',
            'Cada aliado forma parte de WAMANI tras un proceso de evaluación y validación, asegurando coherencia con nuestros estándares de calidad, profesionalismo y experiencia del usuario.',
            'Estas experiencias pueden reservarse de manera individual o integrarse dentro de itinerarios y experiencias combinadas coordinadas por WAMANI.'
          ],
          targetAudience: 'Viajeros interesados en experiencias locales, pasajeros que buscan propuestas especializadas, grupos y empresas que desean complementar su experiencia',
          characteristics: [
            'Experiencias operadas por aliados validados',
            'Reservas gestionadas a través de WAMANI',
            'Posibilidad de experiencias combinadas',
            'Coordinación y respaldo operativo'
          ],
          gallery: [...ALLY_SERVICE_IMAGES]
        },
        {
          id: 'transporte',
          title: 'Transporte Personalizado',
          subtitle: 'Confort en Movimiento',
          coverImage: TRANSPORT_SERVICE_IMAGES[0],
          description: [
            'El Transporte Personalizado WAMANI está orientado a pasajeros que requieren movilidad segura, puntual y correctamente coordinada, ya sea para traslados específicos o para jornadas completas.',
            'Este servicio puede operar de manera independiente o como complemento a otras experiencias WAMANI, asegurando una logística clara y un desplazamiento sin contratiempos.'
          ],
          targetAudience: 'Viajeros individuales, familias, empresas y grupos privados',
          characteristics: [
            'Traslados aeropuerto – hotel',
            'Transporte a destinos turísticos',
            'Jornadas completas de transporte',
            'Transporte con o sin servicio de guía'
          ],
          gallery: [...TRANSPORT_SERVICE_IMAGES]
        }
      ]
    },
    destinations: {
      badge: 'Territorios de Expedición',
      title: 'Nuestros Destinos Emblemáticos',
      description: 'Desde la Cordillera de los Andes hasta la costa del Pacífico, recorremos los paisajes más emblemáticos de Chile Central. Elige tu territorio y conoce sus expediciones guiadas.',
      ctaBadge: 'Catálogo Wamani Experience',
      ctaTitle: '¿Buscas una fecha, tour o cotización inmediata?',
      ctaDescription: 'Accede a nuestras expediciones activas. Cotiza según el número de pasajeros, filtra por modalidad privada o grupal y reserva en segundos.',
      ctaButtonText: 'Ver Catálogo Completo & Reservar'
    },
    packagesSection: {
      badge: 'Ofertas Especiales',
      title: 'Paquetes & Combos de Expedición',
      description: 'Combina múltiples experiencias guiadas y disfruta de tarifas preferenciales exclusivas en Chile Central y la Cordillera'
    },
    gallerySection: {
      badge: 'FOTOGRAFÍA & PAISAJES',
      title: 'Galería Visual de Expediciones',
      description: 'Postales reales capturadas por nuestros guías y viajeros en la cordillera, valles vitivinícolas y costa central de Chile.'
    },
    reviews: {
      title: 'Reseñas',
      description: 'Lo que nuestros viajeros opinan sobre su aventura con Wamani Experience.',
      elfsightWidgetId: '908f9592-7ab5-4097-8a5a-1f97e9a30061'
    },
    transport: DEFAULT_TRANSPORT_SECTION
  },
  about: {
    heroTitle: 'Nuestra Historia',
    heroSubtitle: 'Conoce Wamani Experience',
    heroImage: '/961c6329-cc6b-4e0d-bff5-df7f6ce1f26b.jpg',
    historyTitle: 'Nacidos',
    historySubtitle: 'en los Andes Centrales',
    historyText1: 'Wamani Experience nace con base en Santiago de Chile, fundado por apasionados guías de montaña y de turismo aventura que decidieron unir su experiencia y amor por la cordillera andina para crear una propuesta diferente: ecoturismo real, seguro y de alta calidad.',
    historyText2: 'Creemos fielmente que viajar y recorrer la naturaleza debe ser un acto de aprendizaje, desconexión y respeto. Por eso, integramos en cada guiado la interpretación ambiental e historia local, asegurando además el cumplimiento de todos los estándares de seguridad nacionales e internacionales.',
    historyImage: 'https://images.unsplash.com/photo-1454496522488-7a8e488e8606?auto=format&fit=crop&w=800&q=80',
    mission: 'Proporcionar experiencias de ecoturismo y turismo aventura de excelencia en Chile, conectando a las personas de forma segura y consciente con la naturaleza y las comunidades locales, promoviendo la conservación.',
    vision: 'Ser reconocidos a nivel nacional como la agencia líder en ecoturismo de excelencia en Chile, destacándonos por la seguridad de nuestras operaciones, la calidad humana y técnica de nuestros guías, y nuestro firme compromiso socioambiental.',
    qualityTitle: 'Excelencia',
    qualitySubtitle: 'Compromiso Total',
    qualityText: 'El enfoque principal de Wamani Experience es destacar por la calidad inigualable de nuestros servicios. Cuidamos cada detalle para que tu única preocupación sea disfrutar del paisaje.',
    accreditations: {
      sernatur: {
        text: 'Registro Oficial',
        subtext: 'Agencia certificada',
        imageUrl: '/sernatur.webp'
      },
      marcaChile: {
        text: 'Orgullo Nacional',
        subtext: 'Representantes oficiales',
        imageUrl: '/Logo_MarcaChile_Caja Roja.webp'
      }
    },
    advisorsTitle: 'Nuestro Equipo & Asesores',
    advisorsSubtitle: 'Profesionales apasionados por el ecoturismo, la seguridad en la montaña y el desarrollo local',
    advisors: [
      {
        id: 'adv-1',
        name: 'Camilo Tamayo',
        role: 'Director de Operaciones & Guía de Montaña',
        image: 'https://images.unsplash.com/photo-1551632811-561732d1e306?auto=format&fit=crop&w=800&q=80',
        bio: 'Especialista en expediciones de alta montaña y logística de terreno con amplia trayectoria en la cordillera andina.'
      },
      {
        id: 'adv-2',
        name: 'Benjamín Meneses',
        role: 'Coordinador de Rutas & Ecoturismo',
        image: 'https://images.unsplash.com/photo-1527631746610-bca00a040d60?auto=format&fit=crop&w=800&q=80',
        bio: 'Apasionado por la conservación ambiental, el diseño de senderos seguros y la interpretación de la flora y fauna nativa.'
      },
      {
        id: 'adv-3',
        name: 'Gabriel Villarroel',
        role: 'Fundador & Gestión de Experiencias',
        image: 'https://images.unsplash.com/photo-1501196354995-cbb51c65aaea?auto=format&fit=crop&w=800&q=80',
        bio: 'Líder en turismo aventura de excelencia, dedicado a crear vivencias auténticas y personalizadas desde Santiago y los Andes Centrales.'
      }
    ]
  },
  destinations: DEFAULT_DESTINATIONS,
  listing: {
    heroImage: 'https://images.unsplash.com/photo-1454496522488-7a8e488e8606?auto=format&fit=crop&w=1920&q=80',
    heroBadge: 'Catálogo Wamani Experience',
    heroTitle: 'Expediciones, Destinos & Servicios',
    heroSubtitle: 'Explora la Cordillera de Santiago, Cajón del Maipo, Valle de Casablanca, Valparaíso y Viña del Mar con operación certificada SERNATUR.',
    destinationsBadge: 'Territorios Únicos',
    destinationsTitle: 'Nuestros Destinos en Chile',
    destinationsSubtitle: 'Haz clic en un territorio para explorar sus expediciones y detalles locales',
    catalogTitle: 'Explorar Expediciones',
    catalogSubtitle: 'Ajusta fecha y pasajeros para cotizar en tiempo real',
    corporateBanner: {
      badge: 'Empresas, Universidades & Grupos Privados',
      title: '¿Necesitas una expedición personalizada o a medida?',
      description: 'Diseñamos jornadas de team building, programas educativos al aire libre, incentivos corporativos y rutas exclusivas en todo Chile según los objetivos de tu grupo.',
      buttonText: 'Cotizar Salida a Medida'
    }
  },
  footer: {
    brandDescription: 'Operador turístico oficial en Chile. Expediciones andinas, viñedos, costa central y astroturismo con estándares de seguridad y excelencia.',
    operationTagline: 'Operación Zona Central & Cordillera',
    mobileTagline: 'Expediciones en Chile'
  },
  contact: {
    phone: '+56 9 8567 3376',
    whatsappNumber: '56985673376',
    whatsappMessage: 'Hola Wamani, me gustaría consultar por sus experiencias.',
    email: 'contacto@wamani.cl',
    address: 'Providencia, Santiago, Chile',
    instagramUrl: 'https://instagram.com/wamani.experience',
    tripadvisorUrl: 'https://www.tripadvisor.cl/'
  },
  legal: {
    businessName: 'Wamani Experience SpA',
    rut: '78.199.034-5',
    sernaturRegistry: '84219',
    sernaturUrl: 'https://serviciosturisticos.sernatur.cl/',
    addressLegal: 'Av. Providencia 1208',
    city: 'Santiago',
    region: 'Región Metropolitana, Chile',
    legalRepresentative: 'Gabriel Villarroel Torrejón',
    supportEmail: 'contacto@wamani.cl',
    emergencyPhone: '+56 9 8567 3376',
    insurancePolicy: 'Póliza Colectiva de Accidentes Personales y Asistencia en Montaña N° CH-884920'
  },
  gateway: {
    transbank: {
      environment: 'PRODUCTION',
      isEnabled: true
    },
    bankTransfer: {
      bankName: 'Banco Santander Chile',
      accountType: 'Cuenta Corriente',
      accountNumber: '89-01234-5',
      accountRut: '78.199.034-5',
      accountHolder: 'Wamani Experience SpA',
      notificationEmail: 'contacto@wamani.cl',
      instructions: 'Una vez realizada la transferencia, envía el comprobante vía WhatsApp o al correo contacto@wamani.cl indicando tu número de orden.',
      isEnabled: true
    },
    emailNotifications: {
      smtpConfigured: true,
      adminEmail: 'contacto@wamani.cl',
      sendVoucherToCustomer: true
    }
  }
};

const DEFAULT_BOOKINGS: Booking[] = [];

export interface DiscountCode {
  id: string;
  code: string;
  type: 'percentage' | 'fixed_amount';
  value: number;
  isActive: boolean;
}

const DEFAULT_DISCOUNT_CODES: DiscountCode[] = [
  { id: 'disc-1', code: 'WAMANI20', type: 'percentage', value: 20, isActive: true },
  { id: 'disc-2', code: '10LUKAS', type: 'fixed_amount', value: 10000, isActive: true }
];

export interface TourPackage {
  id: string;
  title: string;
  description: string;
  bundlePrice: number;
  originalPrice: number;
  imageUrl: string;
  includedTourIds: string[];
  badgeText: string;
  isActive: boolean;
}

export interface GalleryImage {
  id: string;
  url: string;
  title: string;
  category: string;
  caption?: string;
  createdAt: string;
}

const DEFAULT_GALLERY: GalleryImage[] = [
  {
    id: 'gal-1',
    url: 'https://images.unsplash.com/photo-1454496522488-7a8e488e8606?auto=format&fit=crop&w=1200&q=80',
    title: 'Cordillera de los Andes al Amanecer',
    category: 'Montaña',
    caption: 'Ascensos y miradores guiados en la Alta Cordillera de Santiago y Portillo.',
    createdAt: new Date().toISOString()
  },
  {
    id: 'gal-2',
    url: 'https://images.unsplash.com/photo-1510798831971-661eb04b3739?auto=format&fit=crop&w=1200&q=80',
    title: 'Nieve y Bosques Cordilleranos',
    category: 'Montaña',
    caption: 'Senderismo panorámico por Farellones y Cajón del Maipo.',
    createdAt: new Date().toISOString()
  },
  {
    id: 'gal-3',
    url: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=1200&q=80',
    title: 'Termas Valle de Colina',
    category: 'Termas',
    caption: 'Pozas termales minerales al aire libre en el Cajón del Maipo.',
    createdAt: new Date().toISOString()
  },
  {
    id: 'gal-4',
    url: 'https://images.unsplash.com/photo-1501785888041-af3ef285b470?auto=format&fit=crop&w=1200&q=80',
    title: 'Laguna del Inca en Portillo',
    category: 'Lagos',
    caption: 'Aguas turquesas andinas rodeadas de altas cumbres.',
    createdAt: new Date().toISOString()
  },
  {
    id: 'gal-5',
    url: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=1200&q=80',
    title: 'Atardecer en la Cordillera',
    category: 'Montaña',
    caption: 'Vistas panorámicas tras una jornada de trekking.',
    createdAt: new Date().toISOString()
  },
  {
    id: 'gal-6',
    url: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=1200&q=80',
    title: 'Expedición en Terreno',
    category: 'Aventura',
    caption: 'Equipamiento técnico y acompañamiento profesional de montaña.',
    createdAt: new Date().toISOString()
  }
];

const CATALOG_VERSION = 'v3_2026_12_min1pax';

const DEFAULT_PACKAGES: TourPackage[] = [
  {
    id: 'pkg-1',
    title: 'Pack Andes Total: Panorámico & Laguna del Inca',
    description: 'La combinación definitiva de montaña: Recorre Farellones y los miradores de la cordillera, junto a la mítica Laguna del Inca en Portillo con picnic gourmet.',
    bundlePrice: 70000,
    originalPrice: 83000,
    imageUrl: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=1200&q=80',
    includedTourIds: ['exp-001', 'exp-002'],
    badgeText: 'Ahorra 15%',
    isActive: true
  },
  {
    id: 'pkg-2',
    title: 'Pack Santiago Cultural: Viña Concha y Toro & Andes Sunset',
    description: 'Sumérgete en la tradición vitivinícola con Casillero del Diablo y finaliza con un atardecer mágico y picnic en las alturas de la cordillera.',
    bundlePrice: 89000,
    originalPrice: 105000,
    imageUrl: 'https://images.unsplash.com/photo-1506377247377-2a5b3b417ebb?auto=format&fit=crop&w=1200&q=80',
    includedTourIds: ['exp-004', 'exp-005'],
    badgeText: 'Más Popular',
    isActive: true
  },
  {
    id: 'pkg-3',
    title: 'Pack Alta Montaña & Valles del Vino',
    description: 'Experiencia completa en la zona central: Andes Panorámico y la prestigiosa Viña Concha y Toro con degustación guiada.',
    bundlePrice: 85000,
    originalPrice: 100000,
    imageUrl: 'https://images.unsplash.com/photo-1518182170546-076616fd4aa8?auto=format&fit=crop&w=1200&q=80',
    includedTourIds: ['exp-001', 'exp-004'],
    badgeText: 'Imperdible',
    isActive: true
  }
];

export const useContentStore = defineStore('content', () => {
  const experiences = ref<Experience[]>([]);
  const content = ref<SectionContent>(DEFAULT_CONTENT);
  const bookings = ref<Booking[]>([]);
  const discountCodes = ref<DiscountCode[]>([]);
  const tourPackages = ref<TourPackage[]>([]);
  const galleryImages = ref<GalleryImage[]>([]);
  const isLoading = ref(false);
  const isDarkMode = ref(false);

  // Desactivado: forzar siempre modo claro
  const applyTheme = () => {
    isDarkMode.value = false;
    document.documentElement.removeAttribute('data-bs-theme');
    document.documentElement.classList.remove('dark-theme');
    localStorage.removeItem('wamani_dark_mode');
  };

  const toggleDarkMode = () => {
    applyTheme();
  };

  // Cargar datos al inicializar
  const loadFromStorage = () => {
    const savedCatalogVersion = localStorage.getItem('wamani_catalog_version');
    const savedExperiences = localStorage.getItem('wamani_experiences');
    const savedContent = localStorage.getItem('wamani_content');
    const savedBookings = localStorage.getItem('wamani_bookings');
    const savedDiscounts = localStorage.getItem('wamani_discounts');
    localStorage.removeItem('wamani_dark_mode');

    let shouldRefreshCatalog = savedCatalogVersion !== CATALOG_VERSION;

    if (savedExperiences) {
      const parsed = safeReadStorage<unknown[]>('wamani_experiences', []);
      if (!Array.isArray(parsed) || parsed.length === 0) {
        shouldRefreshCatalog = true;
      } else if (!shouldRefreshCatalog) {
        const valid = parsed
          .map((item) => ExperienceSchema.safeParse(item))
          .filter((res) => res.success)
          .map((res) => res.data)
          .filter((exp) => !isObsoleteTour(exp))
          .map((exp) => ({ ...exp, capacity: normalizeCapacity(exp.capacity) }));
        if (valid.length > 0) {
          experiences.value = valid;
        } else {
          shouldRefreshCatalog = true;
        }
      }
    } else {
      shouldRefreshCatalog = true;
    }

    if (shouldRefreshCatalog) {
      experiences.value = [...mockExperiences];
      safeWriteStorage('wamani_experiences', mockExperiences);
      try {
        localStorage.setItem('wamani_catalog_version', CATALOG_VERSION);
      } catch {}
    }

    if (savedContent) {
      try {
        const parsed = JSON.parse(savedContent);
        content.value = {
          home: {
            ...DEFAULT_CONTENT.home,
            ...parsed.home,
            hero: {
              ...DEFAULT_CONTENT.home.hero,
              ...(parsed.home?.hero || {})
            },
            featured: {
              ...DEFAULT_CONTENT.home.featured!,
              ...(parsed.home?.featured || {})
            },
            services: {
              ...DEFAULT_CONTENT.home.services,
              ...(parsed.home?.services || {}),
              ctaText: parsed.home?.services?.ctaText || DEFAULT_CONTENT.home.services.ctaText,
              items: upgradeLegacyServiceItems(parsed.home?.services?.items)
            },
            destinations: {
              ...DEFAULT_CONTENT.home.destinations,
              ...(parsed.home?.destinations || {}),
              title: (parsed.home?.destinations?.title && parsed.home.destinations.title !== 'Explorar Todas las Experiencias')
                ? parsed.home.destinations.title
                : DEFAULT_CONTENT.home.destinations.title
            },
            packagesSection: {
              ...DEFAULT_CONTENT.home.packagesSection!,
              ...(parsed.home?.packagesSection || {})
            },
            gallerySection: {
              ...DEFAULT_CONTENT.home.gallerySection!,
              ...(parsed.home?.gallerySection || {})
            },
            reviews: {
              ...DEFAULT_CONTENT.home.reviews,
              ...(parsed.home?.reviews || {})
            },
            transport: {
              ...DEFAULT_CONTENT.home.transport,
              ...(parsed.home?.transport || {}),
              quickQuote: {
                ...DEFAULT_TRANSPORT_QUICK_QUOTE,
                ...(parsed.home?.transport?.quickQuote || {})
              },
              services: (Array.isArray(parsed.home?.transport?.services) && parsed.home.transport.services.length > 0)
                ? parsed.home.transport.services
                : DEFAULT_TRANSPORT_SECTION.services
            }
          },
          about: {
            ...DEFAULT_CONTENT.about,
            ...parsed.about,
            historyImage: parsed.about?.historyImage || DEFAULT_CONTENT.about.historyImage,
            heroImage: parsed.about?.heroImage || DEFAULT_CONTENT.about.heroImage,
            qualityTitle: parsed.about?.qualityTitle || DEFAULT_CONTENT.about.qualityTitle,
            qualitySubtitle: parsed.about?.qualitySubtitle || DEFAULT_CONTENT.about.qualitySubtitle,
            qualityText: parsed.about?.qualityText || DEFAULT_CONTENT.about.qualityText,
            accreditations: { ...DEFAULT_CONTENT.about.accreditations, ...parsed.about?.accreditations },
            advisorsTitle: (parsed.about?.advisorsTitle && parsed.about.advisorsTitle !== 'Nuestros Guías & Equipo')
              ? parsed.about.advisorsTitle
              : DEFAULT_CONTENT.about.advisorsTitle,
            advisorsSubtitle: (parsed.about?.advisorsSubtitle && !parsed.about.advisorsSubtitle.includes('SERNATUR'))
              ? parsed.about.advisorsSubtitle
              : DEFAULT_CONTENT.about.advisorsSubtitle,
            advisors: (Array.isArray(parsed.about?.advisors) && parsed.about.advisors.length > 0)
              ? parsed.about.advisors
              : DEFAULT_CONTENT.about.advisors
          },
          destinations: (Array.isArray(parsed.destinations) && parsed.destinations.length > 0)
            ? parsed.destinations
            : JSON.parse(JSON.stringify(DEFAULT_DESTINATIONS)),
          listing: {
            ...DEFAULT_CONTENT.listing!,
            ...(parsed.listing || {}),
            corporateBanner: {
              ...DEFAULT_CONTENT.listing!.corporateBanner,
              ...(parsed.listing?.corporateBanner || {})
            }
          },
          footer: {
            ...DEFAULT_CONTENT.footer!,
            ...(parsed.footer || {})
          },
          contact: { ...DEFAULT_CONTENT.contact, ...parsed.contact },
          legal: { ...DEFAULT_CONTENT.legal, ...parsed.legal },
          gateway: {
            transbank: {
              environment: parsed.gateway?.transbank?.environment === 'INTEGRATION' ? 'INTEGRATION' : 'PRODUCTION',
              isEnabled: parsed.gateway?.transbank?.isEnabled ?? DEFAULT_CONTENT.gateway.transbank.isEnabled
            },
            bankTransfer: { ...DEFAULT_CONTENT.gateway.bankTransfer, ...parsed.gateway?.bankTransfer },
            emailNotifications: { ...DEFAULT_CONTENT.gateway.emailNotifications, ...parsed.gateway?.emailNotifications }
          }
        };
      } catch {
        content.value = JSON.parse(JSON.stringify(DEFAULT_CONTENT));
      }
    } else {
      content.value = JSON.parse(JSON.stringify(DEFAULT_CONTENT));
      safeWriteStorage('wamani_content', DEFAULT_CONTENT);
    }

    if (savedBookings) {
      const parsed = safeReadStorage<any[]>('wamani_bookings', []);
      if (Array.isArray(parsed) && parsed.length > 0 && !parsed[0].buyOrder) {
        bookings.value = [...DEFAULT_BOOKINGS];
        safeWriteStorage('wamani_bookings', DEFAULT_BOOKINGS);
      } else if (Array.isArray(parsed)) {
        bookings.value = parsed;
      } else {
        bookings.value = [...DEFAULT_BOOKINGS];
      }
    } else {
      bookings.value = [...DEFAULT_BOOKINGS];
      safeWriteStorage('wamani_bookings', DEFAULT_BOOKINGS);
    }

    if (savedDiscounts) {
      const parsedDiscounts = safeReadStorage<unknown[]>('wamani_discounts', []);
      const validDiscounts = Array.isArray(parsedDiscounts)
        ? parsedDiscounts.map((d) => DiscountCodeSchema.safeParse(d)).filter((r) => r.success).map((r) => r.data)
        : [];
      discountCodes.value = validDiscounts.length > 0 ? validDiscounts : [...DEFAULT_DISCOUNT_CODES];
    } else {
      discountCodes.value = [...DEFAULT_DISCOUNT_CODES];
      safeWriteStorage('wamani_discounts', DEFAULT_DISCOUNT_CODES);
    }

    const savedPackages = localStorage.getItem('wamani_packages');
    if (savedPackages) {
      const parsedPkgs = safeReadStorage<any[]>('wamani_packages', []);
      const hasObsolete = Array.isArray(parsedPkgs) && parsedPkgs.some(p =>
        p.title?.toLowerCase().includes('volc') ||
        p.title?.toLowerCase().includes('araucan') ||
        p.title?.toLowerCase().includes('lacustre') ||
        p.includedTourIds?.includes('1')
      );
      if (hasObsolete || savedCatalogVersion !== CATALOG_VERSION) {
        tourPackages.value = [...DEFAULT_PACKAGES];
        safeWriteStorage('wamani_packages', DEFAULT_PACKAGES);
      } else {
        const validPkgs: TourPackage[] = parsedPkgs.flatMap((p) => {
          const res = TourPackageSchema.safeParse(p);
          if (!res.success) return [];
          const d = res.data;
          return [{
            id: d.id,
            title: d.title,
            description: d.description,
            imageUrl: d.imageUrl,
            includedTourIds: d.includedTourIds,
            badgeText: d.badgeText,
            originalPrice: d.originalPrice,
            bundlePrice: d.bundlePrice,
            isActive: d.isActive ?? d.active ?? true
          }];
        });
        tourPackages.value = validPkgs.length > 0 ? validPkgs : [...DEFAULT_PACKAGES];
      }
    } else {
      tourPackages.value = [...DEFAULT_PACKAGES];
      safeWriteStorage('wamani_packages', DEFAULT_PACKAGES);
    }

    const savedGallery = localStorage.getItem('wamani_gallery');
    if (savedGallery) {
      try {
        galleryImages.value = JSON.parse(savedGallery);
      } catch {
        galleryImages.value = [...DEFAULT_GALLERY];
      }
    } else {
      galleryImages.value = [...DEFAULT_GALLERY];
      localStorage.setItem('wamani_gallery', JSON.stringify(DEFAULT_GALLERY));
    }

    applyTheme();
  };

  // Sincronización en la Nube con Supabase
  const syncFromSupabase = async () => {
    if (!isSupabaseConfigured || !supabase) return;
    isLoading.value = true;
    try {
      // 1. Cargar catálogo completo enriquecido desde site_content
      let catalogBackupList: Experience[] = [];
      try {
        const { data: catData } = await supabase.from('site_content').select('data').eq('key', 'experiences_catalog').maybeSingle();
        if (catData?.data && Array.isArray(catData.data)) {
          catalogBackupList = (catData.data as Experience[]).filter(exp => exp && exp.id && !isObsoleteTour(exp));
        }
      } catch (catErr) {
        console.warn('Aviso: no se pudo leer catálogo enriquecido de respaldo:', catErr);
      }

      // 2. Cargar experiencias desde Supabase (tabla public.experiences como fuente autoritativa)
      const { data: expData, error: expError } = await supabase
        .from('experiences')
        .select('*')
        .order('created_at', { ascending: false });

      if (!expError && Array.isArray(expData) && expData.length > 0) {
        const cloudExperiences = mergeCloudExperiences(expData, catalogBackupList, mockExperiences);
        if (cloudExperiences.length > 0) {
          experiences.value = cloudExperiences;
          safeWriteStorage('wamani_experiences', experiences.value);
        }
      } else if (catalogBackupList.length > 0) {
        // Fallback a respaldo en site_content si la tabla individual no devolvió datos
        const cloudCat = mergeCloudExperiences([], catalogBackupList, mockExperiences);
        if (cloudCat.length > 0) {
          experiences.value = cloudCat;
          safeWriteStorage('wamani_experiences', experiences.value);
        }
      }

      // 2. Cargar contenidos generales, cupones, paquetes y galería desde Supabase (bookings NO se cargan en público por privacidad)
      const [scRes, galRes, discRes, pkgRes] = await Promise.all([
        supabase.from('site_content').select('data').eq('key', 'main_content').maybeSingle(),
        supabase.from('site_content').select('data').eq('key', 'gallery_images').maybeSingle(),
        supabase.from('site_content').select('data').eq('key', 'discount_codes').maybeSingle(),
        supabase.from('site_content').select('data').eq('key', 'tour_packages').maybeSingle()
      ]);

      const scData = scRes.data;
      if (!scRes.error && scData?.data) {
        const cloud = scData.data;
        const cleanTransbank = {
          environment: (cloud.gateway?.transbank?.environment === 'INTEGRATION' ? 'INTEGRATION' : 'PRODUCTION') as 'INTEGRATION' | 'PRODUCTION',
          isEnabled: cloud.gateway?.transbank?.isEnabled ?? DEFAULT_CONTENT.gateway.transbank.isEnabled
        };
        const isLegacySouthText = (val?: string) =>
          typeof val === 'string' && /(puc[oó]n|temuco|araucan[ií]a|villarrica|\bzco\b|\bpmc\b|sur de chile|geom[eé]tricas|huife)/i.test(val);

        const cloudTransport = cloud.home?.transport || {};
        const useDefaultTransport =
          isLegacySouthText(cloudTransport.description) ||
          (Array.isArray(cloudTransport.services) &&
            cloudTransport.services.some((s: any) => isLegacySouthText(s?.badge) || isLegacySouthText(s?.description)));

        const cloudContact = cloud.contact || {};
        const sanitizedContact = {
          ...DEFAULT_CONTENT.contact,
          ...cloudContact,
          email: cloudContact.email && cloudContact.email !== 'experiencewamani@gmail.com'
            ? cloudContact.email
            : DEFAULT_CONTENT.contact.email,
          address: cloudContact.address && !isLegacySouthText(cloudContact.address)
            ? cloudContact.address
            : DEFAULT_CONTENT.contact.address
        };

        const cloudLegal = cloud.legal || {};
        const sanitizedLegal = {
          ...DEFAULT_CONTENT.legal,
          ...cloudLegal,
          businessName: cloudLegal.businessName && !/wamani experience spa/i.test(cloudLegal.businessName)
            ? cloudLegal.businessName
            : DEFAULT_CONTENT.legal.businessName,
          addressLegal: cloudLegal.addressLegal && !/o'higgins 425/i.test(cloudLegal.addressLegal) && !isLegacySouthText(cloudLegal.addressLegal)
            ? cloudLegal.addressLegal
            : DEFAULT_CONTENT.legal.addressLegal,
          city: cloudLegal.city && !isLegacySouthText(cloudLegal.city)
            ? cloudLegal.city
            : DEFAULT_CONTENT.legal.city,
          region: cloudLegal.region && !isLegacySouthText(cloudLegal.region)
            ? cloudLegal.region
            : DEFAULT_CONTENT.legal.region,
          supportEmail: cloudLegal.supportEmail && cloudLegal.supportEmail !== 'experiencewamani@gmail.com'
            ? cloudLegal.supportEmail
            : DEFAULT_CONTENT.legal.supportEmail
        };

        content.value = {
          home: {
            ...DEFAULT_CONTENT.home,
            ...cloud.home,
            hero: {
              ...DEFAULT_CONTENT.home.hero,
              ...(cloud.home?.hero || {})
            },
            featured: {
              ...DEFAULT_CONTENT.home.featured!,
              ...(cloud.home?.featured || {})
            },
            services: {
              ...DEFAULT_CONTENT.home.services,
              ...(cloud.home?.services || {}),
              ctaText: cloud.home?.services?.ctaText || DEFAULT_CONTENT.home.services.ctaText,
              items: upgradeLegacyServiceItems(cloud.home?.services?.items)
            },
            destinations: {
              ...DEFAULT_CONTENT.home.destinations,
              ...(cloud.home?.destinations || {}),
              title: (cloud.home?.destinations?.title && cloud.home.destinations.title !== 'Explorar Todas las Experiencias')
                ? cloud.home.destinations.title
                : DEFAULT_CONTENT.home.destinations.title,
              description: isLegacySouthText(cloud.home?.destinations?.description)
                ? DEFAULT_CONTENT.home.destinations.description
                : (cloud.home?.destinations?.description || DEFAULT_CONTENT.home.destinations.description)
            },
            packagesSection: {
              ...DEFAULT_CONTENT.home.packagesSection!,
              ...(cloud.home?.packagesSection || {})
            },
            gallerySection: {
              ...DEFAULT_CONTENT.home.gallerySection!,
              ...(cloud.home?.gallerySection || {})
            },
            reviews: {
              ...DEFAULT_CONTENT.home.reviews,
              ...(cloud.home?.reviews || {})
            },
            transport: useDefaultTransport
              ? DEFAULT_TRANSPORT_SECTION
              : {
                  ...DEFAULT_CONTENT.home.transport,
                  ...cloudTransport,
                  quickQuote: {
                    ...DEFAULT_TRANSPORT_QUICK_QUOTE,
                    ...(cloudTransport.quickQuote || {})
                  },
                  services: (Array.isArray(cloudTransport.services) && cloudTransport.services.length > 0)
                    ? cloudTransport.services
                    : DEFAULT_TRANSPORT_SECTION.services
                }
          },
          about: {
            ...DEFAULT_CONTENT.about,
            ...cloud.about,
            historySubtitle: isLegacySouthText(cloud.about?.historySubtitle)
              ? DEFAULT_CONTENT.about.historySubtitle
              : (cloud.about?.historySubtitle || DEFAULT_CONTENT.about.historySubtitle),
            historyText1: isLegacySouthText(cloud.about?.historyText1)
              ? DEFAULT_CONTENT.about.historyText1
              : (cloud.about?.historyText1 || DEFAULT_CONTENT.about.historyText1),
            historyImage: cloud.about?.historyImage || DEFAULT_CONTENT.about.historyImage,
            heroImage: cloud.about?.heroImage || DEFAULT_CONTENT.about.heroImage,
            qualityTitle: cloud.about?.qualityTitle || DEFAULT_CONTENT.about.qualityTitle,
            qualitySubtitle: cloud.about?.qualitySubtitle || DEFAULT_CONTENT.about.qualitySubtitle,
            qualityText: cloud.about?.qualityText || DEFAULT_CONTENT.about.qualityText,
            accreditations: { ...DEFAULT_CONTENT.about.accreditations, ...cloud.about?.accreditations },
            advisorsTitle: (cloud.about?.advisorsTitle && cloud.about.advisorsTitle !== 'Nuestros Guías & Equipo')
              ? cloud.about.advisorsTitle
              : DEFAULT_CONTENT.about.advisorsTitle,
            advisorsSubtitle: (cloud.about?.advisorsSubtitle && !cloud.about.advisorsSubtitle.includes('SERNATUR'))
              ? cloud.about.advisorsSubtitle
              : DEFAULT_CONTENT.about.advisorsSubtitle,
            advisors: (Array.isArray(cloud.about?.advisors) && cloud.about.advisors.length > 0)
              ? cloud.about.advisors.map((adv: any, idx: number) => ({
                  ...adv,
                  bio: isLegacySouthText(adv?.bio) && DEFAULT_CONTENT.about.advisors[idx]
                    ? DEFAULT_CONTENT.about.advisors[idx].bio
                    : adv.bio
                }))
              : (content.value.about?.advisors || DEFAULT_CONTENT.about.advisors)
          },
          destinations: (Array.isArray(cloud.destinations) && cloud.destinations.length > 0)
            ? cloud.destinations
            : (content.value.destinations && content.value.destinations.length > 0
                ? content.value.destinations
                : JSON.parse(JSON.stringify(DEFAULT_DESTINATIONS))),
          listing: {
            ...DEFAULT_CONTENT.listing!,
            ...(cloud.listing || {}),
            corporateBanner: {
              ...DEFAULT_CONTENT.listing!.corporateBanner,
              ...(cloud.listing?.corporateBanner || {})
            }
          },
          footer: {
            ...DEFAULT_CONTENT.footer!,
            ...(cloud.footer || {})
          },
          contact: sanitizedContact,
          legal: sanitizedLegal,
          gateway: {
            transbank: cleanTransbank,
            bankTransfer: { ...DEFAULT_CONTENT.gateway.bankTransfer, ...cloud.gateway?.bankTransfer },
            emailNotifications: { ...DEFAULT_CONTENT.gateway.emailNotifications, ...cloud.gateway?.emailNotifications }
          }
        };
        safeWriteStorage('wamani_content', content.value);
      }

      if (!galRes.error && Array.isArray(galRes.data?.data)) {
        galleryImages.value = galRes.data.data;
        safeWriteStorage('wamani_gallery', galleryImages.value);
      }

      if (!discRes.error && Array.isArray(discRes.data?.data)) {
        discountCodes.value = discRes.data.data;
        safeWriteStorage('wamani_discounts', discountCodes.value);
      }

      if (!pkgRes.error && Array.isArray(pkgRes.data?.data) && pkgRes.data.data.length > 0) {
        tourPackages.value = pkgRes.data.data;
        safeWriteStorage('wamani_packages', tourPackages.value);
      }
    } catch (e) {
      console.warn('Nota: Supabase offline o no alcanzable, usando caché local:', e);
    } finally {
      isLoading.value = false;
    }
  };

  // Carga exclusiva de reservas para sesión administrativa autenticada
  const fetchAdminBookings = async (): Promise<{ ok: boolean; error?: string }> => {
    if (!isSupabaseConfigured || !supabase) {
      return { ok: false, error: 'Supabase no configurado' };
    }
    try {
      const { data: bData, error: bError } = await supabase
        .from('bookings')
        .select('*')
        .order('created_at', { ascending: false });

      if (bError) {
        return { ok: false, error: bError.message };
      }

      if (Array.isArray(bData)) {
        bookings.value = bData.map((b: any) => ({
          id: b.id,
          buyOrder: b.buy_order,
          customerName: b.customer_name,
          customerEmail: b.customer_email,
          customerPhone: b.customer_phone,
          customerRut: b.customer_rut,
          customerDocumentType: b.customer_document_type || 'rut',
          emergencyContactName: b.emergency_contact_name,
          emergencyContactPhone: b.emergency_contact_phone,
          medicalConditions: b.medical_conditions,
          invoiceType: b.invoice_type || 'boleta',
          billingDetails: b.billing_details || {},
          experienceTitle: b.experience_title,
          experienceSlug: b.experience_slug,
          bookingDate: b.booking_date,
          pax: b.pax,
          totalPrice: Number(b.total_price),
          status: b.status,
          source: b.source,
          paymentMethod: b.payment_method,
          authorizationCode: b.authorization_code,
          cardLast4: b.card_last4,
          paymentTypeCode: b.payment_type_code,
          installmentsNumber: b.installments_number,
          transactionDate: b.transaction_date,
          transbankToken: b.transbank_token,
          notes: b.notes,
          passengers: Array.isArray(b.passengers) ? b.passengers : [],
          createdAt: b.created_at
        }));
      }
      return { ok: true };
    } catch (e: any) {
      return { ok: false, error: e?.message || 'Error al cargar reservas' };
    }
  };

  loadFromStorage();
  syncFromSupabase();

  const ALL_SITE_CONTENT_KEYS: SiteContentKey[] = [
    'main_content',
    'experiences_catalog',
    'gallery_images',
    'discount_codes',
    'tour_packages'
  ];

  const isDataImageUrl = (val: unknown): val is string =>
    typeof val === 'string' && val.startsWith('data:image/');

  const hasLegacyEmbeddedImages = computed(() => {
    const expHas = experiences.value.some((e) =>
      isDataImageUrl(e.coverImage?.url) ||
      isDataImageUrl(e.heroBannerUrl) ||
      (Array.isArray(e.gallery) && e.gallery.some((g) => isDataImageUrl(g?.url)))
    );
    if (expHas) return true;

    const galHas = galleryImages.value.some((g) => isDataImageUrl(g?.url));
    if (galHas) return true;

    const svcHas = (content.value.home?.services?.items || []).some((s) =>
      isDataImageUrl(s?.coverImage) ||
      (Array.isArray(s?.gallery) && s.gallery.some((u) => isDataImageUrl(u)))
    );
    if (svcHas) return true;

    return false;
  });

  const getMissingColumnName = (error: any): string | null => {
    if (!error) return null;
    const code = String(error.code || '');
    const msg = String(error.message || '');
    const pgrstMatch = msg.match(/Could not find the '([^']+)' column/i);
    if (pgrstMatch && pgrstMatch[1]) return pgrstMatch[1];
    const pgMatch = msg.match(/column\s+(?:[a-z0-9_]+\.)?"?([a-z0-9_]+)"?\s+(?:of relation\s+"?[a-z0-9_]+"?\s+)?does not exist/i);
    if ((code === '42703' || code === 'PGRST204' || pgMatch) && pgMatch && pgMatch[1]) {
      return pgMatch[1];
    }
    return null;
  };

  const formatSupabaseError = (label: string, error: any): string => {
    const code = String(error?.code || 'DB');
    const msg = String(error?.message || 'Error desconocido');
    if (code === '42501' || /row-level security|permission denied|violates row-level/i.test(msg)) {
      return `Sin permisos para ${label} (${code}). Verifica que tu cuenta esté autorizada como administrador en Supabase.`;
    }
    if (code === '23505' || /duplicate key|unique constraint/i.test(msg)) {
      return `Conflicto de enlace/ID duplicado al ${label} (${code}): ${msg}`;
    }
    return `Error al ${label} (${code}): ${msg}`;
  };

  const callAdminContentApi = async (body: Record<string, unknown>): Promise<PersistResult & { data?: any }> => {
    if (!supabase) {
      return { ok: false, error: 'Supabase no configurado.' };
    }
    let token = '';
    try {
      const { data } = await supabase.auth.getSession();
      token = data?.session?.access_token || '';
    } catch {
      token = '';
    }
    if (!token) {
      return { ok: false, error: 'Tu sesión administrativa expiró. Vuelve a iniciar sesión en /admin.' };
    }

    try {
      const res = await fetch('/api/admin-content', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(body)
      });
      const text = await res.text();
      let payload: any = {};
      try {
        payload = text ? JSON.parse(text) : {};
      } catch {
        payload = {};
      }
      if (!res.ok || payload?.ok === false) {
        return {
          ok: false,
          error: payload?.error || `Error del servidor (HTTP ${res.status}).`
        };
      }
      return { ok: true, data: payload };
    } catch (e: any) {
      return { ok: false, error: e?.message || 'Error de red al conectar con el servidor.' };
    }
  };

  const getSanitizedMainContent = (): SectionContent => ({
    ...content.value,
    gateway: {
      ...content.value.gateway,
      transbank: {
        environment: content.value.gateway.transbank.environment,
        isEnabled: content.value.gateway.transbank.isEnabled
      }
    }
  });

  const upsertSiteContentKey = async (key: SiteContentKey, data: unknown): Promise<PersistResult> => {
    if (!isSupabaseConfigured || !supabase) {
      return { ok: true };
    }
    try {
      const { error } = await supabase
        .from('site_content')
        .upsert({ key, data, updated_at: new Date().toISOString() }, { onConflict: 'key' });
      if (!error) {
        return { ok: true };
      }
      // Fallback vía endpoint serverless autenticado (maneja cuentas admin por email / ADMIN_EMAILS / RLS)
      const apiRes = await callAdminContentApi({ action: 'upsert_site_content', key, data });
      if (apiRes.ok) {
        return { ok: true };
      }
      return { ok: false, error: apiRes.error || formatSupabaseError(`guardar ${key}`, error) };
    } catch (e: any) {
      const apiRes = await callAdminContentApi({ action: 'upsert_site_content', key, data });
      if (apiRes.ok) {
        return { ok: true };
      }
      return { ok: false, error: apiRes.error || e?.message || `Error de red al guardar ${key}.` };
    }
  };

  // Helpers for Supabase mapping (columnas completas de public.experiences con fallback automático si falta alguna columna opcional)
  const mapExpToDb = (e: Experience) => ({
    id: e.id,
    slug: e.slug,
    title: e.title,
    subtitle: e.subtitle || '',
    summary: e.summary || '',
    description: e.description || '',
    destination_id: e.destinationId || 'dest-cordillera-santiago',
    macro_zone: e.macroZone || 'centro',
    difficulty: e.difficulty || 'moderate',
    base_price: Number(e.pricing?.basePrice) || 50000,
    child_price: e.pricing?.childPrice ?? null,
    child_max_age: e.pricing?.childMaxAge ?? null,
    duration: e.duration || { value: 8, unit: 'hours' },
    languages: Array.isArray(e.languages) && e.languages.length > 0 ? e.languages : ['Español', 'Inglés'],
    capacity: normalizeCapacity(e.capacity),
    cover_image: e.coverImage || { url: '', alt: e.title },
    hero_banner_url: e.heroBannerUrl || e.coverImage?.url || '',
    gallery: Array.isArray(e.gallery) ? e.gallery : [],
    tags: Array.isArray(e.tags) ? e.tags : [],
    categories: Array.isArray(e.categories) ? e.categories : [],
    schedule: e.schedule || '',
    meeting_point: e.meetingPoint || '',
    cancellation_policy: e.cancellationPolicy || '',
    itinerary: Array.isArray(e.itinerary) ? e.itinerary : [],
    included: Array.isArray(e.included) ? e.included : [],
    not_included: Array.isArray(e.notIncluded) ? e.notIncluded : [],
    guarantees: Array.isArray(e.guarantees) ? e.guarantees : [],
    status: e.status || 'active',
    availability: e.availability ?? null,
    updated_at: e.updatedAt || new Date().toISOString()
  });

  const upsertExperienceToSupabase = async (exp: Experience): Promise<PersistResult> => {
    if (!isSupabaseConfigured || !supabase) return { ok: true };
    const fullPayload = mapExpToDb(exp);
    const payload: Record<string, any> = { ...fullPayload };
    let lastError: any = null;

    try {
      for (let attempt = 0; attempt < 8; attempt++) {
        const { error } = await supabase.from('experiences').upsert(payload, { onConflict: 'id' });
        if (!error) {
          return { ok: true };
        }
        lastError = error;
        const missingCol = getMissingColumnName(error);
        if (missingCol && Object.prototype.hasOwnProperty.call(payload, missingCol)) {
          delete payload[missingCol];
          continue;
        }
        break;
      }
    } catch (e: any) {
      lastError = e;
    }

    // Fallback vía endpoint serverless autenticado
    const apiRes = await callAdminContentApi({ action: 'upsert_experience', record: fullPayload });
    if (apiRes.ok) {
      return { ok: true };
    }
    return {
      ok: false,
      error: apiRes.error || formatSupabaseError('guardar el tour', lastError)
    };
  };

  const deleteExperienceFromSupabase = async (id: string): Promise<PersistResult> => {
    if (!isSupabaseConfigured || !supabase) return { ok: true };
    try {
      const { error } = await supabase.from('experiences').delete().eq('id', id);
      if (!error) {
        return { ok: true };
      }
      const apiRes = await callAdminContentApi({ action: 'delete_experience', id });
      if (apiRes.ok) {
        return { ok: true };
      }
      return { ok: false, error: apiRes.error || formatSupabaseError('eliminar el tour', error) };
    } catch (e: any) {
      const apiRes = await callAdminContentApi({ action: 'delete_experience', id });
      if (apiRes.ok) {
        return { ok: true };
      }
      return { ok: false, error: apiRes.error || e?.message || 'Error de red al eliminar el tour.' };
    }
  };

  // Migra imágenes data:image/... heredadas a Supabase Storage para evitar payloads de >3MB
  const migrateLegacyEmbeddedImages = async (
    scope: 'all' | 'experiences' | 'gallery' | 'main_content' = 'all'
  ): Promise<{ ok: boolean; migratedCount: number; error?: string }> => {
    if (!isSupabaseConfigured || !supabase) {
      return { ok: true, migratedCount: 0 };
    }

    let migratedCount = 0;
    const touchedExpIds = new Set<string>();
    let galleryChanged = false;
    let mainChanged = false;
    const errors: string[] = [];

    if (scope === 'all' || scope === 'experiences') {
      for (const exp of experiences.value) {
        let changed = false;
        if (isDataImageUrl(exp.coverImage?.url)) {
          try {
            exp.coverImage = {
              ...exp.coverImage,
              url: await uploadDataUrlToStorage(exp.coverImage.url, { folder: 'covers', fileName: `${exp.slug}-cover` })
            };
            migratedCount++;
            changed = true;
          } catch (err: any) {
            errors.push(`${exp.title} (portada): ${err?.message || 'Error'}`);
          }
        }
        if (isDataImageUrl(exp.heroBannerUrl)) {
          try {
            exp.heroBannerUrl = await uploadDataUrlToStorage(exp.heroBannerUrl, { folder: 'banners', fileName: `${exp.slug}-banner` });
            migratedCount++;
            changed = true;
          } catch (err: any) {
            errors.push(`${exp.title} (banner): ${err?.message || 'Error'}`);
          }
        }
        if (Array.isArray(exp.gallery)) {
          for (let i = 0; i < exp.gallery.length; i++) {
            const gItem = exp.gallery[i];
            if (isDataImageUrl(gItem?.url)) {
              try {
                exp.gallery[i] = {
                  ...gItem,
                  url: await uploadDataUrlToStorage(gItem.url, { folder: 'gallery', fileName: `${exp.slug}-gal-${i + 1}` })
                };
                migratedCount++;
                changed = true;
              } catch (err: any) {
                errors.push(`${exp.title} (galería #${i + 1}): ${err?.message || 'Error'}`);
              }
            }
          }
        }
        if (changed) {
          exp.updatedAt = new Date().toISOString();
          touchedExpIds.add(exp.id);
        }
      }
    }

    if (scope === 'all' || scope === 'gallery') {
      for (let i = 0; i < galleryImages.value.length; i++) {
        const gImg = galleryImages.value[i];
        if (isDataImageUrl(gImg?.url)) {
          try {
            gImg.url = await uploadDataUrlToStorage(gImg.url, { folder: 'gallery_main', fileName: `${gImg.id}-img` });
            migratedCount++;
            galleryChanged = true;
          } catch (err: any) {
            errors.push(`Galería "${gImg.title}": ${err?.message || 'Error'}`);
          }
        }
      }
    }

    if (scope === 'all' || scope === 'main_content') {
      const items = content.value.home?.services?.items || [];
      for (const svc of items) {
        if (isDataImageUrl(svc.coverImage)) {
          try {
            svc.coverImage = await uploadDataUrlToStorage(svc.coverImage, { folder: 'services', fileName: `${svc.id}-cover` });
            migratedCount++;
            mainChanged = true;
          } catch (err: any) {
            errors.push(`Servicio "${svc.title}" (portada): ${err?.message || 'Error'}`);
          }
        }
        if (Array.isArray(svc.gallery)) {
          for (let i = 0; i < svc.gallery.length; i++) {
            if (isDataImageUrl(svc.gallery[i])) {
              try {
                svc.gallery[i] = await uploadDataUrlToStorage(svc.gallery[i], { folder: 'services', fileName: `${svc.id}-gal-${i + 1}` });
                migratedCount++;
                mainChanged = true;
              } catch (err: any) {
                errors.push(`Servicio "${svc.title}" (galería #${i + 1}): ${err?.message || 'Error'}`);
              }
            }
          }
        }
      }
    }

    if (touchedExpIds.size > 0) {
      safeWriteStorage('wamani_experiences', experiences.value);
      for (const expId of touchedExpIds) {
        const target = experiences.value.find((e) => e.id === expId);
        if (target) {
          const expRes = await upsertExperienceToSupabase(target);
          if (!expRes.ok && expRes.error) errors.push(`${target.title}: ${expRes.error}`);
        }
      }
      const catRes = await upsertSiteContentKey('experiences_catalog', experiences.value);
      if (!catRes.ok && catRes.error) errors.push(catRes.error);
    }

    if (galleryChanged) {
      safeWriteStorage('wamani_gallery', galleryImages.value);
      const galRes = await upsertSiteContentKey('gallery_images', galleryImages.value);
      if (!galRes.ok && galRes.error) errors.push(galRes.error);
    }

    if (mainChanged) {
      const sanitized = getSanitizedMainContent();
      safeWriteStorage('wamani_content', sanitized);
      const mainRes = await upsertSiteContentKey('main_content', sanitized);
      if (!mainRes.ok && mainRes.error) errors.push(mainRes.error);
    }

    if (errors.length > 0) {
      return { ok: false, migratedCount, error: errors[0] };
    }
    return { ok: true, migratedCount };
  };

  // Guardar en Storage y Nube únicamente las claves solicitadas, con reporte real de errores
  const persist = async (keys?: SiteContentKey[]): Promise<PersistResult> => {
    const targetKeys: SiteContentKey[] = keys && keys.length > 0 ? keys : ALL_SITE_CONTENT_KEYS;
    const sanitizedContent = getSanitizedMainContent();

    const shouldPersist = (k: SiteContentKey) => targetKeys.includes(k);

    if (shouldPersist('experiences_catalog') && isSupabaseConfigured && supabase) {
      const hasInlineExpImages = experiences.value.some((e) =>
        isDataImageUrl(e.coverImage?.url) ||
        isDataImageUrl(e.heroBannerUrl) ||
        (Array.isArray(e.gallery) && e.gallery.some((g) => isDataImageUrl(g?.url)))
      );
      if (hasInlineExpImages) {
        await migrateLegacyEmbeddedImages('experiences');
      }
    }

    const payloadByKey: Record<SiteContentKey, unknown> = {
      main_content: sanitizedContent,
      experiences_catalog: experiences.value,
      gallery_images: galleryImages.value,
      discount_codes: discountCodes.value,
      tour_packages: tourPackages.value
    };

    const localKeyMap: Record<SiteContentKey, string> = {
      main_content: 'wamani_content',
      experiences_catalog: 'wamani_experiences',
      gallery_images: 'wamani_gallery',
      discount_codes: 'wamani_discounts',
      tour_packages: 'wamani_packages'
    };

    for (const key of targetKeys) {
      safeWriteStorage(localKeyMap[key], payloadByKey[key]);
    }
    if (!keys) {
      safeWriteStorage('wamani_bookings', bookings.value);
    }

    if (isSupabaseConfigured && supabase) {
      const results = await Promise.all(
        targetKeys.map((key) => upsertSiteContentKey(key, payloadByKey[key]))
      );
      const firstErr = results.find((r) => !r.ok);
      if (firstErr) {
        console.error('Error al sincronizar site_content en Supabase:', firstErr.error);
        return { ok: false, error: firstErr.error };
      }
    }

    return { ok: true };
  };

  const activeExperiences = computed(() =>
    experiences.value.filter(e => e.status === 'active')
  );

  // CRUD de Experiencias (con persistencia verificada y rollback si la nube rechaza)
  const addExperience = async (exp: Omit<Experience, 'id' | 'slug'>): Promise<PersistResult & { experience?: Experience }> => {
    const uniqueSlug = generateUniqueExperienceSlug(
      exp.title,
      experiences.value.map(e => e.slug)
    );
    const nowIso = new Date().toISOString();
    const newExp: Experience = {
      ...exp,
      id: `exp-${Date.now()}`,
      slug: uniqueSlug,
      macroZone: exp.macroZone || 'centro',
      status: exp.status || 'active',
      updatedAt: nowIso
    };
    experiences.value.unshift(newExp);

    const dbRes = await upsertExperienceToSupabase(newExp);
    if (!dbRes.ok) {
      experiences.value = experiences.value.filter(e => e.id !== newExp.id);
      safeWriteStorage('wamani_experiences', experiences.value);
      return { ok: false, error: dbRes.error };
    }

    const catRes = await persist(['experiences_catalog']);
    if (!catRes.ok) {
      return {
        ok: true,
        experience: newExp,
        warning: `El tour se guardó en la base principal, pero falló la copia de catálogo: ${catRes.error}`
      };
    }

    return { ok: true, experience: newExp };
  };

  const updateExperience = async (id: string, updated: Partial<Experience>): Promise<PersistResult> => {
    const index = experiences.value.findIndex(e => e.id === id);
    if (index === -1) {
      return { ok: false, error: 'Experiencia no encontrada.' };
    }
    const previous = JSON.parse(JSON.stringify(experiences.value[index])) as Experience;
    const nextExp: Experience = {
      ...experiences.value[index],
      ...updated,
      updatedAt: new Date().toISOString()
    };
    experiences.value[index] = nextExp;

    const dbRes = await upsertExperienceToSupabase(nextExp);
    if (!dbRes.ok) {
      experiences.value[index] = previous;
      safeWriteStorage('wamani_experiences', experiences.value);
      return { ok: false, error: dbRes.error };
    }

    const catRes = await persist(['experiences_catalog']);
    if (!catRes.ok) {
      return {
        ok: true,
        warning: `El tour se actualizó en la base principal, pero falló la copia de catálogo: ${catRes.error}`
      };
    }

    return { ok: true };
  };

  const toggleExperienceStatus = async (id: string): Promise<{ ok: boolean; status: 'active' | 'paused' | null; error?: string }> => {
    const exp = experiences.value.find(e => e.id === id);
    if (!exp) return { ok: false, status: null, error: 'Experiencia no encontrada.' };
    const nextStatus: 'active' | 'paused' = exp.status === 'paused' ? 'active' : 'paused';
    const res = await updateExperience(id, { status: nextStatus });
    if (!res.ok) return { ok: false, status: exp.status === 'paused' ? 'paused' : 'active', error: res.error };
    return { ok: true, status: nextStatus };
  };

  const updateExperienceAvailability = async (id: string, availability: ExperienceAvailability | undefined): Promise<PersistResult> => {
    return updateExperience(id, { availability });
  };

  const deleteExperience = async (id: string): Promise<PersistResult> => {
    const index = experiences.value.findIndex(e => e.id === id);
    if (index === -1) return { ok: false, error: 'Experiencia no encontrada.' };

    const removed = experiences.value[index];
    experiences.value.splice(index, 1);

    const dbRes = await deleteExperienceFromSupabase(id);
    if (!dbRes.ok) {
      experiences.value.splice(index, 0, removed);
      safeWriteStorage('wamani_experiences', experiences.value);
      return { ok: false, error: dbRes.error };
    }

    const catRes = await persist(['experiences_catalog']);
    if (!catRes.ok) {
      return {
        ok: true,
        warning: `Tour eliminado de la base principal, pero falló actualizar copia de catálogo: ${catRes.error}`
      };
    }

    return { ok: true };
  };

  // CRUD de Servicios de Inicio (Tarjetas de Inicio)
  const saveServiceItem = async (item: ServiceItem): Promise<PersistResult> => {
    const previous = JSON.parse(JSON.stringify(content.value.home.services.items || [])) as ServiceItem[];
    if (!content.value.home.services.items) {
      content.value.home.services.items = [];
    }
    const idx = content.value.home.services.items.findIndex(s => s.id === item.id);
    const cloned: ServiceItem = {
      ...item,
      description: [...(item.description || [])],
      characteristics: [...(item.characteristics || [])],
      gallery: [...(item.gallery || [])]
    };
    if (idx !== -1) {
      content.value.home.services.items[idx] = cloned;
    } else {
      content.value.home.services.items.push(cloned);
    }
    const res = await persist(['main_content']);
    if (!res.ok) {
      content.value.home.services.items = previous;
      safeWriteStorage('wamani_content', getSanitizedMainContent());
    }
    return res;
  };

  const deleteServiceItem = async (id: string): Promise<PersistResult> => {
    if (!content.value.home.services.items) return { ok: false, error: 'Lista de servicios vacía.' };
    const idx = content.value.home.services.items.findIndex(s => s.id === id);
    if (idx === -1) return { ok: false, error: 'Tarjeta de servicio no encontrada.' };
    const previous = JSON.parse(JSON.stringify(content.value.home.services.items)) as ServiceItem[];
    content.value.home.services.items.splice(idx, 1);
    const res = await persist(['main_content']);
    if (!res.ok) {
      content.value.home.services.items = previous;
      safeWriteStorage('wamani_content', getSanitizedMainContent());
    }
    return res;
  };

  // CRUD de Advisors / Equipo
  const saveAdvisor = async (adv: Advisor): Promise<PersistResult> => {
    const previous = JSON.parse(JSON.stringify(content.value.about.advisors || [])) as Advisor[];
    if (!content.value.about.advisors) {
      content.value.about.advisors = [];
    }
    const idx = content.value.about.advisors.findIndex(a => a.id === adv.id);
    if (idx !== -1) {
      content.value.about.advisors[idx] = { ...adv };
    } else {
      content.value.about.advisors.push({ ...adv });
    }
    const res = await persist(['main_content']);
    if (!res.ok) {
      content.value.about.advisors = previous;
      safeWriteStorage('wamani_content', getSanitizedMainContent());
    }
    return res;
  };

  const deleteAdvisor = async (id: string): Promise<PersistResult> => {
    if (!content.value.about.advisors) return { ok: false, error: 'Lista de asesores vacía.' };
    const idx = content.value.about.advisors.findIndex(a => a.id === id);
    if (idx === -1) return { ok: false, error: 'Integrante no encontrado.' };
    const previous = JSON.parse(JSON.stringify(content.value.about.advisors)) as Advisor[];
    content.value.about.advisors.splice(idx, 1);
    const res = await persist(['main_content']);
    if (!res.ok) {
      content.value.about.advisors = previous;
      safeWriteStorage('wamani_content', getSanitizedMainContent());
    }
    return res;
  };

  // CRUD de Destinos Emblemáticos
  const saveDestinationItem = async (dest: DestinationItem): Promise<PersistResult> => {
    const previous = content.value.destinations
      ? (JSON.parse(JSON.stringify(content.value.destinations)) as DestinationItem[])
      : undefined;
    if (!Array.isArray(content.value.destinations)) {
      content.value.destinations = JSON.parse(JSON.stringify(DEFAULT_DESTINATIONS));
    }
    const list = content.value.destinations!;
    const idx = list.findIndex(d => d.id === dest.id);
    const normalized: DestinationItem = {
      ...dest,
      highlights: [...(dest.highlights || [])]
    };
    if (idx !== -1) {
      list[idx] = normalized;
    } else {
      list.push(normalized);
    }
    const res = await persist(['main_content']);
    if (!res.ok) {
      content.value.destinations = previous;
      safeWriteStorage('wamani_content', getSanitizedMainContent());
    }
    return res;
  };

  const deleteDestinationItem = async (id: string): Promise<PersistResult> => {
    if (!Array.isArray(content.value.destinations)) return { ok: false, error: 'Lista de destinos vacía.' };
    const idx = content.value.destinations.findIndex(d => d.id === id);
    if (idx === -1) return { ok: false, error: 'Destino no encontrado.' };
    const previous = JSON.parse(JSON.stringify(content.value.destinations)) as DestinationItem[];
    content.value.destinations.splice(idx, 1);
    const res = await persist(['main_content']);
    if (!res.ok) {
      content.value.destinations = previous;
      safeWriteStorage('wamani_content', getSanitizedMainContent());
    }
    return res;
  };

  // CRM Reservas / Ventas Actions
  const addBooking = async (booking: Omit<Booking, 'id' | 'createdAt'>) => {
    const newBooking: Booking = {
      ...booking,
      id: `b-${Date.now()}`,
      createdAt: new Date().toISOString()
    };
    bookings.value.unshift(newBooking);
    await persist();

    // Sincronizar reserva en Supabase en tiempo real
    if (isSupabaseConfigured && supabase) {
      try {
        const fullNotesCombined = [
          newBooking.notes,
          newBooking.customerDocumentType === 'passport' ? 'Documento: Pasaporte/DNI extranjero' : '',
          newBooking.emergencyContactName ? `Contacto emergencia: ${newBooking.emergencyContactName} (${newBooking.emergencyContactPhone || 'S/N'})` : '',
          newBooking.medicalConditions ? `Declaración salud: ${newBooking.medicalConditions}` : '',
          newBooking.invoiceType === 'factura' ? `Comprobante: Factura (${JSON.stringify(newBooking.billingDetails)})` : ''
        ].filter(Boolean).join(' | ');

        const { error } = await supabase.from('bookings').insert({
          id: newBooking.id,
          buy_order: newBooking.buyOrder || `BO-${Date.now()}`,
          customer_name: newBooking.customerName,
          customer_email: newBooking.customerEmail,
          customer_phone: newBooking.customerPhone,
          customer_rut: newBooking.customerRut || null,
          experience_title: newBooking.experienceTitle,
          experience_slug: newBooking.experienceSlug || null,
          booking_date: newBooking.bookingDate,
          pax: newBooking.pax,
          total_price: newBooking.totalPrice,
          status: newBooking.status,
          source: newBooking.source,
          payment_method: newBooking.paymentMethod || 'webpay',
          authorization_code: newBooking.authorizationCode || null,
          card_last4: newBooking.cardLast4 || null,
          passengers: newBooking.passengers || [],
          notes: fullNotesCombined || null
        });
        if (error) console.warn('Supabase booking insert notice:', error);
      } catch (e) {
        console.warn('Error saving booking to Supabase:', e);
      }
    }

    return newBooking;
  };

  const updateBookingStatus = async (id: string, status: 'pending' | 'confirmed' | 'cancelled'): Promise<{ ok: boolean; error?: string }> => {
    const booking = bookings.value.find(b => b.id === id);
    if (!booking) return { ok: false, error: 'Reserva no encontrada' };

    const previousStatus = booking.status;
    booking.status = status;

    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.from('bookings').update({ status }).eq('id', id);
      if (error) {
        booking.status = previousStatus;
        return { ok: false, error: error.message };
      }
    }

    await persist();
    return { ok: true };
  };

  const deleteBooking = async (id: string): Promise<{ ok: boolean; error?: string }> => {
    const index = bookings.value.findIndex(b => b.id === id);
    if (index === -1) return { ok: false, error: 'Reserva no encontrada' };

    const removed = bookings.value[index];
    bookings.value.splice(index, 1);

    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.from('bookings').delete().eq('id', removed.id);
      if (error) {
        bookings.value.splice(index, 0, removed);
        return { ok: false, error: error.message };
      }
    }

    await persist();
    return { ok: true };
  };

  // Actualizar Secciones
  const updateContent = async (newContent: Partial<SectionContent>): Promise<PersistResult> => {
    const previous = JSON.parse(JSON.stringify(content.value)) as SectionContent;
    content.value = { ...content.value, ...newContent } as SectionContent;
    const res = await persist(['main_content']);
    if (!res.ok) {
      content.value = previous;
      safeWriteStorage('wamani_content', getSanitizedMainContent());
    }
    return res;
  };

  // Actualizar Pasarela y Datos Bancarios
  const updateGatewaySettings = async (settings: Partial<GatewaySettings>): Promise<PersistResult> => {
    const previous = JSON.parse(JSON.stringify(content.value.gateway)) as GatewaySettings;
    content.value.gateway = {
      transbank: { ...content.value.gateway.transbank, ...settings.transbank },
      bankTransfer: { ...content.value.gateway.bankTransfer, ...settings.bankTransfer },
      emailNotifications: { ...content.value.gateway.emailNotifications, ...settings.emailNotifications }
    };
    const res = await persist(['main_content']);
    if (!res.ok) {
      content.value.gateway = previous;
      safeWriteStorage('wamani_content', getSanitizedMainContent());
    }
    return res;
  };

  const addDiscountCode = async (code: Omit<DiscountCode, 'id'>): Promise<PersistResult> => {
    const previous = [...discountCodes.value];
    const newCode: DiscountCode = {
      ...code,
      id: `disc-${Date.now()}`
    };
    discountCodes.value.push(newCode);
    const res = await persist(['discount_codes']);
    if (!res.ok) {
      discountCodes.value = previous;
      safeWriteStorage('wamani_discounts', discountCodes.value);
    }
    return res;
  };

  const updateDiscountCode = async (id: string, code: Partial<DiscountCode>): Promise<PersistResult> => {
    const idx = discountCodes.value.findIndex(d => d.id === id);
    if (idx === -1) return { ok: false, error: 'Código de descuento no encontrado.' };
    const previous = JSON.parse(JSON.stringify(discountCodes.value)) as DiscountCode[];
    discountCodes.value[idx] = { ...discountCodes.value[idx], ...code };
    const res = await persist(['discount_codes']);
    if (!res.ok) {
      discountCodes.value = previous;
      safeWriteStorage('wamani_discounts', discountCodes.value);
    }
    return res;
  };

  const deleteDiscountCode = async (id: string): Promise<PersistResult> => {
    const previous = [...discountCodes.value];
    discountCodes.value = discountCodes.value.filter(d => d.id !== id);
    const res = await persist(['discount_codes']);
    if (!res.ok) {
      discountCodes.value = previous;
      safeWriteStorage('wamani_discounts', discountCodes.value);
    }
    return res;
  };

  const addPackage = async (pkg: Omit<TourPackage, 'id'>): Promise<PersistResult> => {
    const previous = [...tourPackages.value];
    const newPkg: TourPackage = {
      ...pkg,
      id: `pkg-${Date.now()}`
    };
    tourPackages.value.push(newPkg);
    const res = await persist(['tour_packages']);
    if (!res.ok) {
      tourPackages.value = previous;
      safeWriteStorage('wamani_packages', tourPackages.value);
    }
    return res;
  };

  const updatePackage = async (id: string, pkg: Partial<TourPackage>): Promise<PersistResult> => {
    const idx = tourPackages.value.findIndex(p => p.id === id);
    if (idx === -1) return { ok: false, error: 'Paquete no encontrado.' };
    const previous = JSON.parse(JSON.stringify(tourPackages.value)) as TourPackage[];
    tourPackages.value[idx] = { ...tourPackages.value[idx], ...pkg };
    const res = await persist(['tour_packages']);
    if (!res.ok) {
      tourPackages.value = previous;
      safeWriteStorage('wamani_packages', tourPackages.value);
    }
    return res;
  };

  const deletePackage = async (id: string): Promise<PersistResult> => {
    const previous = [...tourPackages.value];
    tourPackages.value = tourPackages.value.filter(p => p.id !== id);
    const res = await persist(['tour_packages']);
    if (!res.ok) {
      tourPackages.value = previous;
      safeWriteStorage('wamani_packages', tourPackages.value);
    }
    return res;
  };

  // CRUD de Galería Fotográfica
  const addGalleryImages = async (imgs: Array<Omit<GalleryImage, 'id' | 'createdAt'>>): Promise<PersistResult & { images?: GalleryImage[] }> => {
    if (!Array.isArray(imgs) || imgs.length === 0) {
      return { ok: false, error: 'No hay fotografías para agregar.' };
    }
    const previous = [...galleryImages.value];
    const baseTs = Date.now();
    const created: GalleryImage[] = imgs.map((img, i) => ({
      ...img,
      id: `gal-${baseTs}-${i}`,
      createdAt: new Date(baseTs + i).toISOString()
    }));
    galleryImages.value = [...created, ...galleryImages.value];
    const res = await persist(['gallery_images']);
    if (!res.ok) {
      galleryImages.value = previous;
      safeWriteStorage('wamani_gallery', galleryImages.value);
      return { ok: false, error: res.error };
    }
    return { ok: true, images: created };
  };

  const addGalleryImage = async (img: Omit<GalleryImage, 'id' | 'createdAt'>): Promise<PersistResult & { image?: GalleryImage }> => {
    const res = await addGalleryImages([img]);
    return { ok: res.ok, error: res.error, warning: res.warning, image: res.images?.[0] };
  };

  const updateGalleryImage = async (updated: GalleryImage): Promise<PersistResult> => {
    const idx = galleryImages.value.findIndex(g => g.id === updated.id);
    if (idx === -1) return { ok: false, error: 'Fotografía no encontrada.' };
    const previous = JSON.parse(JSON.stringify(galleryImages.value)) as GalleryImage[];
    galleryImages.value[idx] = { ...galleryImages.value[idx], ...updated };
    const res = await persist(['gallery_images']);
    if (!res.ok) {
      galleryImages.value = previous;
      safeWriteStorage('wamani_gallery', galleryImages.value);
    }
    return res;
  };

  const deleteGalleryImage = async (id: string): Promise<PersistResult> => {
    const previous = [...galleryImages.value];
    galleryImages.value = galleryImages.value.filter(g => g.id !== id);
    const res = await persist(['gallery_images']);
    if (!res.ok) {
      galleryImages.value = previous;
      safeWriteStorage('wamani_gallery', galleryImages.value);
    }
    return res;
  };

  // CRUD de Transporte Exclusivo & Traslados
  const updateTransportHeader = async (header: { badge: string; title: string; description: string; quickQuote?: TransportQuickQuoteContent }): Promise<PersistResult> => {
    const previous = content.value.home.transport
      ? (JSON.parse(JSON.stringify(content.value.home.transport)) as TransportSectionContent)
      : undefined;
    const transport = content.value.home.transport ?? (content.value.home.transport = JSON.parse(JSON.stringify(DEFAULT_TRANSPORT_SECTION)));
    transport.badge = header.badge;
    transport.title = header.title;
    transport.description = header.description;
    if (header.quickQuote) {
      transport.quickQuote = { ...DEFAULT_TRANSPORT_QUICK_QUOTE, ...(transport.quickQuote || {}), ...header.quickQuote };
    }
    const res = await persist(['main_content']);
    if (!res.ok) {
      content.value.home.transport = previous;
      safeWriteStorage('wamani_content', getSanitizedMainContent());
    }
    return res;
  };

  const saveTransportService = async (service: TransportServiceCard): Promise<PersistResult> => {
    const previous = content.value.home.transport
      ? (JSON.parse(JSON.stringify(content.value.home.transport)) as TransportSectionContent)
      : undefined;
    const transport = content.value.home.transport ?? (content.value.home.transport = JSON.parse(JSON.stringify(DEFAULT_TRANSPORT_SECTION)));
    const list = [...(transport.services || [])];
    const idx = list.findIndex(s => s.id === service.id);
    if (idx >= 0) {
      list[idx] = { ...service, features: [...(service.features || [])] };
    } else {
      list.push({ ...service, id: service.id || `trans-${Date.now()}`, features: [...(service.features || [])] });
    }
    transport.services = list;
    const res = await persist(['main_content']);
    if (!res.ok) {
      content.value.home.transport = previous;
      safeWriteStorage('wamani_content', getSanitizedMainContent());
    }
    return res;
  };

  const deleteTransportService = async (id: string): Promise<PersistResult> => {
    if (!content.value.home.transport) return { ok: false, error: 'Sección de transporte no encontrada.' };
    const previous = JSON.parse(JSON.stringify(content.value.home.transport)) as TransportSectionContent;
    content.value.home.transport.services = (content.value.home.transport.services || []).filter(s => s.id !== id);
    const res = await persist(['main_content']);
    if (!res.ok) {
      content.value.home.transport = previous;
      safeWriteStorage('wamani_content', getSanitizedMainContent());
    }
    return res;
  };

  return {
    experiences,
    activeExperiences,
    content,
    bookings,
    discountCodes,
    addDiscountCode,
    updateDiscountCode,
    deleteDiscountCode,
    galleryImages,
    addGalleryImage,
    addGalleryImages,
    updateGalleryImage,
    deleteGalleryImage,
    hasLegacyEmbeddedImages,
    migrateLegacyEmbeddedImages,
    updateTransportHeader,
    saveTransportService,
    deleteTransportService,
    isLoading,
    isDarkMode,
    toggleDarkMode,
    persist,
    syncFromSupabase,
    fetchAdminBookings,
    addExperience,
    updateExperience,
    toggleExperienceStatus,
    updateExperienceAvailability,
    deleteExperience,
    saveServiceItem,
    deleteServiceItem,
    saveAdvisor,
    deleteAdvisor,
    saveDestinationItem,
    deleteDestinationItem,
    addBooking,
    updateBookingStatus,
    deleteBooking,
    updateContent,
    updateGatewaySettings,
    tourPackages,
    addPackage,
    updatePackage,
    deletePackage
  };
});
