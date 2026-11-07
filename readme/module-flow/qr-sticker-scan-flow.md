# QR sticker scan flow (print → panel → outside)

**One idea:** sticker QR mein **public URL** encode hoti hai. Bahar phone camera se scan → browser woh URL kholta hai. Panel (laser / in-app camera) pe scan → app pehle URL strip karti hai, phir sirf **value** (UID / short `?param=`) handlers ko deti hai.

```
PRINT (backend)                    SCAN OUTSIDE                 SCAN IN PANEL
───────────────                    ────────────                 ─────────────
box_qr_public_base_url             phone camera                 laser / phone QR overlay
        │                          opens full URL               resolveInAppScanValue()
        ▼                                  │                            │
withPublicBase(?params)                    ▼                            ▼
        │                          https://…/stock_docs?…        UID / QC|… / ?box_no_uid=
        ▼                          (external page)               → parse* / extract*
QRCode.toDataURL(payload)                                       → module API
```

| Scan kahan | QR mein kya hai | Result |
|------------|-----------------|--------|
| **Bahar** (phone camera) | Full URL | Browser → public page (default `https://jflindia.com/stock_docs?…`) |
| **Panel** (laser / in-app QR) | Same full URL | `resolveInAppScanValue` → value only → Store In / Out / MRN / Tray / … |

Config: **Settings → App Configuration → IMS → QR public lookup URL** (`box_qr_public_base_url`). Empty/invalid → QR mein plain UID hi print hota hai (URL nahi).

---

## 1. Config — base URL kahan se aati hai

`backend/src/apps/ims/lib/config/app.config.js`

```16:16:backend/src/apps/ims/lib/config/app.config.js
  BOX_QR_PUBLIC_BASE_URL: "box_qr_public_base_url",
```

```57:63:backend/src/apps/ims/lib/config/app.config.js
  {
    key: IMS_APP_CONFIG_KEYS.BOX_QR_PUBLIC_BASE_URL,
    scope: "ims",
    section: "application",
    label: "QR public lookup URL",
    value_type: "url",
    description: "Public page for printed QRs (e.g. https://jflindia.com/stock_docs). Leave empty to encode plain IDs only.",
  },
```

```90:90:backend/src/apps/ims/lib/config/app.config.js
  [IMS_APP_CONFIG_KEYS.BOX_QR_PUBLIC_BASE_URL]: "https://jflindia.com/stock_docs",
```

- DB key: `box_qr_public_base_url` (env `PUBLIC_QR_*` nahi).
- Seed default: `https://jflindia.com/stock_docs`.
- Ye page **ERP repo ke bahar** hai — public stock lookup.

---

## 2. Print — backend URL (ya plain) banata hai

Core file: `backend/src/apps/core/lib/utils/qr/publicQrUrl.js`

### 2.1 `withPublicBase` — shared builder

```4:26:backend/src/apps/core/lib/utils/qr/publicQrUrl.js
export async function withPublicBase(params, plainFallback = "") {
  const plain = String(plainFallback ?? "").trim();
  try {
    let base = String((await getAppConfigValue(APP_CONFIG_KEYS.BOX_QR_PUBLIC_BASE_URL)) ?? "").trim();
    if (!base || !/^https?:\/\//i.test(base)) return plain;

    base = base.replace(/[?&]+$/, "").replace(/\/+$/, "");
    new URL(base);

    const search = new URLSearchParams();
    for (const [key, raw] of Object.entries(params || {})) {
      const val = raw != null ? String(raw).trim() : "";
      if (val) search.set(key, val);
    }
    if (![...search.keys()].length) return plain;

    const url = `${base}${base.includes("?") ? "&" : "?"}${search.toString()}`;
    new URL(url);
    return url;
  } catch {
    return plain;
  }
}
```

| Step | Kya hota hai |
|------|----------------|
| Base empty / not `http(s)` | `plainFallback` return (sirf UID) |
| Base OK | `base?key=value&…` full URL |
| Invalid URL / error | plain fallback |

### 2.2 Entity resolvers — kaunsa query param

```28:86:backend/src/apps/core/lib/utils/qr/publicQrUrl.js
/** IMS sticker → `?box_no_uid=…&id=…` */
export async function resolveStickerQrPayload(sticker = {}) { … }

/** Forwarding note → `?fuid=…` */
export async function resolveForwardingNoteQrPayload(note = {}) { … }

/** RM coil sticker → `?coil_no_uid=…` */
export async function resolveRmCoilQrPayload(row = {}) { … }

/** RM QC sticker → `?qc=…` (uid). Legacy plain form was `QC|{uid}`. */
export async function resolveRmQcQrPayload(row = {}) { … }

/** Engineering machine → `?machine_no=…` */
export async function resolveMachineQrPayload(row = {}) { … }

/** IMS tray → `?tray_code=…&id=…` */
export async function resolveTrayQrPayload(row = {}) { … }
```

| Type | Public URL query | Plain fallback (base off) |
|------|------------------|---------------------------|
| IMS box sticker | `?box_no_uid=…&id=…` | `box_no_uid` ya `box_uid` |
| Forwarding note | `?fuid=…` | `fuid` |
| RM coil | `?coil_no_uid=…` | coil UID |
| RM QC | `?qc=…` | `QC\|{uid}` |
| Tray | `?tray_code=…&id=…` | tray code / id |
| Machine | `?machine_no=…` | machine number |
| Location (IMS/RM) | **URL nahi** — plain `location_no` | same |
| Gate pass (HRMS) | **alag** — ERP path `/hrms/dashboard/gate-pass/{id}` | (origin + id) |

**Example (base on):**  
`https://jflindia.com/stock_docs?box_no_uid=2026-ABC&id=123`

### 2.3 QR image mein payload kaise jata hai

**IMS packing sticker** — `helper.js` → `buildStickerCardHtml`:

```167:173:backend/src/apps/core/lib/utils/helper/helper.js
export const buildStickerCardHtml = async (sticker) => {
  const company = await getStickerCompanyInfo();
  const qrObject = await resolveStickerQrPayload(sticker);

  let qrUrl = "";
  try {
    qrUrl = await QRCode.toDataURL(qrObject, { width: 240, margin: 0, color: { dark: "#000000", light: "#ffffff" } });
```

- `qrObject` = full URL **ya** plain UID.
- `QRCode.toDataURL(qrObject)` = woh string QR PNG mein encode.

**RM coil / QC** — `coilStickerDesign.js`:

```479:482:backend/src/apps/rmstore/lib/sticker/coilStickerDesign.js
async function buildCard(row) {
  const isQc = row.is_qc === true || String(row.sticker_kind || "").toLowerCase() === "qc";
  const uid = text(row.coil_no_uid || row.box_no_uid || row.coil_uid);
  const qrPayload = isQc ? await resolveRmQcQrPayload({ coil_no_uid: uid }) : await resolveRmCoilQrPayload({ coil_no_uid: uid });
```

**Tray** — API `POST …/trays/qr-payloads` → `resolveTrayQrPayload` → FE `trayQrLabel.js` print.  
**Machine** — API machine QR → `resolveMachineQrPayload` → `MachineQRDrawer` / `machineQrLabel.js`.

Print ke baad sticker pe jo QR dikhta hai, uske andar **string** = URL (ya plain). Camera / laser wahi string padhte hain.

---

## 3. Panel scan — URL → value

### 3.1 Dono scanners pehle strip karte hain

**Laser** (`useLaserScanCapture.js`):

```245:248:frontend/src/platform/hooks/scan/useLaserScanCapture.js
  const onLaserScanned = useCallback(
    (raw, { fromCommitKey = false } = {}) => {
      // Stickers → value (or short ?param=); e-invoice / bill → full payload (no first-line cut).
      const code = resolveInAppScanValue(raw);
```

**In-app camera** (`useHtml5QrScanner.js`):

```130:132:frontend/src/platform/hooks/scan/useHtml5QrScanner.js
    const handleDecoded = (text) => {
      // Public sticker QR is a URL for outside cameras; in-app we only pass the value.
      const normalized = resolveInAppScanValue(text);
```

Isliye panel pe snackbar / handlers ko **full URL nahi**, strip ke baad ki value milti hai.

### 3.2 `resolveInAppScanValue` — line-by-line logic

File: `frontend/src/platform/utils/global/publicQrScanValue.js`

```1:7:frontend/src/platform/utils/global/publicQrScanValue.js
/**
 * Stickers encode a public URL so phone cameras outside the app open a page.
 * Inside the app (laser / in-app QR), strip the https host — keep only the value
 * (or a short `?param=` form IMS parsers / detectQrType still understand).
 *
 * Print / generate: keep using `withPublicBase` / resolve*QrPayload (full URL).
 */
```

| Code block | Behaviour |
|------------|-----------|
| Bill / e-invoice JWT-base64 detect | **Strip mat karo** — poora payload Gate Entry ke liye |
| Control chars + first line | HID laser CR/LF clean |
| Already `QC\|…` | Normalize `QC\|{uid}` |
| Not URL-like | As-is return (plain UID typed/scanned) |
| `?qc=` / legacy `kind=qc` | → `QC\|{uid}` |
| `?coil_no_uid=` | → plain coil UID |
| `?location_no=` | → uppercase location |
| `?tray_code=` (+ optional `id`) | → short `?tray_code=…&id=…` |
| `?box_no_uid=` / `id=` | → short `?box_no_uid=…&id=…` |
| `?machine_no=` | → plain machine number |
| `?fuid=` | → `?fuid=…` |
| Unknown URL | leave as-is |

Core strip function:

```44:129:frontend/src/platform/utils/global/publicQrScanValue.js
export function resolveInAppScanValue(rawValue) {
  if (looksLikeBillPayload(rawValue)) {
    return normalizeBillScanInput(rawValue);
  }
  // … trim first line …
  // … QC| already …
  // … detect URL / query …
  // qc → QC|{uid}
  // coil_no_uid → plain uid
  // location_no → UPPER
  // tray → ?tray_code=&id=
  // box → ?box_no_uid=&id=
  // machine_no → plain
  // fuid → ?fuid=
  return trimmed; // unknown URL fallback
}
```

**Panel example**

| Laser/camera raw | After `resolveInAppScanValue` |
|------------------|-------------------------------|
| `https://jflindia.com/stock_docs?box_no_uid=2026-A&id=9` | `?box_no_uid=2026-A&id=9` |
| `https://…?coil_no_uid=4111_1` | `4111_1` |
| `https://…?qc=4111_1` | `QC\|4111_1` |
| `https://…?fuid=5001` | `?fuid=5001` |
| `https://…?machine_no=M-12` | `M-12` |
| Plain `2026-A` (base was empty at print) | `2026-A` |

### 3.3 Value → module parse → API

Strip ke baad feature parsers:

| App | File | Function | Output |
|-----|------|----------|--------|
| IMS box | `ims/lib/helpers/qrScan.js` | `parseStickerScan` | `{ box_no_uid, box_uid }` |
| IMS type | same | `detectQrType` | `box` / `fn` / `tray` / `location` |
| IMS tray | same + `trayHelper.js` | `resolveTrayScanCode` / `parseTrayScanForApi` | tray id/code |
| RM coil | `rmstore/lib/helpers/qrScan.js` | `extractCoilUid` | coil UID |
| RM QC | same | `extractQcStickerUid` | QC uid |
| Gate pass | `hrms/lib/gatePassUtils.js` | `extractGatePassIdFromScan` | gate pass id |

Phir module modal / drawer API call (Store In, Store Out, MRN approve, Manage Tray, Coil Finder, …).

**Laser incomplete buffer** (lambi URL / JWT mid-stream):  
`ims/lib/helpers/qrScan.js` → `scanBufferLooksIncomplete` — known query key + min length aane tak wait; Enter pe sticker URL commit.

---

## 4. Outside scan — URL as-is

Phone camera ERP strip **nahi** chalati.

1. QR decode → full string = `https://jflindia.com/stock_docs?box_no_uid=…&id=…`
2. Camera “open link” → browser public page.
3. Us page pe query params se stock lookup (ERP frontend route nahi).

| Sticker | Outside result |
|---------|----------------|
| Box / coil / QC / tray / machine / FN | Public `stock_docs?…` (ya configured base) |
| Location | Plain text `LOCATION_NO` — koi URL nahi |
| Gate pass | `{appOrigin}/hrms/dashboard/gate-pass/{id}` → ERP Gate Pass view page |

---

## 5. End-to-end (ek sticker)

### A. Print

1. User Packing / MRN / Tray / Machine se sticker print.
2. Backend `resolve*QrPayload` → `withPublicBase`.
3. Config base set → QR string = full URL; warna plain UID.
4. `QRCode.toDataURL(payload)` → sticker HTML/PDF pe QR image.

### B. Panel pe scan (Store In / Out / MRN / …)

1. Device settings: laser **ya** phone QR (`useDeviceScanSettings`).
2. Scan → raw URL string.
3. `resolveInAppScanValue(raw)` → value / short query.
4. `parseStickerScan` / `extractCoilUid` / … → entity keys.
5. Module API → transaction / snackbar (`Scanned: …`).

### C. Bahar phone se scan

1. Same sticker QR.
2. Camera URL kholti hai.
3. Public stock_docs (ya gate-pass ERP page).
4. Panel parsers / IMS Store In yahan involve nahi.

---

## 6. File index

| Role | Path |
|------|------|
| Public URL builder | `backend/src/apps/core/lib/utils/qr/publicQrUrl.js` |
| Config key + seed | `backend/src/apps/ims/lib/config/app.config.js` |
| IMS sticker HTML + QR | `backend/src/apps/core/lib/utils/helper/helper.js` (`buildStickerCardHtml`) |
| RM coil/QC QR | `backend/src/apps/rmstore/lib/sticker/coilStickerDesign.js` |
| Tray QR API | `backend/src/apps/ims/modules/tray/controllers/trayMaster.controller.js` |
| Machine QR API | `backend/src/apps/engineering/modules/machine-master/controllers/machineMaster.controller.js` |
| **Panel strip** | `frontend/src/platform/utils/global/publicQrScanValue.js` |
| Laser | `frontend/src/platform/hooks/scan/useLaserScanCapture.js` |
| Camera | `frontend/src/platform/hooks/scan/useHtml5QrScanner.js` |
| IMS parse | `frontend/src/apps/ims/lib/helpers/qrScan.js` |
| RM parse | `frontend/src/apps/rmstore/lib/helpers/qrScan.js` |
| Release note | `frontend/readme/version-notes/v4.4.2.md` |

---

## 7. Quick rules

1. **Print = URL (agar base set)** — bahar wale ke liye.
2. **Panel = hamesha strip** — laser + camera dono `resolveInAppScanValue`.
3. **Base empty** = QR mein plain value; panel/bahar dono pe same plain text.
4. **Location QR** public URL use nahi karti.
5. **Bill / e-invoice QR** strip nahi hoti — alag Gate Entry path.
6. **Ek hi sticker, do behaviours** — content same URL; difference sirf scanner context (phone OS vs ERP hooks).
