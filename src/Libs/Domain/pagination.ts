// [Layer: Mobile/SharedDomain]
// Responsibility: Global pagination math, page-size constants (10, 20, 30, 60, 100), and descending timestamp ordering.
// Universal arrow lambdas (=>). Strict TypeScript (zero any). Zero emojis.

export const PAGE_SIZE_OPTIONS = [10, 20, 30, 60, 100] as const;

export type AllowedPageSize = (typeof PAGE_SIZE_OPTIONS)[number];

export interface PaginationSliceResult<T> {
  readonly currentPage: number;
  readonly pageSize: number;
  readonly totalItems: number;
  readonly totalPages: number;
  readonly startIndex: number;
  readonly endIndex: number;
  readonly canNextPage: boolean;
  readonly canPrevPage: boolean;
  readonly paginatedItems: readonly T[];
}

export const normalizePageSize = (
  requestedSize: number,
  allowedSizes: readonly number[] = PAGE_SIZE_OPTIONS
): number => {
  const validSizes = [...allowedSizes]
    .filter((size) => Number.isFinite(size) && size > 0)
    .sort((a, b) => a - b);

  if (validSizes.length === 0) {
    return 10;
  }

  if (!Number.isFinite(requestedSize) || requestedSize <= 0) {
    return validSizes[0];
  }

  const floored = Math.floor(requestedSize);
  if (validSizes.includes(floored)) {
    return floored;
  }

  const nextLarger = validSizes.find((size) => size >= floored);
  if (nextLarger !== undefined) {
    return nextLarger;
  }

  return validSizes[validSizes.length - 1];
};

export const paginateItems = <T>(
  items: readonly T[],
  requestedPage: number,
  requestedPageSize: number,
  allowedSizes: readonly number[] = PAGE_SIZE_OPTIONS
): PaginationSliceResult<T> => {
  const pageSize = normalizePageSize(requestedPageSize, allowedSizes);
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Number.isFinite(requestedPage)
    ? Math.max(1, Math.min(Math.floor(requestedPage), totalPages))
    : 1;
  const startIndex = totalItems === 0 ? 0 : (safePage - 1) * pageSize;
  const endIndex = totalItems === 0 ? 0 : Math.min(startIndex + pageSize, totalItems);
  const paginatedItems = items.slice(startIndex, endIndex);

  return {
    currentPage: safePage,
    pageSize,
    totalItems,
    totalPages,
    startIndex,
    endIndex,
    canNextPage: safePage < totalPages,
    canPrevPage: safePage > 1,
    paginatedItems,
  };
};

export const toTimestampMs = (dateInput?: string | Date | null): number => {
  if (!dateInput) return 0;
  const ms = dateInput instanceof Date ? dateInput.getTime() : Date.parse(dateInput);
  return Number.isFinite(ms) ? ms : 0;
};

export const sortItemsDescendingByDate = <T>(
  items: readonly T[],
  getDate: (item: T) => string | Date | null | undefined
): T[] =>
  [...items].sort((a, b) => toTimestampMs(getDate(b)) - toTimestampMs(getDate(a)));
