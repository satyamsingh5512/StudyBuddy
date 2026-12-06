import { Construction } from 'lucide-react';
import Logo from './Logo';

/**
 * Shown while the app is in maintenance mode. It states only what is known:
 * the app is down on purpose. There is no countdown or ETA because nothing
 * feeds this screen a real one.
 */
export default function Maintenance() {
  return (
    <div className="fixed inset-0 bg-background flex items-center justify-center p-4 z-50">
      <main className="max-w-md w-full text-center flex flex-col items-center gap-6">
        <div className="bg-primary/10 p-6 rounded-full">
          <Construction className="w-12 h-12 text-primary" aria-hidden="true" />
        </div>

        <div className="space-y-3">
          <h1 className="text-3xl font-bold tracking-tight">StudyBuddy is down for maintenance</h1>
          <p className="text-muted-foreground text-base leading-relaxed">
            Your tasks, sessions and streak are safe. Reload this page in a few minutes.
          </p>
        </div>

        <button
          type="button"
          onClick={() => window.location.reload()}
          className="min-h-11 rounded-lg bg-primary px-6 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          Reload
        </button>

        <div className="pt-6 flex flex-col items-center gap-3">
          <Logo className="w-auto h-8 opacity-60" />
          <p className="text-xs text-muted-foreground">StudyBuddy &copy; {new Date().getFullYear()}</p>
        </div>
      </main>
    </div>
  );
}
