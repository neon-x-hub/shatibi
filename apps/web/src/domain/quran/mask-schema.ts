export interface PageDimensions {
  width: number;
  height: number;
}

export interface NormalizedRectBounds {
  x_min: number;
  y_min: number;
  x_max: number;
  y_max: number;
}

export interface ContentBounds {
  x_min: number;
  y_min: number;
  x_max: number;
  y_max: number;
  normalized: NormalizedRectBounds;
}

export interface SurahHeaderMask {
  start_line: number;
  end_line: number;
  y_top: number;
  y_bottom: number;
  x_left?: number;
  x_right?: number;
  score: number;
  line_coverage_pct?: number;
  has_basmala?: boolean;
  basmala_line?: number | null;
  label?: string;
  surah_number?: number;
  surah_name_ar?: string;
}

export interface BasmalaLineMask {
  line: number;
  y_top: number;
  y_bottom: number;
  x_left: number;
  x_right: number;
  y_top_norm: number;
  y_bottom_norm: number;
  x_left_norm: number;
  x_right_norm: number;
  pixel_rect: [number, number, number, number];
  svg_path: string;
  normalized_svg_path: string;
  surah_header_lines: number[];
  surah_number?: number;
}

export interface AyahMarker {
  cx: number;
  cy: number;
  w: number;
  h: number;
  cx_norm: number;
  cy_norm: number;
  line: number;
  score: number;
  is_predicted: boolean;
  is_hollow?: boolean;
  type?: 'ayah' | 'thumun';
}

export interface ThumunMarker {
  cx: number;
  cy: number;
  w: number;
  h: number;
  cx_norm: number;
  cy_norm: number;
  line: number;
  score: number;
  inner_mean?: number;
  is_hollow: boolean;
}

export interface AyahLineSegment {
  line: number;
  start_pct: number;
  end_pct: number;
  x_right_norm: number;
  x_left_norm: number;
  y_top_norm: number;
  y_bottom_norm: number;
  pixel_rect: [number, number, number, number];
}

export type CompactPolygon = string | [string, string];

export interface RawAyahMask {
  ayah_index: number;
  surah_number?: number;
  ayah_number?: number;
  surah_name_ar?: string;
  surah_name_en?: string;
  start_line: number;
  end_line: number;
  is_continuation_to_next_page: boolean;
  has_thumun?: boolean;
  thumun_marker?: ThumunMarker | null;
  compact_polygons: CompactPolygon[];
  segments: AyahLineSegment[];
  pixel_polygons: number[][][];
  svg_path: string;
  normalized_svg_path: string;
  marker: AyahMarker | null;
}

export interface RawMushafPageMask {
  page_number: number;
  dimensions: PageDimensions;
  content_bounds: ContentBounds;
  lines_count: number;
  ayahs_count: number;
  thumun_count?: number;
  thumun_markers?: ThumunMarker[];
  markers_count: number;
  headers_count: number;
  headers: SurahHeaderMask[];
  basmalas_count?: number;
  basmalas?: BasmalaLineMask[];
  ayahs: RawAyahMask[];
}

export interface SplitAyahPortionGeometry {
  svg_path: string;
  normalized_svg_path: string;
  segments: AyahLineSegment[];
  line_length_units: number;
}

export interface CanonicalAyahMask extends RawAyahMask {
  surah_number: number;
  ayah_number: number;
  surah_name_ar: string;
  surah_name_en: string;
  ayah_key: `${number}:${number}`;
  is_continuation_from_prev_page: boolean;
  line_length_units: number;
  /**
   * Present when `has_thumun === true` and `thumun_marker !== null`:
   * splits the Ayah polygon precisely at `(thumun_marker.line, thumun_marker.cx)`
   * into `first_part` (before hollow ring) and `second_part` (after hollow ring).
   */
  thumun_split_portions?: {
    first_part: SplitAyahPortionGeometry;
    second_part: SplitAyahPortionGeometry;
  };
}

export interface CanonicalMushafPageMask extends Omit<RawMushafPageMask, 'ayahs'> {
  canonical_page_number: number;
  ayahs: CanonicalAyahMask[];
}
