import { Component, type ErrorInfo, type ReactNode } from 'react';

/**
 * Keeps a failing part of a page to itself: what it renders is swapped for the fallback, and
 * the rest of the page goes on. Another `resetKey` tries the part again.
 */
export class ErrorBoundary extends Component<
  { fallback: (error: Error) => ReactNode; resetKey?: unknown; children: ReactNode },
  { error?: Error; key?: unknown }
> {
  override state: { error?: Error; key?: unknown } = {};

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  static getDerivedStateFromProps(props: { resetKey?: unknown }, state: { error?: Error; key?: unknown }) {
    if (props.resetKey === state.key) return null;
    return { error: undefined, key: props.resetKey };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error(error, info.componentStack);
  }

  override render() {
    return this.state.error ? this.props.fallback(this.state.error) : this.props.children;
  }
}
