import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Prevent browser translators / DOM-mutating extensions from throwing React NotFoundError & blanking the screen
if (typeof Node !== 'undefined') {
  const origRemoveChild = Node.prototype.removeChild;
  Node.prototype.removeChild = function <T extends Node>(this: Node, child: T): T {
    if (child && child.parentNode !== this) {
      return child;
    }
    return origRemoveChild.call(this, child) as T;
  };

  const origInsertBefore = Node.prototype.insertBefore;
  Node.prototype.insertBefore = function <T extends Node>(this: Node, newNode: T, refNode: Node | null): T {
    if (refNode && refNode.parentNode !== this) {
      return newNode;
    }
    return origInsertBefore.call(this, newNode, refNode) as T;
  };
}

class RootErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null; resetKey: number }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null, resetKey: 0 };
  }

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen w-screen flex items-center justify-center bg-slate-950 p-6 text-slate-100">
          <div className="max-w-md w-full border border-pink-500/60 bg-slate-900 rounded-lg p-6 space-y-4">
            <h1 className="font-display text-xl font-bold text-pink-400">Vice Coast — Anzeige wiederherstellen</h1>
            <p className="text-sm text-slate-300">
              Ein unerwarteter Anzeigefehler ist aufgetreten ({this.state.error.message}).
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => this.setState((s) => ({ error: null, resetKey: s.resetKey + 1 }))}
                className="px-4 py-2 rounded bg-pink-500 hover:bg-pink-400 text-slate-950 font-bold text-sm cursor-pointer"
              >
                Zurück zum Menü
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 rounded border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-sm cursor-pointer"
              >
                Seite neu laden
              </button>
            </div>
          </div>
        </div>
      );
    }
    return <React.Fragment key={this.state.resetKey}>{this.props.children}</React.Fragment>;
  }
}

(window as unknown as { __VICE_COAST_MOUNTED__?: boolean }).__VICE_COAST_MOUNTED__ = true;
createRoot(document.getElementById('root')!).render(
  <RootErrorBoundary>
    <App />
  </RootErrorBoundary>,
);
