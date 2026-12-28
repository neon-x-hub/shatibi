import { AyahNumberingScheme, QiraahRiwayah } from './types';

export type PagesDeliveryMode = 'local' | 'remote';

export interface MushafReleaseInfo {
  url: string;
  size: number; // size in bytes
}

export interface MushafZipManifest {
  schemaVersion: string;
  slug: string;
  title: string;
  titleEn?: string;
  description?: string;
  attribution?: {
    calligrapher?: string;
    publisher?: string;
    yearPublished?: string;
    sourceUrl?: string;
  };
  riwayah: QiraahRiwayah;
  numberingScheme: AyahNumberingScheme;
  pageCount: number;
  standardLinesPerPage: number;
  defaultDimensions: {
    width: number;
    height: number;
  };
  pagesDelivery: PagesDeliveryMode;
  release?: MushafReleaseInfo;
  spreadParity?: 'odd_right_even_left' | 'page1_solo_left_then_even_right';
  isPageAyahAligned?: boolean;
}

export interface RemotePagePointer {
  url: string;
  fallbackUrl?: string;
  width?: number;
  height?: number;
  sha256?: string;
}
