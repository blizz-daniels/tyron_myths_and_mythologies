# Database status

No MySQL schema is implemented in the current offline-first vertical slice. Local saves are stored in the browser’s IndexedDB through `SaveRepository`.

The future database milestone will add version-controlled MySQL migrations for the tables named in the master brief, use InnoDB/UTF-8/foreign keys, and keep graphical assets outside the database. No production database credentials or schema claims exist yet.
