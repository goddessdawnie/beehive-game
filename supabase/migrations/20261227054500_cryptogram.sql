-- Cryptogram: local puzzle generation; only the authenticated Edge validator
-- can issue fresh personal/task content or record a proven solution.
CREATE TABLE bee.cryptogram_issues (
 owner_id uuid NOT NULL REFERENCES auth.users(id),
 puzzle_id uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('personal','task')),
 seed bigint NOT NULL CHECK(seed BETWEEN 0 AND 4294967295),
 answer_hash text CHECK(answer_hash ~ '^[0-9a-f]{64}$'),
 task_id uuid,
 activity_id uuid,
 task_title text,
 source_updated_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(owner_id,puzzle_id),
 CHECK((kind='task')=(task_title IS NOT NULL)),
 CHECK(kind<>'task' OR num_nonnulls(task_id,activity_id)=1)
);
CREATE TABLE bee.cryptogram_receipts (
 owner_id uuid NOT NULL REFERENCES auth.users(id),
 puzzle_id uuid NOT NULL,
 answer_hash text NOT NULL CHECK(answer_hash ~ '^[0-9a-f]{64}$'),
 coins integer NOT NULL CHECK(coins IN (0,1)),
 created_at timestamptz NOT NULL DEFAULT now(),
 action text CHECK(action IN ('today','anytime','complete','dismiss','unavailable')),
 task_id uuid,
 bonus boolean NOT NULL DEFAULT false,
 PRIMARY KEY(owner_id,puzzle_id)
);
CREATE UNIQUE INDEX cryptogram_paid_message ON bee.cryptogram_receipts(owner_id,answer_hash) WHERE coins=1;
CREATE UNIQUE INDEX cryptogram_paid_task ON bee.cryptogram_receipts(owner_id,task_id) WHERE bonus;
ALTER TABLE bee.cryptogram_issues ENABLE ROW LEVEL SECURITY;
ALTER TABLE bee.cryptogram_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON bee.cryptogram_issues,bee.cryptogram_receipts FROM public,anon,authenticated;
-- Only trusted user-authenticated Edge calls use these functions; the owner is
-- derived from the validated JWT and never taken from request body.
CREATE FUNCTION public.cryptogram_reserve(p_owner uuid,p_id uuid,p_seed bigint,p_kind text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE t public.tasks; a public.activity_catalog; today date:=(now() AT TIME ZONE 'America/New_York')::date;
BEGIN
 IF p_owner IS NULL OR p_id IS NULL OR p_seed IS NULL OR NOT p_seed BETWEEN 0 AND 4294967295 OR p_kind IS NULL OR p_kind NOT IN ('task','personal') THEN RAISE EXCEPTION 'Invalid draw'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('bee:'||p_owner::text,0));
 IF EXISTS(SELECT 1 FROM bee.cryptogram_issues WHERE owner_id=p_owner AND puzzle_id=p_id) THEN RETURN NULL; END IF;
 -- Reserve before the upstream call, including failed calls, to bound costs
 -- and prevent retries from generating multiple paid responses.
 IF p_kind='personal' THEN
  IF (SELECT count(*) FROM bee.cryptogram_issues WHERE owner_id=p_owner AND kind='personal' AND created_at>now()-interval '1 hour')>=12
  OR (SELECT count(*) FROM bee.cryptogram_issues WHERE owner_id=p_owner AND kind='personal' AND created_at>now()-interval '24 hours')>=40 THEN RETURN NULL; END IF;
  INSERT INTO bee.cryptogram_issues(owner_id,puzzle_id,kind,seed) VALUES(p_owner,p_id,p_kind,p_seed);
  RETURN jsonb_build_object('reserved',true);
 END IF;
 -- Prefer an actual small, undated open task. No future task or appointment
 -- is moved or completed as the side effect of decoding a game message.
 SELECT * INTO t FROM public.tasks x
 WHERE x.owner_id=p_owner AND x.status='open' AND x.difficulty IN ('tiny','medium')
 AND x.due_at IS NULL AND x.recurrence_rule IS NULL AND (x.planned_on IS NULL OR x.planned_on<=today)
 AND length(x.title) BETWEEN 4 AND 60 AND x.title ~ '^[[:alpha:][:digit:] .,''!?()&/-]+$'
 AND NOT EXISTS(SELECT 1 FROM bee.cryptogram_issues i WHERE i.owner_id=p_owner AND i.task_id=x.id AND i.created_at>now()-interval '7 days')
 ORDER BY hashtextextended(x.id::text,p_seed) LIMIT 1;
 IF FOUND THEN
  INSERT INTO bee.cryptogram_issues(owner_id,puzzle_id,kind,seed,task_id,task_title,source_updated_at) VALUES(p_owner,p_id,p_kind,p_seed,t.id,t.title,t.updated_at);
  RETURN jsonb_build_object('reserved',true,'title',t.title);
 END IF;
 -- Reusable, explicitly small cleaning possibilities are a real source of
 -- suggestions, not invented AI chores. Avoid other properties and matches
 -- to existing open/future or already-completed-today tasks.
 SELECT * INTO a FROM public.activity_catalog x WHERE x.owner_id=p_owner AND x.active
 AND x.category='cleaning' AND x.suggested_difficulty='tiny' AND (x.property IS NULL OR x.property='Both')
 AND length(x.title) BETWEEN 4 AND 60 AND x.title ~ '^[[:alpha:][:digit:] .,''!?()&/-]+$'
 AND NOT EXISTS(SELECT 1 FROM public.tasks q WHERE q.owner_id=p_owner AND
 (q.activity_id=x.id OR lower(btrim(q.title))=lower(btrim(x.title))) AND (q.status='open' OR (q.status='completed' AND (q.completed_at AT TIME ZONE 'America/New_York')::date=today)))
 AND NOT EXISTS(SELECT 1 FROM bee.cryptogram_issues i WHERE i.owner_id=p_owner AND i.activity_id=x.id AND i.created_at>now()-interval '7 days')
 ORDER BY hashtextextended(x.id::text,p_seed) LIMIT 1;
 IF NOT FOUND THEN RETURN NULL; END IF;
 INSERT INTO bee.cryptogram_issues(owner_id,puzzle_id,kind,seed,activity_id,task_title,source_updated_at) VALUES(p_owner,p_id,p_kind,p_seed,a.id,a.title,a.updated_at);
 RETURN jsonb_build_object('reserved',true,'title',a.title);
END;
$$;
CREATE FUNCTION public.cryptogram_finish_issue(p_owner uuid,p_id uuid,p_hash text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_hash IS NULL OR p_hash !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'Invalid message hash'; END IF;
 UPDATE bee.cryptogram_issues SET answer_hash=p_hash WHERE owner_id=p_owner AND puzzle_id=p_id AND answer_hash IS NULL;
 RETURN FOUND;
END;
$$;
CREATE FUNCTION public.cryptogram_claim(p_owner uuid,p_id uuid,p_seed bigint,p_hash text,p_dynamic boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE i bee.cryptogram_issues; r bee.cryptogram_receipts; n integer; awarded boolean:=false;
BEGIN
 IF p_owner IS NULL OR p_id IS NULL OR p_hash IS NULL OR p_hash !~ '^[0-9a-f]{64}$' OR p_dynamic IS NULL OR p_seed IS NULL OR NOT p_seed BETWEEN 0 AND 4294967295 THEN RAISE EXCEPTION 'Invalid claim'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('bee:'||p_owner::text,0));
 SELECT * INTO i FROM bee.cryptogram_issues WHERE owner_id=p_owner AND puzzle_id=p_id;
 IF p_dynamic THEN
  IF NOT FOUND OR i.answer_hash IS DISTINCT FROM p_hash OR i.seed IS DISTINCT FROM p_seed THEN RAISE EXCEPTION 'Message does not match issued puzzle'; END IF;
 ELSIF FOUND THEN RAISE EXCEPTION 'Message is not local'; END IF;
 SELECT * INTO r FROM bee.cryptogram_receipts WHERE owner_id=p_owner AND puzzle_id=p_id;
 IF FOUND THEN
  IF r.answer_hash IS DISTINCT FROM p_hash THEN RAISE EXCEPTION 'Puzzle ID reused'; END IF;
 ELSE
  n:=CASE WHEN EXISTS(SELECT 1 FROM bee.cryptogram_receipts WHERE owner_id=p_owner AND answer_hash=p_hash AND coins=1) THEN 0 ELSE 1 END;
  INSERT INTO bee.cryptogram_receipts(owner_id,puzzle_id,answer_hash,coins) VALUES(p_owner,p_id,p_hash,n) RETURNING * INTO r;
  IF n=1 THEN
   INSERT INTO public.reward_ledger(owner_id,coins_delta,reason) VALUES(p_owner,1,'cryptogram:'||p_id::text);
   awarded:=true;
  END IF;
 END IF;
 RETURN jsonb_build_object('coins',r.coins,'awarded',awarded,'task_title',i.task_title);
END;
$$;
CREATE FUNCTION public.cryptogram_task_action(p_owner uuid,p_id uuid,p_choice text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE i bee.cryptogram_issues; r bee.cryptogram_receipts; t public.tasks; a public.activity_catalog;
 today date:=(now() AT TIME ZONE 'America/New_York')::date;
 choice text:=p_choice; bonus_paid boolean:=false;
BEGIN
 IF p_owner IS NULL OR p_id IS NULL OR p_choice IS NULL OR p_choice NOT IN ('today','anytime','complete','dismiss') THEN RAISE EXCEPTION 'Invalid quest action'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('bee:'||p_owner::text,0));
 SELECT * INTO i FROM bee.cryptogram_issues WHERE owner_id=p_owner AND puzzle_id=p_id AND kind='task' AND answer_hash IS NOT NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'No quest attached'; END IF;
 SELECT * INTO r FROM bee.cryptogram_receipts WHERE owner_id=p_owner AND puzzle_id=p_id FOR UPDATE;
 IF NOT FOUND OR r.answer_hash<>i.answer_hash THEN RAISE EXCEPTION 'Decode the message first'; END IF;
 IF r.action IS NOT NULL THEN RETURN jsonb_build_object('action',r.action,'task_id',r.task_id,'bonus',r.bonus); END IF;
 IF choice<>'dismiss' THEN
  IF i.task_id IS NOT NULL THEN
   SELECT * INTO t FROM public.tasks WHERE owner_id=p_owner AND id=i.task_id FOR UPDATE;
   IF NOT FOUND OR t.title IS DISTINCT FROM i.task_title OR t.updated_at IS DISTINCT FROM i.source_updated_at THEN choice:='unavailable'; END IF;
  ELSE
   SELECT * INTO a FROM public.activity_catalog WHERE owner_id=p_owner AND id=i.activity_id AND active FOR SHARE;
   IF NOT FOUND OR a.title IS DISTINCT FROM i.task_title OR a.suggested_difficulty IS DISTINCT FROM 'tiny' OR a.updated_at IS DISTINCT FROM i.source_updated_at THEN choice:='unavailable';
   ELSE
    SELECT * INTO t FROM public.tasks x WHERE x.owner_id=p_owner AND
     (x.activity_id=a.id OR lower(btrim(x.title))=lower(btrim(a.title))) AND
     (x.status='open' OR (x.status='completed' AND (x.completed_at AT TIME ZONE 'America/New_York')::date=today))
     ORDER BY (x.status='open') DESC,x.created_at DESC,x.id LIMIT 1 FOR UPDATE;
    IF NOT FOUND THEN
     INSERT INTO public.tasks(owner_id,title,status,difficulty,reward_coins,instructions,task_origin,activity_id,task_category,task_location)
     VALUES(p_owner,a.title,'open','tiny',bee.reward('tiny'),a.notes,'kae',a.id,a.category,nullif(array_to_string(a.locations,', '),''))
     RETURNING * INTO t;
    END IF;
   END IF;
  END IF;
  -- Don't silently alter deadlines, recurrence, or a task moved to a future day.
  IF choice<>'unavailable' AND (t.status<>'open' OR t.due_at IS NOT NULL OR t.recurrence_rule IS NOT NULL OR (t.planned_on IS NOT NULL AND t.planned_on>today)) THEN choice:='unavailable'; END IF;
  IF choice IN ('today','anytime') THEN
   UPDATE public.tasks SET planned_on=CASE WHEN choice='today' THEN today ELSE NULL END,updated_at=clock_timestamp() WHERE id=t.id AND owner_id=p_owner;
  ELSIF choice='complete' THEN
   t:=bee.set_task_status(p_owner,t.id,'completed');
   IF NOT EXISTS(SELECT 1 FROM bee.cryptogram_receipts WHERE owner_id=p_owner AND task_id=t.id AND bonus) THEN
    INSERT INTO public.reward_ledger(owner_id,task_id,coins_delta,reason)
     VALUES(p_owner,t.id,5,'cryptogram_immediate:'||p_id::text);
    bonus_paid:=true;
   END IF;
  END IF;
 END IF;
 UPDATE bee.cryptogram_receipts SET action=choice,task_id=CASE WHEN choice IN ('today','anytime','complete') THEN t.id END,bonus=bonus_paid
 WHERE owner_id=p_owner AND puzzle_id=p_id RETURNING * INTO r;
 RETURN jsonb_build_object('action',r.action,'task_id',r.task_id,'bonus',r.bonus);
END;
$$;
REVOKE ALL ON FUNCTION public.cryptogram_reserve(uuid,uuid,bigint,text),
 public.cryptogram_finish_issue(uuid,uuid,text),public.cryptogram_claim(uuid,uuid,bigint,text,boolean),
 public.cryptogram_task_action(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.cryptogram_reserve(uuid,uuid,bigint,text),
 public.cryptogram_finish_issue(uuid,uuid,text),public.cryptogram_claim(uuid,uuid,bigint,text,boolean),
 public.cryptogram_task_action(uuid,uuid,text) TO service_role;
