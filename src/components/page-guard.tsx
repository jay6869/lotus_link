import { router } from 'expo-router';
import { Component, type ReactNode } from 'react';

import { Button, ErrorPage } from '@/components/ui';

/** Shown instead of a white screen when a page breaks. */
export function PageProblem({ onRetry }: { onRetry: () => unknown }) {
  return (
    <ErrorPage icon="alert-circle-outline" message="Something went wrong on our side. Try again in a moment." onRetry={onRetry}>
      <Button
        title="Go to Home"
        kind="ghost"
        size="md"
        full={false}
        onPress={() => {
          router.replace('/(tabs)');
          onRetry();
        }}
      />
    </ErrorPage>
  );
}

/** Around every page: if one breaks, only that page says so. Back, the tabs and the other pages keep working. */
export class PageGuard extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false };

  static getDerivedStateFromError() {
    return { broken: true };
  }

  retry = () => this.setState({ broken: false });

  render() {
    return this.state.broken ? <PageProblem onRetry={this.retry} /> : this.props.children;
  }
}
