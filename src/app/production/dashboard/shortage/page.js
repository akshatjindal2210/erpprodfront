import { redirect } from "next/navigation";
import { ROUTES } from "@/apps/production/lib/utils/routes";

/** Old Shortage URL → Maintain Job Card. */
export default function Page() {
  redirect(ROUTES.PRODUCTION_JOB_CARD);
}
