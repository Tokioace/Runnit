-- Additive candidate after rival_crew_messages.sql. Install only within one
-- explicit READ COMMITTED transaction. No historic cursor becomes a receipt.
SET LOCAL lock_timeout='5s';
LOCK TABLE runnit_private.rival_messages,runnit_private.rival_crew_messages
 IN SHARE ROW EXCLUSIVE MODE;
DO $guard$
BEGIN
 IF current_user<>'postgres' OR current_setting('transaction_isolation')<>'read committed'
 OR to_regprocedure('runnit_private.rival_reporting_window()') IS NULL
 OR to_regprocedure('runnit_private.lock_crew_chat(uuid,uuid,uuid)') IS NULL
 OR has_schema_privilege('authenticated','runnit_private','USAGE')
 OR has_schema_privilege('anon','runnit_private','USAGE')
 OR EXISTS(SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace
  AND proname IN ('rival_chat_receipts','rival_crew_inbox'))
 THEN RAISE EXCEPTION 'Reviewed direct and crew chat contracts required'; END IF;
END
$guard$;

-- Only the original recipients count. A departure erases that person's row.
-- Keep the original denominator so a departure never upgrades a partial receipt.
CREATE TABLE runnit_private.chat_receipts (
 token uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 recipient uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
 lo uuid, hi uuid, revision uuid, crew_id uuid, guest_id uuid,
 message_id bigint NOT NULL, audience smallint NOT NULL CHECK(audience BETWEEN 1 AND 11),
 delivered boolean NOT NULL DEFAULT false, viewed boolean NOT NULL DEFAULT false,
 CHECK(NOT viewed OR delivered),
 CHECK((crew_id IS NULL AND lo IS NOT NULL AND hi IS NOT NULL AND revision IS NOT NULL
       AND recipient IN (lo,hi) AND guest_id IS NULL AND audience=1)
    OR (crew_id IS NOT NULL AND lo IS NULL AND hi IS NULL AND revision IS NULL
       AND (guest_id IS NULL OR guest_id=recipient))),
 FOREIGN KEY(lo,hi,revision,message_id) REFERENCES runnit_private.rival_messages(lo,hi,revision,id) ON DELETE CASCADE,
 FOREIGN KEY(crew_id,message_id) REFERENCES runnit_private.rival_crew_messages(crew_id,id) ON DELETE CASCADE,
 FOREIGN KEY(crew_id,guest_id) REFERENCES runnit_private.rival_crew_guests(crew_id,user_id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX chat_pair_delivery ON runnit_private.chat_receipts(lo,hi,revision,message_id)
 WHERE crew_id IS NULL;
CREATE UNIQUE INDEX chat_group_delivery ON runnit_private.chat_receipts(crew_id,message_id,recipient)
 WHERE crew_id IS NOT NULL;
CREATE INDEX chat_guest_delivery ON runnit_private.chat_receipts(crew_id,guest_id) WHERE guest_id IS NOT NULL;
CREATE INDEX chat_recipient ON runnit_private.chat_receipts(recipient);
CREATE INDEX chat_letters ON runnit_private.chat_receipts(recipient,token) WHERE NOT delivered;
CREATE INDEX chat_unread ON runnit_private.chat_receipts(recipient,crew_id,message_id)
 WHERE crew_id IS NOT NULL AND NOT viewed;
ALTER TABLE runnit_private.chat_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON runnit_private.chat_receipts FROM PUBLIC,anon,authenticated,service_role;
DO $privacy$
BEGIN
 IF EXISTS(SELECT FROM pg_publication_tables WHERE schemaname='runnit_private' AND tablename='chat_receipts')
 THEN RAISE EXCEPTION 'Private receipts must not be published'; END IF;
END
$privacy$;

CREATE FUNCTION runnit_private.address_chat_message() RETURNS trigger
 LANGUAGE plpgsql SECURITY INVOKER SET search_path='pg_catalog' AS $trigger$
BEGIN
 IF TG_TABLE_NAME='rival_messages' THEN
  INSERT INTO runnit_private.chat_receipts(recipient,lo,hi,revision,message_id,audience)
   VALUES(CASE WHEN NEW.sender_id=NEW.lo THEN NEW.hi ELSE NEW.lo END,NEW.lo,NEW.hi,NEW.revision,NEW.id,1);
 ELSE
  INSERT INTO runnit_private.chat_receipts(recipient,crew_id,guest_id,message_id,audience)
   SELECT user_id,NEW.crew_id,CASE WHEN state='member' THEN user_id END,NEW.id,count(*) OVER ()
   FROM runnit_private.rival_crew_roster WHERE crew_id=NEW.crew_id
    AND state IN ('member','owner') AND user_id<>NEW.sender_id;
 END IF;
 RETURN NULL;
END
$trigger$;
REVOKE ALL ON FUNCTION runnit_private.address_chat_message() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER address_private_message AFTER INSERT ON runnit_private.rival_messages
 FOR EACH ROW EXECUTE FUNCTION runnit_private.address_chat_message();
CREATE TRIGGER address_crew_message AFTER INSERT ON runnit_private.rival_crew_messages
 FOR EACH ROW EXECUTE FUNCTION runnit_private.address_chat_message();

-- Only opaque per-recipient tokens cross the lobby for delivery confirmation.
-- Merely requesting this list cannot update a single receipt.
CREATE FUNCTION public.rival_crew_inbox(p_user_id uuid,p_action text,p_delivery uuid[])
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='pg_catalog' AS $inbox$
DECLARE actor uuid:=auth.uid(); denied constant jsonb:='{"ok":false}'; result jsonb;
 private_ok boolean; crew_ok boolean; valid_crews uuid[];
BEGIN
 IF actor IS NULL OR actor IS DISTINCT FROM p_user_id OR NOT runnit_session_private.has_live_session()
 OR current_setting('transaction_isolation')<>'read committed' OR p_action IS NULL
 OR p_action NOT IN ('list','delivered') OR p_delivery IS NULL OR array_ndims(p_delivery)>1
 OR cardinality(p_delivery)>100 OR (p_action='list')<>(cardinality(p_delivery)=0)
 OR EXISTS(SELECT FROM unnest(p_delivery) t WHERE t IS NULL)
 THEN RETURN denied; END IF;
 private_ok:=runnit_private.rival_reporting_window() IS NOT NULL;
 crew_ok:=runnit_private.crew_chat_window() IS NOT NULL;
 PERFORM pg_advisory_xact_lock(hashtextextended('runnit:contacts:'||actor::text,0));
 PERFORM 1 FROM auth.sessions WHERE id=(auth.jwt()->>'session_id')::uuid AND user_id=actor FOR SHARE;
 IF NOT FOUND THEN RETURN denied; END IF;
 private_ok:=private_ok AND runnit_private.rival_reporting_window() IS NOT NULL;
 crew_ok:=crew_ok AND runnit_private.crew_chat_window() IS NOT NULL;
 IF NOT private_ok AND NOT crew_ok THEN RETURN denied; END IF;
 valid_crews:=ARRAY(SELECT me.crew_id FROM runnit_private.rival_crew_roster me
   WHERE crew_ok AND me.user_id=actor AND me.state IN ('member','owner')
   AND runnit_private.crew_compatible(ARRAY(SELECT r.user_id FROM runnit_private.rival_crew_roster r WHERE r.crew_id=me.crew_id)));
 WITH allowed AS MATERIALIZED (
  SELECT x.token FROM runnit_private.chat_receipts x
  WHERE x.recipient=actor AND NOT x.delivered AND (p_action='list' OR x.token=ANY(p_delivery))
  AND (x.crew_id=ANY(valid_crews) OR (private_ok AND x.crew_id IS NULL AND EXISTS(
   SELECT FROM runnit_private.rival_contacts c WHERE c.lo=x.lo AND c.hi=x.hi AND c.accepted
   AND NOT c.stopped_lo AND NOT c.stopped_hi AND c.revision_lo=x.revision AND c.revision_hi=x.revision
   AND EXISTS(SELECT FROM runnit_private.rival_opponents(actor) o WHERE o.peer=CASE WHEN actor=x.lo THEN x.hi ELSE x.lo END))))
  ORDER BY x.token LIMIT 100
 ), confirmed AS (
  UPDATE runnit_private.chat_receipts SET delivered=true
  WHERE p_action='delivered' AND recipient=actor AND token IN (SELECT token FROM allowed)
 ), groups AS (
  SELECT x.crew_id,c.revision,count(*) AS unread,max(floor(extract(epoch FROM m.sent_at)*1000000)::bigint) AS latest_us
  FROM runnit_private.chat_receipts x JOIN runnit_private.rival_crews c ON c.id=x.crew_id
  JOIN runnit_private.rival_crew_messages m ON m.crew_id=x.crew_id AND m.id=x.message_id
  WHERE p_action='list' AND x.recipient=actor AND NOT x.viewed AND x.crew_id=ANY(valid_crews)
  GROUP BY x.crew_id,c.revision
 )
 SELECT CASE WHEN p_action='delivered' THEN '{"ok":true}'::jsonb
  ELSE jsonb_build_object('ok',true,'delivery',ARRAY(SELECT token FROM allowed),
    'crews',coalesce((SELECT jsonb_agg(g ORDER BY latest_us DESC,crew_id) FROM groups g),'[]'::jsonb)) END INTO result;
 IF (private_ok AND runnit_private.rival_reporting_window() IS NULL)
 OR (crew_ok AND runnit_private.crew_chat_window() IS NULL)
 THEN RAISE EXCEPTION 'Receipt access expired' USING ERRCODE='42501'; END IF;
 RETURN result;
END
$inbox$;

-- Never return participant identifiers or timestamps. Scope each incoming
-- acknowledgement to exact IDs so scrolling past a post cannot mark it read.
CREATE FUNCTION public.rival_chat_receipts(p_user_id uuid,p_peer_id uuid,p_crew_id uuid,p_revision uuid,
 p_received bigint[],p_read bigint[],p_sent bigint[])
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='pg_catalog' AS $status$
DECLARE actor uuid:=auth.uid(); denied constant jsonb:='{"ok":false}'; states jsonb;
 lower_id uuid:=least(actor,p_peer_id); upper_id uuid:=greatest(actor,p_peer_id);
BEGIN
 IF actor IS NULL OR actor IS DISTINCT FROM p_user_id OR NOT runnit_session_private.has_live_session()
 OR current_setting('transaction_isolation')<>'read committed'
 OR (p_peer_id IS NULL)=(p_crew_id IS NULL) OR actor=p_peer_id OR p_revision IS NULL
 OR p_received IS NULL OR p_read IS NULL OR p_sent IS NULL
 OR cardinality(p_received)+cardinality(p_sent)>30 OR cardinality(p_read)>30
 OR array_ndims(p_received)>1 OR array_ndims(p_read)>1 OR array_ndims(p_sent)>1
 OR NOT p_read<@p_received OR p_received && p_sent
 OR EXISTS(SELECT FROM unnest(p_received||p_sent||p_read) t WHERE t IS NULL OR t NOT BETWEEN 1 AND 9007199254740991)
 THEN RETURN denied; END IF;
 IF p_crew_id IS NOT NULL THEN
  IF runnit_private.lock_crew_chat(actor,p_crew_id,p_revision) IS NULL THEN RETURN denied; END IF;
 ELSE
  IF runnit_private.rival_reporting_window() IS NULL OR NOT EXISTS(
   SELECT FROM runnit_private.rival_contacts c WHERE c.lo=lower_id AND c.hi=upper_id AND c.accepted
   AND NOT c.stopped_lo AND NOT c.stopped_hi AND c.revision_lo=p_revision AND c.revision_hi=p_revision)
  THEN RETURN denied; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('runnit:contacts:'||lower_id::text,0));
  PERFORM pg_advisory_xact_lock(hashtextextended('runnit:contacts:'||upper_id::text,0));
  PERFORM 1 FROM runnit_private.rival_contacts c WHERE c.lo=lower_id AND c.hi=upper_id AND c.accepted
   AND NOT c.stopped_lo AND NOT c.stopped_hi AND c.revision_lo=p_revision AND c.revision_hi=p_revision FOR SHARE;
  IF NOT FOUND OR NOT EXISTS(SELECT FROM runnit_private.rival_opponents(actor) o WHERE o.peer=p_peer_id)
  THEN RETURN denied; END IF;
  PERFORM 1 FROM auth.sessions WHERE id=(auth.jwt()->>'session_id')::uuid AND user_id=actor FOR SHARE;
  IF NOT FOUND OR runnit_private.rival_reporting_window() IS NULL THEN RETURN denied; END IF;
 END IF;
 UPDATE runnit_private.chat_receipts x SET delivered=true,viewed=x.viewed OR x.message_id=ANY(p_read)
 WHERE x.recipient=actor AND x.message_id=ANY(p_received) AND (NOT x.delivered OR (NOT x.viewed AND x.message_id=ANY(p_read)))
 AND (x.crew_id=p_crew_id OR (p_peer_id IS NOT NULL AND x.lo=lower_id AND x.hi=upper_id AND x.revision=p_revision));
 WITH mine AS (
  SELECT id FROM runnit_private.rival_crew_messages WHERE crew_id=p_crew_id AND sender_id=actor AND id=ANY(p_sent)
  UNION ALL
  SELECT id FROM runnit_private.rival_messages WHERE p_peer_id IS NOT NULL AND lo=lower_id AND hi=upper_id
   AND revision=p_revision AND sender_id=actor AND id=ANY(p_sent)
 ), report AS (
  SELECT m.id,max(x.audience) AS total,count(*) FILTER(WHERE x.delivered) AS delivered,
   count(*) FILTER(WHERE x.viewed) AS read
  FROM mine m JOIN runnit_private.chat_receipts x ON x.message_id=m.id
   AND (x.crew_id=p_crew_id OR (p_peer_id IS NOT NULL AND x.lo=lower_id AND x.hi=upper_id AND x.revision=p_revision))
  GROUP BY m.id
 )
 SELECT coalesce(jsonb_agg(r ORDER BY id),'[]'::jsonb) INTO states FROM report r;
 IF (p_peer_id IS NOT NULL AND runnit_private.rival_reporting_window() IS NULL)
 OR (p_crew_id IS NOT NULL AND runnit_private.crew_chat_window() IS NULL)
 THEN RAISE EXCEPTION 'Receipt access expired' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('ok',true,'statuses',states);
END
$status$;
REVOKE ALL ON FUNCTION public.rival_crew_inbox(uuid,text,uuid[]),
 public.rival_chat_receipts(uuid,uuid,uuid,uuid,bigint[],bigint[],bigint[]) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.rival_crew_inbox(uuid,text,uuid[]),
 public.rival_chat_receipts(uuid,uuid,uuid,uuid,bigint[],bigint[],bigint[]) TO authenticated;
