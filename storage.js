import { readFileSync, mkdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

export function openStorage() {
  const directory = new URL('./.data/', import.meta.url);
  const override = process.env.BAIZE_DB_PATH;
  if (!override) mkdirSync(directory, { recursive: true });
  const db = new DatabaseSync(override || new URL('baize.sqlite', directory));
  db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 3000');
  for (const name of ['0000_rooms.sql', '0001_accounts.sql']) {
    db.exec(readFileSync(new URL('./drizzle/' + name, import.meta.url), 'utf8'));
  }
  return {
    prepare(sql) {
      const statement = db.prepare(sql);
      return { bind: (...parameters) => ({
        first: () => statement.get(...parameters),
        run: () => ({ meta: statement.run(...parameters) }),
      }) };
    },
  };
}
