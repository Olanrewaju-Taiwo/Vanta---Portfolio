import React, { useEffect, useState } from "react";
import { btn } from "../../styles.js";

export const PAGE_SIZE = 10;

export function usePaginatedItems(items, resetKey = "") {
  const [page, setPage] = useState(0);
  const pageCount = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const visibleItems = items.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);

  useEffect(() => {
    setPage(0);
  }, [resetKey]);

  useEffect(() => {
    if (page !== currentPage) setPage(currentPage);
  }, [page, currentPage]);

  return {
    visibleItems,
    page: currentPage,
    pageCount,
    setPage,
  };
}

export default function Pagination({ page, pageCount, itemCount, onPageChange }) {
  if (itemCount <= PAGE_SIZE) return null;

  const firstItem = page * PAGE_SIZE + 1;
  const lastItem = Math.min((page + 1) * PAGE_SIZE, itemCount);
  const controlStyle = {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    flexWrap: "wrap",
    color: "var(--textMuted)",
    fontSize: 12,
    padding: "12px 4px 2px",
  };

  return (
    <nav aria-label="List pages" style={controlStyle}>
      <span>Showing {firstItem}–{lastItem} of {itemCount}</span>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <button
          type="button"
          style={{ ...btn(false), fontSize: 12, padding: "5px 10px" }}
          disabled={page === 0}
          onClick={() => onPageChange(page - 1)}
        >
          Previous
        </button>
        <span aria-live="polite">Page {page + 1} of {pageCount}</span>
        <button
          type="button"
          style={{ ...btn(false), fontSize: 12, padding: "5px 10px" }}
          disabled={page + 1 >= pageCount}
          onClick={() => onPageChange(page + 1)}
        >
          Next
        </button>
      </div>
    </nav>
  );
}
