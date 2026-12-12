// Reconstruct standings at the finish against the other best times visible now.
// Never return another player's private performance or an exact location.
export function review(db,user,{id,duelId}){
  const run=db.prepare('SELECT rowid, * FROM runs WHERE user_id=? AND (id=? OR duel_id=?)').get(user,id||null,duelId||null)
  if(!run)throw Error('Kein eigener Lauf')
  if(!run.points||run.points==='[]'||(run.mode==='duel'&&!run.eligible))return {complete:false}
  const scope=[run.route_id,run.distance,run.created,run.created,run.rowid]
  const before='route_id IS ? AND distance=? AND (created<? OR (created=? AND rowid<?))'
  const {pb,posted}=db.prepare(`SELECT MIN(ms) AS pb, MIN(CASE WHEN eligible=1 THEN ms END) AS posted
    FROM runs WHERE ${before} AND user_id=? AND points IS NOT NULL AND points<>'[]'
    AND (mode<>'duel' OR eligible=1)`).get(...scope,user)
  const result={complete:true,pb}
  if(!run.eligible||(!run.route_id&&!db.prepare('SELECT listed FROM sr_settings WHERE user=?').get(user)?.listed))return result
  const others=db.prepare(`SELECT user_id, MIN(ms) AS ms FROM runs r WHERE ${before}
    AND eligible=1 AND user_id<>? AND (route_id IS NOT NULL OR EXISTS(
      SELECT 1 FROM sr_settings WHERE user=r.user_id AND listed=1))
    AND NOT EXISTS(SELECT 1 FROM sr_blocks WHERE (actor=? AND target=r.user_id)
      OR (actor=r.user_id AND target=?)) GROUP BY user_id`).all(...scope,user,user,user)
  const rank=ms=>1+others.filter(r=>r.ms<ms).length
  return {...result,rank:rank(Math.min(posted??Infinity,run.ms)),previous:posted?rank(posted):null}
}
