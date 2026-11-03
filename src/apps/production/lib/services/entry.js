import { createCrudService } from "@/apps/production/lib/crud/createCrudService";
import { ENDPOINTS } from "@/apps/production/lib/config/endpoints";

export const entryService = createCrudService(ENDPOINTS.ENTRY, { idKey: "docno" });
