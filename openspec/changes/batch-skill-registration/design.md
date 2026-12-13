# Design

Batch registration is an additive extension of the existing singular Skill lifecycle. The server accepts either the existing object shape or a bounded top-level array on the same endpoints. The application layer remains authoritative for validation, idempotency, and rollback.

Each batch is preflighted before writes. Duplicate names inside a batch are rejected. An existing entry with the same digest is an idempotent no-op; an existing entry with a different digest is a stable conflict and must use the singular update operation. New entries are copied sequentially into the controlled Global or Session namespace. On failure, only entries created by that batch are removed from the controlled source, metadata index, and Session binding store.

Session removal snapshots metadata and removes the metadata entry before deleting the controlled directory. If metadata deletion fails, the controlled directory is left untouched; if directory deletion fails, the snapshot is restored. Session refresh also removes metadata whose controlled directory was externally deleted, and session cleanup still calls the session-wide metadata deletion as a final reconciliation step.

The Runtime Tool exposes `register_many` and `add_many` with the same explicit scope and permission rules as singular mutations. Existing singular operations remain compatible.
