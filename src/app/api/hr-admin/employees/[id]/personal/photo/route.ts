import { photoRoute } from "@/lib/hr/api";

/** The profile photo (HR Admin): POST a picture, DELETE removes it. */
export const POST = photoRoute.POST;
export const DELETE = photoRoute.DELETE;
