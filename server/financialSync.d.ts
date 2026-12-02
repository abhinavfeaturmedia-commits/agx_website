export declare const SETTLED_PAYMENT_STATUSES: readonly string[];
export declare const SETTLED_PAYMENT_SQL: string;
export declare function isSettledPayment(status?: string | null): boolean;
export declare function calculatePartnerTierRate(
  monthlyVolume: number,
  customRate?: number | null
): { rate: number; tierName: string };

export interface TxHelpers {
  query: (sql: string, params?: any[]) => Promise<any[]>;
  execute: (sql: string, params?: any[]) => Promise<any>;
}

export declare function reconcilePartnerWallet(
  params: TxHelpers & { partnerId: string }
): Promise<{
  totalEarnings: number;
  paidEarnings: number;
  pendingEarnings: number;
  reservedEarnings: number;
} | null>;

export declare function syncPartnerReferralsByMonthlyTiers(
  params: TxHelpers & {
    partnerId: string;
    targetMonths?: Set<string> | string[] | null;
  }
): Promise<void>;

export declare function reconcileSinglePartnerReferral(
  params: TxHelpers & { referralId: string }
): Promise<void>;

export declare function reconcileClientTotalValue(
  params: TxHelpers & { clientId: string }
): Promise<{
  totalValue: number;
  totalPaid: number;
  outstandingAmount: number;
} | null>;

export declare function reconcilePaymentEntities(
  params: TxHelpers & {
    payment?: Record<string, any>;
    invoiceId?: string | null;
    projectId?: string | null;
    clientId?: string | null;
  }
): Promise<{
  invoice: any;
  invoiceId: string | null;
  projectId: string | null;
  clientId: string | null;
}>;
