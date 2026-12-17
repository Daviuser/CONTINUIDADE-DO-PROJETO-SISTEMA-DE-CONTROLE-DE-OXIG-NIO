BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TYPE "StockOperation" ADD VALUE 'SUBSTITUICAO_DOMICILIAR';
ALTER TABLE "Patient"
  ADD COLUMN "cylinderP" INTEGER NOT NULL DEFAULT 0 CHECK ("cylinderP" >= 0),
  ADD COLUMN "cylinderM" INTEGER NOT NULL DEFAULT 0 CHECK ("cylinderM" >= 0),
  ADD COLUMN "cylinderG" INTEGER NOT NULL DEFAULT 0 CHECK ("cylinderG" >= 0);

-- Preservar os cadastros. Só incorporar o histórico se houver saldo para
-- todos os vínculos da categoria, sem escolher arbitrariamente pacientes.
LOCK TABLE "StockMovement", "StockBalance" IN SHARE MODE;
WITH candidates AS (
  SELECT p.id, t.id AS type_id, t.size,
    CASE WHEN p."cylinderSize" = t.size THEN p."cylinderQty" ELSE 0 END AS registered,
    SUM(CASE m.operation WHEN 'ENTREGA_DOMICILIAR' THEN m.quantity
        WHEN 'RECOLHIMENTO_DOMICILIAR' THEN -m.quantity ELSE 0 END) AS net
  FROM "Patient" p CROSS JOIN "CylinderType" t
  LEFT JOIN "StockMovement" m ON m."patientId" = p.id AND m."cylinderTypeId" = t.id
    AND m.status = 'CONFIRMADA' AND m."reversalOfId" IS NULL
  GROUP BY p.id, t.id
), reconciled AS (
  SELECT c.id, c.size,
    CASE WHEN SUM(GREATEST(0, registered, net)) OVER (PARTITION BY c.size) <= COALESCE(b.quantity, 0)
      THEN GREATEST(0, registered, net) ELSE registered END AS qty
  FROM candidates c
  LEFT JOIN "StockBalance" b ON b."cylinderTypeId" = c.type_id AND b.condition = 'CHEIO'
    AND b."locationId" = (SELECT id FROM "Location" WHERE code = 'DOMICILIO')
), totals AS (
  SELECT id,
    MAX(qty) FILTER (WHERE size = 'P') AS P,
    MAX(qty) FILTER (WHERE size = 'M') AS M,
    MAX(qty) FILTER (WHERE size = 'G') AS G
  FROM reconciled GROUP BY id
)
UPDATE "Patient" p SET
  "cylinderP" = GREATEST(0, totals.P, CASE WHEN p."cylinderSize" = 'P' THEN p."cylinderQty" END),
  "cylinderM" = GREATEST(0, totals.M, CASE WHEN p."cylinderSize" = 'M' THEN p."cylinderQty" END),
  "cylinderG" = GREATEST(0, totals.G, CASE WHEN p."cylinderSize" = 'G' THEN p."cylinderQty" END)
FROM totals WHERE totals.id = p.id;
COMMIT;
