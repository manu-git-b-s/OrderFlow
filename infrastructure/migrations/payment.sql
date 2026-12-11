CREATE TABLE payments (
  order_id uuid PRIMARY KEY,
  user_id uuid NOT NULL,
  total integer NOT NULL CHECK (total > 0),
  status text NOT NULL CHECK(status IN ('COMPLETED','FAILED','REFUNDED')),
  created_at timestamptz NOT NULL DEFAULT now()
);
