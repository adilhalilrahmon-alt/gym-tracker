import { Component, type ReactNode } from 'react';

type Help = { __help?: (why: string) => void };

/**
 * Catches a page that fails to draw, so one bad entry never leaves a blank screen.
 * `whole` hands over to the plain page in index.html, which needs none of the app's own code.
 */
export class Guard extends Component<{ children: ReactNode; whole?: boolean }, { why: string | null }> {
  state = { why: null as string | null };
  static getDerivedStateFromError(e: unknown) { return { why: e instanceof Error ? `${e.name}: ${e.message}` : String(e) }; }
  componentDidCatch(e: unknown) {
    console.error(e);
    if (this.props.whole) (window as unknown as Help).__help?.(this.state.why ?? String(e));
  }
  render() {
    const { why } = this.state;
    if (why == null) return this.props.children;
    if (this.props.whole) return null;
    return (
      <main className="screen" style={{ paddingTop: 'calc(24px + var(--safe-t))' }}>
        <h1>This page didn't open</h1>
        <p className="muted">Your data is safe on this phone, and the other tabs still work. A screenshot of this page is enough to find the fault.</p>
        <p className="card small" style={{ overflowWrap: 'anywhere', userSelect: 'text', WebkitUserSelect: 'text' }}>{why}</p>
        <button className="btn big-btn" onClick={() => this.setState({ why: null })}>Try again</button>
        <button className="btn subtle" onClick={() => (window as unknown as Help).__help?.(why)}>Copy my data</button>
      </main>
    );
  }
}
