import { reassignRide } from "@/lib/cabs/bookings";
import { idParam, ok, readJson, route } from "@/lib/cabs/guard";
import { assignInput } from "@/lib/cabs/validation";

export const dynamic = "force-dynamic";

/** Change the driver and/or vehicle of an assigned ride (Cabs admins), with the same checks as assigning. 409 says why it can't. */
export const POST = route<{ id: string }>({ roles: ["cab_admin"] }, async ({ req, user, params }) => {
  await reassignRide(idParam(params.id), await readJson(req, assignInput), user);
  return ok();
});
