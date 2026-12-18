import { Component, type ReactNode } from "react";
import { Icon } from "./icons";

/** Shows a message instead of a blank page when a component throws while rendering. */
export default class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="alert error" role="alert">
        <Icon.alert size={16} />
        <span className="grow"><b>Something went wrong on this page.</b> Reload to try again. Your saved data is not affected.</span>
        <button type="button" className="btn small" onClick={() => window.location.reload()}>Reload</button>
      </div>
    );
  }
}
