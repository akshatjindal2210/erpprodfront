"use client";

import PartyRateMasterPage from "@/apps/ims/modules/master/PartyRateMaster";
import { crmMasterService } from "@/apps/crm/lib/services/master";

export default function CrmCustomerItemCodePage() {
  return <PartyRateMasterPage loadPartyRates={crmMasterService.getPartyRates} />;
}
