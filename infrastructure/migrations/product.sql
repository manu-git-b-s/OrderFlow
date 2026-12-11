CREATE TABLE categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE
);
CREATE TABLE products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid NOT NULL REFERENCES categories(id),
  name text NOT NULL,
  description text NOT NULL,
  price integer NOT NULL CHECK (price BETWEEN 1 AND 200000),
  active boolean NOT NULL DEFAULT true
);
CREATE INDEX products_category ON products(category_id);
