#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/0918bdd9d7bb19e1be6da028b4096df4dffeede69c364ced45254d4e79ffc003/contract';
import endContract from '../../snapshots/0918bdd9d7bb19e1be6da028b4096df4dffeede69c364ced45254d4e79ffc003/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/afefa8a29adf4f10996344830c8d0e3ffecbdeebbe6618763f2a91bddeba7230/contract';
import startContract from '../../snapshots/afefa8a29adf4f10996344830c8d0e3ffecbdeebbe6618763f2a91bddeba7230/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'PostMedia',
        column: col('sequence', 'int4', {
          notNull: true,
          default: lit(1),
          codecRef: { codecId: 'pg/int4@1' },
        }),
      }),
      this.createIndex({
        schema: 'public',
        table: 'PostMedia',
        index: 'PostMedia_postId_sequence_idx_2ffe702f',
        columns: ['postId', 'sequence'],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
