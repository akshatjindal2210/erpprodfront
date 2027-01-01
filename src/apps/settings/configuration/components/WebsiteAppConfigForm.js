"use client";

import AppConfigScopedForm from "@/apps/settings/configuration/components/AppConfigScopedForm";
import { WEBSITE_APP_CONFIG } from "@/apps/website/lib/config/app.config";

export default function WebsiteAppConfigForm() {
  return <AppConfigScopedForm config={WEBSITE_APP_CONFIG} />;
}
