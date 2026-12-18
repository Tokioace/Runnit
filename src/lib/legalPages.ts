import { parseApprovedLegalPages } from './parseApprovedLegalPages';

// Gate the reference itself so Vite can remove disabled document text.
// A check inside the parser still passes the full JSON to the client.
export const legalPages = import.meta.env.VITE_LEGAL_PAGES_ENABLED === 'true'
  ? parseApprovedLegalPages(import.meta.env.VITE_APPROVED_LEGAL_PAGES_JSON, 'true')
  : null;
