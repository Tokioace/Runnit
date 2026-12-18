import { isNativeAuthRuntime } from './authRedirect.ts';

// Safari on the same iPhone still needs permission for the website.
// Use the bundled app origin, independently of login and preview mode.
const app = {
  detail: 'Erlaube RUNNIT in den iPhone-Einstellungen unter „Ortungsdienste“ den Zugriff beim Verwenden der App. Aktiviere „Genauer Standort“.',
  short: 'Standort für RUNNIT erlauben',
  settings: 'iPhone-Einstellungen',
  unavailable: 'Standort nicht verfügbar. Prüfe die Ortungsdienste in den iPhone-Einstellungen.',
};
const web = {
  detail: 'Erlaube dieser Website den Standort in den Browser-Einstellungen. Aktiviere auf dem iPhone „Genauer Standort“ für den Browser.',
  short: 'Standort im Browser erlauben',
  settings: 'Browser-Einstellungen',
  unavailable: 'GPS benötigt HTTPS und einen Browser mit Standortzugriff.',
};

export function locationPermission() {
  return isNativeAuthRuntime() ? app : web;
}
