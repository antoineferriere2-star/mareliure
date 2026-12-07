import type { WorkshopTextEntry } from "../workshopText";
import { SETTINGS_TEXT } from "./settings";
import { SETTINGS_PAGE_TEXT } from "./settingsPage";
import { ACCOUNT_PAGES_TEXT } from "./accountPages";
import { QUOTES_TEXT } from "./quotes";
import { DOCUMENTS_TEXT } from "./documents";
import { NOTICES_TEXT } from "./notices";
import { ERRORS_TEXT } from "./errors";
import { WORKS_TEXT } from "./works";

export const WORKSHOP_TEXT_ENTRIES: readonly WorkshopTextEntry[] = [
  ...SETTINGS_TEXT,
  ...SETTINGS_PAGE_TEXT,
  ...ACCOUNT_PAGES_TEXT,
  ...QUOTES_TEXT,
  ...DOCUMENTS_TEXT,
  ...NOTICES_TEXT,
  ...ERRORS_TEXT,
  ...WORKS_TEXT,
];
