CREATE TABLE calendar_connection (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  iv TEXT NOT NULL,
  ciphertext TEXT NOT NULL
);
