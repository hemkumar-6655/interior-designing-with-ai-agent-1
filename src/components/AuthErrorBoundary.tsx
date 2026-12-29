import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class AuthErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('Application ErrorBoundary:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#F6F4F0] p-6 text-[#1C1B19] dark:bg-[#131311] dark:text-[#F2EFE9]">
          <div className="w-full max-w-md rounded-sm border border-[#E0DAD0] bg-white p-6 dark:border-[#322F29] dark:bg-[#191815]">
            <h1 className="font-display text-2xl font-medium">Something went wrong</h1>
            <p className="mt-2 text-sm text-[#5F5B53] dark:text-[#A6A096]">
              The page encountered an unexpected issue. Please refresh or return to the home view.
            </p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.hash = '#/';
              }}
              className="mt-5 min-h-[42px] rounded-sm bg-[#1C1B19] px-5 text-xs font-medium text-[#F6F4F0] hover:bg-[#565A42] dark:bg-[#F2EFE9] dark:text-[#131311] cursor-pointer"
            >
              Return Home
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
