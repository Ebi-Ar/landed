import { Component, type ErrorInfo, type ReactNode } from 'react'
import { isNewVersionError, reloadForNewVersion, reportError } from '@/lib/errors'

/**
 * Shows a plain message instead of a blank page if a screen crashes, and sends
 * an error report to Admin → Errors. If the crash is a tab that was open while
 * a new version went live, it reloads once to get the new version instead.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null; updating: boolean }> {
  state = { error: null as Error | null, updating: false }
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    if (reloadForNewVersion(error)) {
      this.setState({ updating: true })
      return
    }
    // The first few component names say which part of the screen broke.
    reportError('crash', error, (info.componentStack ?? '').trim().split('\n').slice(0, 8).join('\n'))
  }
  render() {
    if (!this.state.error) return this.props.children
    if (this.state.updating)
      return (
        <div className="mx-auto flex max-w-[520px] flex-col gap-3 px-4 py-10">
          <h1>Loading the new version…</h1>
          <p className="sub">Local Root was just updated.</p>
        </div>
      )
    const update = isNewVersionError(this.state.error)
    return (
      <div className="mx-auto flex max-w-[520px] flex-col gap-3 px-4 py-10">
        <h1>Something went wrong</h1>
        <p className="sub">
          {update ? 'Local Root was just updated and this page couldn’t load. Reload to get the new version.' : 'This screen hit a problem. We’ve been told about it. Reload to try again.'}
        </p>
        <button className="btn" onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    )
  }
}
