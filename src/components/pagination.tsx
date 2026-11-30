import Link from "next/link";

type Props = {
  page: number;
  pageCount: number;
  total: number;
  pageSize: number;
  searchParams: Record<string, string | string[] | undefined>;
};

function hrefFor(page: number, searchParams: Props["searchParams"]) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(searchParams)) {
    if (key === "page" || value === undefined) continue;
    params.set(key, Array.isArray(value) ? value[0]! : value);
  }
  if (page > 1) params.set("page", String(page));
  const qs = params.toString();
  return qs ? `/tickets?${qs}` : "/tickets";
}

const linkClass =
  "rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50";

export function Pagination({ page, pageCount, total, pageSize, searchParams }: Props) {
  if (total === 0) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);

  return (
    <nav aria-label="Pagination" className="flex items-center justify-between gap-4 pt-4">
      <p className="text-sm text-slate-600">
        Showing <span className="font-medium">{from}</span>–<span className="font-medium">{to}</span> of{" "}
        <span className="font-medium">{total}</span>
      </p>
      <div className="flex gap-2">
        {page > 1 ? (
          <Link className={linkClass} href={hrefFor(page - 1, searchParams)}>
            Previous
          </Link>
        ) : null}
        {page < pageCount ? (
          <Link className={linkClass} href={hrefFor(page + 1, searchParams)}>
            Next
          </Link>
        ) : null}
      </div>
    </nav>
  );
}
