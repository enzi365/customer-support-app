import "server-only";
import path from "node:path";
import Database from "better-sqlite3";

export type Role = "customer" | "agent" | "admin";

export type User = {
  id: number;
  name: string;
  email: string;
  role: Role;
  created_at: string;
};

export type TicketStatus = "open" | "escalated" | "resolved";
export type ResolutionOutcome = "solved" | "incomplete";
export type AuthorRole = "customer" | "bot" | "agent";
export type AgentFlag = "knowledge_gap" | "out_of_scope";
export type RefusalKind = "in_scope_gap" | "out_of_scope";
export type AnswerSource = "docs" | "resolutions" | "mixed" | "none";

export type Ticket = {
  id: number;
  customer_id: number;
  status: TicketStatus;
  agent_id: number | null;
  agent_flag: AgentFlag | null;
  gap_note: string | null;
  resolution_outcome: ResolutionOutcome | null;
  created_at: string;
  resolved_at: string | null;
};

export type Message = {
  id: number;
  ticket_id: number;
  author_role: AuthorRole;
  author_id: number | null;
  content: string;
  refusal_kind: RefusalKind | null;
  answer_source: AnswerSource | null;
  retrieved_chunks: string | null;
  created_at: string;
};

export type Resolution = {
  id: number;
  ticket_id: number;
  agent_id: number;
  content: string;
  created_at: string;
  embedded_to_chroma: number;
};

const dbPath = path.join(process.cwd(), "data", "app.db");
const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

const CURRENT_SCHEMA_VERSION = 4;

function runMigrations() {
  const current = db.pragma("user_version", { simple: true }) as number;

  if (current < 1) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        role TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS tickets (
        id INTEGER PRIMARY KEY,
        customer_id INTEGER NOT NULL,
        question TEXT,
        bot_answer TEXT,
        bot_refused INTEGER NOT NULL DEFAULT 0,
        retrieved_chunks TEXT,
        status TEXT NOT NULL DEFAULT 'open',
        agent_id INTEGER,
        is_known_gap INTEGER NOT NULL DEFAULT 0,
        gap_note TEXT,
        created_at TEXT NOT NULL,
        resolved_at TEXT,
        FOREIGN KEY (customer_id) REFERENCES users(id),
        FOREIGN KEY (agent_id) REFERENCES users(id)
      );

      CREATE TABLE IF NOT EXISTS resolutions (
        id INTEGER PRIMARY KEY,
        ticket_id INTEGER UNIQUE NOT NULL,
        agent_id INTEGER NOT NULL,
        content TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (ticket_id) REFERENCES tickets(id),
        FOREIGN KEY (agent_id) REFERENCES users(id)
      );

      CREATE TABLE IF NOT EXISTS ratings (
        id INTEGER PRIMARY KEY,
        ticket_id INTEGER NOT NULL,
        user_id INTEGER NOT NULL,
        value INTEGER NOT NULL,
        comment TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (ticket_id) REFERENCES tickets(id),
        FOREIGN KEY (user_id) REFERENCES users(id)
      );
    `);
    db.pragma("user_version = 1");
  }

  if ((db.pragma("user_version", { simple: true }) as number) < 2) {
    const migrateToV2 = db.transaction(() => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS messages (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          ticket_id INTEGER NOT NULL,
          author_role TEXT NOT NULL,
          author_id INTEGER,
          content TEXT NOT NULL,
          bot_refused INTEGER,
          retrieved_chunks TEXT,
          created_at TEXT NOT NULL,
          FOREIGN KEY (ticket_id) REFERENCES tickets(id)
        );
        CREATE INDEX IF NOT EXISTS idx_messages_ticket ON messages(ticket_id);
      `);

      const ticketColRows = db.pragma("table_info(tickets)") as Array<{ name: string }>;
      const ticketCols = ticketColRows.map((c) => c.name);
      const ticketsHasOldShape = ticketCols.includes("question");

      if (ticketsHasOldShape) {
        db.exec(`
          INSERT INTO messages (ticket_id, author_role, author_id, content, created_at)
          SELECT id, 'customer', customer_id, question, created_at
          FROM tickets
          WHERE question IS NOT NULL;

          INSERT INTO messages (ticket_id, author_role, author_id, content, bot_refused, retrieved_chunks, created_at)
          SELECT id, 'bot', NULL, bot_answer, bot_refused, retrieved_chunks, created_at
          FROM tickets
          WHERE bot_answer IS NOT NULL;

          ALTER TABLE tickets DROP COLUMN question;
          ALTER TABLE tickets DROP COLUMN bot_answer;
          ALTER TABLE tickets DROP COLUMN bot_refused;
          ALTER TABLE tickets DROP COLUMN retrieved_chunks;
        `);
      }

      if (!ticketCols.includes("resolution_outcome")) {
        db.exec(`ALTER TABLE tickets ADD COLUMN resolution_outcome TEXT;`);
      }

      const resolutionColRows = db.pragma("table_info(resolutions)") as Array<{ name: string }>;
      const resolutionCols = resolutionColRows.map((c) => c.name);
      if (!resolutionCols.includes("embedded_to_chroma")) {
        db.exec(
          `ALTER TABLE resolutions ADD COLUMN embedded_to_chroma INTEGER NOT NULL DEFAULT 0;`
        );
      }

      db.pragma("user_version = 2");
    });
    migrateToV2();
  }

  if ((db.pragma("user_version", { simple: true }) as number) < 3) {
    const migrateToV3 = db.transaction(() => {
      const messageColRows = db.pragma("table_info(messages)") as Array<{ name: string }>;
      const messageCols = messageColRows.map((c) => c.name);
      if (!messageCols.includes("refusal_kind")) {
        db.exec(`ALTER TABLE messages ADD COLUMN refusal_kind TEXT;`);
      }
      if (!messageCols.includes("answer_source")) {
        db.exec(`ALTER TABLE messages ADD COLUMN answer_source TEXT;`);
      }

      // Backfill: any bot message with bot_refused=1 becomes refusal_kind='in_scope_gap'
      // (we have no way to retroactively distinguish out_of_scope from in_scope_gap).
      if (messageCols.includes("bot_refused")) {
        db.exec(
          `UPDATE messages SET refusal_kind = 'in_scope_gap'
           WHERE author_role = 'bot' AND bot_refused = 1 AND refusal_kind IS NULL;`
        );
        db.exec(`ALTER TABLE messages DROP COLUMN bot_refused;`);
      }

      const ticketColRows = db.pragma("table_info(tickets)") as Array<{ name: string }>;
      const ticketCols = ticketColRows.map((c) => c.name);
      if (!ticketCols.includes("agent_flag")) {
        db.exec(`ALTER TABLE tickets ADD COLUMN agent_flag TEXT;`);
      }
      if (ticketCols.includes("is_known_gap")) {
        db.exec(
          `UPDATE tickets SET agent_flag = 'knowledge_gap'
           WHERE is_known_gap = 1 AND agent_flag IS NULL;`
        );
        db.exec(`ALTER TABLE tickets DROP COLUMN is_known_gap;`);
      }

      db.pragma("user_version = 3");
    });
    migrateToV3();
  }

  if ((db.pragma("user_version", { simple: true }) as number) < 4) {
    const migrateToV4 = db.transaction(() => {
      db.exec(`DROP TABLE IF EXISTS ratings;`);
      db.pragma("user_version = 4");
    });
    migrateToV4();
  }

  if ((db.pragma("user_version", { simple: true }) as number) !== CURRENT_SCHEMA_VERSION) {
    throw new Error(
      `Database schema version mismatch after migration: expected ${CURRENT_SCHEMA_VERSION}`
    );
  }
}

runMigrations();

const seedUser = db.prepare<
  [string, string, Role, string]
>(`INSERT OR IGNORE INTO users (name, email, role, created_at) VALUES (?, ?, ?, ?)`);

const userCount = db.prepare(`SELECT COUNT(*) AS n FROM users`).get() as { n: number };
if (userCount.n === 0) {
  const now = new Date().toISOString();
  seedUser.run("Sam", "sam@acme.com", "customer", now);
  seedUser.run("Alex", "alex@stripesupport.com", "agent", now);
  seedUser.run("Morgan", "morgan@stripesupport.com", "admin", now);
}

const selectUserById = db.prepare(`SELECT * FROM users WHERE id = ?`);
const selectUserByEmail = db.prepare(`SELECT * FROM users WHERE email = ?`);

const insertTicket = db.prepare(
  `INSERT INTO tickets (customer_id, status, created_at) VALUES (?, 'open', ?)`
);
const selectTicketById = db.prepare(`SELECT * FROM tickets WHERE id = ?`);
const selectTicketsByCustomer = db.prepare(
  `SELECT * FROM tickets WHERE customer_id = ? ORDER BY created_at DESC`
);
const selectTicketsByCustomerLimited = db.prepare(
  `SELECT * FROM tickets WHERE customer_id = ? ORDER BY created_at DESC LIMIT ?`
);
const selectTicketsByStatus = db.prepare(
  `SELECT * FROM tickets WHERE status = ? ORDER BY created_at ASC`
);
const selectAllTickets = db.prepare(
  `SELECT * FROM tickets ORDER BY created_at DESC`
);
const updateTicketStatus = db.prepare(
  `UPDATE tickets SET status = ? WHERE id = ?`
);
const resolveTicket = db.prepare(
  `UPDATE tickets SET status = 'resolved', resolution_outcome = ?, resolved_at = ?, agent_flag = ?, gap_note = ? WHERE id = ?`
);

const insertMessage = db.prepare(
  `INSERT INTO messages (ticket_id, author_role, author_id, content, refusal_kind, answer_source, retrieved_chunks, created_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
);
const selectMessagesByTicket = db.prepare(
  `SELECT * FROM messages WHERE ticket_id = ? ORDER BY id ASC`
);
const selectFirstCustomerMessage = db.prepare(
  `SELECT * FROM messages WHERE ticket_id = ? AND author_role = 'customer' ORDER BY id ASC LIMIT 1`
);
const selectFirstBotMessage = db.prepare(
  `SELECT * FROM messages WHERE ticket_id = ? AND author_role = 'bot' ORDER BY id ASC LIMIT 1`
);
const selectAgentMessageCount = db.prepare(
  `SELECT COUNT(*) AS n FROM messages WHERE ticket_id = ? AND author_role = 'agent'`
);

const insertResolution = db.prepare(
  `INSERT INTO resolutions (ticket_id, agent_id, content, created_at, embedded_to_chroma)
   VALUES (?, ?, ?, ?, ?)`
);

export function getUserById(id: number): User | null {
  return (selectUserById.get(id) as User | undefined) ?? null;
}

export function getUserByEmail(email: string): User | null {
  return (selectUserByEmail.get(email) as User | undefined) ?? null;
}

export function createTicket(customerId: number): number {
  const now = new Date().toISOString();
  const result = insertTicket.run(customerId, now);
  return Number(result.lastInsertRowid);
}

export function getTicketById(id: number): Ticket | null {
  return (selectTicketById.get(id) as Ticket | undefined) ?? null;
}

export function getTicketsByCustomer(customerId: number, limit?: number): Ticket[] {
  if (typeof limit === "number") {
    return selectTicketsByCustomerLimited.all(customerId, limit) as Ticket[];
  }
  return selectTicketsByCustomer.all(customerId) as Ticket[];
}

export function getTicketsByStatus(status: TicketStatus): Ticket[] {
  return selectTicketsByStatus.all(status) as Ticket[];
}

export function getAllTickets(): Ticket[] {
  return selectAllTickets.all() as Ticket[];
}

export function setTicketStatus(ticketId: number, status: TicketStatus): void {
  updateTicketStatus.run(status, ticketId);
}

export type ResolveTicketOptions = {
  outcome: ResolutionOutcome;
};

export function resolveTicketRow(ticketId: number, opts: ResolveTicketOptions): void {
  const existing = getTicketById(ticketId);
  const flag = existing?.agent_flag ?? null;
  const note = existing?.gap_note ?? null;
  resolveTicket.run(
    opts.outcome,
    new Date().toISOString(),
    flag,
    note,
    ticketId
  );
}

const setAgentFlagStmt = db.prepare(
  `UPDATE tickets SET agent_flag = ?, gap_note = ? WHERE id = ?`
);

export function setAgentFlag(
  ticketId: number,
  flag: AgentFlag | null,
  note: string | null
): void {
  const trimmed =
    flag && note && note.trim().length > 0
      ? note.trim().slice(0, 500)
      : null;
  setAgentFlagStmt.run(flag, trimmed, ticketId);
}

export type CreateMessageInput = {
  ticket_id: number;
  author_role: AuthorRole;
  author_id: number | null;
  content: string;
  refusal_kind?: RefusalKind | null;
  answer_source?: AnswerSource | null;
  retrieved_chunks?: Array<{ filename: string; tier: string; distance: number }>;
};

export function createMessage(input: CreateMessageInput): Message {
  const now = new Date().toISOString();
  const isBot = input.author_role === "bot";
  const refusalKind = isBot ? input.refusal_kind ?? null : null;
  const answerSource = isBot ? input.answer_source ?? null : null;
  const retrievedJson =
    isBot && input.retrieved_chunks
      ? JSON.stringify(input.retrieved_chunks)
      : null;
  const result = insertMessage.run(
    input.ticket_id,
    input.author_role,
    input.author_id,
    input.content,
    refusalKind,
    answerSource,
    retrievedJson,
    now
  );
  return {
    id: Number(result.lastInsertRowid),
    ticket_id: input.ticket_id,
    author_role: input.author_role,
    author_id: input.author_id,
    content: input.content,
    refusal_kind: refusalKind,
    answer_source: answerSource,
    retrieved_chunks: retrievedJson,
    created_at: now,
  };
}

export function getMessagesByTicket(ticketId: number): Message[] {
  return selectMessagesByTicket.all(ticketId) as Message[];
}

export function getFirstCustomerMessage(ticketId: number): Message | null {
  return (selectFirstCustomerMessage.get(ticketId) as Message | undefined) ?? null;
}

export function getFirstBotMessage(ticketId: number): Message | null {
  return (selectFirstBotMessage.get(ticketId) as Message | undefined) ?? null;
}

export function countAgentMessages(ticketId: number): number {
  const row = selectAgentMessageCount.get(ticketId) as { n: number };
  return row.n;
}

export type CreateResolutionInput = {
  ticket_id: number;
  agent_id: number;
  content: string;
  embedded_to_chroma: boolean;
};

export function getResolutionByTicket(ticketId: number): Resolution | null {
  const row = db
    .prepare(`SELECT * FROM resolutions WHERE ticket_id = ?`)
    .get(ticketId) as Resolution | undefined;
  return row ?? null;
}

export type DashboardCounts = {
  total: number;
  open: number;
  escalated: number;
  resolved: number;
  resolved_solved: number;
  resolved_incomplete: number;
  decided_total: number;
  deflected: number;
  embedded_resolutions: number;
  out_of_scope: number;
};

export function getDashboardCounts(): DashboardCounts {
  const status = db
    .prepare(
      `SELECT
        COUNT(*) AS total,
        SUM(status = 'open') AS open,
        SUM(status = 'escalated') AS escalated,
        SUM(status = 'resolved') AS resolved,
        SUM(status = 'resolved' AND resolution_outcome = 'solved') AS resolved_solved,
        SUM(status = 'resolved' AND resolution_outcome = 'incomplete') AS resolved_incomplete
      FROM tickets`
    )
    .get() as {
    total: number;
    open: number;
    escalated: number;
    resolved: number;
    resolved_solved: number;
    resolved_incomplete: number;
  };

  // Deflection: exclude open tickets AND out-of-scope tickets (bot-detected or agent-flagged)
  // from both numerator and denominator.
  const deflection = db
    .prepare(
      `WITH oos AS (
         SELECT t.id FROM tickets t WHERE t.agent_flag = 'out_of_scope'
         UNION
         SELECT m.ticket_id FROM messages m
         WHERE m.refusal_kind = 'out_of_scope'
           AND m.id = (
             SELECT MIN(id) FROM messages WHERE ticket_id = m.ticket_id AND author_role = 'bot'
           )
       )
       SELECT
         COUNT(*) AS decided_total,
         SUM(
           CASE WHEN t.status = 'resolved' AND NOT EXISTS (
             SELECT 1 FROM messages m WHERE m.ticket_id = t.id AND m.author_role = 'agent'
           ) THEN 1 ELSE 0 END
         ) AS deflected
       FROM tickets t
       WHERE t.status != 'open'
         AND t.id NOT IN (SELECT id FROM oos)`
    )
    .get() as { decided_total: number; deflected: number };

  const embedded = db
    .prepare(
      `SELECT COUNT(*) AS n FROM resolutions WHERE embedded_to_chroma = 1`
    )
    .get() as { n: number };

  const oosCount = db
    .prepare(
      `WITH oos AS (
         SELECT t.id FROM tickets t WHERE t.agent_flag = 'out_of_scope'
         UNION
         SELECT m.ticket_id FROM messages m
         WHERE m.refusal_kind = 'out_of_scope'
           AND m.id = (
             SELECT MIN(id) FROM messages WHERE ticket_id = m.ticket_id AND author_role = 'bot'
           )
       )
       SELECT COUNT(*) AS n FROM oos`
    )
    .get() as { n: number };

  return {
    total: status.total ?? 0,
    open: status.open ?? 0,
    escalated: status.escalated ?? 0,
    resolved: status.resolved ?? 0,
    resolved_solved: status.resolved_solved ?? 0,
    resolved_incomplete: status.resolved_incomplete ?? 0,
    decided_total: deflection.decided_total ?? 0,
    deflected: deflection.deflected ?? 0,
    embedded_resolutions: embedded.n ?? 0,
    out_of_scope: oosCount.n ?? 0,
  };
}

export type BotDetectedGap = {
  question: string;
  occurrences: number;
  most_recent: string;
};

export function listBotDetectedGaps(limit = 20): BotDetectedGap[] {
  return db
    .prepare(
      `WITH first_bot AS (
         SELECT ticket_id, MIN(id) AS first_id
         FROM messages WHERE author_role = 'bot'
         GROUP BY ticket_id
       ),
       first_customer AS (
         SELECT ticket_id, content
         FROM messages
         WHERE id IN (
           SELECT MIN(id) FROM messages WHERE author_role = 'customer' GROUP BY ticket_id
         )
       ),
       refused_tickets AS (
         SELECT m.ticket_id
         FROM messages m
         JOIN first_bot fb ON m.id = fb.first_id
         WHERE m.refusal_kind = 'in_scope_gap'
       )
       SELECT fc.content AS question,
              COUNT(rt.ticket_id) AS occurrences,
              MAX(t.created_at) AS most_recent
       FROM refused_tickets rt
       JOIN tickets t ON t.id = rt.ticket_id
       JOIN first_customer fc ON fc.ticket_id = rt.ticket_id
       GROUP BY fc.content
       ORDER BY occurrences DESC, most_recent DESC
       LIMIT ?`
    )
    .all(limit) as BotDetectedGap[];
}

export type AgentFlaggedGap = {
  ticket_id: number;
  question: string;
  gap_note: string | null;
  agent_name: string | null;
  resolved_at: string | null;
};

export function listAgentFlaggedGaps(): AgentFlaggedGap[] {
  return db
    .prepare(
      `SELECT
         t.id AS ticket_id,
         (SELECT content FROM messages WHERE ticket_id = t.id AND author_role = 'customer' ORDER BY id ASC LIMIT 1) AS question,
         t.gap_note AS gap_note,
         (SELECT u.name FROM resolutions r JOIN users u ON u.id = r.agent_id WHERE r.ticket_id = t.id) AS agent_name,
         t.resolved_at AS resolved_at
       FROM tickets t
       WHERE t.agent_flag = 'knowledge_gap'
       ORDER BY t.resolved_at DESC, t.id DESC`
    )
    .all() as AgentFlaggedGap[];
}

export type OutOfScopeRow = {
  ticket_id: number;
  question: string;
  source: "bot" | "agent";
  when: string;
  flag_note: string | null;
};

export function listOutOfScopeTickets(limit = 20): OutOfScopeRow[] {
  return db
    .prepare(
      `WITH first_bot AS (
         SELECT ticket_id, MIN(id) AS first_id
         FROM messages WHERE author_role = 'bot'
         GROUP BY ticket_id
       ),
       first_customer AS (
         SELECT ticket_id, content
         FROM messages
         WHERE id IN (
           SELECT MIN(id) FROM messages WHERE author_role = 'customer' GROUP BY ticket_id
         )
       ),
       bot_oos AS (
         SELECT t.id AS ticket_id, fc.content AS question, 'bot' AS source,
                t.created_at AS when_at, NULL AS flag_note
         FROM tickets t
         JOIN first_bot fb ON fb.ticket_id = t.id
         JOIN messages mb ON mb.id = fb.first_id
         JOIN first_customer fc ON fc.ticket_id = t.id
         WHERE mb.refusal_kind = 'out_of_scope'
       ),
       agent_oos AS (
         SELECT t.id AS ticket_id, fc.content AS question, 'agent' AS source,
                t.resolved_at AS when_at, t.gap_note AS flag_note
         FROM tickets t
         JOIN first_customer fc ON fc.ticket_id = t.id
         WHERE t.agent_flag = 'out_of_scope'
       )
       SELECT ticket_id, question, source, when_at AS "when", flag_note
       FROM (SELECT * FROM agent_oos UNION ALL SELECT * FROM bot_oos)
       ORDER BY source = 'agent' DESC, "when" DESC
       LIMIT ?`
    )
    .all(limit) as OutOfScopeRow[];
}

export type RecentActivityRow = {
  ticket_id: number;
  question: string;
  status: TicketStatus;
  resolution_outcome: ResolutionOutcome | null;
  customer_name: string | null;
  created_at: string;
};

export function listRecentActivity(limit = 20): RecentActivityRow[] {
  return db
    .prepare(
      `SELECT
         t.id AS ticket_id,
         (SELECT content FROM messages WHERE ticket_id = t.id AND author_role = 'customer' ORDER BY id ASC LIMIT 1) AS question,
         t.status AS status,
         t.resolution_outcome AS resolution_outcome,
         u.name AS customer_name,
         t.created_at AS created_at
       FROM tickets t
       LEFT JOIN users u ON u.id = t.customer_id
       ORDER BY t.created_at DESC
       LIMIT ?`
    )
    .all(limit) as RecentActivityRow[];
}

export function createResolution(input: CreateResolutionInput): number {
  const now = new Date().toISOString();
  const result = insertResolution.run(
    input.ticket_id,
    input.agent_id,
    input.content,
    now,
    input.embedded_to_chroma ? 1 : 0
  );
  return Number(result.lastInsertRowid);
}

export default db;
