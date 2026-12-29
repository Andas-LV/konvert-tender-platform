-- Схема тендерной площадки. Применяется скриптом scripts/migrate.ts.

CREATE TABLE companies (
  id          serial PRIMARY KEY,
  name        text NOT NULL,
  bin         text NOT NULL UNIQUE CHECK (bin ~ '^[0-9]{12}$'),
  phone       text NOT NULL DEFAULT '',
  status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  status_note text NOT NULL DEFAULT '',
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE users (
  id            serial PRIMARY KEY,
  email         text NOT NULL UNIQUE CHECK (email = lower(email)),
  full_name     text NOT NULL,
  role          text NOT NULL CHECK (role IN ('admin','buyer','approver','supplier')),
  password_hash text NOT NULL,
  company_id    int REFERENCES companies(id),
  is_active     boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  -- компания есть у поставщика и только у него
  CHECK ((role = 'supplier') = (company_id IS NOT NULL))
);

CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  user_id    int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);

CREATE TABLE tenders (
  id              serial PRIMARY KEY,
  title           text NOT NULL,
  category        text NOT NULL,
  description     text NOT NULL,
  delivery_place  text NOT NULL,
  payment_terms   text NOT NULL,
  budget          numeric(14,2) NOT NULL CHECK (budget > 0),
  deadline        timestamptz NOT NULL,
  weight_price    int NOT NULL CHECK (weight_price BETWEEN 0 AND 100),
  weight_delivery int NOT NULL CHECK (weight_delivery BETWEEN 0 AND 100),
  weight_warranty int NOT NULL CHECK (weight_warranty BETWEEN 0 AND 100),
  -- Этап «оценка» в базе не хранится: это published с истёкшим сроком (см. tender_phase)
  status          text NOT NULL DEFAULT 'draft'
                  CHECK (status IN ('draft','published','approval','awarded','failed','cancelled')),
  buyer_id        int NOT NULL REFERENCES users(id),
  approver_id     int REFERENCES users(id),
  winner_bid_id   int,
  award_reason    text NOT NULL DEFAULT '',
  return_note     text NOT NULL DEFAULT '',
  close_reason    text NOT NULL DEFAULT '',
  created_at      timestamptz NOT NULL DEFAULT now(),
  published_at    timestamptz,
  finished_at     timestamptz,
  CHECK (weight_price + weight_delivery + weight_warranty = 100)
);

CREATE TABLE tender_items (
  id        serial PRIMARY KEY,
  tender_id int NOT NULL REFERENCES tenders(id) ON DELETE CASCADE,
  position  int NOT NULL,
  name      text NOT NULL,
  quantity  numeric(12,3) NOT NULL CHECK (quantity > 0),
  unit      text NOT NULL
);

CREATE TABLE bids (
  id               serial PRIMARY KEY,
  tender_id        int NOT NULL REFERENCES tenders(id),
  company_id       int NOT NULL REFERENCES companies(id),
  user_id          int NOT NULL REFERENCES users(id),
  delivery_days    int NOT NULL CHECK (delivery_days BETWEEN 1 AND 730),
  warranty_months  int NOT NULL CHECK (warranty_months BETWEEN 0 AND 120),
  comment          text NOT NULL DEFAULT '',
  total            numeric(16,2) NOT NULL CHECK (total > 0),
  status           text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','withdrawn','rejected')),
  rejection_reason text NOT NULL DEFAULT '',
  submitted_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tender_id, company_id),
  UNIQUE (id, tender_id)
);

-- победителем может стать только предложение этого же тендера
ALTER TABLE tenders ADD FOREIGN KEY (winner_bid_id, id) REFERENCES bids(id, tender_id);

CREATE TABLE bid_items (
  bid_id  int NOT NULL REFERENCES bids(id) ON DELETE CASCADE,
  item_id int NOT NULL REFERENCES tender_items(id),
  price   numeric(14,2) NOT NULL CHECK (price > 0),
  PRIMARY KEY (bid_id, item_id)
);

CREATE TABLE questions (
  id          serial PRIMARY KEY,
  tender_id   int NOT NULL REFERENCES tenders(id),
  company_id  int NOT NULL REFERENCES companies(id),
  question    text NOT NULL,
  answer      text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  answered_at timestamptz
);

-- Файлы лежат в базе: один контейнер с данными, одна резервная копия.
CREATE TABLE files (
  id         serial PRIMARY KEY,
  tender_id  int NOT NULL REFERENCES tenders(id) ON DELETE CASCADE,
  bid_id     int REFERENCES bids(id) ON DELETE CASCADE,
  name       text NOT NULL,
  mime       text NOT NULL,
  size       int NOT NULL,
  data       bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE notifications (
  id         serial PRIMARY KEY,
  user_id    int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text       text NOT NULL,
  link       text NOT NULL,
  is_read    boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE audit_log (
  id         serial PRIMARY KEY,
  tender_id  int REFERENCES tenders(id) ON DELETE CASCADE,
  user_id    int REFERENCES users(id),
  action     text NOT NULL,
  details    text NOT NULL DEFAULT '',
  -- true: до вскрытия конвертов автор и детали скрыты
  sealed     boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX ON tenders (status, deadline);
CREATE INDEX ON bids (company_id);
CREATE INDEX ON notifications (user_id, is_read);
CREATE INDEX ON audit_log (tender_id);

-- Единственное место, где определяется текущий этап тендера.
CREATE FUNCTION tender_phase(status text, deadline timestamptz) RETURNS text
LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN status = 'published' AND deadline <= now() THEN 'evaluation' ELSE status END
$$;
