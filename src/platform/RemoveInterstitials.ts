export const REMOVE_INTERSTITIALS = 'remove_interstitials_forever';
export interface PurchaseView {
  readonly state: 'checking' | 'available' | 'unavailable' | 'owned' | 'pending' | 'checkout';
  readonly price?: string;
  readonly message?: string;
}
export interface RemoveInterstitialsPurchase {
  readonly view: PurchaseView;
  readonly checkoutActive: boolean;
  refresh(): Promise<void>;
  buy(current: () => boolean): Promise<void>;
}
