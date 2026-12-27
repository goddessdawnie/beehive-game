-- Fresh ordinary correspondence shares the existing private issue and receipt
-- tables. The generated flag continues to mean a generated actionable quest.
ALTER TABLE bee.cryptogram_issues DROP CONSTRAINT cryptogram_issues_kind_check,
 DROP CONSTRAINT cryptogram_issues_source_check,
 ADD CONSTRAINT cryptogram_issues_kind_check CHECK(kind IN ('personal','task','original','humor','inspiration','dragon')),
 ADD CONSTRAINT cryptogram_issues_source_check CHECK(
  (NOT generated AND task_detail IS NULL AND task_category IS NULL AND task_difficulty IS NULL AND
   ((kind IN ('personal','original','humor','inspiration','dragon') AND task_title IS NULL AND num_nonnulls(task_id,activity_id)=0) OR
    (kind='task' AND task_title IS NOT NULL AND num_nonnulls(task_id,activity_id)=1)))
  OR
  (generated AND kind='task' AND num_nonnulls(task_id,activity_id)=0 AND
   ((answer_hash IS NULL AND task_title IS NULL AND task_detail IS NULL AND task_category IS NULL AND task_difficulty IS NULL)
    OR (answer_hash IS NOT NULL AND task_title IS NOT NULL AND task_detail IS NOT NULL
     AND task_category IS NOT NULL AND task_difficulty IS NOT NULL
     AND task_category IN ('cleaning','household','curiosity','creative','movement','play','life_admin','other')
     AND task_difficulty IN ('tiny','medium'))))
 );
CREATE FUNCTION public.cryptogram_reserve_fresh(p_owner uuid,p_id uuid,p_seed bigint,p_kind text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_owner IS NULL OR p_id IS NULL OR p_seed IS NULL OR NOT p_seed BETWEEN 0 AND 4294967295
 OR p_kind IS NULL OR p_kind NOT IN ('original','humor','inspiration','dragon') THEN RAISE EXCEPTION 'Invalid draw'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('bee:'||p_owner::text,0));
 IF EXISTS(SELECT 1 FROM bee.cryptogram_issues WHERE owner_id=p_owner AND puzzle_id=p_id) THEN RETURN NULL; END IF;
 -- Separate allowance so generic correspondence never starves personal notes
 -- or creative quests. Count attempted calls, not just successful responses.
 IF (SELECT count(*) FROM bee.cryptogram_issues WHERE owner_id=p_owner AND kind IN ('original','humor','inspiration','dragon') AND created_at>now()-interval '1 hour')>=36
 OR (SELECT count(*) FROM bee.cryptogram_issues WHERE owner_id=p_owner AND kind IN ('original','humor','inspiration','dragon') AND created_at>now()-interval '24 hours')>=160 THEN RETURN NULL; END IF;
 INSERT INTO bee.cryptogram_issues(owner_id,puzzle_id,kind,seed) VALUES(p_owner,p_id,p_kind,p_seed);
 RETURN jsonb_build_object('reserved',true);
END;
$$;
CREATE FUNCTION public.cryptogram_finish_fresh(p_owner uuid,p_id uuid,p_hash text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_owner IS NULL OR p_id IS NULL OR p_hash IS NULL OR p_hash !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'Invalid message hash'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('bee:'||p_owner::text,0));
 -- Reject identical messages across devices, including previously solved
 -- local puzzles, without storing any generated plaintext on the server.
 IF EXISTS(SELECT 1 FROM bee.cryptogram_issues WHERE owner_id=p_owner AND puzzle_id<>p_id AND answer_hash=p_hash)
 OR EXISTS(SELECT 1 FROM bee.cryptogram_receipts WHERE owner_id=p_owner AND answer_hash=p_hash) THEN RETURN false; END IF;
 UPDATE bee.cryptogram_issues SET answer_hash=p_hash WHERE owner_id=p_owner AND puzzle_id=p_id
 AND kind IN ('original','humor','inspiration','dragon') AND answer_hash IS NULL AND NOT generated;
 RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.cryptogram_reserve_fresh(uuid,uuid,bigint,text),public.cryptogram_finish_fresh(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.cryptogram_reserve_fresh(uuid,uuid,bigint,text),public.cryptogram_finish_fresh(uuid,uuid,text) TO service_role;
