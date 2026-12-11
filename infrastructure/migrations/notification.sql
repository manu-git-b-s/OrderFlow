CREATE TABLE notifications (
  order_id uuid PRIMARY KEY,
  user_id uuid NOT NULL,
  status text NOT NULL CHECK (status IN ('CONFIRMED','CANCELLED')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_customer_history ON notifications(user_id, created_at DESC);
