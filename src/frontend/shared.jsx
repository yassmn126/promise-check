import React from 'react';
import { Inline, Lozenge, SectionMessage, Spinner, Text } from '@forge/react';

// One colour per status, the same on both screens.
const APPEARANCES = {
  onTrack: 'success',
  delivered: 'success',
  late: 'danger',
  cancelled: 'danger',
  noTicket: 'warning',
  unscheduled: 'warning',
  undated: 'neutral',
  hidden: 'neutral',
};

export const StatusLozenge = ({ status }) => (
  <Lozenge appearance={APPEARANCES[status.kind] ?? 'neutral'}>{status.label}</Lozenge>
);

/** A spinner alone is easy to miss, so say what is happening as well. */
export const Loading = ({ label }) => (
  <Inline space="space.100" alignBlock="center">
    <Spinner size="medium" label={label} />
    <Text>{label}</Text>
  </Inline>
);

/** React removes the whole screen after a crash. Show a way forward instead. */
export class ErrorBoundary extends React.Component {
  state = { hasCrashed: false };

  static getDerivedStateFromError() {
    return { hasCrashed: true };
  }

  render() {
    if (!this.state.hasCrashed) return this.props.children;
    return (
      <SectionMessage appearance="error" title="This screen stopped working">
        <Text>Close it and open it again. Your saved promises and links are safe.</Text>
      </SectionMessage>
    );
  }
}

const DATE_FORMAT = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  // The dates have no time, so a local time zone could show the day before.
  timeZone: 'UTC',
});

export function formatDate(date) {
  return DATE_FORMAT.format(new Date(`${date}T00:00:00Z`));
}

/** Forge wraps resolver errors, so look for the readable part. */
export function errorText(error) {
  return error?.message || 'Something went wrong. Try again.';
}
