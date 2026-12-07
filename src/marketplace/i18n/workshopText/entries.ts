import type { WorkshopTextEntry } from "../workshopText";
import { SETTINGS_TEXT } from "./settings";
import { SETTINGS_PAGE_TEXT } from "./settingsPage";
import { ACCOUNT_PAGES_TEXT } from "./accountPages";

export const WORKSHOP_TEXT_ENTRIES: readonly WorkshopTextEntry[] = [
  ...SETTINGS_TEXT,
  ...SETTINGS_PAGE_TEXT,
  ...ACCOUNT_PAGES_TEXT,
];
