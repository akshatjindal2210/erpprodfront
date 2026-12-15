# Production Entry — ADD / EDIT / DELETE test checklist

**Tables**
- Production Entry → `prod_entry` + live tray **`ims_tray_master`** + append-only **`prod_bin_tx_log`** + activity_logs
- Bin Management → editable **`prod_bin_transaction`** (register) + same **`prod_bin_tx_log`** history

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
- [ ] `prod_bin_transaction_log` gets PE row(s) (`source=production_entry`, `sourceref`=PE#; note = plain remark only).
- [ ] Editable register `prod_bin_transaction` **unchanged**.
- [ ] Activity Logs show **create**; `datec` / `userc` set.

### b) Edit qty 100 → 80 → tray net −20

- [ ] Edit OK to **80**; live stock −20 vs post-add.
- [ ] `prod_bin_transaction_log` gets PE delta (negative aqty/mqty for the −20).
- [ ] Activity Logs show **update**; `datee` / `usere` set.

### c) Edit qty 100 → 150 → tray +50

- [ ] Live stock +50 vs post-add.
- [ ] `prod_bin_transaction_log` gets PE delta (positive aqty/mqty for the +50).

### d) Edit only date/time

- [ ] Tray unchanged; times reload correctly.
- [ ] No new `prod_bin_tx_log` rows when bins/qty unchanged.

### e) Delete (hard) → tray back

- [ ] Reverse tray to pre-entry; row hard-deleted from `prod_entry`.
- [ ] Activity Logs show **delete**; `prod_bin_tx_log` gets reverse PE row(s).
- [ ] If tray cannot reverse (qty moved away), delete blocked.

### f) Bin Management (separate)

- [ ] Assign / transfer / relieve writes editable register **and** `prod_bin_tx_log`.
- [ ] Register delete removes register row but keeps history (+ delete log row).
