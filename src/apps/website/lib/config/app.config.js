/**
 * Website settings UI — App Configuration → Website tab
 * Backend: backend/src/apps/website/lib/config/app.config.js
 */

export const WEBSITE_APP_CONFIG = {
  appId: "website",
  tab: { id: "website", label: "Website", group: "app" },
  sections: [
    {
      id: "website",
      title: "Website",
      description: "Save stores these values in the ERP. Sync Website sends mail and captcha to the site, rebuilds missing website tables, and puts published jobs on Careers.",
      layout: [
        ["website_db_host", "website_db_port"],
        ["website_db_name", "website_db_user", "website_db_password"],
        ["website_url"],
        ["website_mail_to", "website_hr_email"],
        ["website_mail_host", "website_mail_port"],
        ["website_mail_user", "website_mail_pass"],
        ["website_mail_from", "website_mail_from_name"],
        ["website_recaptcha_site_key", "website_recaptcha_secret"],
      ],
    },
  ],
};
