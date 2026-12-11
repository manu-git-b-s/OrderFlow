CREATE TABLE stock (
  product_id uuid PRIMARY KEY,
  available integer NOT NULL CHECK (available >= 0)
);
CREATE TABLE reservations (
  order_id uuid PRIMARY KEY,
  items jsonb NOT NULL,
  status text NOT NULL CHECK(status IN ('RESERVED','FAILED','RELEASED','COMMITTED'))
);
