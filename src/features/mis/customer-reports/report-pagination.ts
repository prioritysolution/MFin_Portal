/** Respect explicit next pages and recover from inconsistent totals on older report releases. */
export function nextReportPage(meta: { page: number; per_page: number; total: number; next_page?: number | null }, rowCount: number): number | null {
  if (meta.next_page != null && meta.next_page > meta.page) return meta.next_page;
  // A full page plus a larger total is evidence that another page may exist,
  // even if an older backend sends null or omits next_page. Stop on a short page.
  if (rowCount === meta.per_page && meta.page * meta.per_page < meta.total) return meta.page + 1;
  return null;
}
