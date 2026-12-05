# Item RM Master (RM Store — view only)

FG item → RM wires. **Source of truth is Engineering** table `eng_item_process` (`rm_items` + `is_approved`).

Full impact / what changed / what still uses the old table:  
[item-rm-from-eng-impact.md](./item-rm-from-eng-impact.md)

|               |                                                                             |
|---------------|-----------------------------------------------------------------------------|
| UI            | `/rmstore/dashboard/master/production`                                      |
| Permission    | `rm_production_master` (view)                                               |
| FE            | `modules/master/production/Page.js`                                         |
| BE            | `modules/production/` — list + get only                                     |
| API           | `POST /api/rmstore/production/list` · `/get` (+ ERP helpers)                |
| Table         | **`eng_item_process`** (read). Old `rmstore_master_production` not used here |

**CRUD on this screen**

| Action | Status |
|--------|--------|
| Create / Update / Approve / Delete | **Removed** — use Engineering → Prime Process Master |
| Read (list / get) | Yes |

**Consumers that read the same model**

- Issue Request mapping  
- In-Process Request (reassign FG / wire)  
- Coil Finder FG enrich  

**Do not** add or edit RM on this page. Change RM in Engineering; refresh this list to see it.
