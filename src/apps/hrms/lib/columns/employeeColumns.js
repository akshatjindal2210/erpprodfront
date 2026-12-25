import { hrmsApproveCell, hrmsEmpCodeCell, hrmsEmpty, hrmsMachineStatusCell, hrmsNameCell, hrmsTimeCell } from "./hrmsListCells";
import EmployeePhotoThumb from "@/apps/hrms/modules/employee/EmployeePhotoThumb";

export const EMPLOYEE_HEADERS = [
  ["Emp Code", "emp_code", hrmsEmpCodeCell, { fixed: true, width: "100px" }],
  [
    "Photo",
    "photo",
    (_, row) => <EmployeePhotoThumb row={row} />,
    {
      width: "34px", // table stretches columns on wide screens → ~50px there, so the photo sits with little side space
      cellClass: "!p-0 align-middle",
      sortable: false,
      copyValue: () => "",
      export: false,
      // Card view title: photo + code + name.
      cardRender: (_, row) => (
        <span className="flex items-center gap-3 min-w-0">
          <EmployeePhotoThumb row={row} variant="card" />
          <span className="min-w-0">
            <span className="block font-mono text-indigo-600 text-xs">{row?.emp_code || "—"}</span>
            <span className="block text-sm font-black text-slate-800">{row?.emp_name || "—"}</span>
          </span>
        </span>
      ),
    },
  ],
  ["Name", "emp_name", hrmsNameCell, { width: "160px" }],
  ["Department", "deptname", hrmsEmpty, { width: "160px" }],
  ["Branch", "brcode", hrmsEmpty, { width: "80px" }],
  ["In Time", "emp_intime_display", hrmsTimeCell, { width: "90px" }],
  ["Out Time", "emp_outtime_display", hrmsTimeCell, { width: "90px" }],
  ["Status", "pauthorise", hrmsApproveCell, { width: "110px" }],
  ["Machine", "machine_status", hrmsMachineStatusCell, { width: "110px" }],
  ["OT Allow", "ot_allow", hrmsEmpty, { width: "80px" }],
];
/** ERP list fields — modal uses same keys, each shown once. */
export const EMPLOYEE_DETAIL_FIELDS = [
  ["Emp Code", "emp_code"],
  ["Name", "emp_name"],
  ["Branch", "brcode"],
  ["Dept Code", "deptcode"],
  ["Department", "deptname"],
  ["In Time", "emp_intime_display"],
  ["Out Time", "emp_outtime_display"],
  ["Calc OT Alw1", "calc_ot_alw1"],
  ["OT Alw2 Less", "ot_alw2_less"],
  ["Lrd Code", "lrdcode"],
  ["OT Allow", "ot_allow"],
  ["Status", "pauthorise"],
  ["Machine", "machine_status"],
  ["Stop OT Sun", "stop_ot_calc_except_sund"],
];

export const EMPLOYEE_LABELS = Object.fromEntries(
  EMPLOYEE_DETAIL_FIELDS.map(([label, key]) => [key, label])
);
