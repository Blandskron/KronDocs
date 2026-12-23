import type { PropsWithChildren } from "react";
import { Component } from "react";
import { ErrorState } from "@/shared/ui/ErrorState.tsx";

export type ErrorBoundaryProps = PropsWithChildren<{
  resetKey?: string;
}>;

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (this.state.failed && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ failed: false });
    }
  }
  render() {
    if (this.state.failed)
      return (
        <main className="page-state" id="main-content" tabIndex={-1}>
          <ErrorState
            as="div"
            headingLevel="h1"
            title="No pudimos mostrar esta página"
            description="Vuelve a cargar para recuperar la aplicación."
            onRetry={() => window.location.reload()}
          />
        </main>
      );
    return this.props.children;
  }
}
