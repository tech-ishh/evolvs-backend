#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/620c0bee3e98cfe8f10f33ba6e2a1ea57d59f680d8b8b2ca086ec5c5ac509222/contract';
import endContract from '../../snapshots/620c0bee3e98cfe8f10f33ba6e2a1ea57d59f680d8b8b2ca086ec5c5ac509222/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/d50fd2247e8ce8c27c6c5f321aaf1c0b784f1c4093ba89a3882a9c90a007b06e/contract';
import startContract from '../../snapshots/d50fd2247e8ce8c27c6c5f321aaf1c0b784f1c4093ba89a3882a9c90a007b06e/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, fn, primaryKey } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;


  override get operations() {
    return [
      // 1. Remove old UserIdentity foreign key
      this.dropConstraint({
        schema: 'public',
        table: 'UserIdentity',
        constraint: 'UserIdentity_identityCategoryPlatformId_fkey',
        kind: 'foreignKey',
      }),

      // 2. Remove old index
      this.dropIndex({
        schema: 'public',
        table: 'UserIdentity',
        index: 'UserIdentity_identityCategoryPlatformId_idx_a2c32265',
      }),

      // 3. Remove old column
      this.dropColumn({
        schema: 'public',
        table: 'UserIdentity',
        column: 'identityCategoryPlatformId',
      }),

      // 4. Drop dependent table
      this.dropTable({
        schema: 'public',
        table: 'IdentityCategoryPlatform',
      }),

      // 5. Drop old tables
      this.dropTable({
        schema: 'public',
        table: 'IdentityCategory',
      }),

      this.dropTable({
        schema: 'public',
        table: 'IdentityPlatform',
      }),

      // 6. Create new IdentityOrg table
      this.createTable({
        schema: 'public',
        table: 'IdentityOrg',
        columns: [
          col('createdAt', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'SERIAL', {
            notNull: true,
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('identityOrgCategory', 'text', {
            notNull: true,
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('identityOrgPlatform', 'text', {
            notNull: true,
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('updatedAt', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('userIdentityId', 'int4', {
            notNull: true,
            codecRef: { codecId: 'pg/int4@1' },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),

      // 7. Create index
      this.createIndex({
        schema: 'public',
        table: 'IdentityOrg',
        index: 'IdentityOrg_userIdentityId_idx_4c46d29b',
        columns: ['userIdentityId'],
      }),

      // 8. Create foreign key
      this.addForeignKey({
        schema: 'public',
        table: 'IdentityOrg',
        foreignKey: {
          name: 'IdentityOrg_userIdentityId_fkey',
          columns: ['userIdentityId'],
          references: {
            schema: 'public',
            table: 'UserIdentity',
            columns: ['id'],
          },
          onDelete: 'cascade',
        },
      }),
    ];
  }

}

MigrationCLI.run(import.meta.url, M);
