// Private operator check after the signed upload. No signing key, tester
// profiles, group names, persistent tokens or changes to distribution.
import {pathToFileURL} from 'node:url';

const origin = 'https://api.appstoreconnect.apple.com/v1/';
const version = '1.1';
const bundle = 'app.runnit.ios';
const identifier = value => typeof value === 'string' && /^[a-zA-Z0-9-]{1,100}$/.test(value);

class CheckFailure extends Error {}
function requireCheck(condition, message = 'Unvollständige Antwort von App Store Connect.') {
  if (!condition) throw new CheckFailure(message);
}

function target([app, build, ...groups]) {
  requireCheck(typeof app === 'string' && /^[1-9][0-9]{0,19}$/.test(app) &&
    typeof build === 'string' && /^[1-9][0-9]{0,14}$/.test(build) && Number(build) > 951 &&
    groups.length > 0 && groups.length <= 50 && groups.every(identifier) &&
    new Set(groups).size === groups.length,
    'Apple-App-ID, Build nach 951 und eindeutige externe Gruppen-IDs erforderlich.');
  return {app, build, groups};
}

// Resolve by type AND ID through this build's relationships. An unrelated
// included resource must never supply a passing review, platform or group.
function linked(included, ref, type) {
  requireCheck(ref?.type === type && identifier(ref.id));
  const rows = included.filter(row => row?.type === type && row.id === ref.id);
  requireCheck(rows.length === 1 && rows[0].attributes);
  return rows[0].attributes;
}

function expiration(value) {
  // Date.parse normalizes invalid calendar dates such as February 30.
  const match = typeof value === 'string' &&
    /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.exec(value);
  requireCheck(match && Number.isFinite(Date.parse(value)) &&
    new Date(match[1]).toISOString().slice(0,10) === match[1], 'Ablaufdatum unbekannt.');
  return Date.parse(value);
}

function validateBuild(result, {app, build, groups}) {
  requireCheck(Array.isArray(result?.data) && result.data.length === 1 && !result.links?.next &&
    (result.meta?.paging?.total === undefined || result.meta.paging.total === 1),
    'Kein eindeutiger Build für RUNNIT gefunden.');
  const row = result.data[0], included = result.included;
  requireCheck(row?.type === 'builds' && identifier(row.id) && Array.isArray(included));
  const attr = row.attributes, rel = row.relationships;
  const identity = linked(included, rel?.app?.data, 'apps');
  const release = linked(included, rel.preReleaseVersion?.data, 'preReleaseVersions');
  requireCheck(rel.app.data.id === app && identity.bundleId === bundle &&
    release.platform === 'IOS' && release.version === version && attr?.version === build,
    'App, Plattform, Version oder Build stimmt nicht überein.');
  requireCheck(attr.processingState === 'VALID', 'Apple hat den Build noch nicht erfolgreich verarbeitet.');
  requireCheck(attr.buildAudienceType === 'APP_STORE_ELIGIBLE', 'Build ist nicht für externe Tests geeignet.');
  const expires = expiration(attr.expirationDate);
  requireCheck(attr.expired === false && expires > Date.now(), 'Kein gültiger Testzeitraum.');
  const detail = linked(included, rel.buildBetaDetail?.data, 'buildBetaDetails');
  const state = detail.externalBuildState;
  if (state !== 'IN_BETA_TESTING') {
    // Only emit known states, never forward a remote string to the terminal.
    const pending = ['READY_FOR_BETA_SUBMISSION','WAITING_FOR_BETA_REVIEW','IN_BETA_REVIEW',
      'MISSING_EXPORT_COMPLIANCE','IN_EXPORT_COMPLIANCE_REVIEW','BETA_REJECTED','BETA_APPROVED',
      'READY_FOR_BETA_TESTING','EXPIRED','PROCESSING','PROCESSING_EXCEPTION','NOT_APPLICABLE'];
    throw new CheckFailure('Externer Test nicht aktiv. ' + (pending.includes(state) ? state : 'Unbekannter Status.'));
  }
  // Apple may not require another submission for a later build of this version.
  const review = rel.betaAppReviewSubmission?.data;
  if (review !== null) {
    requireCheck(linked(included, review, 'betaAppReviewSubmissions').betaReviewState === 'APPROVED',
      'Die zugehörige Beta-Prüfung ist nicht freigegeben.');
  }
  // A subset is insufficient. Every assigned group must be identified
  // before we can rule out additional external distribution.
  const assignment = rel.betaGroups;
  const refs = assignment?.data, total = assignment?.meta?.paging?.total;
  requireCheck(Array.isArray(refs) && refs.length <= 50 && !assignment.links?.next &&
    (total === undefined ? refs.length < 50 : total === refs.length),
    'Gruppenliste unvollständig. Zuordnung in App Store Connect prüfen.');
  const seen = new Set(), remaining = new Set(groups);
  for (const ref of refs) {
    const group = linked(included, ref, 'betaGroups');
    requireCheck(!seen.has(ref.id) && typeof group.isInternalGroup === 'boolean',
      'Gruppenzuordnung nicht eindeutig.');
    seen.add(ref.id);
    if (!group.isInternalGroup) {
      requireCheck(remaining.delete(ref.id), 'Unerwartete externe Testgruppe.');
    }
  }
  requireCheck(remaining.size === 0, 'Mindestens eine vorgesehene externe Gruppe fehlt.');
  return {id:row.id, expires, reviewed:review !== null};
}

export async function checkTestFlight(args, token, request = fetch) {
  const expected = target(args);
  requireCheck(typeof token === 'string' && token.length <= 8192 && /^[\w-]+\.[\w-]+\.[\w-]+$/.test(token),
    'Kurzlebiges App-Store-Connect-Token per Standardeingabe erforderlich.');
  const signal = AbortSignal.timeout(30000);
  async function read(path, query) {
    const url = new URL(path, origin);
    url.search = new URLSearchParams(query);
    try {
      const response = await request(url, {method:'GET', redirect:'error', cache:'no-store', signal,
        headers:{Authorization:'Bearer ' + token, Accept:'application/json'}});
      if (response.status === 200 && !response.redirected) return await response.json();
    } catch { /* Never print transport errors, credentials or Apple's response body. */ }
    throw new CheckFailure('App Store Connect konnte nicht gelesen werden. Zugriff und Verbindung prüfen.');
  }
  const query = {
    'filter[app]':expected.app, 'filter[version]':expected.build,
    'filter[preReleaseVersion.version]':version, 'filter[preReleaseVersion.platform]':'IOS',
    include:'app,preReleaseVersion,buildBetaDetail,betaAppReviewSubmission,betaGroups',
    'fields[apps]':'bundleId', 'fields[preReleaseVersions]':'version,platform',
    'fields[buildBetaDetails]':'externalBuildState', 'fields[betaAppReviewSubmissions]':'betaReviewState',
    'fields[betaGroups]':'isInternalGroup', 'limit[betaGroups]':'50', limit:'2'
  };
  const before = validateBuild(await read('builds', query), expected);
  for (const id of expected.groups) {
    // Relationship identifiers only. No email address, profile or invite.
    const members = await read('betaGroups/' + id + '/relationships/betaTesters', {limit:'1'});
    requireCheck(Array.isArray(members?.data) && members.data.length === 1 &&
      members.data[0]?.type === 'betaTesters' && identifier(members.data[0].id) &&
      (members.meta?.paging?.total === undefined || members.meta.paging.total > 0),
      'Mindestens eine externe Gruppe hat keine nachweisbare Testperson.');
  }
  // Group membership reads span separate requests. Recheck the same Apple
  // resource and every assignment before reporting the distribution state.
  const {id, expires, reviewed} = validateBuild(await read('builds', query), expected);
  requireCheck(id === before.id && expires === before.expires, 'Build während der Prüfung geändert.');
  const checked = Date.now();
  requireCheck(expires > checked, 'TestFlight-Build während der Prüfung abgelaufen.');
  return {bundle, version, build:expected.build, checkedAt:new Date(checked).toISOString(),
    expiresAt:new Date(expires).toISOString(), externalBuildState:'IN_BETA_TESTING',
    review:reviewed ? 'APPROVED' : null, assignedExternalGroupsWithMembers:expected.groups.length};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const args = process.argv.slice(2);
    target(args);
    requireCheck(!process.env.CI && !process.env.GITHUB_ACTIONS && !process.stdin.isTTY,
      'Private Sitzung mit Token über eine Pipe erforderlich.');
    let input = '';
    for await (const chunk of process.stdin) {
      input += chunk;
      requireCheck(input.length <= 8194, 'Ungültige Eingabe.');
    }
    console.log(JSON.stringify(await checkTestFlight(args, input.trim())));
  } catch (error) {
    console.error(error instanceof CheckFailure ? error.message : 'TestFlight-Status nicht bestätigt.');
    process.exitCode = 1;
  }
}
