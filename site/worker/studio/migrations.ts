// Database schema, applied in order. Never edit a migration that has shipped:
// add a new one at the end instead.
//
// Money is stored as whole NPR (integers). Dates are AD "YYYY-MM-DD"; the
// dashboard shows them in BS. Times are 24-hour "HH:MM".

export const migrations: { id: number; name: string; sql: string[] }[] = [
  {
    id: 1,
    name: 'people, clients, bookings, events, crew',
    sql: [
      `CREATE TABLE IF NOT EXISTS people (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        phone TEXT,
        email TEXT UNIQUE COLLATE NOCASE,
        access TEXT NOT NULL DEFAULT 'none' CHECK (access IN ('owner', 'staff', 'none')),
        roles TEXT NOT NULL DEFAULT '[]',
        pay_type TEXT NOT NULL DEFAULT 'per_event' CHECK (pay_type IN ('salary', 'per_event', 'both')),
        monthly_salary INTEGER,
        event_rate INTEGER,
        active INTEGER NOT NULL DEFAULT 1,
        notes TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE TABLE IF NOT EXISTS clients (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        phone TEXT,
        email TEXT,
        address TEXT,
        source TEXT,
        notes TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE TABLE IF NOT EXISTS bookings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        client_id INTEGER NOT NULL REFERENCES clients(id),
        title TEXT NOT NULL,
        kind TEXT NOT NULL DEFAULT 'wedding' CHECK (kind IN ('wedding', 'prewedding', 'commercial', 'other')),
        package TEXT,
        side TEXT CHECK (side IN ('bride', 'groom', 'both')),
        total_price INTEGER,
        discount INTEGER,
        status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('tentative', 'confirmed', 'completed', 'cancelled')),
        notes TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE TABLE IF NOT EXISTS events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        date TEXT NOT NULL,
        call_time TEXT,
        end_time TEXT,
        venue TEXT,
        map_url TEXT,
        notes TEXT
      )`,
      `CREATE INDEX IF NOT EXISTS events_date ON events(date)`,
      `CREATE INDEX IF NOT EXISTS events_booking ON events(booking_id)`,
      `CREATE TABLE IF NOT EXISTS event_crew (
        event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
        person_id INTEGER NOT NULL REFERENCES people(id),
        role TEXT NOT NULL CHECK (role IN ('photographer', 'cinematographer', 'drone', 'editor')),
        fee INTEGER,
        PRIMARY KEY (event_id, person_id, role)
      )`,
      `CREATE INDEX IF NOT EXISTS event_crew_person ON event_crew(person_id)`,
    ],
  },
  {
    id: 2,
    name: 'finances: client payments, expenses, staff payments, monthly studio costs',
    sql: [
      // Money received from (or refunded to) a client for a booking.
      `CREATE TABLE IF NOT EXISTS payments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
        date TEXT NOT NULL,
        amount INTEGER NOT NULL CHECK (amount > 0),
        kind TEXT NOT NULL DEFAULT 'payment' CHECK (kind IN ('payment', 'refund')),
        method TEXT NOT NULL DEFAULT 'cash' CHECK (method IN ('cash', 'esewa', 'khalti', 'fonepay', 'bank', 'cheque', 'other')),
        note TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE INDEX IF NOT EXISTS payments_booking ON payments(booking_id)`,
      `CREATE INDEX IF NOT EXISTS payments_date ON payments(date)`,
      // One-off costs: for a booking (shoot expense) or for the studio (booking_id NULL).
      `CREATE TABLE IF NOT EXISTS expenses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        booking_id INTEGER REFERENCES bookings(id) ON DELETE CASCADE,
        date TEXT NOT NULL,
        amount INTEGER NOT NULL CHECK (amount > 0),
        category TEXT NOT NULL DEFAULT 'other',
        note TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE INDEX IF NOT EXISTS expenses_date ON expenses(date)`,
      // Money paid out to team members (salary, event fees, advances, bonuses).
      `CREATE TABLE IF NOT EXISTS staff_payments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        person_id INTEGER NOT NULL REFERENCES people(id),
        date TEXT NOT NULL,
        amount INTEGER NOT NULL CHECK (amount > 0),
        kind TEXT NOT NULL DEFAULT 'event' CHECK (kind IN ('salary', 'event', 'advance', 'bonus')),
        method TEXT NOT NULL DEFAULT 'cash',
        note TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE INDEX IF NOT EXISTS staff_payments_person ON staff_payments(person_id)`,
      // Costs that repeat every BS month (rent, internet, software…) between two dates.
      `CREATE TABLE IF NOT EXISTS studio_costs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'other',
        amount INTEGER NOT NULL CHECK (amount > 0),
        start_date TEXT NOT NULL,
        end_date TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      // Salary counts from this month (BS) onwards.
      `ALTER TABLE people ADD COLUMN salary_since TEXT`,
    ],
  },
  {
    id: 3,
    name: 'deliverables: edited photos, films, albums and commercial work per booking',
    sql: [
      `CREATE TABLE IF NOT EXISTS deliverables (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
        kind TEXT NOT NULL DEFAULT 'photos' CHECK (kind IN ('photos', 'film', 'physical', 'commercial')),
        title TEXT NOT NULL,
        due_date TEXT,
        assignee_id INTEGER REFERENCES people(id) ON DELETE SET NULL,
        status TEXT NOT NULL DEFAULT 'not_started' CHECK (status IN ('not_started', 'editing', 'client_review', 'delivered')),
        delivered_on TEXT,
        link TEXT,
        notes TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE INDEX IF NOT EXISTS deliverables_booking ON deliverables(booking_id)`,
      `CREATE INDEX IF NOT EXISTS deliverables_assignee ON deliverables(assignee_id)`,
      `CREATE INDEX IF NOT EXISTS deliverables_due ON deliverables(due_date)`,
    ],
  },
  {
    id: 4,
    name: 'leads: website inquiries and date checks, New → Quoted → Booked / Lost',
    sql: [
      `CREATE TABLE IF NOT EXISTS leads (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        form TEXT NOT NULL DEFAULT 'manual' CHECK (form IN ('wedding', 'commercial', 'check', 'manual')),
        name TEXT,
        phone TEXT,
        email TEXT,
        reply_via TEXT,
        heard_from TEXT,
        package TEXT,
        budget TEXT,
        venue TEXT,
        message TEXT,
        -- [{ "name": "Wedding", "text": "12 Mangsir 2083", "date": "2026-11-28" | null }]
        events TEXT NOT NULL DEFAULT '[]',
        -- first requested date (AD), for sorting and the availability check
        event_date TEXT,
        -- every answer from the website form, as sent
        details TEXT NOT NULL DEFAULT '{}',
        status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'quoted', 'booked', 'lost')),
        quote INTEGER,
        follow_up TEXT,
        lost_reason TEXT,
        notes TEXT,
        booking_id INTEGER REFERENCES bookings(id) ON DELETE SET NULL,
        ip_hash TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE INDEX IF NOT EXISTS leads_status ON leads(status)`,
      `CREATE INDEX IF NOT EXISTS leads_created ON leads(created_at)`,
      `CREATE INDEX IF NOT EXISTS leads_ip ON leads(ip_hash, created_at)`,
    ],
  },
  {
    id: 5,
    name: 'photo uploads to the website (one row per GitHub commit)',
    sql: [
      `CREATE TABLE IF NOT EXISTS uploads (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        person_id INTEGER REFERENCES people(id) ON DELETE SET NULL,
        collection TEXT NOT NULL,
        slug TEXT NOT NULL,
        title TEXT,
        photo_count INTEGER NOT NULL,
        commit_sha TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
    ],
  },
  {
    id: 6,
    name: 'per-event pay by booking type',
    sql: [
      // {"wedding": 6000, "prewedding": 4000, "commercial": 5000}; event_rate stays the default.
      `ALTER TABLE people ADD COLUMN kind_rates TEXT NOT NULL DEFAULT '{}'`,
    ],
  },
];
