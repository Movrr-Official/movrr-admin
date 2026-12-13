-- Apply after 054 and the canonical debit migrations. No invitations are seeded.
BEGIN;
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.shop_release_control WHERE singleton AND state='disabled' FOR UPDATE)
 THEN RAISE EXCEPTION 'Install the pilot only while the public shop is disabled'; END IF;
END $$;

CREATE TABLE public.shop_pilot_invitation (
 id uuid PRIMARY KEY,
 rider_id uuid NOT NULL,
 user_id uuid NOT NULL,
 catalog_id uuid NOT NULL,
 resource_id uuid NOT NULL,
 partner_id uuid NOT NULL,
 points_price integer NOT NULL,
 terms_hash text NOT NULL,
 release_version bigint NOT NULL,
 granted_by uuid NOT NULL,
 granted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL,
 revoked_at timestamptz,
 claimed_at timestamptz,
 fulfilment_id uuid UNIQUE,
 CHECK ((claimed_at IS NULL) = (fulfilment_id IS NULL)),
 CHECK (revoked_at IS NULL OR claimed_at IS NULL)
);
CREATE INDEX shop_pilot_open ON public.shop_pilot_invitation (rider_id,catalog_id)
 WHERE revoked_at IS NULL AND claimed_at IS NULL;
ALTER TABLE public.shop_pilot_invitation ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.shop_pilot_invitation FROM PUBLIC,anon,authenticated,service_role;

-- Pilot stock must be independently approved and contain no seeded/demo inventory.
CREATE FUNCTION public.shop_pilot_stock(p_resource uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=public,pg_temp AS $$
 SELECT NOT EXISTS (
   SELECT 1 FROM fulfilment_resource_item i WHERE i.resource_id=p_resource AND i.status='available'
   AND (coalesce(i.display_payload->>'seeded','false')<>'false'
        OR upper(trim(i.display_payload->>'code')) LIKE 'MOVRR-DEMO-%'))
$$;

-- Bind review and checkout to the same terms. Stock counts and unrelated
-- editorial changes must not invalidate invitations for other riders.
CREATE FUNCTION public.shop_pilot_terms(c public.reward_catalog) RETURNS text
LANGUAGE sql STABLE SET search_path=public,pg_temp AS $$
 SELECT encode(sha256(convert_to(jsonb_build_array(
   c.id,c.sku,c.title,c.description,c.points_price,c.partner_id,c.resource_id,
   c.fulfilment_type,c.visibility_rules,c.inventory_type,c.max_per_rider
 )::text,'UTF8')),'hex')
$$;

CREATE FUNCTION public.shop_pilot_access(p_actor uuid,p_catalog uuid) RETURNS uuid
LANGUAGE sql STABLE SET search_path=public,pg_temp AS $$
 SELECT i.id FROM shop_pilot_invitation i
 JOIN rider r ON r.id=i.rider_id AND r.user_id=i.user_id
 JOIN shop_release_control s ON s.singleton AND s.state='disabled' AND s.version=i.release_version
 JOIN reward_catalog c ON c.id=i.catalog_id AND c.resource_id=i.resource_id
   AND c.partner_id=i.partner_id AND c.points_price=i.points_price AND c.status='active'
 WHERE i.user_id=p_actor AND i.catalog_id=p_catalog AND i.revoked_at IS NULL
   AND i.claimed_at IS NULL AND i.expires_at>statement_timestamp()
   AND i.terms_hash=shop_pilot_terms(c)
   AND c.visibility_rules='{}'::jsonb AND shop_pilot_stock(c.resource_id)
   AND (c.inventory_type='unlimited' OR c.inventory_count>0)
   AND EXISTS (SELECT 1 FROM fulfilment_resource pool JOIN reward_partner partner ON partner.id=c.partner_id
     WHERE pool.id=c.resource_id AND pool.status='active' AND pool.resource_kind='voucher_pool'
       AND pool.partner_org_id IS NOT DISTINCT FROM partner.organisation_id
       AND (c.fulfilment_type='instant_digital' OR (c.fulfilment_type='qr_barcode' AND partner.organisation_id IS NOT NULL))
       AND EXISTS (SELECT 1 FROM fulfilment_resource_item v WHERE v.resource_id=pool.id
                   AND v.status='available' AND shop_voucher_available(v.id)))
$$;

CREATE FUNCTION public.shop_pilot_overview(p_actor uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 PERFORM shop_require_controller(p_actor);
 RETURN jsonb_build_object(
   'rewards',coalesce((SELECT jsonb_agg(jsonb_build_object('id',c.id,'title',c.title,'points',c.points_price,
       'sku',c.sku,'terms',shop_pilot_terms(c)) ORDER BY c.title)
     FROM shop_catalog(NULL) x JOIN reward_catalog c ON c.id=(x->>'id')::uuid
     WHERE (x->>'available')::boolean AND c.partner_id IS NOT NULL AND shop_pilot_stock(c.resource_id)), '[]'::jsonb),
   'invitations',coalesce((SELECT jsonb_agg(jsonb_build_object('id',i.id,'rider',i.rider_id,
     'reward',coalesce(c.title,i.catalog_id::text),'expires',i.expires_at,
     'status',CASE WHEN i.claimed_at IS NOT NULL THEN 'Claimed' WHEN i.revoked_at IS NOT NULL THEN 'Revoked'
       WHEN i.expires_at<=now() THEN 'Expired' WHEN s.version<>i.release_version THEN 'Ended'
       WHEN shop_pilot_access(i.user_id,i.catalog_id) IS DISTINCT FROM i.id THEN 'Blocked' ELSE 'Invited' END)
     ORDER BY i.granted_at DESC) FROM shop_pilot_invitation i CROSS JOIN shop_release_control s
     LEFT JOIN reward_catalog c ON c.id=i.catalog_id WHERE s.singleton),'[]'::jsonb));
END $$;

-- The invitation UUID is also the operation identity. Replaying a grant cannot
-- re-open a spent, revoked or expired invitation. A new one needs a new review.
CREATE FUNCTION public.shop_manage_pilot(p_actor uuid,p_id uuid,p_reason text,p_revoke boolean,
 p_rider uuid,p_catalog uuid,p_expires timestamptz,p_version bigint,p_price integer,p_terms text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE s shop_release_control; before_row shop_pilot_invitation; invitation shop_pilot_invitation;
 c reward_catalog; account uuid;
BEGIN
 PERFORM shop_require_controller(p_actor);
 IF p_id IS NULL OR p_revoke IS NULL OR nullif(trim(p_reason),'') IS NULL OR length(p_reason)>1000
 THEN RAISE EXCEPTION 'Review reason required' USING ERRCODE='22023'; END IF;
 SELECT * INTO STRICT s FROM shop_release_control WHERE singleton FOR UPDATE;
 SELECT * INTO before_row FROM shop_pilot_invitation WHERE id=p_id FOR UPDATE;
 IF p_revoke THEN
   IF NOT FOUND OR before_row.claimed_at IS NOT NULL THEN RAISE EXCEPTION 'Invitation unavailable' USING ERRCODE='40001'; END IF;
   IF before_row.revoked_at IS NOT NULL THEN RETURN; END IF;
   UPDATE shop_pilot_invitation SET revoked_at=clock_timestamp() WHERE id=p_id RETURNING * INTO invitation;
 ELSE
   IF FOUND THEN
     IF (before_row.granted_by,before_row.rider_id,before_row.catalog_id,before_row.expires_at,before_row.points_price,before_row.release_version,before_row.terms_hash)
        IS NOT DISTINCT FROM (p_actor,p_rider,p_catalog,p_expires,p_price,p_version,p_terms) THEN RETURN; END IF;
     RAISE EXCEPTION 'Operation reused' USING ERRCODE='22023';
   END IF;
   IF s.state<>'disabled' OR s.version IS DISTINCT FROM p_version OR p_expires IS NULL
     OR p_expires<=clock_timestamp() OR p_expires>now()+interval '7 days'
   THEN RAISE EXCEPTION 'Review release state or expiry' USING ERRCODE='55000'; END IF;
   SELECT user_id INTO account FROM rider WHERE id=p_rider;
   IF account IS NULL OR account=p_actor THEN RAISE EXCEPTION 'Invalid pilot rider' USING ERRCODE='22023'; END IF;
   SELECT * INTO c FROM reward_catalog WHERE id=p_catalog FOR SHARE;
   IF NOT FOUND OR shop_pilot_terms(c) IS DISTINCT FROM p_terms
   THEN RAISE EXCEPTION 'Review changed reward' USING ERRCODE='40001'; END IF;
   IF NOT FOUND OR c.points_price IS DISTINCT FROM p_price OR c.partner_id IS NULL OR NOT shop_pilot_stock(c.resource_id)
     OR NOT EXISTS (SELECT 1 FROM shop_catalog(NULL) x WHERE x->>'id'=p_catalog::text AND (x->>'available')::boolean)
   THEN RAISE EXCEPTION 'Reward not ready for pilot' USING ERRCODE='55000'; END IF;
   IF EXISTS (SELECT 1 FROM shop_pilot_invitation WHERE rider_id=p_rider AND catalog_id=p_catalog
     AND release_version=s.version AND revoked_at IS NULL AND claimed_at IS NULL AND expires_at>clock_timestamp())
   THEN RAISE EXCEPTION 'Already invited' USING ERRCODE='23505'; END IF;
   INSERT INTO shop_pilot_invitation(id,rider_id,user_id,catalog_id,resource_id,partner_id,points_price,
     release_version,granted_by,expires_at,terms_hash)
   VALUES(p_id,p_rider,account,p_catalog,c.resource_id,c.partner_id,c.points_price,s.version,p_actor,p_expires,p_terms)
   RETURNING * INTO invitation;
 END IF;
 INSERT INTO platform_audit_record(actor_user_id,principal_type,capability,target_entity_type,target_entity_id,
   previous_state,resulting_state,correlation_id,reason)
 VALUES(p_actor,'admin','settings.security','shop_pilot_invitation',p_id::text,
   to_jsonb(before_row),to_jsonb(invitation),p_id::text||CASE WHEN p_revoke THEN ':revoke' ELSE ':grant' END,p_reason);
END $$;

-- Keep receipt replay before admission. Lock the release row until commit so
-- revocation and an operational hold serialize with an in-flight purchase.
CREATE FUNCTION public.shop_begin_claim(p_actor uuid,p_rider uuid,p_catalog uuid,p_operation text) RETURNS uuid
LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
DECLARE s shop_release_control; invitation uuid;
BEGIN
 SELECT * INTO STRICT s FROM shop_release_control WHERE singleton FOR SHARE;
 -- Pilot keys identify the reviewed invitation. They never fall through to a
 -- public debit, even after launch. Old public requests cannot consume a grant.
 IF starts_with(p_operation,'pilot:') THEN
   SELECT id INTO invitation FROM shop_pilot_invitation
   WHERE id=shop_pilot_access(p_actor,p_catalog) AND rider_id=p_rider
     AND s.state='disabled' AND release_version=s.version
     AND starts_with(p_operation,'pilot:'||id::text||':') AND length(p_operation)>43
     AND claimed_at IS NULL AND revoked_at IS NULL AND expires_at>clock_timestamp() FOR UPDATE;
   IF FOUND THEN RETURN invitation; END IF;
   RAISE EXCEPTION 'Pilot invitation temporarily unavailable' USING ERRCODE='55000';
 END IF;
 PERFORM shop_assert_purchasing();
 RETURN NULL;
END $$;

-- Extend the existing checkout, never expose a separate debit endpoint.
DO $migration$
DECLARE body text; previous text;
BEGIN
 SELECT pg_get_functiondef('public.shop_catalog(uuid)'::regprocedure) INTO previous;
 body:=replace(previous,'''operating_state'',', '''pilot_invitation_id'', CASE WHEN p_actor IS NOT NULL THEN public.shop_pilot_access(p_actor,c.id) END, ''operating_state'',');
 IF body=previous THEN RAISE EXCEPTION 'Unexpected shop catalogue'; END IF;
 EXECUTE body;
 SELECT pg_get_functiondef('public.shop_redeem(uuid,uuid,integer,text,text)'::regprocedure) INTO previous;
 body:=replace(previous,'DECLARE rid uuid;', 'DECLARE pilot_id uuid; rid uuid;');
 body:=replace(body,'PERFORM shop_assert_purchasing();','pilot_id:=public.shop_begin_claim(p_actor,rid,p_catalog,p_operation);');
 body:=replace(body,' RETURN receipt ||', $block$
 IF pilot_id IS NOT NULL THEN
   IF NOT EXISTS (
     SELECT 1 FROM public.fulfilment_resource_allocation a
     JOIN public.fulfilment_resource_item i ON i.id=a.resource_item_id
     WHERE a.fulfilment_id=(receipt->'redemption'->>'fulfilmentId')::uuid
       AND coalesce(i.display_payload->>'seeded','false')='false'
       AND upper(trim(i.display_payload->>'code')) NOT LIKE 'MOVRR-DEMO-%'
   ) THEN RAISE EXCEPTION 'Invalid pilot inventory' USING ERRCODE='55000'; END IF;
   UPDATE public.shop_pilot_invitation SET claimed_at=clock_timestamp(),
     fulfilment_id=(receipt->'redemption'->>'fulfilmentId')::uuid
   WHERE id=pilot_id AND claimed_at IS NULL AND revoked_at IS NULL AND expires_at>clock_timestamp()
     AND terms_hash=public.shop_pilot_terms(c)
     AND resource_id=c.resource_id AND partner_id=c.partner_id AND points_price=c.points_price;
   IF NOT FOUND THEN RAISE EXCEPTION 'Pilot expired or changed' USING ERRCODE='55000'; END IF;
 END IF;
 RETURN receipt ||$block$);
 IF position('DECLARE pilot_id' in body)=0 OR position('pilot_id:=' in body)=0
   OR position('Invalid pilot inventory' in body)=0 OR position('PERFORM shop_assert_purchasing();' in body)>0
 THEN RAISE EXCEPTION 'Unexpected shop checkout'; END IF;
 EXECUTE body;
END $migration$;

REVOKE ALL ON FUNCTION public.shop_pilot_terms(public.reward_catalog),public.shop_pilot_stock(uuid),public.shop_pilot_access(uuid,uuid),
 public.shop_begin_claim(uuid,uuid,uuid,text),public.shop_pilot_overview(uuid),
 public.shop_manage_pilot(uuid,uuid,text,boolean,uuid,uuid,timestamptz,bigint,integer,text)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.shop_pilot_overview(uuid),
 public.shop_manage_pilot(uuid,uuid,text,boolean,uuid,uuid,timestamptz,bigint,integer,text) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
