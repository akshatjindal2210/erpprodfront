"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSelector } from "react-redux";
import { fetchBoard, fetchCalendar, PLANNING_MODULE, MANPOWER_MODULE } from "@/apps/production/modules/job-card-board/board";
import { selectRole, selectUser } from "@/platform/store/slices/authSlice";

/**
 * Load Job Card Board / Calendar data.
 * @param {"board"|"calendar"} view
 */
export function useJobCardBoard(view = "board") {
  const isBoard = view !== "calendar";
  const permissionModule = isBoard ? PLANNING_MODULE : MANPOWER_MODULE;
  const user = useSelector(selectUser);
  const role = useSelector(selectRole);
  const attrKey = Array.isArray(user?.attribute_ids) ? user.attribute_ids.join(",") : "";
  const attrScope = useMemo(
    () => ({
      role: role || user?.type || "",
      attributeIds: attrKey ? attrKey.split(",").map(Number).filter((n) => n > 0) : [],
      attributeMachineScope: user?.attribute_machine_scope === true,
      permissionModule,
    }),
    [role, user?.type, attrKey, user?.attribute_machine_scope, permissionModule]
  );
  const [machines, setMachines] = useState([]);
  const [cards, setCards] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  /** @param {{ silent?: boolean }} [opts] — silent: no full-screen loader (keeps scroll). */
  const load = useCallback(async (opts = {}) => {
    const silent = opts?.silent === true;
    if (!silent) setLoading(true);
    setError("");
    try {
      if (isBoard) {
        const data = await fetchBoard(attrScope);
        setMachines(data.machines || []);
        setCards(data.cards || []);
      } else {
        const data = await fetchCalendar(attrScope);
        setMachines(data.machines || []);
        setCards(data.cards || []);
      }
    } catch (e) {
      setError(e?.message || "Failed to load.");
    } finally {
      if (!silent) setLoading(false);
    }
  }, [isBoard, attrScope]);

  useEffect(() => {
    load();
  }, [load]);

  return { machines, setMachines, cards, setCards, loading, error, load, isBoard };
}
