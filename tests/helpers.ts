import { Client } from "pg";

/**
 * Test harness helpers for exercising RLS. Data is seeded as the superuser
 * (bypasses RLS). Access is then exercised through `asUser` / `asAnon`, which
 * run inside a rolled-back transaction with `role = authenticated|anon` and the
 * request JWT claims set exactly as Supabase would (auth.uid() → claims.sub).
 */
export function makeApi(client: Client) {
  async function asUser<T>(userId: string, fn: () => Promise<T>): Promise<T> {
    await client.query("begin");
    try {
      await client.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: userId, role: "authenticated" }),
      ]);
      await client.query("set local role authenticated");
      return await fn();
    } finally {
      await client.query("rollback");
    }
  }

  async function asAnon<T>(fn: () => Promise<T>): Promise<T> {
    await client.query("begin");
    try {
      await client.query("select set_config('request.jwt.claims', $1, true)", ["{}"]);
      await client.query("set local role anon");
      return await fn();
    } finally {
      await client.query("rollback");
    }
  }

  // Convenience: run a SELECT as `userId` and return the rows.
  async function selectAs(userId: string, sql: string, params: unknown[] = []) {
    return asUser(userId, async () => (await client.query(sql, params)).rows);
  }

  // Attempt a write as `userId`; resolve to { ok, error }.
  async function tryWriteAs(userId: string, sql: string, params: unknown[] = []) {
    return asUser(userId, async () => {
      try {
        const res = await client.query(sql, params);
        return { ok: true, rowCount: res.rowCount, error: null as string | null };
      } catch (e) {
        return { ok: false, rowCount: 0, error: (e as Error).message };
      }
    });
  }

  return { asUser, asAnon, selectAs, tryWriteAs };
}

let userSeq = 0;

/** Create an auth user (profile is auto-created by the handle_new_user trigger). */
export async function createUser(client: Client, opts: { phone?: string; name?: string } = {}) {
  userSeq += 1;
  const phone = opts.phone ?? `9100000${String(userSeq).padStart(3, "0")}`;
  const { rows } = await client.query<{ id: string }>(
    `insert into auth.users (phone, raw_user_meta_data)
     values ($1, $2) returning id`,
    [phone, JSON.stringify({ full_name: opts.name ?? `User ${userSeq}` })],
  );
  return rows[0].id;
}

export interface Scenario {
  academyA: string;
  academyB: string;
  ownerA: string;
  coachA: string;
  coachA2: string;
  parentA1: string;
  parentA2: string;
  ownerB: string;
  parentB1: string;
  batchA1: string; // coachA assigned
  batchA2: string; // coachA2 assigned (coachA NOT assigned)
  studentA1: string;
  studentA2: string;
  studentB1: string;
  guardianA1: string;
  guardianA2: string;
  guardianB1: string;
}

/**
 * Seed two academies with owners, coaches, batches, students and linked
 * guardians. Written directly (superuser) so RLS tests start from a known,
 * cross-tenant fixture.
 */
export async function seedScenario(client: Client): Promise<Scenario> {
  const q = (sql: string, params: unknown[] = []) => client.query(sql, params);
  const one = async (sql: string, params: unknown[] = []) =>
    (await client.query<{ id: string }>(sql, params)).rows[0].id;

  const ownerA = await createUser(client, { name: "Owner A" });
  const coachA = await createUser(client, { name: "Coach A" });
  const coachA2 = await createUser(client, { name: "Coach A2" });
  const parentA1 = await createUser(client, { name: "Parent A1" });
  const parentA2 = await createUser(client, { name: "Parent A2" });
  const ownerB = await createUser(client, { name: "Owner B" });
  const parentB1 = await createUser(client, { name: "Parent B1" });

  const academyA = await one(
    `insert into academies (name, city) values ('Academy A', 'Pune') returning id`,
  );
  const academyB = await one(
    `insert into academies (name, city) values ('Academy B', 'Mumbai') returning id`,
  );

  await q(`insert into user_roles (user_id, academy_id, role) values
    ($1,$2,'owner'),($3,$2,'coach'),($4,$2,'coach'),($5,$2,'parent'),($6,$2,'parent')`,
    [ownerA, academyA, coachA, coachA2, parentA1, parentA2]);
  await q(`insert into user_roles (user_id, academy_id, role) values
    ($1,$2,'owner'),($3,$2,'parent')`, [ownerB, academyB, parentB1]);

  const branchA = await one(
    `insert into branches (academy_id, name) values ($1,'Main') returning id`, [academyA]);
  const batchA1 = await one(
    `insert into batches (academy_id, branch_id, name) values ($1,$2,'U-14') returning id`,
    [academyA, branchA]);
  const batchA2 = await one(
    `insert into batches (academy_id, branch_id, name) values ($1,$2,'U-16') returning id`,
    [academyA, branchA]);

  await q(`insert into batch_coaches (batch_id, coach_user_id) values ($1,$2)`, [batchA1, coachA]);
  await q(`insert into batch_coaches (batch_id, coach_user_id) values ($1,$2)`, [batchA2, coachA2]);

  const studentA1 = await one(
    `insert into students (academy_id, branch_id, full_name) values ($1,$2,'Aarav') returning id`,
    [academyA, branchA]);
  const studentA2 = await one(
    `insert into students (academy_id, branch_id, full_name) values ($1,$2,'Vivaan') returning id`,
    [academyA, branchA]);
  const studentB1 = await one(
    `insert into students (academy_id, full_name) values ($1,'Ishaan') returning id`, [academyB]);

  await q(`insert into enrollments (student_id, batch_id) values ($1,$2),($3,$4)`,
    [studentA1, batchA1, studentA2, batchA2]);

  const guardianA1 = await one(
    `insert into guardians (academy_id, user_id, full_name, phone) values ($1,$2,'GA1','9990000001') returning id`,
    [academyA, parentA1]);
  const guardianA2 = await one(
    `insert into guardians (academy_id, user_id, full_name, phone) values ($1,$2,'GA2','9990000002') returning id`,
    [academyA, parentA2]);
  const guardianB1 = await one(
    `insert into guardians (academy_id, user_id, full_name, phone) values ($1,$2,'GB1','9990000003') returning id`,
    [academyB, parentB1]);

  await q(`insert into guardian_students (guardian_id, student_id) values ($1,$2),($3,$4),($5,$6)`,
    [guardianA1, studentA1, guardianA2, studentA2, guardianB1, studentB1]);

  return {
    academyA, academyB, ownerA, coachA, coachA2, parentA1, parentA2, ownerB, parentB1,
    batchA1, batchA2, studentA1, studentA2, studentB1, guardianA1, guardianA2, guardianB1,
  };
}
