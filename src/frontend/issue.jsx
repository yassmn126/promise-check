import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Button,
  Inline,
  Link,
  SectionMessage,
  Stack,
  Text,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { ErrorBoundary, Loading, StatusLozenge, errorText, formatDate } from './shared.jsx';

/** One promise that depends on the ticket being viewed. */
const PromiseItem = ({ promise }) => {
  const customer = promise.customer || 'a customer';
  const deadline = promise.dueDate ? ` by ${formatDate(promise.dueDate)}` : '';
  return (
    <Stack space="space.100">
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Text weight="semibold">{`Promised to ${customer}${deadline}`}</Text>
        <StatusLozenge status={promise.status} />
      </Inline>
      {promise.notes ? (
        <Stack space="space.050">
          <Text>{promise.notes.text}</Text>
          <Text color="color.text.subtle">{`“${promise.notes.quote}”`}</Text>
          {promise.notes.url && (
            <Text size="small">
              <Link href={promise.notes.url} openNewTab>
                {promise.notes.title}
              </Link>
            </Text>
          )}
        </Stack>
      ) : (
        <Text color="color.text.subtle">
          The details are in call notes you do not have access to.
        </Text>
      )}
    </Stack>
  );
};

const App = () => {
  const [promises, setPromises] = useState(null);
  const [error, setError] = useState(null);

  const load = async () => {
    setError(null);
    setPromises(null);
    try {
      setPromises(await invoke('getIssuePromises'));
    } catch (failure) {
      setError(errorText(failure));
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (error) {
    return (
      <Stack space="space.100" alignInline="start">
        <SectionMessage appearance="error" title="Could not load promises">
          <Text>{error}</Text>
        </SectionMessage>
        <Button onClick={load}>Try again</Button>
      </Stack>
    );
  }
  if (!promises) return <Loading label="Loading promises…" />;
  if (promises.length === 0) {
    return <Text color="color.text.subtle">No customer promises depend on this ticket.</Text>;
  }
  return (
    <Stack space="space.300">
      {promises.map((promise) => (
        <PromiseItem key={promise.id} promise={promise} />
      ))}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);
