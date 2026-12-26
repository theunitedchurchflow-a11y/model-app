import type { EntityManager, EntityTarget, ObjectLiteral, Repository, SelectQueryBuilder } from "typeorm";
import { AppDataSource } from "../../infrastructure/database/dataSource";
import { buildMeta, type Paginated } from "../pagination/paginate";

/** Opaque transaction handle that services pass down. */
export type Tx = EntityManager;

export function runInTransaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
  return AppDataSource.transaction(work);
}

export abstract class BaseRepository<T extends ObjectLiteral> {
  protected constructor(private readonly entity: EntityTarget<T>) {}

  /** `schema.table`, for the few queries written as SQL. */
  protected get table(): string {
    return this.repo().metadata.tablePath;
  }

  protected repo(tx?: Tx): Repository<T> {
    return tx ? tx.getRepository(this.entity) : AppDataSource.getRepository(this.entity);
  }

  protected async paginate<E extends ObjectLiteral>(qb: SelectQueryBuilder<E>, page: number, limit: number): Promise<Paginated<E>> {
    const total = page === 1 ? await qb.getCount() : 0;
    const data = await qb
      .skip((page - 1) * limit)
      .take(limit)
      .getMany();
    return { data, meta: buildMeta(page, limit, total, data.length) };
  }
}

/** Escapes LIKE/ILIKE wildcards in search input. */
export function likePattern(term: string): string {
  return `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}
