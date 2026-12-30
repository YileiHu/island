import { Component, type ReactNode } from "react";
import { RefreshCw } from "lucide-react";
import { useT } from "../i18n";
import Button from "./Button";
import WindowNotice from "./WindowNotice";

interface Props {
  children: ReactNode;
  onError?: () => void;
}

interface State {
  error: Error | null;
}

function ErrorNotice({ error }: { error: Error }) {
  const { t } = useT();
  return (
    <WindowNotice title={t["common.renderFailed"]} message={
      <p className="my-4 select-text break-words text-body text-secondary">{error.message}</p>
    }>
      <Button variant="primary" size="sm" onClick={() => window.location.reload()}>
        <RefreshCw size={16} />{t["common.reload"]}
      </Button>
    </WindowNotice>
  );
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch() {
    this.props.onError?.();
  }

  render() {
    if (this.state.error) return <ErrorNotice error={this.state.error} />;
    return this.props.children;
  }
}
