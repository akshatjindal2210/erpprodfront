"use client";

import { useCallback } from "react";
import SearchableSelect from "@/ui/common/forms/SearchableSelect";

export default function DashboardAudienceAttributeSelect({
  selectedAttributeIds = [],
  onSelectedAttributeIdsChange,
  attributeOptions = [],
  className = "",
  compact = false,
}) {
  const fetchAttributes = useCallback(
    async ({ search, page = 1, limit = 50 }) => {
      const q = String(search || "").trim().toLowerCase();
      let rows = attributeOptions
        .map((option) => ({
          id: Number(option.value),
          name: String(option.label || option.name || "").trim(),
        }))
        .filter((row) => Number.isFinite(row.id) && row.name);
      if (q) {
        rows = rows.filter((row) => row.name.toLowerCase().includes(q));
      }
      const start = (page - 1) * limit;
      return {
        data: rows.slice(start, start + limit),
        total: rows.length,
      };
    },
    [attributeOptions],
  );

  const getAttributeById = useCallback(
    async (id) => {
      const found = attributeOptions.find((option) => String(option.value) === String(id));
      if (!found) return null;
      return { id: Number(found.value), name: String(found.label || "") };
    },
    [attributeOptions],
  );

  const handleChange = (ids) => {
    const normalized = Array.isArray(ids)
      ? ids.map((value) => Number(value)).filter(Number.isFinite)
      : [];
    onSelectedAttributeIdsChange?.(normalized);
  };

  const selectedCount = Array.isArray(selectedAttributeIds) ? selectedAttributeIds.length : 0;

  return (
    <div className={`flex items-center gap-1.5 min-w-0 shrink-0 ${className}`}>
      <label className="text-[9px] font-bold uppercase tracking-widest text-slate-400 shrink-0 whitespace-nowrap">
        Attributes
      </label>
      <div
        className={compact ? "w-[162px] min-w-[162px] shrink-0" : "w-[220px] min-w-[200px] flex-1"}
        title={
          selectedCount > 0
            ? `${selectedCount} attribute${selectedCount === 1 ? "" : "s"} selected`
            : "Select attributes"
        }
      >
        <SearchableSelect
          multiple
          compactMulti
          showAllOption={false}
          value={selectedAttributeIds}
          onChange={handleChange}
          fetchService={fetchAttributes}
          getByIdService={getAttributeById}
          placeholder="Select attributes…"
          label=""
          variant="form"
          heightClass={compact ? "h-7" : "h-8"}
          dataKey="id"
          labelKey="name"
          usePortal
        />
      </div>
    </div>
  );
}
