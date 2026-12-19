import {duelComparison, hasTrace, provenDuel, visibleRun} from './social.mjs'

// Reconstruct standings at the finish against the other best times visible now.
// Only the already shared duel time is comparable without a public profile.
export function review(db,user,{id,duelId}){
  const run=db.prepare(`SELECT rowid, * FROM runs r WHERE user_id=? AND (id=? OR duel_id=?) AND ${visibleRun}`).get(user,id||null,duelId||null)
  return reviewRun(db,user,run)
}

// A history read already owns the row. Compute times, placement and contact
// permission together so a refresh cannot mix two different snapshots.
export function reviewRun(db,user,run){
  if(!run || run.user_id!==user)throw Error('Kein eigener Lauf')
  if(!run.points||!(run.ms>0)||(run.mode==='duel'&&!run.eligible))return {complete:false}
  // Use the history predicate on the supplied snapshot. Duel evidence is
  // checked for both participants by duelComparison below.
  if(run.mode!=='duel'&&!db.prepare(`SELECT ${hasTrace} AS complete FROM (SELECT ? AS points) r`).get(run.points).complete)
    return {complete:false}
  const comparison=duelComparison(db,user,run)
  if(comparison===null)return {complete:false}
  const scope=[run.route_id,run.distance,run.created,run.created,run.rowid]
  // A non-null key lets SQLite use the partial route index instead of
  // decoding every historical trace on each visit to a finish screen.
  const before=`route_id ${run.route_id ? '=' : 'IS'} ? AND distance=? AND (created<? OR (created=? AND rowid<?))`
  const comparable=run.route_id ? `r.ms>0 AND ${hasTrace}` : `r.ms>0 AND CASE WHEN r.mode='duel' THEN ${provenDuel} ELSE ${hasTrace} END`
  const {pb,posted}=db.prepare(`SELECT MIN(ms) AS pb, MIN(CASE WHEN eligible=1 THEN ms END) AS posted
    FROM runs r WHERE ${before} AND user_id=? AND ${comparable}`).get(...scope,user)
  const result={complete:true,pb,...comparison}
  if(!run.eligible||(!run.route_id&&!db.prepare('SELECT listed FROM sr_settings WHERE user=?').get(user)?.listed))return result
  const others=db.prepare(`SELECT user_id, MIN(ms) AS ms FROM runs r WHERE ${before}
    AND ${comparable} AND eligible=1 AND user_id<>? AND (route_id IS NOT NULL OR EXISTS(
      SELECT 1 FROM sr_settings WHERE user=r.user_id AND listed=1))
    AND NOT EXISTS(SELECT 1 FROM sr_blocks WHERE (actor=? AND target=r.user_id)
      OR (actor=r.user_id AND target=?)) GROUP BY user_id`).all(...scope,user,user,user)
  const rank=ms=>1+others.filter(r=>r.ms<ms).length
  return {...result,rank:rank(Math.min(posted??Infinity,run.ms)),previous:posted?rank(posted):null}
}
