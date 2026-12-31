// The parts of Stash's GraphQL types that Lounge reads (see api/gql.ts fragments).

export interface VideoFile {
  duration: number; width: number; height: number; basename: string;
  video_codec?: string; format?: string; bit_rate?: number;
}
export interface Named { id: string; name: string }
export interface ScenePerformer extends Named { image_path?: string; favorite?: boolean }

export interface Scene {
  id: string;
  title?: string | null;
  date?: string | null;
  created_at: string;
  resume_time?: number | null;
  play_count?: number | null;
  last_played_at?: string | null;
  rating100?: number | null;
  details?: string | null;
  files: VideoFile[];
  paths: { screenshot?: string | null; preview?: string | null };
  studio?: Named | null;
  performers: ScenePerformer[];
  tags: Named[];
  custom_fields?: Record<string, unknown> | null;
}

export interface Performer {
  id: string;
  name: string;
  image_path?: string | null;
  favorite: boolean;
  scene_count: number;
  country?: string | null;
  birthdate?: string | null;
  rating100?: number | null;
  alias_list?: string[];
  // Profile only
  disambiguation?: string | null;
  ethnicity?: string | null;
  height_cm?: number | null;
  measurements?: string | null;
  hair_color?: string | null;
  eye_color?: string | null;
  career_start?: string | null;
  career_end?: string | null;
  tattoos?: string | null;
  piercings?: string | null;
  details?: string | null;
}

export interface Tag {
  id: string;
  name: string;
  image_path?: string | null;
  scene_count: number;
  description?: string | null;
  aliases?: string[];
}

export interface Gallery {
  id: string;
  title?: string | null;
  date?: string | null;
  image_count: number;
  paths: { cover?: string | null };
  studio?: { name: string } | null;
  performers: { name: string }[];
  files: { basename: string }[];
  folder?: { path: string } | null;
}

export interface Page<T> { count: number; items: T[] }

export interface FindFilter {
  q?: string;
  page?: number;
  per_page?: number;
  sort?: string;
  direction?: 'ASC' | 'DESC';
}
