"use server";

import { z } from "zod";
import { recordVisit } from "@/lib/ai-idle";
import { access, db } from "@/lib/db";
import { requireUser } from "@/lib/supabase/server";

export async function visit(id: string) {
  const { userId } = await requireUser();
  z.uuid().parse(id);
  await db().begin(async (sql) => {
    if (await access(sql, id, userId)) await recordVisit(sql, id, userId);
  });
}
