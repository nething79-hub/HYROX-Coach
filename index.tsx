import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './src/index.css';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error("Uncaught error:", error, errorInfo);
  }

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      const isDev = Boolean(import.meta.env.DEV);
      return (
        <div className="min-h-screen bg-hyrox-black text-hyrox-light flex items-center justify-center p-6 font-sans">
          <div className="max-w-md w-full bg-hyrox-gray border border-neutral-700 rounded-lg p-6 text-center space-y-4 shadow-2xl">
            <h1 className="font-display text-3xl text-hyrox-yellow uppercase tracking-wider">
              Etwas ist schiefgelaufen
            </h1>
            <p className="text-sm text-neutral-300">
              Es ist ein unerwarteter Fehler aufgetreten. Bitte versuche die Seite neu zu laden.
            </p>
            <div>
              <button
                type="button"
                onClick={this.handleReload}
                className="bg-hyrox-yellow text-hyrox-black font-bold uppercase tracking-wider py-2 px-6 rounded hover:bg-yellow-400 transition-colors cursor-pointer"
              >
                Neu laden
              </button>
            </div>
            {isDev && (
              <div className="text-left mt-4 p-3 bg-black/70 border border-red-500/40 rounded text-xs text-red-400 font-mono overflow-auto max-h-60">
                <p className="font-bold">{this.state.error?.toString()}</p>
                <pre className="mt-2 whitespace-pre-wrap">{this.state.error?.stack}</pre>
              </div>
            )}
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);
