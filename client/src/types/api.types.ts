export interface ValidationError {
  field: string
  message: string
}
export interface PaginationMeta {
  page: number
  limit: number
  total: number
  totalPages: number
  hasNext: boolean
  hasPrev: boolean
}
export interface ApiResponse<T> {
  success: boolean
  message: string
  statusCode: number
  data: T | null
  errors: ValidationError[]
  meta?: PaginationMeta
}
