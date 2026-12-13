import crypto from 'node:crypto';
import type { PaymentMethod } from '@foodcourt/shared';

export interface PaymentIntentResult {
  provider: string;
  providerRef: string;
}

export interface PaymentVerificationResult {
  status: 'PAID' | 'FAILED';
  providerRef: string;
}

export interface PaymentProvider {
  readonly name: string;
  createIntent(amountCents: number, currency: string, method: PaymentMethod): PaymentIntentResult;
  verifyPayment(providerRef: string, outcome: 'SUCCESS' | 'FAILED'): PaymentVerificationResult;
}

/**
 * Sandbox payment gateway adapter for MVP testing.
 * Replace or extend with StripePaymentProvider / RazorpayPaymentProvider
 * using the same interface without altering checkout or order-splitting logic.
 */
export class SandboxPaymentProvider implements PaymentProvider {
  readonly name = 'sandbox_pay';

  createIntent(amountCents: number, currency: string, method: PaymentMethod): PaymentIntentResult {
    const token = crypto.randomBytes(4).toString('hex').toUpperCase();
    return {
      provider: this.name,
      providerRef: `SBX_${currency}_${method}_${amountCents}_${token}`,
    };
  }

  verifyPayment(providerRef: string, outcome: 'SUCCESS' | 'FAILED'): PaymentVerificationResult {
    return {
      status: outcome === 'SUCCESS' ? 'PAID' : 'FAILED',
      providerRef,
    };
  }
}
