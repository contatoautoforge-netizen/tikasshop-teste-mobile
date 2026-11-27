CREATE TABLE test_orders (
  request_key TEXT PRIMARY KEY,
  order_number TEXT NOT NULL UNIQUE,
  selection TEXT NOT NULL,
  total_cents INTEGER NOT NULL,
  method TEXT NOT NULL,
  installments INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
