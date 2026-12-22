import { randomBytes } from "crypto";
import { Client, Pool } from "pg";
import { ChatStore } from "../src/chatStore";
import { IncomingChat, SavedChat } from "../src/types";

const ADMIN_URL =
  process.env.BENCH_DATABASE_URL ??
  "postgres://postgres:postgres@localhost:5432/postgres";

// 저장소에 실제 스키마가 없어, 코드가 쓰는 열만 추려 만든 시험용 테이블이다.
const SCHEMA = `
  create table chats (
    id bigint generated always as identity primary key,
    chat_room_id bigint not null,
    user_id bigint not null,
    content text not null,
    content_type text not null,
    parent_chat_id bigint references chats(id),
    sent_at timestamptz not null default clock_timestamp()
  );
  create table tags (
    id bigint generated always as identity primary key,
    tag_name text not null
  );
  create table chat_tags (chat_id bigint not null, tag_id bigint not null);
  insert into tags (tag_name) values ('맛집'), ('카페'), ('강남');
`;

export interface LocalDb {
  pool: Pool;
  drop(): Promise<void>;
}

/** 시험마다 새 데이터베이스를 만들고 끝나면 지운다. 로컬이 아닌 DB에는 접속하지 않는다. */
export async function createLocalDb(): Promise<LocalDb> {
  const url = new URL(ADMIN_URL);
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
    throw new Error("BENCH_DATABASE_URL 은 로컬 PostgreSQL 이어야 합니다.");
  }
  const name = `citychat_bench_${randomBytes(6).toString("hex")}`;
  const admin = new Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`create database ${name}`);

  url.pathname = `/${name}`;
  const pool = new Pool({ connectionString: url.toString(), max: 20 });
  await pool.query(SCHEMA);

  return {
    pool,
    async drop() {
      await pool.end();
      await admin.query(`drop database ${name}`);
      await admin.end();
    },
  };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** SupabaseChatStore 와 같은 순서로 쿼리하고, 쿼리마다 네트워크 왕복 시간을 더한다. */
export class LocalChatStore implements ChatStore {
  constructor(private pool: Pool, private roundTripMs = 20) {}

  private async query(sql: string, values: unknown[]) {
    await sleep(this.roundTripMs / 2);
    const { rows } = await this.pool.query(sql, values);
    await sleep(this.roundTripMs / 2);
    return rows;
  }

  async save(roomId: number, chat: IncomingChat): Promise<SavedChat> {
    const [saved] = await this.query(
      `insert into chats (content, content_type, user_id, chat_room_id, parent_chat_id)
       values ($1, 'text', $2, $3, $4) returning id::int, sent_at`,
      [chat.content, chat.senderId, roomId, chat.replyToId]
    );
    for (const tagName of chat.tags) {
      let [tag] = await this.query(
        "select id from tags where tag_name = $1 limit 1",
        [tagName]
      );
      if (!tag) {
        [tag] = await this.query(
          "insert into tags (tag_name) values ($1) returning id",
          [tagName]
        );
      }
      await this.query(
        "insert into chat_tags (chat_id, tag_id) values ($1, $2)",
        [saved.id, tag.id]
      );
    }
    return saved;
  }
}
