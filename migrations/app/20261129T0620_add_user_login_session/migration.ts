#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/96066301de4912fc6c061a1c4cdcd682c99e103cd4d91ed4f0f167118f0ea810/contract';
import startContract from '../../snapshots/96066301de4912fc6c061a1c4cdcd682c99e103cd4d91ed4f0f167118f0ea810/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/ab2c5bcacf2889e0ce7edad5f1afb2b68bec1df84d6c72fd42c9bc9042924861/contract';
import endContract from '../../snapshots/ab2c5bcacf2889e0ce7edad5f1afb2b68bec1df84d6c72fd42c9bc9042924861/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  checkExpression,
  col,
  fn,
  lit,
  primaryKey,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'UserLoginSession',
        columns: [
          col('createdAt', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('expiresAt', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('ipAddress', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('loggedInAt', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('loginMethod', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('revokedAt', 'timestamptz', { codecRef: { codecId: 'pg/timestamptz-temporal@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('ACTIVE'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('updatedAt', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('userAgent', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('userId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'UserLoginSession_loginMethod_check_5e1cf282',
            "\"loginMethod\" IN ('PASSWORD', 'EMAIL_OTP', 'GOOGLE')",
          ),
          checkExpression(
            'UserLoginSession_status_check_4a183461',
            "\"status\" IN ('ACTIVE', 'EXPIRED', 'REVOKED')",
          ),
        ],
      }),
      this.createIndex({
        schema: 'public',
        table: 'UserLoginSession',
        index: 'UserLoginSession_expiresAt_idx_6b6b8c10',
        columns: ['expiresAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'UserLoginSession',
        index: 'UserLoginSession_loggedInAt_idx_e478060e',
        columns: ['loggedInAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'UserLoginSession',
        index: 'UserLoginSession_status_idx_e98638ab',
        columns: ['status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'UserLoginSession',
        index: 'UserLoginSession_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'UserLoginSession',
        foreignKey: {
          name: 'UserLoginSession_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
