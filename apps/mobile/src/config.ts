import { Platform } from 'react-native';
import { createFoodCourtClient } from '@foodcourt/shared';

const DEFAULT_HOST =
  Platform.OS === 'android' ? 'http://10.0.2.2:4000' : 'http://localhost:4000';

export const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL ?? DEFAULT_HOST;

let customerSession: string | null = null;

export function setMobileCustomerSession(token: string | null): void {
  customerSession = token;
}

export const mobileApi = createFoodCourtClient(API_BASE_URL, () => customerSession);
