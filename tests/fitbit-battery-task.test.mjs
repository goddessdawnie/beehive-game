import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { initializeFixture } from './database-fixture.mjs';

const owner = randomUUID();
const other = randomUUID();
test('Fitbit creates one task below 10% from fresh syncs, rearming after recharge', async () => {
  const db = new PGlite();
  try {
    await initializeFixture(db, owner, other);
    const act = (level, minutes, user = owner) => db.query(
      'select public.beehive_record_fitbit_battery($1,$2,now() - make_interval(mins=>$3)) as result',
      [user, level, minutes]).then(r => r.rows[0].result);
    const tasks = () => db.query("select owner_id, status, title, reward_coins, due_at, recurrence_rule, planned_on from public.tasks where title = 'Charge Fitbit' order by created_at").then(r => r.rows);
    const create = user => db.query(
      "select bee.command($1,$2,'task.create',jsonb_build_object('title','Charge Fitbit'))", [user, randomUUID()]);
    await db.exec('set role authenticated');
    await assert.rejects(() => act(9, 50), /permission denied/);
    await db.exec('reset role');
    await create(other);
    assert.equal(await act(1, 241), 'unusable_reading');
    assert.equal(await act(1, -6), 'unusable_reading');
    assert.equal(await act(null, 99), 'unusable_reading');
    assert.equal(await act(62, 70), 'no_task_needed');
    assert.equal(await act(10, 60), 'no_task_needed');
    await db.exec('set role service_role');
    assert.equal(await act(9, 50), 'task_created');
    assert.equal(await act(8, 55), 'already_seen');
    assert.equal(await act(8, 45), 'no_task_needed');
    await db.exec('reset role');
    const mine = (await tasks()).filter(t => t.owner_id === owner);
    assert.equal(mine.length, 1);
    assert.equal(mine[0].reward_coins, 0);
    assert.equal(mine[0].due_at, null);
    assert.equal(mine[0].recurrence_rule, null);
    assert(mine[0].planned_on);
    await db.exec("update public.tasks set status = 'completed' where owner_id = '" + owner + "'");
    assert.equal(await act(7, 40), 'no_task_needed');
    assert.equal(await act(11, 35), 'no_task_needed');
    assert.equal(await act(9, 30), 'no_task_needed');
    assert.equal(await act(20, 25), 'no_task_needed');
    await create(owner);
    assert.equal(await act(9, 20), 'task_already_open');
    assert.equal((await tasks()).filter(t => t.owner_id === owner).length, 2);
    assert.equal(await act(75, 15), 'no_task_needed');
    await db.exec("update public.tasks set status = 'completed' where owner_id = '" + owner + "'");
    assert.equal(await act(8, 10), 'task_created');
    assert.equal((await tasks()).filter(t => t.owner_id === owner).length, 3);
  } finally {
    await db.close();
  }
});
