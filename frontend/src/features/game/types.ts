export type QuizQuestion = {
  question: string;
  answers: string[];
  correct: number;
  explanation: string;
};

export type VoucherOfferItem = {
  id: number;
  title: string;
  description: string;
  merchantName: string;
  pointsCost: number;
  remainingStock: number;
};

export type VoucherClaimItem = {
  id: number;
  offerId: number;
  title: string;
  description: string;
  merchantName: string;
  pointsSpent: number;
  voucherCode: string;
  status: string;
  issuedAt: string;
  expiresAt: string;
  isSimulated?: boolean;
};
