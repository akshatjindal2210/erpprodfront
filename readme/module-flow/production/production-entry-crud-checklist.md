# Production Entry — ADD / EDIT / DELETE test checklist

**Tables**
- Production Entry → `prod_entry` + `prod_entry_log` + live tray **`ims_tray_master`**
- Bin Management → **`prod_bin_transaction`** (register) + tray actions on that page

Stock here means tray live qty (`ims_tray_master`: `aqty − mqty`).

## Setup

1. Use a JC/stage that requires bins (START assign / MID transfer / END relieve).
2. Note starting live qty on the output (and input) tray(s).
3. Prefer a dedicated test bin so other movements do not interfere.

---

## Cases

### a) Add qty 100 → tray +100

- [ ] Create entry with OK qty **100** and required bins.
- [ ] `prod_entry` has `inbin`/`outbin`; live tray moves.
- [ ] `prod_bin_transaction` **unchanged** by this create.
- [ ] Entry log **create**; `datec` / `userc` set.

### b) Edit qty 100 → 80 → tray net −20

- [ ] Edit OK to **80**; live stock −20 vs post-add.
- [ ] `prod_bin_transaction` unchanged.
- [ ] Entry log **update**; `datee` / `usere` set.

### c) Edit qty 100 → 150 → tray +50

- [ ] Live stock +50 vs post-add.
- [ ] No `prod_bin_transaction` rows from PE.

### d) Edit only date/time

- [ ] Tray unchanged; times reload correctly.

### e) Delete (hard) → tray back

- [ ] Reverse tray to pre-entry; row hard-deleted from `prod_entry`.
- [ ] Log **delete** kept; `prod_bin_transaction` unchanged.
- [ ] If tray cannot reverse (qty moved away), delete blocked.

### f) Bin Management (separate)

- [ ] Assign / transfer / relieve on Bin Management writes `prod_bin_transaction`.
