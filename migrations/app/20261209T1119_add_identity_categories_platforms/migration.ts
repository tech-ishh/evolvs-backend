#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/63202199ee6d8f94a672e0ff00975a6f4c9a585849b6b16dc86e2729d2713678/contract';
import endContract from '../../snapshots/63202199ee6d8f94a672e0ff00975a6f4c9a585849b6b16dc86e2729d2713678/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/ab2c5bcacf2889e0ce7edad5f1afb2b68bec1df84d6c72fd42c9bc9042924861/contract';
import startContract from '../../snapshots/ab2c5bcacf2889e0ce7edad5f1afb2b68bec1df84d6c72fd42c9bc9042924861/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, fn, lit, primaryKey } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'IdentityCategory',
        columns: [
          col('createdAt', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('identityTypeId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('isActive', 'bool', {
            notNull: true,
            default: lit(true),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('slug', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('sortOrder', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('updatedAt', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'IdentityCategoryPlatform',
        columns: [
          col('categoryId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('createdAt', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('platformId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('sortOrder', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'IdentityPlatform',
        columns: [
          col('createdAt', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('isActive', 'bool', {
            notNull: true,
            default: lit(true),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('slug', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addColumn({
        schema: 'public',
        table: 'UserIdentity',
        column: col('identityCategoryPlatformId', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
      }),
      this.addUnique({
        schema: 'public',
        table: 'IdentityCategory',
        constraint: 'IdentityCategory_identityTypeId_slug_key',
        columns: ['identityTypeId', 'slug'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'IdentityCategoryPlatform',
        constraint: 'IdentityCategoryPlatform_categoryId_platformId_key',
        columns: ['categoryId', 'platformId'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'IdentityPlatform',
        constraint: 'IdentityPlatform_slug_key',
        columns: ['slug'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'IdentityCategory',
        index: 'IdentityCategory_identityTypeId_idx_9456f122',
        columns: ['identityTypeId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'IdentityCategoryPlatform',
        index: 'IdentityCategoryPlatform_categoryId_idx_15c304f2',
        columns: ['categoryId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'IdentityCategoryPlatform',
        index: 'IdentityCategoryPlatform_platformId_idx_79bf329b',
        columns: ['platformId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'UserIdentity',
        index: 'UserIdentity_identityCategoryPlatformId_idx_a2c32265',
        columns: ['identityCategoryPlatformId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'IdentityCategory',
        foreignKey: {
          name: 'IdentityCategory_identityTypeId_fkey',
          columns: ['identityTypeId'],
          references: { schema: 'public', table: 'IdentityType', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'IdentityCategoryPlatform',
        foreignKey: {
          name: 'IdentityCategoryPlatform_categoryId_fkey',
          columns: ['categoryId'],
          references: { schema: 'public', table: 'IdentityCategory', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'IdentityCategoryPlatform',
        foreignKey: {
          name: 'IdentityCategoryPlatform_platformId_fkey',
          columns: ['platformId'],
          references: { schema: 'public', table: 'IdentityPlatform', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'UserIdentity',
        foreignKey: {
          name: 'UserIdentity_identityCategoryPlatformId_fkey',
          columns: ['identityCategoryPlatformId'],
          references: { schema: 'public', table: 'IdentityCategoryPlatform', columns: ['id'] },
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
