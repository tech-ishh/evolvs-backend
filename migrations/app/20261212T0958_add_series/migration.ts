#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/a8e3ed99333e491b9bd2627f9d29d7eea6b9213a25be85078d05d61f5be54901/contract';
import startContract from '../../snapshots/a8e3ed99333e491b9bd2627f9d29d7eea6b9213a25be85078d05d61f5be54901/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/d50fd2247e8ce8c27c6c5f321aaf1c0b784f1c4093ba89a3882a9c90a007b06e/contract';
import endContract from '../../snapshots/d50fd2247e8ce8c27c6c5f321aaf1c0b784f1c4093ba89a3882a9c90a007b06e/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, fn, primaryKey } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'Series',
        columns: [
          col('coverImage', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('deletedAt', 'timestamptz', { codecRef: { codecId: 'pg/timestamptz-temporal@1' } }),
          col('description', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('userId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addColumn({
        schema: 'public',
        table: 'Post',
        column: col('seriesId', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
      }),
      this.createIndex({
        schema: 'public',
        table: 'Post',
        index: 'Post_seriesId_idx_582cd0a3',
        columns: ['seriesId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Series',
        index: 'Series_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Series',
        foreignKey: {
          name: 'Series_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Post',
        foreignKey: {
          name: 'Post_seriesId_fkey',
          columns: ['seriesId'],
          references: { schema: 'public', table: 'Series', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
