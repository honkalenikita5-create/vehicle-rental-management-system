export type UserRole = 'CUSTOMER' | 'ADMIN';

export type VehicleStatus = 'Available' | 'Rented' | 'Maintenance' | 'Inactive';
export type FuelType = 'Petrol' | 'Diesel' | 'Electric' | 'Hybrid' | 'CNG';
export type TransmissionType = 'Manual' | 'Automatic';

export type BookingStatus =
  | 'Pending'
  | 'Approved'
  | 'Pickup Confirmed'
  | 'Active'
  | 'Returned'
  | 'Completed'
  | 'Rejected'
  | 'Cancelled';

export type PaymentMethod = 'UPI_SIM' | 'CARD_SIM' | 'CASH_RECORD';
export type PaymentStatus = 'Pending' | 'Completed' | 'Failed' | 'Refunded';
export type LicenceStatus = 'Pending' | 'Verified' | 'Rejected';
export type MaintenanceStatus = 'Scheduled' | 'In Progress' | 'Completed';

export type KycDocumentType =
  | 'AADHAAR_FRONT'
  | 'AADHAAR_BACK'
  | 'DL_FRONT'
  | 'DL_BACK'
  | 'PAN_CARD'
  | 'PASSPORT'
  | 'OTHER_GOV_ID';

export type KycVerificationStatus =
  | 'Not Uploaded'
  | 'Submitted'
  | 'Under Review'
  | 'Verified'
  | 'Rejected';

export interface KycDocument {
  documentId: string;
  customerId: string;
  documentType: KycDocumentType;
  documentLabel: string | null;
  maskedIdentifier: string | null;
  originalFilename: string;
  mimeType: string;
  fileSizeBytes: number;
  uploadDate: string;
  verificationStatus: Exclude<KycVerificationStatus, 'Not Uploaded'>;
  verifiedBy: string | null;
  verificationDate: string | null;
  rejectionReason: string | null;
  consentAccepted: boolean;
  consentAcceptedAt: string;
}

export interface KycSummary {
  overallStatus: KycVerificationStatus;
  isKycApproved: boolean;
  mandatoryUploadedCount: number;
  mandatoryVerifiedCount: number;
  missingMandatoryTypes: KycDocumentType[];
  rejectedDocuments: Array<{
    documentId: string;
    documentType: KycDocumentType;
    label: string;
    reason: string;
  }>;
  statusMessage: string;
  maskedAadhaar: string | null;
  consentAcceptedAt: string | null;
}

export type TripPurpose =
  | 'Daily commute'
  | 'Family trip'
  | 'Business travel'
  | 'Weekend getaway'
  | 'Long-distance travel'
  | 'Adventure trip'
  | 'Group travel';

export type LuggageCapacity = 'Light' | 'Medium' | 'Large';

export interface OptionalAddon {
  id: string;
  label: string;
  description: string;
  pricingType: 'per_day' | 'flat';
  price: number;
}

export interface SelectedOptionalCharge {
  id: string;
  label: string;
  amount: number;
}

export interface UserPublic {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface VehicleCategory {
  id: string;
  name: string;
  slug: string;
  description: string;
  sortOrder: number;
  vehicleCount?: number;
  availableVehicleCount?: number;
  bookingCount?: number;
}

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface IndianStateSummary {
  code: string;
  name: string;
  unionTerritory: boolean;
  activeBranchCount: number;
  availableVehicleCount: number;
  hasActiveBranches: boolean;
}

export interface IndianCitySummary {
  id: string;
  state: string;
  city: string;
  major: boolean;
  supported: boolean;
  activeBranchCount: number;
  hasActiveBranches: boolean;
  availableVehicleCount: number;
}

export interface RentalLocation {
  id: string;
  locationId?: string;
  hubCode?: string;
  state?: string;
  name: string;
  branchName?: string;
  hubName?: string;
  city: string;
  district?: string;
  address: string;
  completeAddress?: string;
  pinCode?: string;
  hours: string;
  openingTime?: string;
  closingTime?: string;
  operatingDays?: string;
  businessHours?: string;
  isOpenNow?: boolean;
  phone: string;
  contactNumber?: string;
  availableVehicleCategories?: string[];
  isActive: boolean;
  isDemo?: boolean;
  isArchived?: boolean;
  lat?: number | null;
  lng?: number | null;
  distanceKm?: number | null;
  vehicleCount?: number;
  availableVehicleCount?: number;
  bookingCount?: number;
}

export interface VehicleTransferLog {
  id: string;
  vehicleId: string;
  vehicleName: string;
  registrationNumber: string;
  fromLocationId: string | null;
  fromHubName: string | null;
  toLocationId: string;
  toHubName: string;
  transferredByAdminId: string | null;
  reason: string | null;
  transferredAt: string;
}

export interface HubBookingSummary {
  id: string;
  bookingCode: string;
  customerName: string;
  customerEmail?: string | null;
  vehicleId: string;
  vehicleName: string;
  registrationNumber?: string | null;
  pickupLocationId: string;
  returnLocationId: string;
  pickupAt: string;
  returnAt: string;
  rentalDays: number;
  totalEstimatedAmount: number;
  status: string;
  createdAt: string;
}

export interface NearbyVehicleItem {
  vehicle: Vehicle;
  hub: RentalLocation;
  liveCoords: GeoPoint;
  distanceKm: number;
  hubDistanceKm: number;
  headingDeg: number;
  etaMinutes: number;
}

export interface NearbyVehiclesResponse {
  userCoords: GeoPoint;
  radiusKm: number | null;
  totalAvailableFleet: number;
  nearbyVehicles: NearbyVehicleItem[];
  hubs: RentalLocation[];
  updatedAt: string;
}

export interface VehicleSpecs {
  engineOrBattery: string;
  mileageOrRange: string;
  airbags: string;
  bootSpace: string;
  ac: boolean;
  gps: boolean;
  abs: boolean;
}

export interface BookedWindow {
  pickupAt: string;
  returnAt: string;
}

export interface Vehicle {
  id: string;
  name: string;
  brand: string;
  model: string;
  variant?: string | null;
  year: number;
  categorySlug: string;
  categoryName?: string;
  fuelType: FuelType;
  transmission: TransmissionType;
  seatingCapacity: number;
  luggageCapacity?: 'light' | 'medium' | 'heavy' | LuggageCapacity | null;
  pricePerDay: number;
  securityDeposit: number;
  locationId: string;
  locationName?: string;
  locationCity?: string;
  supportedLocationIds?: string[];
  supportedLocations?: RentalLocation[];
  bookedWindows?: BookedWindow[];
  status: VehicleStatus;
  registrationNumber: string;
  mileageKmplOrRange: string;
  description: string;
  specs: VehicleSpecs;
  images: string[];
  isFeatured: boolean;
  isDemo: boolean;
  nextServiceDue?: string | null;
  insuranceExpiry?: string | null;
  registrationExpiry?: string | null;
  pollutionCertExpiry?: string | null;
  averageRating?: number;
  reviewCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface DrivingLicence {
  id: string;
  userId: string;
  licenceNumber: string;
  issuingState: string;
  expiryDate: string;
  documentPath: string | null;
  documentMime: string | null;
  status: LicenceStatus;
  reviewerNotes: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Booking {
  id: string;
  bookingCode: string;
  customerId: string;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  vehicleId: string;
  vehicleName?: string;
  vehicleBrand?: string;
  vehicleModel?: string;
  vehicleImage?: string;
  vehicleRegistrationNumber?: string;
  vehiclePricePerDay?: number;
  vehicleFuelType?: FuelType;
  vehicleTransmission?: TransmissionType;
  vehicleSeatingCapacity?: number;
  categorySlug?: string;
  categoryName?: string;
  pickupLocationId: string;
  pickupLocationName?: string;
  pickupLocationCity?: string;
  pickupLocationAddress?: string;
  pickupLocationHours?: string;
  pickupLocationPhone?: string;
  pickupAt: string;
  returnAt: string;
  rentalDays: number;
  baseAmount: number;
  securityDeposit: number;
  discountAmount: number;
  additionalCharges: number;
  optionalCharges: SelectedOptionalCharge[];
  totalEstimatedAmount: number;
  status: BookingStatus;
  notes: string | null;
  rejectionReason: string | null;
  pickupConfirmedAt?: string | null;
  customerPickupConfirmedAt?: string | null;
  returnedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  payment?: Payment | null;
  pickupRecord?: PickupRecord | null;
  returnRecord?: ReturnRecord | null;
  customerKycSummary?: KycSummary | null;
  extensionRequests?: RentalExtensionRequest[];
}

export interface Payment {
  id: string;
  transactionRef: string;
  bookingId: string;
  bookingCode?: string;
  customerId: string;
  customerName?: string;
  customerEmail?: string;
  vehicleName?: string;
  paymentMethod: PaymentMethod;
  baseRentalAmount: number;
  securityDeposit: number;
  additionalCharges: number;
  lateReturnCharges: number;
  damageCharges: number;
  discountAmount: number;
  finalAmount: number;
  status: PaymentStatus;
  simulationNote: string;
  paidAt: string | null;
  createdAt: string;
  updatedAt: string;
  refunds?: Refund[];
}

export interface Refund {
  id: string;
  refundRef: string;
  paymentId: string;
  bookingId: string;
  customerId: string;
  amount: number;
  reason: string;
  status: 'Processed' | 'Pending';
  processedBy: string;
  createdAt: string;
}

export interface PickupRecord {
  id: string;
  bookingId: string;
  registrationNumber: string;
  verifiedIdentity: boolean;
  verifiedLicence: boolean;
  odometerStart: number;
  fuelLevelStart: string;
  exteriorCondition: 'Good' | 'Minor Wear' | 'Scratched' | 'Damaged';
  interiorCondition: 'Clean' | 'Minor Wear' | 'Stained' | 'Damaged';
  scratchesNotes: string | null;
  accessories?: string[];
  photos: string[];
  customerConfirmed: boolean;
  customerConfirmedAt: string | null;
  notes: string | null;
  confirmedBy: string;
  pickedUpAt: string;
}

export type DamageClaimStatus = 'None' | 'Pending Review' | 'Settled';

export interface ReturnRecord {
  id: string;
  bookingId: string;
  registrationNumber: string;
  odometerEnd: number;
  fuelLevelEnd: string;
  exteriorCondition: 'Good' | 'Minor Wear' | 'Scratched' | 'Damaged';
  interiorCondition: 'Clean' | 'Minor Wear' | 'Stained' | 'Damaged';
  conditionStatus: 'Good' | 'Minor Wear' | 'Damaged';
  damageClaimStatus?: DamageClaimStatus;
  scratchesNotes: string | null;
  damageNotes: string | null;
  accessories?: string[];
  photos: string[];
  damageCharges: number;
  lateFeeCharges: number;
  additionalCharges: number;
  finalSettlementAmount: number;
  confirmedBy: string;
  returnedAt: string;
}

export interface MaintenanceRecord {
  id: string;
  vehicleId: string;
  vehicleName?: string;
  registrationNumber?: string;
  title: string;
  description: string;
  cost: number;
  status: MaintenanceStatus;
  scheduledDate: string;
  nextServiceDue?: string | null;
  downtimeHours?: number;
  completedAt: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type ExtensionRequestStatus = 'Pending' | 'Approved' | 'Rejected';

export interface RentalExtensionRequest {
  id: string;
  bookingId: string;
  bookingCode?: string;
  vehicleId?: string;
  vehicleName?: string;
  customerId: string;
  customerName?: string;
  currentReturnAt: string;
  requestedReturnAt: string;
  additionalDays: number;
  additionalAmount: number;
  reason: string | null;
  status: ExtensionRequestStatus;
  adminNotes: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface KycAccessLog {
  id: string;
  documentId: string | null;
  customerId: string;
  customerName?: string;
  documentType?: string;
  actorId: string;
  actorName?: string;
  actorRole: string;
  action: 'VIEW' | 'VERIFY' | 'DELETE';
  details?: string | null;
  createdAt: string;
}

export type SupportInquiryStatus = 'Open' | 'In Progress' | 'Resolved';

export interface SupportInquiry {
  id: string;
  userId: string | null;
  name: string;
  email: string;
  phone: string | null;
  subject: string;
  message: string;
  status: SupportInquiryStatus;
  adminResponse: string | null;
  respondedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationItem {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
  isRead: boolean;
  relatedId: string | null;
  createdAt: string;
}

export interface RecommendationInput {
  tripPurpose?: TripPurpose;
  budgetPerDay: number;
  categorySlug: string; // 'any' or specific slug
  passengers: number;
  luggageCapacity?: LuggageCapacity;
  fuelPreference: string; // 'Any' or FuelType
  evPreference?: 'any' | 'prefer' | 'only';
  transmissionPreference: string; // 'Any' or TransmissionType
  locationId: string; // 'any' or specific locationId
  pickupAt?: string;
  returnAt?: string;
}

export interface RecommendationBreakdown {
  budgetScore: number;
  categoryScore: number;
  passengerScore: number;
  luggageScore: number;
  tripPurposeScore: number;
  fuelScore: number;
  transmissionScore: number;
  locationScore: number;
  availabilityScore: number;
}

export interface RecommendationResult {
  vehicle: Vehicle;
  totalScore: number;
  matchLabel: 'Excellent Match' | 'Strong Match' | 'Good Fit' | 'Alternative Option';
  isAvailableForDates: boolean;
  estimatedRentalDays: number;
  estimatedBaseAmount: number;
  estimatedTotalCost: number;
  summarySentence: string;
  breakdown: RecommendationBreakdown;
  reasons: string[];
}

export interface SavedRecommendation {
  id: string;
  userId: string;
  input: RecommendationInput;
  topVehicleId: string;
  topVehicleName: string;
  topScore: number;
  createdAt: string;
}

export interface AvailabilitySlot {
  pickupAt: string;
  returnAt: string;
  label: string;
}

export interface AvailabilityAlternatives {
  sameCategory: Vehicle[];
  withinBudget: Vehicle[];
  otherLocations: Vehicle[];
}

export interface AdminDashboardStats {
  totalVehicles: number;
  availableVehicles: number;
  rentedVehicles: number;
  maintenanceVehicles: number;
  totalCustomers: number;
  totalBookings: number;
  pendingBookings: number;
  activeBookings: number;
  completedBookings: number;
  totalRevenue: number;
  pendingPaymentsCount: number;
  pendingPaymentsAmount: number;
  monthlyRevenue: Array<{ month: string; revenue: number; bookings: number }>;
  categoryDistribution: Array<{ category: string; count: number; rented: number }>;
  utilizationRate: number;
  pendingLicenceVerifications?: number;
}

export interface SmartFleetInsights {
  range: { from: string | null; to: string | null };
  summary: {
    totalBookings: number;
    completedBookings: number;
    cancelledBookings: number;
    rejectedBookings: number;
    cancellationRatePct: number;
    averageRentalDays: number;
    totalRevenue: number;
    fleetUtilizationRatePct: number;
    totalMaintenanceEvents: number;
    totalMaintenanceCost: number;
  };
  mostRentedVehicles: Array<{
    vehicleId: string;
    vehicleName: string;
    registrationNumber: string;
    categoryName: string;
    bookingsCount: number;
    daysBooked: number;
    revenue: number;
    utilizationPct: number;
  }>;
  popularCategories: Array<{
    category: string;
    bookingsCount: number;
    daysBooked: number;
    revenue: number;
  }>;
  monthlyTrends: Array<{
    month: string;
    bookings: number;
    cancelled: number;
    revenue: number;
  }>;
  maintenanceFrequency: Array<{
    vehicleId: string;
    vehicleName: string;
    registrationNumber: string;
    serviceCount: number;
    totalCost: number;
    lastServiceDate: string | null;
  }>;
  hubPerformance: Array<{
    locationId: string;
    locationName: string;
    city: string;
    fleetCount: number;
    bookingsCount: number;
    completedCount: number;
    revenue: number;
    utilizationPct: number;
  }>;
  forecast: {
    isEstimate: true;
    disclaimer: string;
    methodology: string;
    nextMonthLabel: string;
    projectedBookings: number;
    projectedRevenue: number;
    trendDirection: 'Growing' | 'Steady' | 'Softening' | 'Insufficient Data';
    topDemandCategories: Array<{
      category: string;
      projectedBookings: number;
      basis: string;
    }>;
  };
}

export type PriceDayType = 'Weekday' | 'Weekend' | 'Peak';

export interface PriceHistoryPoint {
  date: string;
  pricePerDay: number;
  dayType: PriceDayType;
}

export interface PriceTrendSummary {
  currentPrice: number;
  minPrice: number;
  maxPrice: number;
  averagePrice: number;
  changeAmount: number;
  changePct: number;
  trendDirection: 'up' | 'down' | 'flat';
}

export interface VehiclePriceHistoryResponse {
  vehicleId: string;
  vehicleName: string;
  days: number;
  points: PriceHistoryPoint[];
  summary: PriceTrendSummary;
}

export interface VehicleReview {
  id: string;
  vehicleId: string;
  userId: string | null;
  authorName: string;
  rating: number;
  title: string | null;
  comment: string;
  isVerifiedRenter: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface VehicleReviewSummary {
  averageRating: number;
  totalReviews: number;
  ratingCounts: Record<1 | 2 | 3 | 4 | 5, number>;
}

export interface VehicleReviewsResponse {
  vehicleId: string;
  reviews: VehicleReview[];
  summary: VehicleReviewSummary;
}

export type ReferralStatus = 'Pending' | 'Completed';
export type ReferralRewardStatus = 'Locked' | 'Available' | 'Redeemed';

export interface ReferralItem {
  id: string;
  referrerUserId: string;
  referredUserId: string;
  referredName: string;
  referralCode: string;
  status: ReferralStatus;
  firstBookingId: string | null;
  rewardAmount: number;
  rewardStatus: ReferralRewardStatus;
  redeemedBookingId: string | null;
  createdAt: string;
  completedAt: string | null;
  redeemedAt: string | null;
}

export interface ReferralSummary {
  rewardPerReferral: number;
  totalReferred: number;
  pendingCount: number;
  completedCount: number;
  availableRewardsCount: number;
  availableCreditAmount: number;
  redeemedCount: number;
  totalEarnedAmount: number;
}

export interface ReferralDashboardData {
  referralCode: string;
  sharePath: string;
  summary: ReferralSummary;
  referrals: ReferralItem[];
}

export type LoyaltyTierName = 'Bronze' | 'Silver' | 'Gold' | 'Platinum';

export interface LoyaltyTierDefinition {
  name: LoyaltyTierName;
  minPoints: number;
  perkSummary: string;
}

export type LoyaltyPointStatus = 'Earned' | 'Pending';

export interface LoyaltyPointEntry {
  bookingId: string;
  bookingCode: string;
  vehicleName: string;
  rentalDays: number;
  qualifyingSpend: number;
  points: number;
  status: LoyaltyPointStatus;
  bookingStatus: BookingStatus;
  earnedAt: string;
}

export interface LoyaltySummary {
  currentBalance: number;
  pendingBalance: number;
  lifetimeEarned: number;
  rupeesPerPoint: number;
  currentTier: LoyaltyTierDefinition;
  nextTier: LoyaltyTierDefinition | null;
  pointsToNextTier: number;
  progressPercent: number;
  recentHistory: LoyaltyPointEntry[];
}

export type LoyaltyRewardCategory = 'Discount' | 'Upgrade';

export interface LoyaltyRewardItem {
  id: string;
  title: string;
  category: LoyaltyRewardCategory;
  pointsCost: number;
  minTier: LoyaltyTierName;
  benefitValue: string;
  description: string;
  terms: string;
}

export interface EvaluatedLoyaltyReward extends LoyaltyRewardItem {
  unlockedByPoints: boolean;
  unlockedByTier: boolean;
  canUnlock: boolean;
  pointsRemaining: number;
}

