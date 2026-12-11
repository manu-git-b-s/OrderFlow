CREATE TABLE orders (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL,
  idempotency_key uuid NOT NULL,
  simulation text NOT NULL,
  items jsonb NOT NULL,
  total integer NOT NULL CHECK (total > 0),
  status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','AWAITING_PAYMENT','CANCELLING','CONFIRMED','CANCELLED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id, idempotency_key)
);
CREATE INDEX orders_customer_history ON orders(user_id, created_at DESC);
