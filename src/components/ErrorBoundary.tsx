import React from 'react';
import { RefreshCw, ShieldAlert } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    let friendly = "We couldn't load this part of Couplegram right now. Please try again.";
    if (error.message.includes('the client is offline')) {
      friendly = 'Connection is unstable. Trying to reconnect…';
    } else if (error.message.includes('Quota exceeded')) {
      friendly = 'Daily cloud database limit reached. Quota resets tomorrow.';
    }
    return { hasError: true, message: friendly };
  }

  componentDidCatch(error: Error) {
    console.error('Couplegram ErrorBoundary:', error.message);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#07070b] text-[#f5f2eb] flex items-center justify-center p-6">
          <div className="max-w-md w-full glass-surface rounded-3xl p-8 text-center space-y-5">
            <div className="w-12 h-12 rounded-2xl bg-[#d95f76]/15 text-[#f28da0] flex items-center justify-center mx-auto">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div className="space-y-2">
              <h2 className="text-xl font-semibold tracking-tight">
                A quiet hiccup in Our Space
              </h2>
              <p className="text-sm text-[#9e9aa8] leading-relaxed">
                {this.state.message}
              </p>
            </div>
            <button
              onClick={() => window.location.reload()}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-[#d95f76] hover:bg-[#e16d83] text-white text-sm font-semibold transition-colors min-h-[44px]"
            >
              <RefreshCw className="w-4 h-4" />
              Reconnect Now
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
