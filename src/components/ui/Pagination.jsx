import React, { useEffect, useState } from "react";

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

const stepBtn = (disabled) => ({
  display: "inline-flex", alignItems: "center", justifyContent: "center",
  height: 30, minWidth: 30, padding: "0 10px", borderRadius: 7,
  border: "1px solid var(--cardBorder)",
  background: disabled ? "transparent" : "var(--card)",
  color: disabled ? "var(--textDim)" : "var(--text)",
  fontFamily: "inherit", fontSize: 12.5, fontWeight: 600,
  cursor: disabled ? "default" : "pointer",
  boxShadow: disabled ? "none" : "var(--cardShadowSm)",
});

export default function Pagination({ page, pageCount, itemCount, onPageChange }) {
  if (itemCount <= PAGE_SIZE) return null;

  const firstItem = page * PAGE_SIZE + 1;
  const lastItem = Math.min((page + 1) * PAGE_SIZE, itemCount);

  return (
    <nav
      aria-label="List pages"
      style={{
        display: "flex", alignItems: "center", justifyContent: "space-between",
        gap: 12, flexWrap: "wrap",
        marginTop: 4, paddingTop: 12,
        borderTop: "1px solid var(--rule)",
      }}
    >
      <span style={{ color: "var(--textMuted)", fontSize: 12.5, fontVariantNumeric: "tabular-nums" }}>
        Showing <span style={{ color: "var(--text)", fontWeight: 600 }}>{firstItem}–{lastItem}</span> of {itemCount}
      </span>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <button type="button" style={stepBtn(page === 0)} disabled={page === 0} onClick={() => onPageChange(page - 1)}>
          Previous
        </button>
        <span aria-live="polite" style={{ color: "var(--textMuted)", fontSize: 12.5, fontVariantNumeric: "tabular-nums", padding: "0 2px" }}>
          Page <span style={{ color: "var(--text)", fontWeight: 700 }}>{page + 1}</span> of {pageCount}
        </span>
        <button type="button" style={stepBtn(page + 1 >= pageCount)} disabled={page + 1 >= pageCount} onClick={() => onPageChange(page + 1)}>
          Next
        </button>
      </div>
    </nav>
  );
}
