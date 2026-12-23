export type QiraahRiwayah =
  | 'warsh_azraq'
  | 'warsh_asbahani'
  | 'qalun_nafi'
  | 'hafs_asim'
  | 'shubah_asim'
  | 'duri_abi_amr'
  | 'susi_abi_amr'
  | 'other';

export type AyahNumberingScheme =
  | 'kufi'          // 6,236 Ayahs (Hafs & Mushaf Ashathili Warsh)
  | 'madani_akhir'  // 6,214 Ayahs (Madinah Warsh / Qalun)
  | 'madani_awwal'  // 6,217 Ayahs
  | 'makki'         // 6,210 Ayahs
  | 'basri'         // 6,204 Ayahs
  | 'shami';        // 6,226 Ayahs

export const RIWAYAH_LABELS_AR: Record<QiraahRiwayah, string> = {
  warsh_azraq: 'ورش عن نافع (من طريق الأزرق)',
  warsh_asbahani: 'ورش عن نافع (من طريق الأصبهاني)',
  qalun_nafi: 'قالون عن نافع',
  hafs_asim: 'حفص عن عاصم',
  shubah_asim: 'شعبة عن عاصم',
  duri_abi_amr: 'الدوري عن أبي عمرو',
  susi_abi_amr: 'السوسي عن أبي عمرو',
  other: 'رواية أخرى',
};

export const SCHEME_LABELS_AR: Record<AyahNumberingScheme, string> = {
  kufi: 'العدّ الكوفي (٦٢٣٦ آية)',
  madani_akhir: 'العدّ المدني الأخير (٦٢١٤ آية)',
  madani_awwal: 'العدّ المدني الأول (٦٢١٧ آية)',
  makki: 'العدّ المكي (٦٢١٠ آية)',
  basri: 'العدّ البصري (٦٢٠٤ آية)',
  shami: 'العدّ الشامي (٦٢٢٦ آية)',
};

export interface QualifiedAyahRef {
  scheme: AyahNumberingScheme;
  surah: number; // 1..114
  ayah: number;  // 1..maxAyah(scheme, surah)
}

export type AyahPortion = 'full' | 'first_part' | 'second_part';

export interface PartitionBoundaryPoint {
  surah: number;
  ayah: number;
  anchor?: 'start_of_ayah' | 'from_thumun_marker' | 'end_of_ayah' | 'until_thumun_marker';
  snippetAr?: string | null;
}

export interface QuranRangeAyahItem {
  surah: number;
  ayah: number;
  portion: AyahPortion;
}

export interface QuranRangeRef {
  kind: 'quran_range';
  scheme: AyahNumberingScheme;
  start: PartitionBoundaryPoint;
  end: PartitionBoundaryPoint;
  /** Optional explicit ordered list of ayahs + portions (populated from 480-Thumun dataset). */
  ayahItems?: QuranRangeAyahItem[];
  meta?: {
    juz?: number;          // 1..30
    hizb?: number;         // 1..60
    thumunInHizb?: number; // 1..8
    globalThumun?: number; // 1..480
    quarterInHizb?: number;// 1..4
    globalQuarter?: number;// 1..240
    startPage?: number;
    endPage?: number;
    ayahCount?: number;
    divisionType?: string;
    surahNameAr?: string;
    openingSnippetAr?: string;
    labelAr?: string;
  };
}

export interface MushafAyahLocation {
  mushafId: string;
  surah: number;
  ayah: number;
  slices: Array<{
    canonicalPage: number;   // 1..pageCount
    ayahIndexOnPage: number; // matches CanonicalAyahMask.ayah_index
    lineLengthUnits: number;
    hasThumunMarker: boolean;
  }>;
}
