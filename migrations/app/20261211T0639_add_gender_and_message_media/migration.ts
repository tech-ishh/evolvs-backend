#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/286c39447006f0f1cc9fdf0afa06c012293ef5c35673b10b3afa21a7ad075d52/contract';
import startContract from '../../snapshots/286c39447006f0f1cc9fdf0afa06c012293ef5c35673b10b3afa21a7ad075d52/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/afefa8a29adf4f10996344830c8d0e3ffecbdeebbe6618763f2a91bddeba7230/contract';
import endContract from '../../snapshots/afefa8a29adf4f10996344830c8d0e3ffecbdeebbe6618763f2a91bddeba7230/contract.json' with { type: 'json' };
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
        table: 'MessageAttachment',
        columns: [
          col('createdAt', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('fileName', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('fileSize', 'int8', { notNull: true, codecRef: { codecId: 'pg/int8@1' } }),
          col('fileUrl', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('mediaType', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('messageId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('mimeType', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('publicId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('thumbnailUrl', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'MessageAttachment_mediaType_check_cdf8f30c',
            "\"mediaType\" IN ('IMAGE', 'VIDEO', 'AUDIO', 'DOCUMENT')",
          ),
        ],
      }),
      this.addColumn({
        schema: 'public',
        table: 'Message',
        column: col('messageType', 'text', {
          notNull: true,
          default: lit('TEXT'),
          codecRef: { codecId: 'pg/text@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'UserProfile',
        column: col('gender', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'Message',
        constraint: 'Message_messageType_check_cda44e70',
        expression: "\"messageType\" IN ('TEXT', 'IMAGE', 'VIDEO', 'DOCUMENT')",
      }),
      this.addUnique({
        schema: 'public',
        table: 'MessageAttachment',
        constraint: 'MessageAttachment_messageId_key',
        columns: ['messageId'],
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'UserProfile',
        constraint: 'UserProfile_gender_check_30490488',
        expression: "\"gender\" IN ('MALE', 'FEMALE', 'OTHER')",
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'MessageAttachment',
        foreignKey: {
          name: 'MessageAttachment_messageId_fkey',
          columns: ['messageId'],
          references: { schema: 'public', table: 'Message', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
