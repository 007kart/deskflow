import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-3 px-4 text-center">
      <p className="text-sm font-semibold text-indigo-600">404</p>
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="text-sm text-slate-600">The page you are looking for doesn&apos;t exist or you don&apos;t have access to it.</p>
      <Link href="/tickets" className="text-sm font-medium text-indigo-600 hover:text-indigo-500">
        Back to tickets
      </Link>
    </main>
  );
}
