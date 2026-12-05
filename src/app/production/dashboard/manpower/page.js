import { redirect } from "next/navigation";
import { ROUTES } from "@/apps/production/lib/utils/routes";

export const metadata = {
  title: "Manpower",
};

/** Same screen as planning calendar route. */
export default function Page() {
  redirect(ROUTES.PRODUCTION_JOB_CARD_CALENDAR);
}
