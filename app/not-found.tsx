import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Home } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="min-h-screen bg-background flex flex-col">
      <header className="border-b">
        <div className="container mx-auto px-4 h-16 flex items-center">
          <Link href="/" className="flex items-center gap-2">
            <img src="/logo.png" alt="ZMC Logo" className="h-9 w-9 object-contain" />
            <span className="text-xl font-bold">Zanzibar Metropolitan College</span>
          </Link>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4">
        <div className="max-w-2xl w-full text-center">
          <div className="text-[120px] md:text-[180px] font-bold text-muted-foreground/20 leading-none select-none">
            404
          </div>
          <h1 className="text-2xl md:text-3xl font-bold mb-3">Page Not Found</h1>
          <p className="text-muted-foreground mb-8 max-w-md mx-auto">
            Sorry, we could not find the page you are looking for. It might have been moved, deleted, or never existed.
          </p>
          <Button asChild size="lg">
            <Link href="/">
              <Home className="mr-2 h-4 w-4" />
              Go to Homepage
            </Link>
          </Button>
        </div>
      </main>
    </div>
  );
}
