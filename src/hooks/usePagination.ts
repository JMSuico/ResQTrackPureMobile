// [Layer: Mobile/Hooks]
// Responsibility: Global pagination hook supporting dynamic page sizes (10, 20, 30, 60, 100) and bounds safety.
// Universal arrow lambdas (=>). Strict TypeScript (zero any). Zero emojis.

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  PAGE_SIZE_OPTIONS,
  normalizePageSize,
  paginateItems,
} from '@/shared-domain/pagination';

export interface UsePaginationOptions {
  readonly initialPage?: number;
  readonly initialPageSize?: number;
  readonly pageSizeOptions?: readonly number[];
}

export interface UsePaginationReturn<T> {
  readonly currentPage: number;
  readonly pageSize: number;
  readonly totalPages: number;
  readonly totalItems: number;
  readonly paginatedItems: readonly T[];
  readonly startIndex: number;
  readonly endIndex: number;
  readonly canNextPage: boolean;
  readonly canPrevPage: boolean;
  readonly goToPage: (page: number) => void;
  readonly nextPage: () => void;
  readonly prevPage: () => void;
  readonly setPageSize: (size: number) => void;
  readonly pageSizeOptions: readonly number[];
}

export const usePagination = <T>(
  items: readonly T[],
  options: UsePaginationOptions = {}
): UsePaginationReturn<T> => {
  const {
    initialPage = 1,
    initialPageSize = 10,
    pageSizeOptions = PAGE_SIZE_OPTIONS,
  } = options;

  const [currentPage, setCurrentPage] = useState<number>(Math.max(1, initialPage));
  const [pageSize, setPageSizeState] = useState<number>(() =>
    normalizePageSize(initialPageSize, pageSizeOptions)
  );

  const slice = useMemo(
    () => paginateItems(items, currentPage, pageSize, pageSizeOptions),
    [items, currentPage, pageSize, pageSizeOptions]
  );

  useEffect(() => {
    if (slice.currentPage !== currentPage) {
      setCurrentPage(slice.currentPage);
    }
  }, [slice.currentPage, currentPage]);

  const goToPage = useCallback(
    (page: number): void => {
      const clamped = Math.max(1, Math.min(Math.floor(page), slice.totalPages));
      setCurrentPage(clamped);
    },
    [slice.totalPages]
  );

  const nextPage = useCallback((): void => {
    setCurrentPage((prev) => Math.min(prev + 1, slice.totalPages));
  }, [slice.totalPages]);

  const prevPage = useCallback((): void => {
    setCurrentPage((prev) => Math.max(prev - 1, 1));
  }, []);

  const setPageSize = useCallback(
    (size: number): void => {
      setPageSizeState(normalizePageSize(size, pageSizeOptions));
      setCurrentPage(1);
    },
    [pageSizeOptions]
  );

  return {
    currentPage: slice.currentPage,
    pageSize: slice.pageSize,
    totalPages: slice.totalPages,
    totalItems: slice.totalItems,
    paginatedItems: slice.paginatedItems,
    startIndex: slice.startIndex,
    endIndex: slice.endIndex,
    canNextPage: slice.canNextPage,
    canPrevPage: slice.canPrevPage,
    goToPage,
    nextPage,
    prevPage,
    setPageSize,
    pageSizeOptions,
  };
};
