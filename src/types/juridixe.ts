export type UserRole = 'citizen' | 'lawyer' | 'admin';

export type AppRoute =
  | { page: 'home' }
  | { page: 'directory'; initialSearch?: string; initialSpecialty?: string }
  | { page: 'lawyer-profile'; lawyerId: string }
  | { page: 'forum'; initialDomain?: string; initialSearch?: string }
  | { page: 'lawyer-onboarding' }
  | { page: 'auth'; initialMode?: 'login' | 'register' | 'claim-admin' }
  | { page: 'legal'; doc: 'terms' | 'privacy' | 'notice' }
  | { page: 'dashboard' };

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  city: string;
  phone?: string | null;
  permissions?: string[];
  lawyerProfileId: string | null;
  lawyerVerified: boolean;
  createdAt?: string;
}

export interface LawyerProfile {
  id: string;
  userId?: string;
  fullName?: string;
  barNumber: string;
  cabinetName: string;
  city: string;
  specialties: string[];
  languages: string[];
  yearsExperience: number;
  consultationFeeFcfa: number;
  bio: string;
  officeAddress: string | null;
  barDocumentRef?: string | null;
  availableToday: boolean;
  availableSlots: string[];
  verificationStatus?: 'pending' | 'verified' | 'rejected';
  rejectionReason?: string | null;
  responsesCount?: number;
  averageRating?: number | null;
  reviewsCount?: number;
}

export interface ForumAnswer {
  id: string;
  content: string;
  createdAt: string;
  lawyerProfileId: string;
  barNumber: string;
  lawyerName: string;
}

export interface ForumQuestion {
  id: string;
  isOwner: boolean;
  authorDisplay: string;
  domain: string;
  city: string;
  title: string;
  body: string;
  reportsCount?: number;
  hasConfidentialContext: boolean;
  confidentialContext: string | null;
  isAnonymous: boolean;
  isPrivate: boolean;
  status: 'open' | 'answered' | 'closed';
  createdAt: string;
  answers: ForumAnswer[];
}

export interface Appointment {
  id: string;
  clientId: string;
  clientName: string;
  clientEmail: string;
  lawyerProfileId: string;
  lawyerName: string;
  cabinetName: string;
  mode: 'cabinet' | 'visio';
  slotLabel: string;
  feeFcfa: number;
  clientNotes: string | null;
  meetingLink: string | null;
  status: 'pending' | 'confirmed' | 'completed' | 'cancelled';
  createdAt: string;
}

export interface Dossier {
  id: string;
  referenceCode: string;
  clientId: string;
  clientName: string;
  clientEmail: string;
  lawyerProfileId: string;
  lawyerName: string;
  cabinetName: string;
  title: string;
  domain: string;
  status: 'open' | 'in_progress' | 'hearing_scheduled' | 'closed';
  summary: string | null;
  privateNotes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EncryptedDocument {
  id: string;
  ownerName: string;
  sharedLawyerName: string | null;
  title: string;
  category: string;
  content: string;
  byteSize: number;
  encryptedAlgorithm: string;
  createdAt: string;
}

export interface LawyerReview {
  id: string;
  rating: number;
  comment: string;
  createdAt: string;
  clientName: string;
  clientCity: string;
}

export interface AuditLogEntry {
  id: string;
  actorId: string | null;
  actorRole: string | null;
  action: string;
  resource: string;
  outcome: 'SUCCESS' | 'DENIED' | 'ERROR';
  detail: string | null;
  createdAt: string;
}

export interface PlatformStats {
  verifiedLawyers: number;
  totalAnswers: number;
  totalQuestions: number;
  activeDomains: number;
}
