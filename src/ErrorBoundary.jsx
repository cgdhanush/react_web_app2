import { Component } from 'react'

// Shows the error instead of a blank page if a tab crashes.
export default class ErrorBoundary extends Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error }
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="card">
        <h3>Something went wrong on this tab</h3>
        <p className="error-text small">{String(this.state.error?.message || this.state.error)}</p>
        <p className="muted small">If you just updated the bot, make sure the Lambda runs the latest lambda.zip.</p>
        <button onClick={() => this.setState({ error: null })}>Try again</button>
      </div>
    )
  }
}
