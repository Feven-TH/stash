export type MetadataStatus = 'pending' | 'processing' | 'completed' | 'failed'
export interface Bookmark {
  id: string
  url: string
  normalized_url: string
  title: string | null
  description: string | null
  thumbnail_url: string | null
  metadata_status: MetadataStatus
  title_manually_edited: boolean
  description_manually_edited: boolean
  metadata_fetched_at: string | null
  created_at: string
  updated_at: string
}
export interface NamedItem {
  id: string
  name: string
  created_at: string
  updated_at: string
}
export type EntityKind = 'buckets' | 'tags'
export interface ApiResponse<T> {
  data: T
}
export interface BookmarkPage extends ApiResponse<Bookmark[]> {
  pagination: { page: number; limit: number; total: number }
}
export type Sort = 'created_desc' | 'created_asc' | 'updated_desc' | 'title_asc' | 'position'
export interface BookmarkFilters {
  q?: string
  bucket_id?: string
  tag_id?: string
  inbox?: boolean
  metadata_status?: MetadataStatus
  sort?: Sort
  page?: number
  limit?: number
}
export interface SessionUser {
  id: string
  name: string
  email: string
}
