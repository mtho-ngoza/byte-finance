import type { Timestamp } from 'firebase/firestore';

/**
 * Category classification for commitments and cycle items
 */
export type Category =
  | 'housing'      // Bond, Levies, Rates, Electricity
  | 'transport'    // Car Insurance, Petrol, Car tracker
  | 'family'       // Support payments, school fees
  | 'utilities'    // Fibre, DSTV, subscriptions
  | 'health'       // Medical aid, pharmacy
  | 'education'    // UNISA, courses
  | 'savings'      // Emergency fund, investments
  | 'lifestyle'    // Entertainment, dining, shopping
  | 'business'     // PAYE, accounting, business expenses
  | 'other';

/**
 * Sub-categories for granular expense tracking
 */
export type SubCategoryMap = {
  transport: 'fuel' | 'parking' | 'tolls' | 'maintenance' | 'insurance';
  utilities: 'electricity' | 'water' | 'internet' | 'streaming';
  lifestyle: 'groceries' | 'dining' | 'entertainment' | 'shopping';
  health: 'medical_aid' | 'pharmacy' | 'doctor';
  family: 'school' | 'childcare' | 'support';
  housing: never;
  education: never;
  savings: never;
  business: never;
  other: never;
};

export type SubCategory = SubCategoryMap[Category] | undefined;

/**
 * Confidence level for category assignment
 */
export type CategoryConfidence = 'high' | 'medium' | 'low';

/**
 * Vendor rule for auto-categorization
 * Per-user Firestore collection to map vendors → categories
 */
export interface VendorRule {
  id: string;
  vendor: string;                     // Normalized vendor name: "pick n pay" → "Pick n Pay"
  category: Category;
  subCategory?: string;
  confidence: 'user_set' | 'learned'; // How the rule was created
  matchCount: number;                 // Times this rule was applied
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

/**
 * Status flow for cycle items: upcoming → due → partial → paid (or skipped)
 * partial = some payments made but committed amount not fully covered
 */
export type CycleItemStatus = 'upcoming' | 'due' | 'partial' | 'paid' | 'skipped';

/**
 * User profile with preferences
 */
export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  preferences: {
    currency: 'ZAR';
    theme: 'dark' | 'light';
    notificationsEnabled: boolean;
    vatPercentage?: number; // e.g., 15 for 15% SA VAT. Optional - if not set, no VAT calc.
    // Payday settings - determines cycle boundaries
    payDayType?: 'last_working_day' | 'fixed'; // Default: 'last_working_day'
    payDayFixed?: number; // Day of month (1-31), only used if payDayType is 'fixed'
  };
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

/**
 * Commitment - A recurring monthly financial obligation
 * Templates that spawn CycleItems each pay cycle
 */
export interface Commitment {
  id: string;
  label: string;                    // "Bond", "Medical Aid", "Grocery"
  amount: number;                   // Default amount in cents
  category: Category;
  subCategory?: string;             // Optional sub-category for granularity
  accountType: 'personal' | 'business';

  // Smart linking - auto-contribute to goal when paid
  linkedGoalId?: string;

  // Scheduling
  dueDay?: number;                  // Day of month when typically due (1-31)
  isVariable: boolean;              // True for expenses that vary (grocery, petrol)

  // Organization
  sortOrder: number;
  isActive: boolean;                // Can disable without deleting
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

/**
 * Goal - A personal financial target (savings, debt payoff, or investment)
 * For shared/family pools, use Project instead
 */
export interface Goal {
  id: string;
  name: string;                     // "Medical Fund", "Pay off car", "Emergency Fund"
  type: 'savings' | 'debt_payoff' | 'investment';

  // Target tracking
  targetAmount: number;             // Target in cents (required)
  currentAmount: number;            // Current progress (auto-calculated)

  // For debt_payoff type
  debtTracking?: {
    originalBalance: number;        // Starting debt amount in cents
    interestRate?: number;          // Annual rate (0.105 = 10.5%)
    minimumPayment?: number;        // Minimum monthly payment in cents
    lender?: string;
    accountNumber?: string;
  };

  // For investment type
  investmentTracking?: {
    termMonths: number;
    startDate: Timestamp;
    maturityDate: Timestamp;
    institution?: string;
  };

  // Contribution expectations
  monthlyTarget?: number;           // Manual monthly target (if not using linked commitments)
  linkedCommitmentLabel?: string;   // For auto-linking suggestions

  // Deadline tracking
  targetDate?: Timestamp;           // When goal should be achieved
  calculationMode?: 'monthly_fixed' | 'deadline_fixed';  // How goal was set up

  // Contribution history
  contributions: Array<{
    id: string;
    date: Timestamp;
    amount: number;                 // cents
    cycleId: string;
    cycleItemId?: string;
    note?: string;
  }>;

  // For savings type with withdrawals (e.g., Medical Fund)
  allowWithdrawals: boolean;
  withdrawals?: Array<{
    id: string;
    date: Timestamp;
    amount: number;                 // cents
    description: string;
  }>;

  // Status
  status: 'active' | 'completed' | 'paused' | 'archived';
  isOnTrack: boolean;               // Calculated: meeting expected pace?

  // Metadata
  priority: 'high' | 'medium' | 'low';
  notes?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  completedAt?: Timestamp;
  archivedAt?: Timestamp;
}

/**
 * Project - A shared/family fund with contributions and payments
 * Distinct from Goals - no fixed target, just pool money and track spending
 */
export interface Project {
  id: string;
  name: string;                     // "House - Roofing", "Family Event Fund"
  description?: string;             // What this project is for
  type: 'construction' | 'family' | 'event' | 'other';

  // Current pool balance (auto-calculated)
  currentAmount: number;            // Current balance in cents

  // Optional target (if quoted or estimated)
  targetAmount?: number;            // Optional target/quote in cents
  quotedAmount?: number;            // Deprecated: use targetAmount

  // Transaction history
  transactions: Array<{
    id: string;
    type: 'contribution' | 'payment' | 'event_payment';
    amount: number;                 // cents (positive for both)
    contributorName?: string;       // Who contributed (for contributions)
    description: string;            // What this is for
    receiptId?: string;             // Receipt (for payments)
    date: Timestamp;
    // Event payment link (for event_payment type)
    eventId?: string;
    eventPaymentId?: string;
    eventItemName?: string;
  }>;

  // Status
  status: 'active' | 'completed' | 'paused' | 'archived';

  // Share settings
  shareSettings?: {
    showContributorNames?: boolean;  // Show contributor names in share view (default: false)
  };

  // Metadata
  priority: 'high' | 'medium' | 'low';
  notes?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  completedAt?: Timestamp;
  archivedAt?: Timestamp;
}

/**
 * ProjectTransaction - Individual transaction within a project
 * Used for API payloads and transaction operations
 */
export interface ProjectTransaction {
  id: string;
  projectId: string;                // Which project this belongs to
  type: 'contribution' | 'payment' | 'event_payment'; // Money IN, money OUT, or event-linked OUT
  amount: number;                   // Amount in cents (always positive)
  contributorName?: string;         // "Uncle Joe", "Sister" (optional for privacy)
  description: string;              // "First installment", "Deposit", etc.
  receiptId?: string;               // Linked receipt (for payments)
  date: Timestamp;                  // Transaction date (can be backdated)
  // Event payment link (for event_payment type)
  eventId?: string;                 // Linked event ID
  eventPaymentId?: string;          // Linked event payment ID
  eventItemName?: string;           // Item name for display (denormalized)
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

/**
 * Event - A function/party/event being planned with budget tracking
 * Separate from Projects but can optionally link to a Project as funding source
 */
export interface Event {
  id: string;
  name: string;                     // "John's Wedding"
  description?: string;
  eventDate?: Timestamp;            // When the function takes place
  linkedProjectId?: string;         // Optional link to funding project
  linkedProjectName?: string;        // Cached project name (for share view)
  status: 'planning' | 'confirmed' | 'in_progress' | 'completed' | 'cancelled';
  notes?: string;
  shareToken?: string;              // Unique token for sharing (e.g., "abc123xyz")
  categories: EventCategory[];      // Embedded array
  items: EventItem[];               // Embedded array (includes payments)
  contributions?: EventContribution[]; // Gifts received (izipheko) - separate from budget
  todos?: EventTodo[];              // Checklist items
  activities?: EventActivity[];     // Activity log (most recent first)
  // Membership
  ownerId?: string;                 // Creator's user ID (for shared events)
  members?: EventMember[];          // Collaborators who joined via share link
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

/**
 * EventMember - A collaborator on an event (joined via share link or invite)
 */
export interface EventMember {
  userId: string;                   // Firebase Auth UID
  email: string;                    // For display
  name?: string;                    // Display name
  role: 'editor' | 'viewer';        // Permissions
  joinedAt: Timestamp;
  joinedVia: 'share_link' | 'invite';
}

/**
 * EventMembership - User's reference to a shared event (for querying)
 * Stored in: users/{userId}/memberships/{membershipId}
 */
export interface EventMembership {
  id: string;
  ownerId: string;                  // Event owner's user ID
  eventId: string;                  // Event ID
  eventName: string;                // Cached for list display
  role: 'editor' | 'viewer';
  joinedAt: Timestamp;
}

/**
 * EventCategory - Grouping of related items within an event
 * Supports nested categories via parentId
 */
export interface EventCategory {
  id: string;                       // Auto-generated: cat-{timestamp}-{random}
  name: string;                     // "Alcohol", "Catering", "Photography"
  parentId?: string;                // Parent category ID for nesting (e.g., "Beer" under "Alcohol")
  sortOrder: number;
}

/**
 * EventItem - Individual quoted item with price × quantity
 */
export interface EventItem {
  id: string;                       // Auto-generated: item-{timestamp}-{random}
  categoryId: string;               // Reference to category
  name: string;                     // "Whiskey", "Cameraman Day Rate"
  vendor?: string;                  // "ABC Liquors", "John's Photography"
  unitPrice: number;                // cents (e.g., 50000 = R500)
  quantity: number;                 // e.g., 5
  // Computed: subtotal = unitPrice * quantity
  status: 'quoted' | 'confirmed' | 'partial' | 'paid' | 'cancelled';
  payments: EventPayment[];         // Embedded payment history
  sortOrder: number;
  notes?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

/**
 * EventPayment - Partial or full payment against an item
 */
export interface EventPayment {
  id: string;                       // Auto-generated
  amount: number;                   // cents
  date: Timestamp;
  note?: string;                    // "Deposit", "Final payment"
  receiptId?: string;               // Optional link to receipt
  // Project funding link
  fundedFromProject?: boolean;      // Whether this payment comes from linked project pool
  projectTransactionId?: string;    // Reference to project transaction (if funded from project)
}

/**
 * EventContribution - Gift/contribution received for the event (izipheko)
 * Can be cash or items - tracked separately from budget expenses
 */
export interface EventContribution {
  id: string;                       // Auto-generated
  type: 'cash' | 'item';            // Cash gift or physical item
  amount?: number;                  // cents (for cash gifts)
  itemDescription?: string;         // "2 cases of beer", "Tablecloths" (for items)
  contributorName?: string;         // "Uncle Joe", "Mom & Dad"
  date: Timestamp;
  note?: string;                    // Additional notes
}

/**
 * EventActivity - Activity log entry for tracking changes
 */
export interface EventActivity {
  id: string;
  type:
    | 'payment_added' | 'payment_deleted'
    | 'item_added' | 'item_updated' | 'item_deleted'
    | 'category_added' | 'category_updated' | 'category_deleted'
    | 'member_joined' | 'member_left'
    | 'notes_updated' | 'event_updated' | 'event_created';
  actorId?: string;                 // User ID (null for anonymous via share link)
  actorName?: string;               // Display name
  targetId?: string;                // Item/category/payment ID
  targetName?: string;              // For display: "Whiskey", "Catering"
  details?: Record<string, unknown>; // Additional data (amount, old/new values)
  createdAt: Timestamp;
}

/**
 * EventTodo - Checklist item for event tasks
 */
export interface EventTodo {
  id: string;
  title: string;                    // "Book venue", "Send invitations"
  completed: boolean;
  completedAt?: Timestamp;
  completedBy?: string;             // User ID
  sortOrder: number;
  createdAt: Timestamp;
}

/**
 * Cycle - A calendar month period for tracking finances
 */
export interface Cycle {
  id: string;                       // Format: "2026-04"

  // Period boundaries (calendar month)
  startDate: Timestamp;             // 1st of the month
  endDate: Timestamp;               // Last day of the month

  // Income for this cycle
  income?: {
    amount: number;                 // cents (gross amount including VAT)
    vatAmount?: number;             // cents (VAT portion - not your money, belongs to SARS)
    source?: string;
    receivedDate?: Timestamp;
    verified: boolean;
  };

  // Calculated totals (denormalized for fast reads)
  totalCommitted: number;           // Sum of all item amounts in cents
  totalPaid: number;                // Sum of paid item amounts in cents
  itemCount: number;
  paidCount: number;

  // Status
  status: 'active' | 'closed';
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

/**
 * CycleItem - An individual item within a cycle
 * Spawned from Commitments or added as one-offs
 */
export interface CycleItem {
  id: string;
  cycleId: string;

  // Source tracking
  commitmentId?: string;            // Null for one-off items

  // Item details
  label: string;
  amount: number;                   // Committed/budgeted amount in cents
  actualAmount?: number;            // What was actually spent (for variable items). Falls back to amount if not set.
  category: Category;
  subCategory?: string;             // Optional sub-category for granularity
  categoryConfidence?: CategoryConfidence; // How category was assigned (high/medium/low)
  accountType: 'personal' | 'business';

  // Status flow
  status: CycleItemStatus;

  // Timing
  dueDate?: Timestamp;
  paidDate?: Timestamp;

  // Partial payments — multiple spend entries against one committed item
  payments?: Array<{
    id: string;
    amount: number;                 // cents paid in this transaction
    date: Timestamp;
    note?: string;
    receiptId?: string;             // Receipt linked to this specific payment
  }>;
  totalPaidAmount?: number;         // Denormalized sum of payments in cents

  // Smart linking
  linkedGoalId?: string;

  // Variability (inherited from commitment)
  isVariable?: boolean;             // True for expenses that vary (grocery, petrol)

  // Receipt attachment
  receiptId?: string;               // Linked receipt for this item

  // Metadata
  notes?: string;
  tags?: string[];
  sortOrder: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

/**
 * Insight - AI-generated observations and alerts
 */
export interface Insight {
  id: string;
  type: 'trend' | 'alert' | 'suggestion' | 'achievement';
  title: string;
  message: string;
  data?: Record<string, unknown>;
  isRead: boolean;
  isDismissed: boolean;
  expiresAt?: Timestamp;
  createdAt: Timestamp;
  updatedAt?: Timestamp;
}

/**
 * MonthlySnapshot - Aggregated data for trend analysis
 */
export interface MonthlySnapshot {
  id: string;                       // Format: "2026-04"
  year: number;
  month: number;
  totalCommitted: number;           // cents
  totalPaid: number;                // cents
  categoryBreakdown: Record<Category, number>;
  topItems: Array<{ label: string; amount: number }>;
  goalsProgress: number;            // Overall goal progress percentage (0-100)
  createdAt: Timestamp;
}

/**
 * Receipt - Captured expense receipt with image
 */
export interface Receipt {
  id: string;

  // Image storage
  imageUrl: string;                 // Compressed version (permanent)
  originalImageUrl?: string;        // Full resolution (30-day retention)
  thumbnailUrl?: string;            // Grid preview

  // Duplicate detection (SHA-256 of original image)
  imageHash: string;

  // Quick inputs
  amountInCents?: number;           // Integer! Never float.
  vendor?: string;                  // "Engen", "Makro", etc.

  // Location capture
  location?: {
    lat: number;
    lng: number;
    accuracy: number;               // meters
    vendorMatch?: string;           // If GPS matched a known vendor
  };

  // Auto-captured
  capturedAt: Timestamp;

  // Completion status
  needsAttention: boolean;          // True if amountInCents or vendor missing

  // Linking to budget cycles
  cycleItemId?: string;
  cycleId?: string;

  // Linking to projects
  projectTransactionId?: string;
  projectId?: string;

  // Sage Business Cloud integration
  sageTransactionId?: string;
  sagePushedAt?: Timestamp;
  sageMatchStatus?: 'pending' | 'matched' | 'pushed' | 'unmatched';

  createdAt: Timestamp;
  updatedAt: Timestamp;
}

/**
 * Pending receipt for offline queue (IndexedDB)
 */
export interface PendingReceipt {
  id: string;                       // Temporary local ID
  imageBlob: Blob;                  // Original image
  compressedBlob?: Blob;            // Compressed (if worker finished)
  thumbnailBlob?: Blob;             // Thumbnail (if worker finished)
  imageHash: string;                // SHA-256
  amountInCents?: number;
  vendor?: string;
  location?: {
    lat: number;
    lng: number;
    accuracy: number;
  };
  capturedAt: number;               // Unix timestamp
  uploadAttempts: number;           // Retry counter
  lastAttempt?: number;             // Last retry timestamp
}

/**
 * Known vendor for GPS matching
 */
export interface KnownVendor {
  name: string;
  keywords: string[];
  locations?: Array<{
    lat: number;
    lng: number;
    radius: number;                 // meters
  }>;
}

/**
 * WishlistItem - Annual financial goal/resolution
 * Can be linked to a Goal or Commitment for auto-tracking
 */
export interface WishlistItem {
  id: string;
  title: string;                      // "Pay off car", "Save R100k for house"
  description?: string;               // Why this matters

  // Timeframe
  type: 'short-term' | 'long-term';   // Short = this year, Long = multi-year
  targetYear: number;                 // Primary year (e.g., 2026)
  targetYearEnd?: number;             // For long-term spanning multiple years (e.g., 2028)

  // Linking to existing items for auto-progress
  linkedGoalId?: string;
  linkedCommitmentId?: string;

  // Progress tracking
  progress: number;                   // 0-100, auto-calculated from link or manual
  targetAmount?: number;              // Optional target in cents for display
  currentAmount?: number;             // Current progress in cents

  // Status
  status: 'active' | 'completed' | 'abandoned' | 'carried-forward';
  completedAt?: Timestamp;
  carriedFromYear?: number;           // If carried forward from previous year

  // Organization
  priority: number;                   // Sort order within year (1 = highest)

  createdAt: Timestamp;
  updatedAt: Timestamp;
}

/**
 * Helper type for creating new documents (without id and timestamps)
 */
export type CreateCommitment = Omit<Commitment, 'id' | 'createdAt' | 'updatedAt'>;
export type CreateGoal = Omit<Goal, 'id' | 'createdAt' | 'updatedAt' | 'completedAt' | 'contributions' | 'withdrawals' | 'currentAmount' | 'isOnTrack'>;
export type CreateProject = Omit<Project, 'id' | 'createdAt' | 'updatedAt' | 'completedAt' | 'transactions' | 'currentAmount'>;
export type CreateCycle = Omit<Cycle, 'id' | 'createdAt' | 'updatedAt'>;
export type CreateCycleItem = Omit<CycleItem, 'id' | 'createdAt' | 'updatedAt'>;
export type CreateReceipt = Omit<Receipt, 'id' | 'createdAt' | 'updatedAt'>;
export type CreateWishlistItem = Omit<WishlistItem, 'id' | 'createdAt' | 'updatedAt' | 'completedAt' | 'progress' | 'currentAmount'>;
export type CreateVendorRule = Omit<VendorRule, 'id' | 'createdAt' | 'updatedAt' | 'matchCount'>;
export type CreateEvent = Omit<Event, 'id' | 'createdAt' | 'updatedAt' | 'categories' | 'items'>;

/**
 * Health Score - Gamified 0-100 score based on 4 pillars
 */
export interface HealthScore {
  id: string;                    // Format: "2026-05"
  cycleId: string;
  totalScore: number;            // 0-100
  pillars: {
    budgetDiscipline: {
      score: number;             // 0-25
      paidOnTimePercent: number; // 0-100
      totalItems: number;
      paidOnTimeItems: number;
    };
    savingsRate: {
      score: number;             // 0-25
      rate: number;              // 0-100 (percentage)
      incomeAmount: number;      // cents
      savingsAmount: number;     // cents
    };
    goalMomentum: {
      score: number;             // 0-25
      onTrackPercent: number;    // 0-100
      totalGoals: number;
      onTrackGoals: number;
      recentContributions: number;
    };
    stabilityBuffer: {
      score: number;             // 0-25
      monthsCovered: number;
      emergencyFundBalance: number;  // cents
      monthlyExpenses: number;       // cents
    };
  };
  previousScore: number | null;
  trend: 'up' | 'down' | 'stable';
  tips: HealthScoreTip[];
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface HealthScoreTip {
  pillar: 'budgetDiscipline' | 'savingsRate' | 'goalMomentum' | 'stabilityBuffer';
  title: string;
  message: string;
  priority: 'high' | 'medium' | 'low';
}

/**
 * What-If Calculator Types
 */
export type WhatIfScenarioType =
  | 'extra_savings'
  | 'one_time_boost'
  | 'debt_strategy'
  | 'extra_debt_payment'
  | 'emergency_buffer';

export interface WhatIfScenario {
  type: WhatIfScenarioType;
  input: Record<string, number | string>;
  result: WhatIfResult;
}

export interface WhatIfResult {
  currentTimeline: ProjectionPoint[];
  scenarioTimeline: ProjectionPoint[];
  summary: {
    timeSaved?: number;           // months
    interestSaved?: number;       // cents
    newCompletionDate?: string;   // ISO date string
    monthlyRequired?: number;     // cents
    currentCompletionDate?: string;
  };
}

export interface ProjectionPoint {
  month: string;           // "2026-05"
  balance: number;         // cents
  interest?: number;       // cents (for debt)
  cumulative: number;      // total contributed/paid so far
}

export interface DebtStrategyComparison {
  snowball: {
    totalInterest: number;     // cents
    payoffMonths: number;
    payoffDate: string;        // ISO date string
    timeline: ProjectionPoint[];
  };
  avalanche: {
    totalInterest: number;     // cents
    payoffMonths: number;
    payoffDate: string;        // ISO date string
    timeline: ProjectionPoint[];
  };
  interestDifference: number;  // avalanche saves this much
  timeDifference: number;      // months difference
}
