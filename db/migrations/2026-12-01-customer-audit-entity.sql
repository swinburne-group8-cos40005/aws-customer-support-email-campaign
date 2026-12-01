-- Adds 'customer' to audit_logs.entity_type for the customer directory
-- CRUD endpoints (docs/api-contract.md §2.4).
--
-- Fresh environments get this from db/schema.sql; this file upgrades an
-- existing database without re-running the destructive bootstrap script.
-- The constraint was created inline on the column, so PostgreSQL named it
-- audit_logs_entity_type_check.

BEGIN;

ALTER TABLE audit_logs
    DROP CONSTRAINT IF EXISTS audit_logs_entity_type_check;

ALTER TABLE audit_logs
    ADD CONSTRAINT audit_logs_entity_type_check CHECK (
        entity_type IN (
            'campaign',
            'template',
            'segment',
            'customer',
            'customer_preference'
        )
    );

COMMIT;
