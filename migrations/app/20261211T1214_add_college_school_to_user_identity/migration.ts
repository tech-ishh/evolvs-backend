#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/0918bdd9d7bb19e1be6da028b4096df4dffeede69c364ced45254d4e79ffc003/contract';
import startContract from '../../snapshots/0918bdd9d7bb19e1be6da028b4096df4dffeede69c364ced45254d4e79ffc003/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/a8e3ed99333e491b9bd2627f9d29d7eea6b9213a25be85078d05d61f5be54901/contract';
import endContract from '../../snapshots/a8e3ed99333e491b9bd2627f9d29d7eea6b9213a25be85078d05d61f5be54901/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'UserIdentity',
        column: col('collegeId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'UserIdentity',
        column: col('schoolId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.createIndex({
        schema: 'public',
        table: 'UserIdentity',
        index: 'UserIdentity_collegeId_idx_3772120b',
        columns: ['collegeId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'UserIdentity',
        index: 'UserIdentity_schoolId_idx_82b454d7',
        columns: ['schoolId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'UserIdentity',
        foreignKey: {
          name: 'UserIdentity_collegeId_fkey',
          columns: ['collegeId'],
          references: { schema: 'public', table: 'College', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'UserIdentity',
        foreignKey: {
          name: 'UserIdentity_schoolId_fkey',
          columns: ['schoolId'],
          references: { schema: 'public', table: 'School', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
