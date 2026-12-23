import { getDatabase } from "@/db";
import { userProfiles } from "@/db/schema";
import { withUser, handleApiError } from "@/server/http";
import { profileUpdateSchema } from "@/server/validation/schemas";
import { eq } from "drizzle-orm";
import { CITY_COORDINATES } from "@/server/delivery/eta";

export function GET(request: Request) {
  return withUser(request, async (userId) => {
    try {
      const db = getDatabase();
      await db.insert(userProfiles).values({ userId, city: "Bengaluru", diet: "veg", allergens: [] }).onConflictDoNothing();
      const [profile] = await db.select().from(userProfiles).where(eq(userProfiles.userId, userId)).limit(1);
      return Response.json({ profile });
    } catch (error) { return handleApiError(error); }
  });
}

export function PATCH(request: Request) {
  return withUser(request, async (userId) => {
    try {
      const input: unknown = await request.json(); const parsed = profileUpdateSchema.safeParse(input);
      if (!parsed.success) return Response.json({ error: "Invalid profile", details: parsed.error.flatten() }, { status: 400 });
      if (Object.keys(parsed.data).length === 0) return Response.json({ error: "No profile changes supplied" }, { status: 400 });
      const values = { ...parsed.data, updatedAt: new Date() };
      if (parsed.data.city && parsed.data.latitude === undefined && parsed.data.longitude === undefined) {
        values.latitude = CITY_COORDINATES[parsed.data.city].latitude;
        values.longitude = CITY_COORDINATES[parsed.data.city].longitude;
      }
      await getDatabase().insert(userProfiles).values({ userId, city: parsed.data.city ?? "Bengaluru", diet: parsed.data.diet ?? "veg", allergens: parsed.data.allergens ?? [], ...values }).onConflictDoUpdate({ target: userProfiles.userId, set: values });
      const [profile] = await getDatabase().select().from(userProfiles).where(eq(userProfiles.userId, userId)).limit(1);
      return Response.json({ profile });
    } catch (error) { return handleApiError(error); }
  });
}
