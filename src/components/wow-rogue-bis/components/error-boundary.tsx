import type { ErrorInfo, ReactNode } from "react";
import { Component } from "react";

interface Props {
	children: ReactNode;
	fallback: (error: Error, reset: () => void) => ReactNode;
	/** label used in the console log */
	name?: string;
}

interface State {
	error: Error | null;
}

/** Isolates a subtree so a render error does not take down the whole page. */
export class ErrorBoundary extends Component<Props, State> {
	state: State = { error: null };

	static getDerivedStateFromError(error: Error): State {
		return { error };
	}

	componentDidCatch(error: Error, info: ErrorInfo) {
		console.error(
			`[ErrorBoundary${this.props.name ? `:${this.props.name}` : ""}]`,
			error,
			info.componentStack,
		);
	}

	reset = () => this.setState({ error: null });

	render() {
		if (this.state.error)
			return this.props.fallback(this.state.error, this.reset);
		return this.props.children;
	}
}
