import { PublicApplyPage } from "@/apps/hrms/modules/recruitment/Careers";

export const metadata = {
  title: "Careers",
};

export default async function Page({ params }) {
  const { slug } = await params;
  return <PublicApplyPage slug={slug} />;
}
