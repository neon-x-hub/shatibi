declare module 'segmon' {
  export interface RangeQuery {
    min?: number | Date;
    max?: number | Date;
  }

  export type FieldMatcher<T> = T | RangeQuery | ((value: T) => boolean);

  export type SegmonFilter<TDoc> = {
    [K in keyof TDoc]?: FieldMatcher<TDoc[K]>;
  };

  export interface SegmonFindOptions {
    limit?: number;
    offset?: number;
    scanDirection?: 'forward' | 'backward';
    latestItemFetched?: string | null;
  }

  export interface SegmonConfig<TDoc = Record<string, unknown>> {
    basePath?: string;
    segmentSize?: number;
    maxItemsPerSegment?: number | null;
    idLength?: number;
    idGenerator?: (length: number) => string | Promise<string>;
    onFilter?: ((doc: TDoc, filter: Record<string, unknown>) => boolean) | null;
    normaliseDocument?: (doc: TDoc) => TDoc;
  }

  export default class Segmon {
    constructor(config?: SegmonConfig);
    create<T extends object>(collection: string, data: T): Promise<T & { id: string }>;
    bulkCreate<T extends object>(collection: string, docs: T[]): Promise<Array<T & { id: string }>>;
    find<T extends { id: string }>(
      collection: string,
      filter?: SegmonFilter<T>,
      options?: SegmonFindOptions
    ): Promise<T[]>;
    findById<T extends { id: string }>(collection: string, id: string): Promise<T | null>;
    bulkFindByIds<T extends { id: string }>(collection: string, ids: string[]): Promise<T[]>;
    update<T extends { id: string }>(
      collection: string,
      id: string,
      updates: Partial<T>
    ): Promise<T | null>;
    bulkUpdate<T extends { id: string }>(
      collection: string,
      updates: Array<{ id: string; data: Partial<T> }>
    ): Promise<T[]>;
    delete(collection: string, id: string): Promise<boolean>;
    bulkDelete(collection: string, ids: string[]): Promise<number>;
  }
}
