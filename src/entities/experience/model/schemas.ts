import { z } from 'zod';

export const DestinationSchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  macroZone: z.string(),
  region: z.string(),
  description: z.string(),
  coverImage: z.object({
    url: z.string(),
    alt: z.string(),
    width: z.number().optional(),
    height: z.number().optional()
  })
});

export const ReviewSchema = z.object({
  id: z.string(),
  author: z.string(),
  rating: z.number().min(1).max(5),
  text: z.string(),
  date: z.string()
});

export const ExperienceAvailabilitySchema = z.object({
  mode: z.enum(['open', 'allowlist']).default('open'),
  weekdays: z.array(z.number().int().min(0).max(6)).optional(),
  enabledDates: z.array(z.string()).optional(),
  blockedDates: z.array(z.string()).optional(),
  defaultDailyQuota: z.number().int().min(1).nullable().optional(),
  dailyQuotas: z.record(z.string(), z.number().int().min(0)).optional()
});

export type ExperienceAvailability = z.infer<typeof ExperienceAvailabilitySchema>;

export const ExperienceSchema = z.object({
  id: z.string(),
  slug: z.string(),
  status: z.enum(['active', 'paused', 'draft', 'archived']),
  title: z.string(),
  subtitle: z.string(),
  summary: z.string(),
  description: z.string(),
  destinationId: z.string(),
  macroZone: z.string().optional(),
  coordinates: z.object({
    lat: z.number(),
    lng: z.number()
  }).optional(),
  categories: z.array(z.string()),
  tags: z.array(z.string()),
  duration: z.object({
    value: z.number(),
    unit: z.enum(['hours', 'days'])
  }),
  difficulty: z.enum(['easy', 'moderate', 'hard', 'expert']),
  languages: z.array(z.string()).default(['Español', 'Inglés']),
  pricing: z.object({
    basePrice: z.number(),
    currency: z.string().default('CLP'),
    childPrice: z.number().nonnegative().nullable().optional(),
    childMaxAge: z.number().int().min(1).max(13).nullable().optional(),
    privateTourPrice: z.number().optional(),
    discounts: z.array(z.object({
      minPax: z.number(),
      percentage: z.number()
    })).optional()
  }),
  capacity: z.object({
    min: z.number(),
    max: z.number()
  }),
  gallery: z.array(z.object({
    url: z.string(),
    alt: z.string(),
    width: z.number().optional(),
    height: z.number().optional()
  })),
  coverImage: z.object({
    url: z.string(),
    alt: z.string(),
    width: z.number().optional(),
    height: z.number().optional()
  }),
  heroBannerUrl: z.string().optional(),
  guarantees: z.array(z.string()).optional(),
  recommendedEquipment: z.array(z.string()).optional(),
  itinerary: z.array(z.object({
    dayOrTime: z.string(),
    title: z.string(),
    description: z.string()
  })),
  included: z.array(z.string()),
  notIncluded: z.array(z.string()),
  meetingPoint: z.string(),
  cancellationPolicy: z.string(),
  reviews: z.array(ReviewSchema).optional(),
  seo: z.object({
    metaTitle: z.string(),
    metaDescription: z.string()
  }).optional(),
  schedule: z.string().optional(),
  restrictions: z.array(z.string()).optional(),
  availability: ExperienceAvailabilitySchema.optional(),
  updatedAt: z.string().optional()
});

export const DiscountCodeSchema = z.object({
  id: z.string(),
  code: z.string().min(1),
  type: z.enum(['percentage', 'fixed_amount']),
  value: z.number().nonnegative(),
  isActive: z.boolean()
});

export const TourPackageSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  imageUrl: z.string(),
  includedTourIds: z.array(z.string()),
  badgeText: z.string(),
  originalPrice: z.number().nonnegative(),
  bundlePrice: z.number().nonnegative(),
  isActive: z.boolean().optional(),
  active: z.boolean().optional()
});

export const PassengerSchema = z.object({
  fullName: z.string(),
  documentType: z.enum(['rut', 'passport']),
  documentNumber: z.string(),
  age: z.number().optional(),
  phone: z.string().optional(),
  emergencyContactName: z.string().optional(),
  emergencyContactPhone: z.string().optional(),
  medicalConditions: z.string().optional()
});

export const BookingSchema = z.object({
  id: z.string(),
  buyOrder: z.string().optional(),
  customerName: z.string(),
  customerEmail: z.string(),
  customerPhone: z.string(),
  customerRut: z.string().optional(),
  customerDocumentType: z.enum(['rut', 'passport']).optional(),
  experienceTitle: z.string(),
  experienceSlug: z.string().optional(),
  bookingDate: z.string(),
  pax: z.number(),
  totalPrice: z.number(),
  status: z.enum(['pending', 'confirmed', 'cancelled']),
  source: z.enum(['automatic', 'manual', 'whatsapp']),
  paymentMethod: z.enum(['webpay', 'transfer', 'cash', 'manual', 'whatsapp']).optional(),
  passengers: z.array(PassengerSchema).optional(),
  createdAt: z.string()
});

export type Destination = z.infer<typeof DestinationSchema>;
export type Review = z.infer<typeof ReviewSchema>;
export type Experience = z.infer<typeof ExperienceSchema>;
