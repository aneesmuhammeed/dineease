"use server";

import { revalidatePath } from "next/cache";
import { assertAdmin } from "@/lib/auth";
import { db, isDemo } from "@/lib/db";
import { HHMM } from "@/lib/format";
import type { ActionResult } from "@/lib/types";

export type EmployeePatch = {
  name?: string;
  isActive?: boolean;
  lunchReminderTime?: string | null;
  dinnerReminderTime?: string | null;
};

const fail = (error: string): ActionResult => ({ ok: false, error });
const validId = (id: unknown): id is number => Number.isInteger(id) && (id as number) > 0;

async function run(fn: () => Promise<ActionResult>): Promise<ActionResult> {
  try {
    await assertAdmin();
    if (isDemo()) return { ok: true };
    const res = await fn();
    if (res.ok) revalidatePath("/", "layout");
    return res;
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Something went wrong");
  }
}

export async function saveEmployee(id: number, patch: EmployeePatch): Promise<ActionResult> {
  return run(async () => {
    if (!validId(id)) return fail("Invalid user");
    const update: Record<string, unknown> = {};

    if (patch.name !== undefined) {
      const name = String(patch.name).trim();
      if (name.length < 1 || name.length > 60) return fail("Name must be 1–60 characters");
      update.name = name;
    }
    if (patch.isActive !== undefined) update.isActive = !!patch.isActive;

    for (const [field, sent] of [
      ["lunchReminderTime", "lastLunchReminderDate"],
      ["dinnerReminderTime", "lastDinnerReminderDate"],
    ] as const) {
      if (patch[field] === undefined) continue;
      const v = patch[field];
      if (v !== null && !HHMM.test(v)) return fail("Reminder times must look like 17:30");
      update[field] = v;
      update[sent] = null; // a new time should be allowed to fire today
    }

    if (Object.keys(update).length === 0) return { ok: true };
    const { error } = await db().from("Employee").update(update).eq("id", id);
    return error ? fail(error.message) : { ok: true };
  });
}

async function resetConversation(id: number): Promise<ActionResult> {
  // Prisma's @updatedAt is applied by the client, not the database, so set it by hand.
  const { error } = await db()
    .from("ConversationState")
    .update({
      state: "IDLE",
      selectedMeal: null,
      selectedFood: null,
      cartTotal: null,
      lastUpdatedAt: new Date().toISOString(),
    })
    .eq("employeeId", id);
  return error ? fail(error.message) : { ok: true };
}

export async function resetEmployeeConversation(id: number): Promise<ActionResult> {
  return run(async () => (validId(id) ? resetConversation(id) : fail("Invalid user")));
}

export async function clearEmployeeCredentials(id: number): Promise<ActionResult> {
  return run(async () => {
    if (!validId(id)) return fail("Invalid user");
    const { error } = await db()
      .from("Employee")
      .update({ dineEaseUsername: null, dineEasePassword: null })
      .eq("id", id);
    if (error) return fail(error.message);
    return resetConversation(id);
  });
}

export async function deleteEmployee(id: number): Promise<ActionResult> {
  return run(async () => {
    if (!validId(id)) return fail("Invalid user");
    // Foreign keys are RESTRICT, so children go first.
    for (const [table, column] of [
      ["Booking", "employeeId"],
      ["ConversationState", "employeeId"],
      ["Employee", "id"],
    ] as const) {
      const { error } = await db().from(table).delete().eq(column, id);
      if (error) return fail(`${table}: ${error.message}`);
    }
    return { ok: true };
  });
}
