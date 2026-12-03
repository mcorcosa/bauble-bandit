import { REMOVE_INTERSTITIALS, type PurchaseView, type RemoveInterstitialsPurchase } from './RemoveInterstitials';

export interface FacebookPayments {
  onReady(callback: () => void): void;
  getCatalogAsync?(): Promise<unknown>;
  getPurchasesAsync(): Promise<unknown>;
  purchaseAsync?(config: { productID: string }): Promise<unknown>;
}
const TIMEOUT = 8000;
async function bounded<T>(operation: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([operation, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(Error('Payments unavailable')), TIMEOUT);
    })]);
  } finally { clearTimeout(timer); }
}
function ownsProduct(list: unknown): boolean {
  if (!Array.isArray(list)) throw Error('Invalid purchase list');
  let owned = false;
  for (const entry of list) {
    if (!entry || typeof entry.productID !== 'string' || !entry.productID.trim()) throw Error('Invalid purchase entry');
    if (entry.productID !== REMOVE_INTERSTITIALS) continue;
    if (typeof entry.purchaseToken !== 'string' || !entry.purchaseToken.trim() ||
      (entry.isConsumed !== undefined && entry.isConsumed !== false)) throw Error('Invalid non-consumable purchase');
    owned = true;
  }
  return owned;
}
export class FacebookRemoveInterstitials implements RemoveInterstitialsPurchase {
  private ownership: 'unknown' | 'owned' | 'not-owned' = 'unknown';
  private price?: string;
  private pending = false;
  private busy = false;
  private purchasing = false;
  private readiness?: Promise<void>;
  private restoring?: Promise<void>;
  private message?: string;

  constructor(private readonly getPayments: () => FacebookPayments | undefined, private readonly canOpen: () => boolean,
    private readonly ownershipChanged: () => void) {}

  get allowsInterstitial(): boolean { return this.ownership === 'not-owned'; }
  get checkoutActive(): boolean { return this.purchasing; }
  get view(): PurchaseView {
    const state = this.busy ? 'checkout' : this.ownership === 'owned' ? 'owned' : this.restoring ? 'checking'
      : this.pending ? 'pending' : this.price && this.ownership === 'not-owned' ? 'available' : 'unavailable';
    return { state, price: this.price, message: this.message };
  }
  private setOwnership(next: typeof this.ownership): void {
    if (next === this.ownership) return;
    this.ownership = next;
    this.ownershipChanged();
  }
  private async ready(): Promise<FacebookPayments> {
    const payments = this.getPayments();
    if (!payments || typeof payments.onReady !== 'function' || typeof payments.getPurchasesAsync !== 'function') throw Error('Payments unavailable');
    this.readiness ??= new Promise<void>(resolve => payments.onReady(resolve)).catch(error => {
      this.readiness = undefined;
      throw error;
    });
    await bounded(this.readiness);
    return payments;
  }
  private async reconcile(payments: FacebookPayments, allowAbsence = true): Promise<boolean> {
    if (ownsProduct(await bounded(payments.getPurchasesAsync()))) {
      this.pending = false;
      this.message = undefined;
      this.setOwnership('owned');
      return true;
    }
    if (allowAbsence) this.setOwnership(this.pending ? 'unknown' : 'not-owned');
    return false;
  }
  refresh(): Promise<void> {
    if (this.busy) return Promise.resolve();
    return this.restoring ??= this.restore().finally(() => { this.restoring = undefined; });
  }
  private async restore(): Promise<void> {
    this.price = undefined;
    if (this.ownership !== 'owned') this.setOwnership('unknown');
    try {
      const payments = await this.ready();
      await this.reconcile(payments);
      if (this.ownership !== 'not-owned' || typeof payments.purchaseAsync !== 'function' || typeof payments.getCatalogAsync !== 'function') return;
      const catalog = await bounded(payments.getCatalogAsync());
      if (!Array.isArray(catalog)) return;
      const price = catalog.find(item => item?.productID === REMOVE_INTERSTITIALS)?.price;
      if (typeof price === 'string' && price.trim() && price.length <= 48) this.price = price;
    } catch { /* Keep confirmed ownership and any pending checkout across transient errors. */ }
  }
  async buy(current: () => boolean): Promise<void> {
    if (this.busy || this.restoring || this.view.state !== 'available' || !current() || !this.canOpen()) return;
    this.busy = true;
    this.message = undefined;
    this.setOwnership('unknown');
    try {
      const payments = await this.ready();
      if (await this.reconcile(payments, false)) return;
      if (typeof payments.purchaseAsync !== 'function' || !current() || !this.canOpen()) {
        this.setOwnership('not-owned');
        return;
      }
      this.pending = true;
      this.setOwnership('unknown');
      this.purchasing = true;
      try { await payments.purchaseAsync({ productID: REMOVE_INTERSTITIALS }); }
      catch (error) {
        if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'PAYMENTS_USER_CANCELLED') {
          this.pending = false;
          this.message = 'Purchase canceled.';
        }
      } finally { this.purchasing = false; }
      if (this.pending) this.message = 'Checking whether the purchase went through.';
      await this.reconcile(payments);
    } catch { /* An unresolved checkout stays pending until the list confirms ownership. */ }
    finally { this.busy = false; }
  }
}
