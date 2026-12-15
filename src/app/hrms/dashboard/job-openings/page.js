import { Suspense } from "react";
import RecruitmentPage from "@/apps/hrms/modules/recruitment/Page";

export const metadata = {
  title: "Job Openings",
};

export default function Page() {
  return (
    <Suspense fallback={null}>
      <RecruitmentPage />
    </Suspense>
  );
}
