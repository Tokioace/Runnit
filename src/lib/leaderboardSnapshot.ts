/** Read only the snapshot belonging to the current account, query and refresh. */
export function currentLeaderboardSnapshot<T extends {key:string}>(snapshot:T|null,key:string):T|null {
  return snapshot?.key===key?snapshot:null;
}

// Common public RPC row contract. Ranking/eligibility remains server-side.
type RankingIdentityRow = { rank_position:number; user_id:string; username:string; races_count:number; wins_count:number };
export function assertLeaderboardRows(rows:readonly RankingIdentityRow[],limit:number,ownId?:string|null):void {
  if(rows.length>limit+(ownId?1:0))throw new Error('Invalid leaderboard row');
  const users=new Set<string>(),ranks=new Set<number>();
  for(const row of rows){
    if(!row||!Number.isSafeInteger(row.rank_position)||row.rank_position<1||
      typeof row.user_id!=='string'||!row.user_id.trim()||typeof row.username!=='string'||!row.username.trim()||
      !Number.isSafeInteger(row.races_count)||row.races_count<1||!Number.isSafeInteger(row.wins_count)||row.wins_count<0||row.wins_count>row.races_count||
      (row.rank_position>limit&&row.user_id!==ownId))throw new Error('Invalid leaderboard row');
    if(users.has(row.user_id)||ranks.has(row.rank_position))throw new Error('Duplicate leaderboard rows');
    users.add(row.user_id);ranks.add(row.rank_position);
  }
  // Public RPCs return a contiguous top segment, optionally followed by own rank.
  const topCount=rows.filter(row=>row.rank_position<=limit).length;
  for(let rank=1;rank<=topCount;rank++){
    if(!ranks.has(rank))throw new Error('Invalid leaderboard row');
  }
  if(rows.length>topCount&&topCount!==limit)throw new Error('Invalid leaderboard row');
}
