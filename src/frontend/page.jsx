import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  DynamicTable,
  EmptyState,
  Inline,
  Label,
  Link,
  LoadingButton,
  SectionMessage,
  Select,
  Stack,
  Text,
  useProductContext,
  xcss,
} from '@forge/react';
import { invoke, rovo, view } from '@forge/bridge';
import { ErrorBoundary, Loading, StatusLozenge, errorText, formatDate } from './shared.jsx';

// These must match the agent in manifest.yml.
const AGENT = { type: 'forge', agentKey: 'promise-check-agent', agentName: 'Promise Check' };

const tableStyle = xcss({
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'radius.large',
  padding: 'space.100',
});

const HEAD = {
  cells: [
    { key: 'promise', content: 'Promise', width: 38 },
    { key: 'promised', content: 'Promised', width: 12 },
    { key: 'jira', content: 'Jira', width: 34 },
    { key: 'status', content: 'Status', width: 16 },
  ],
};

const PromiseCell = ({ promise }) => (
  <Stack space="space.050">
    <Text weight="semibold">{promise.text}</Text>
    {promise.customer && <Text size="small">{promise.customer}</Text>}
    <Text size="small" color="color.text.subtle">{`“${promise.quote}”`}</Text>
    {promise.quoteChanged && (
      <Text size="small" color="color.text.warning">
        This quote is no longer in the notes. Check the promise again.
      </Text>
    )}
  </Stack>
);

const LinkedTicket = ({ promise, busy, isLocked, onUnlink }) => {
  const { issue } = promise;
  return (
    <Stack space="space.050" alignInline="start">
      {issue ? (
        <Stack space="space.050">
          <Text>
            <Link href={`/browse/${issue.key}`} openNewTab>
              {`${issue.key}: ${issue.summary}`}
            </Link>
          </Text>
          <Text size="small" color="color.text.subtle">
            {[
              issue.statusName,
              issue.dueDate ? `Due ${formatDate(issue.dueDate)}` : 'No due date',
              issue.assignee ?? 'No owner',
            ].join(' · ')}
          </Text>
        </Stack>
      ) : (
        <Text color="color.text.subtle">
          {`${promise.issueKey} was deleted, or you do not have access to it.`}
        </Text>
      )}
      <LoadingButton
        appearance="subtle"
        spacing="compact"
        isLoading={busy === 'unlink'}
        isDisabled={isLocked}
        onClick={onUnlink}
      >
        Remove link
      </LoadingButton>
      {busy === 'unlink' && <Text size="small">Removing link…</Text>}
    </Stack>
  );
};

/** Suggests existing tickets first, so people do not create duplicates. */
const UnlinkedTicket = ({ promise, busy, isLocked, canCreate, onLink, onCreate }) => {
  const options = promise.candidates.map((issue) => ({
    label: `${issue.key}: ${issue.summary}`,
    value: issue.key,
  }));
  const [selected, setSelected] = useState(options[0] ?? null);
  const selectId = `match-${promise.id}`;

  return (
    <Stack space="space.100">
      {options.length > 0 ? (
        <Stack space="space.050">
          <Label labelFor={selectId}>Possible match</Label>
          <Select
            inputId={selectId}
            spacing="compact"
            options={options}
            value={selected}
            isDisabled={isLocked}
            onChange={setSelected}
          />
        </Stack>
      ) : (
        <Text color="color.text.subtle">No similar ticket found</Text>
      )}
      <Inline space="space.100" shouldWrap>
        {options.length > 0 && (
          <LoadingButton
            spacing="compact"
            isLoading={busy === 'link'}
            isDisabled={isLocked}
            onClick={() => onLink(selected.value)}
          >
            Link this ticket
          </LoadingButton>
        )}
        <LoadingButton
          appearance={options.length > 0 ? 'subtle' : 'default'}
          spacing="compact"
          isLoading={busy === 'create'}
          isDisabled={isLocked || !canCreate}
          onClick={onCreate}
        >
          Create ticket
        </LoadingButton>
      </Inline>
      {busy === 'link' && <Text size="small">{`Linking to ${selected.value}…`}</Text>}
      {busy === 'create' && <Text size="small">Creating ticket…</Text>}
    </Stack>
  );
};

const StatusCell = ({ status }) => (
  <Stack space="space.050" alignInline="start">
    <StatusLozenge status={status} />
    {status.noOwner && (
      <Text size="small" color="color.text.warning">
        No owner
      </Text>
    )}
  </Stack>
);

const App = () => {
  const context = useProductContext();
  const pageId = context?.extension?.content?.id;

  const [review, setReview] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [notice, setNotice] = useState(null);
  const [projects, setProjects] = useState([]);
  const [project, setProject] = useState(null);
  // The promise being changed, such as { id, action: 'create' }.
  const [busy, setBusy] = useState(null);

  const load = async () => {
    setIsRefreshing(true);
    setLoadError(null);
    try {
      setReview(await invoke('getReview'));
    } catch (error) {
      setLoadError(errorText(error));
    } finally {
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    load();
    // Linking still works without the project list, so only creating is affected.
    invoke('listProjects')
      .then((list) => {
        const options = list.map(({ id, key, name }) => ({ label: `${name} (${key})`, value: id }));
        setProjects(options);
        setProject(options[0] ?? null);
      })
      .catch(() => setProjects([]));
  }, []);

  const askRovo = async () => {
    setNotice(null);
    try {
      if (!(await rovo.isEnabled())) {
        setNotice({
          appearance: 'warning',
          title: 'Rovo is turned off',
          text: 'Ask your Atlassian admin to turn on Rovo for this site, then try again.',
        });
        return;
      }
      await rovo.open({
        ...AGENT,
        prompt: `Check the promises on this page (page ID ${pageId}).`,
      });
    } catch (error) {
      setNotice({ appearance: 'error', title: 'Could not open Rovo', text: errorText(error) });
      return;
    }
    // Rovo opens beside the page, so move this window out of its way.
    view.close().catch(() => {});
  };

  /**
   * Runs one change and swaps in the updated row that comes back with live Jira
   * data. The other rows did not change, so there is no need to reload them.
   */
  const change = async (promise, action, payload) => {
    setBusy({ id: promise.id, action });
    setNotice(null);
    try {
      const result = await invoke(
        { link: 'confirmMatch', create: 'createTicket', unlink: 'unlink' }[action],
        { promiseId: promise.id, ...payload },
      );
      if (result?.dueDateSkipped) {
        setNotice({
          appearance: 'warning',
          title: `${result.key} has no due date`,
          text: 'That project does not allow a due date on new tickets. Add one in Jira.',
        });
      }
      setReview((current) => ({
        ...current,
        promises: current.promises.map((row) => (row.id === promise.id ? result.promise : row)),
      }));
    } catch (error) {
      setNotice({ appearance: 'error', title: 'That did not work', text: errorText(error) });
    } finally {
      setBusy(null);
    }
  };

  if (!review) {
    if (!loadError) return <Loading label="Loading promises and checking Jira…" />;
    return (
      <Stack space="space.150" alignInline="start">
        <SectionMessage appearance="error" title="Could not load promises">
          <Text>{loadError}</Text>
        </SectionMessage>
        <Button onClick={load}>Try again</Button>
      </Stack>
    );
  }

  const noticeMessage = notice && (
    <SectionMessage appearance={notice.appearance} title={notice.title}>
      <Text>{notice.text}</Text>
    </SectionMessage>
  );

  if (review.promises.length === 0) {
    return (
      <Stack space="space.200">
        {noticeMessage}
        <EmptyState
          header={review.checkedAt ? 'No promises found' : 'Check these notes for promises'}
          description="Rovo finds what was promised to the customer and quotes the exact words. Then come back here to compare each promise with Jira."
          primaryAction={
            <Button appearance="primary" isDisabled={!pageId} onClick={askRovo}>
              Check promises
            </Button>
          }
          secondaryAction={
            <LoadingButton isLoading={isRefreshing} onClick={load}>
              Refresh
            </LoadingButton>
          }
        />
      </Stack>
    );
  }

  const attention = review.promises.filter(({ status }) => status.needsAttention).length;
  const hasUnlinked = review.promises.some(({ issueKey }) => !issueKey);

  const rows = review.promises.map((promise) => {
    const action = busy?.id === promise.id ? busy.action : null;
    // One change at a time: all promises on a page are saved together, so two
    // changes at once could overwrite each other.
    const isLocked = Boolean(busy) || isRefreshing;
    return {
      key: promise.id,
      cells: [
        { key: 'promise', content: <PromiseCell promise={promise} /> },
        {
          key: 'promised',
          content: <Text>{promise.dueDate ? formatDate(promise.dueDate) : 'No date'}</Text>,
        },
        {
          key: 'jira',
          // Keep the Box. DynamicTable calls a cell's outermost component as a
          // plain function, so hooks inside it would belong to the table, and
          // the screen would crash when a row switched between these two.
          content: (
            <Box>
              {promise.issueKey ? (
                <LinkedTicket
                  promise={promise}
                  busy={action}
                  isLocked={isLocked}
                  onUnlink={() => change(promise, 'unlink')}
                />
              ) : (
                <UnlinkedTicket
                  promise={promise}
                  busy={action}
                  isLocked={isLocked}
                  canCreate={Boolean(project)}
                  onLink={(issueKey) => change(promise, 'link', { issueKey })}
                  onCreate={() => change(promise, 'create', { projectId: project.value })}
                />
              )}
            </Box>
          ),
        },
        { key: 'status', content: <StatusCell status={promise.status} /> },
      ],
    };
  });

  return (
    <Stack space="space.200">
      <Inline spread="space-between" alignBlock="center" space="space.200" shouldWrap>
        <Text size="large" weight="semibold">
          {attention === 0
            ? 'Every promise is on track'
            : `${attention} of ${review.promises.length} ${attention === 1 ? 'needs' : 'need'} attention`}
        </Text>
        <Inline space="space.100">
          <LoadingButton isLoading={isRefreshing} isDisabled={Boolean(busy)} onClick={load}>
            Refresh
          </LoadingButton>
          <Button isDisabled={!pageId || Boolean(busy)} onClick={askRovo}>
            Check again
          </Button>
        </Inline>
      </Inline>

      {noticeMessage}
      {loadError && (
        <SectionMessage appearance="error" title="Could not refresh">
          <Text>{`${loadError} The list below may be out of date.`}</Text>
        </SectionMessage>
      )}

      {hasUnlinked && (
        <Stack space="space.050">
          <Label labelFor="project">Create new tickets in</Label>
          <Select
            inputId="project"
            options={projects}
            value={project}
            onChange={setProject}
            placeholder="No projects available"
          />
        </Stack>
      )}

      <Box xcss={tableStyle}>
        <DynamicTable label="Promises to customers" head={HEAD} rows={rows} />
      </Box>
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
