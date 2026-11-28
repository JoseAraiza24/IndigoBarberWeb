import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import knex from 'knex';
import * as initial from '../../db/migrations/202610190001_initial.mjs';
import * as operations from '../../db/migrations/202611090001_operations.mjs';
import { seed } from '../../db/seeds/001_demo.mjs';
import { createAccess } from './access.js';
import { createService } from './service.js';

const migrations = new Map([
  ['202610190001_initial.cjs', initial],
  ['202611090001_operations.cjs', operations],
]);

let runtime;

export function getRuntime() {
  runtime ??= openDatabase().catch(error => {
    runtime = undefined;
    throw error;
  });
  return runtime;
}

async function openDatabase() {
  const filename = resolve(process.env.INDIGO_DB_PATH || 'data/indigo-web.sqlite');
  await mkdir(dirname(filename), { recursive: true });
  const db = knex({
    client: 'sqlite3',
    connection: { filename },
    useNullAsDefault: true,
    pool: {
      min: 1,
      max: 1,
      afterCreate(connection, done) {
        connection.run('PRAGMA foreign_keys = ON', error => {
          if (error) return done(error, connection);
          connection.run('PRAGMA busy_timeout = 5000', next => done(next, connection));
        });
      },
    },
    migrations: {
      migrationSource: {
        getMigrations: () => Array.from(migrations.keys()),
        getMigrationName: name => name,
        getMigration: name => migrations.get(name),
      },
    },
  });

  try {
    await db.raw('PRAGMA journal_mode = WAL');
    await db.migrate.latest();
    if (process.env.INDIGO_DEMO !== '0') await seed(db);
    return { access: createAccess(db), service: createService(db) };
  } catch (error) {
    await db.destroy();
    throw error;
  }
}
