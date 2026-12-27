// Private operator checks before and after the signed upload. No signing key, tester
// profiles, group names, persistent tokens or changes to distribution.
import {pathToFileURL} from 'node:url';
import {isDeepStrictEqual} from 'node:util';

const origin = 'https://api.appstoreconnect.apple.com/v1/';
const version = '1.1';
const predecessor = {version:'1.0', build:'951'};
const bundle = 'app.runnit.ios';
const identifier = value => typeof value === 'string' && /^[a-zA-Z0-9-]{1,100}$/.test(value);
const appId = value => typeof value === 'string' && /^[1-9][0-9]{0,19}$/.test(value);
const buildNumber = value => typeof value === 'string' && /^[1-9][0-9]{0,14}$/.test(value);
const inactiveStates = new Set(['READY_FOR_BETA_SUBMISSION','WAITING_FOR_BETA_REVIEW','IN_BETA_REVIEW',
  'MISSING_EXPORT_COMPLIANCE','IN_EXPORT_COMPLIANCE_REVIEW','BETA_REJECTED','BETA_APPROVED',
  'READY_FOR_BETA_TESTING','EXPIRED','PROCESSING','PROCESSING_EXCEPTION','NOT_APPLICABLE']);

class CheckFailure extends Error {}
function requireCheck(condition, message = 'Unvollständige Antwort von App Store Connect.') {
  if (!condition) throw new CheckFailure(message);
}

function target(args) {
  if (args[0] === '--before-upload') {
    requireCheck(args.length === 2 && appId(args[1]), 'Nur die numerische Apple-App-ID angeben.');
    return {beforeUpload:true, app:args[1]};
  }
  const onlyActive = args[0] === '--only-active';
  const handover = args[0] === '--check-handover';
  const invitations = onlyActive || handover || args[0] === '--check-invitations';
  const [app, build, ...groups] = invitations ? args.slice(1) : args;
  requireCheck(appId(app) && buildNumber(build) && Number(build) > Number(predecessor.build) &&
    groups.length > 0 && groups.length <= 50 && groups.every(identifier) &&
    new Set(groups).size === groups.length,
    'Apple-App-ID, Build nach 951 und eindeutige externe Gruppen-IDs erforderlich.');
  return {app, build, groups, onlyActive, invitations, handover, version};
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

function validateBuild(result, {app, build, groups, version}) {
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
    throw new CheckFailure('Externer Test nicht aktiv. ' + (inactiveStates.has(state) ? state : 'Unbekannter Status.'));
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
  return {id:row.id, version, build, expires, reviewId:review?.id ?? null,
    releaseId:rel.preReleaseVersion.data.id, detailId:rel.buildBetaDetail.data.id};
}

// The build-number check must include expired, internal and processing
// uploads. Only the distribution checks can use the narrower filters.
async function iosInventory(read, app, filters) {
  const limit = 200;
  const list = await read('builds', {
    'filter[app]':app, 'filter[preReleaseVersion.platform]':'IOS',
    ...filters, limit:String(limit),
    include:'app,preReleaseVersion,buildBetaDetail',
    'fields[builds]':'version,expirationDate,expired,processingState,buildAudienceType,app,preReleaseVersion,buildBetaDetail',
    'fields[apps]':'bundleId', 'fields[preReleaseVersions]':'version,platform',
    'fields[buildBetaDetails]':'externalBuildState'
  });
  const rows = list?.data, included = list?.included;
  requireCheck(Array.isArray(rows) && rows.length > 0 && rows.length <= limit && Array.isArray(included) &&
    list.links?.next == null && list.meta?.paging?.total === rows.length,
    'Buildliste unvollständig. Alle iOS-Versionen in App Store Connect prüfen.');
  const seen = new Set();
  const builds = [];
  for (const row of rows) {
    const rel = row?.relationships, attr = row?.attributes;
    const identity = linked(included, rel?.app?.data, 'apps');
    const release = linked(included, rel.preReleaseVersion?.data, 'preReleaseVersions');
    requireCheck(row.type === 'builds' && identifier(row.id) && !seen.has(row.id) && attr &&
      rel.app.data.id === app && identity.bundleId === bundle && release.platform === 'IOS',
      'Buildliste widersprüchlich.');
    seen.add(row.id);
    builds.push({row,rel,attr,release});
  }
  return {builds,included};
}

async function beforeUpload(read, app) {
  async function snapshot() {
    const {builds,included} = await iosInventory(read, app, {});
    const inventory = new Map(), details = new Set();
    for (const {row,rel,attr,release} of builds) {
      requireCheck(buildNumber(attr.version) && typeof release.version === 'string' && release.version.length > 0,
        'Buildnummer oder iOS-Version nicht eindeutig. In App Store Connect prüfen.');
      const key = JSON.stringify([release.version,attr.version]);
      requireCheck(!inventory.has(key), 'Doppelter iOS-Build.');
      const ref = rel.buildBetaDetail?.data;
      const detail = ref == null ? null : linked(included, ref, 'buildBetaDetails');
      if (ref) {
        requireCheck(!details.has(ref.id), 'Mehrdeutiger Teststatus.');
        details.add(ref.id);
      }
      let state, expires = null;
      if (attr.expired === true) state = 'EXPIRED';
      else if (['PROCESSING','FAILED','INVALID'].includes(attr.processingState)) state = attr.processingState;
      else if (attr.buildAudienceType === 'INTERNAL_ONLY') state = 'INTERNAL_ONLY';
      else {
        requireCheck(attr.expired === false && attr.processingState === 'VALID' &&
          attr.buildAudienceType === 'APP_STORE_ELIGIBLE', 'Buildstatus unbekannt.');
        state = detail?.externalBuildState;
        requireCheck(state === 'IN_BETA_TESTING' || inactiveStates.has(state), 'Externer Buildstatus unbekannt.');
        expires = expiration(attr.expirationDate);
      }
      requireCheck(detail?.externalBuildState !== 'IN_BETA_TESTING' || state === 'IN_BETA_TESTING',
        'Widersprüchliche externe Verteilung.');
      inventory.set(key, {id:row.id, build:attr.version, release:rel.preReleaseVersion.data.id,
        detail:ref?.id, state, expires, processing:attr.processingState, audience:attr.buildAudienceType,
        external:detail?.externalBuildState, expired:attr.expired});
    }
    return inventory;
  }
  const initial = await snapshot();
  const old = initial.get(JSON.stringify([predecessor.version,predecessor.build]));
  requireCheck(old, 'Version 1.0 (951) fehlt im iOS-Bestand.');
  requireCheck(isDeepStrictEqual(initial, await snapshot()), 'Buildbestand während der Prüfung geändert.');
  const checked = Date.now(), records = [...initial.values()];
  const active = records.filter(record => record.state === 'IN_BETA_TESTING');
  requireCheck(active.every(record => record.expires > checked), 'Aktiver Testzeitraum abgelaufen.');
  return {bundle, checkedAt:new Date(checked).toISOString(),
    highestObservedIOSBuild:String(Math.max(...records.map(record => Number(record.build)))),
    previousBuild:{...predecessor, state:old.state}, activeExternalIOSBuildCount:active.length};
}

// A version-filtered query cannot detect another active build. During
// handover require the exact pair, and after cutover just the successor.
async function verifyActiveBuilds(read, app, required) {
  const {builds,included} = await iosInventory(read, app, {
    'filter[expired]':'false', 'filter[processingState]':'VALID',
    'filter[buildAudienceType]':'APP_STORE_ELIGIBLE'
  });
  const seen = new Set(), details = new Set();
  for (const {row,rel,attr,release} of builds) {
    const detail = linked(included, rel.buildBetaDetail?.data, 'buildBetaDetails');
    requireCheck(!details.has(rel.buildBetaDetail.data.id) && attr.expired === false &&
      attr.processingState === 'VALID' && attr.buildAudienceType === 'APP_STORE_ELIGIBLE',
      'Buildliste widersprüchlich.');
    seen.add(row.id);
    details.add(rel.buildBetaDetail.data.id);
    const candidate = required.find(resource => resource.id === row.id);
    if (candidate) {
      requireCheck(attr.version === candidate.build && release.version === candidate.version &&
        rel.preReleaseVersion.data.id === candidate.releaseId && rel.buildBetaDetail.data.id === candidate.detailId &&
        expiration(attr.expirationDate) === candidate.expires && detail.externalBuildState === 'IN_BETA_TESTING',
        'Ausgewählter Build in der Gesamtliste nicht bestätigt.');
    } else {
      requireCheck(detail.externalBuildState !== 'IN_BETA_TESTING', 'Weitere externe iOS-Beta aktiv.');
      requireCheck(inactiveStates.has(detail.externalBuildState), 'Externer Buildstatus unbekannt.');
    }
  }
  requireCheck(required.every(resource => seen.has(resource.id)), 'Ausgewählter Build fehlt in der Gesamtliste.');
}

// A relationship alone provides no evidence of an invitation. Only explicit
// checks request state. This is a bounded existence check, not an export or a
// build-specific install count. Never follow a server-supplied next URL.
async function checkInvitation(read, group) {
  const limit = 50;
  const page = await read('betaGroups/' + group + '/betaTesters', {
    'fields[betaTesters]':'state', limit:String(limit)
  });
  const rows = page?.data, total = page?.meta?.paging?.total;
  const invalid = 'Status der externen Testgruppe nicht eindeutig.';
  requireCheck(Array.isArray(rows) && rows.length <= limit &&
    (total === undefined || (Number.isSafeInteger(total) && total >= rows.length)), invalid);
  const seen = new Set();
  let invited = false, accepted = false;
  for (const row of rows) {
    requireCheck(row?.type === 'betaTesters' && identifier(row.id) && !seen.has(row.id), invalid);
    seen.add(row.id);
    switch (row.attributes?.state) {
      case 'INSTALLED':
      case 'ACCEPTED': accepted = true; break;
      case 'INVITED': invited = true; break;
      case 'NOT_INVITED':
      case 'REVOKED': break;
      default: throw new CheckFailure(invalid);
    }
  }
  requireCheck(invited || accepted,
    'Keine offene oder angenommene Einladung auf der ersten Seite belegt. Testgruppe in App Store Connect prüfen.');
  return accepted;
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
  if (expected.beforeUpload) return beforeUpload(read, expected.app);
  async function inspect(target, initial) {
    const result = await read('builds', {
      'filter[app]':target.app, 'filter[version]':target.build,
      'filter[preReleaseVersion.version]':target.version, 'filter[preReleaseVersion.platform]':'IOS',
      include:'app,preReleaseVersion,buildBetaDetail,betaAppReviewSubmission,betaGroups',
      'fields[apps]':'bundleId', 'fields[preReleaseVersions]':'version,platform',
      'fields[buildBetaDetails]':'externalBuildState', 'fields[betaAppReviewSubmissions]':'betaReviewState',
      'fields[betaGroups]':'isInternalGroup', 'limit[betaGroups]':'50', limit:'2'
    });
    let found;
    try { found = validateBuild(result, target); }
    catch (error) {
      if (target.build === predecessor.build && error instanceof CheckFailure)
        throw new CheckFailure('Build 951 konnte nicht bestätigt werden. ' + error.message);
      throw error;
    }
    if (initial) requireCheck(found.id === initial.id && found.expires === initial.expires &&
      found.releaseId === initial.releaseId && found.detailId === initial.detailId &&
      found.reviewId === initial.reviewId, 'Build während der Prüfung geändert.');
    return found;
  }
  // Invitation state belongs to the group. Check the same external group
  // set on both builds around a single read of that group's invitations.
  const before = await inspect(expected);
  const previous = expected.handover ? {...expected,...predecessor} : null;
  const old = previous && await inspect(previous);
  if (old) requireCheck(old.id !== before.id && old.releaseId !== before.releaseId &&
    old.detailId !== before.detailId && (!old.reviewId || old.reviewId !== before.reviewId),
    'Die beiden TestFlight-Builds sind nicht eindeutig getrennt.');
  const required = old ? [before, old] : expected.onlyActive ? [before] : null;
  if (required) await verifyActiveBuilds(read, expected.app, required);
  let groupsWithObservedAcceptance = 0;
  for (const id of expected.groups) {
    if (expected.invitations) {
      if (await checkInvitation(read, id)) groupsWithObservedAcceptance++;
      continue;
    }
    // Keep the default check limited to one relationship identifier.
    const members = await read('betaGroups/' + id + '/relationships/betaTesters', {limit:'1'});
    requireCheck(Array.isArray(members?.data) && members.data.length === 1 &&
      members.data[0]?.type === 'betaTesters' && identifier(members.data[0].id) &&
      (members.meta?.paging?.total === undefined || members.meta.paging.total > 0),
      'Mindestens eine externe Gruppe hat keine nachweisbare Testperson.');
  }
  // Group membership reads span separate requests. Recheck the same Apple
  // resource and every assignment before reporting the distribution state.
  if (old) await inspect(previous, old);
  const {expires, reviewId} = await inspect(expected, before);
  if (required) await verifyActiveBuilds(read, expected.app, required);
  const checked = Date.now();
  requireCheck(expires > checked && (!old || old.expires > checked), 'TestFlight-Build während der Prüfung abgelaufen.');
  return {bundle, version, build:expected.build, checkedAt:new Date(checked).toISOString(),
    expiresAt:new Date(expires).toISOString(), externalBuildState:'IN_BETA_TESTING',
    review:reviewId ? 'APPROVED' : null, assignedExternalGroupsWithMembers:expected.groups.length,
    ...(old ? {previousExternalBuild:{...predecessor,expiresAt:new Date(old.expires).toISOString()},
      sameExternalGroups:true, activeExternalIOSBuildCount:required.length} : {}),
    ...(expected.invitations ? {groupsWithObservedAcceptance} : {}),
    ...(expected.onlyActive ? {onlyActiveExternalIOSBuild:true} : {})};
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
