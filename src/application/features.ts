export interface UiFeatures {
  readonly directStart: boolean;
  readonly skinSelection: boolean;
  readonly privacy: boolean;
}

/** Release routing keeps privacy choices enabled and starts gameplay directly. */
export const TEMPORARY_UI: UiFeatures = Object.freeze({ directStart: true, skinSelection: false, privacy: true });
