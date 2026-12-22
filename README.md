# Promise Check

Catch the promises your team makes to customers before they quietly slip.

Promise Check is an Atlassian Forge app for Confluence and Jira. A Rovo agent
finds the promises in customer call notes, and the app checks each one against
live Jira work.

**Want to try it?** Follow the [setup guide](docs/submission/setup-guide.md). It
has the install link and sample call notes, and takes about 10 minutes.

## How it works

1. **Find.** The Rovo agent reads a Confluence page and picks out what your side
   promised, by when, and in which exact words. The app rejects any quote that is
   not on the page.
2. **Compare.** A review screen under the page title shows each promise next to
   its Jira ticket, with a live status such as "On track" or "Late by 19 days".
3. **Act.** Link a suggested ticket or create a missing one. Nothing is linked or
   created until a person clicks.
4. **Share.** A panel on each linked Jira ticket shows who was promised the work
   and by when. Quotes appear only for people who can open the call notes.

## Architecture

```mermaid
flowchart TB
  subgraph find["1. Find the promises"]
    direction LR
    notes["<b>Call notes</b><br/>Confluence page"]
    agent["<b>Promise Check agent</b><br/>Rovo, two actions:<br/>Read call notes<br/>Save promises, you confirm"]
    quote["<b>Quote check</b><br/>App code rejects any<br/>quote not on the page"]
    storage[("<b>Forge storage</b><br/>Promises and<br/>ticket links")]
    notes --> agent --> quote --> storage
  end
  subgraph check["2. Check them against Jira"]
    direction LR
    tickets["<b>Live Jira tickets</b><br/>Due date, owner, status"]
    status["<b>Status check</b><br/>App code: fixed rules,<br/>not AI"]
    review["<b>Review screen</b><br/>Confluence byline, UI Kit"]
    panel["<b>Customer promises panel</b><br/>Inside the Jira ticket"]
    tickets --> status
    status --> review
    status --> panel
    review -->|"A person clicks to link<br/>or create a ticket"| tickets
  end
  find -->|"Saved promises"| check

  classDef atlassian fill:#f0f6ff,stroke:#8fb8f6,color:#172b4d
  classDef agent fill:#f8f1ff,stroke:#c49ae8,color:#172b4d
  classDef code fill:#1c2b54,stroke:#8fb8f6,color:#ffffff
  classDef store fill:#ffffff,stroke:#1c2b54,color:#172b4d
  classDef group fill:none,stroke:#8590a2
  class notes,tickets,review,panel atlassian
  class agent agent
  class quote,status code
  class storage store
  class find,check group
```

**Built for trust:** the app runs on Atlassian and works in Confluence and Jira as
the current user. People approve every change, and no external AI service is used.

## Where things are

| Path | What it holds |
|---|---|
| `manifest.yml` | Forge modules and permissions |
| `prompts/agent.txt` | The Rovo agent's instructions |
| `src/index.js` | The agent's two actions: read call notes, save promises |
| `src/resolvers.js` | Backend for the two screens |
| `src/frontend/` | Confluence review screen and Jira panel (UI Kit) |
| `src/lib/` | Quote checks, ticket matching, status and storage |
| `test/` | Automated tests |

## Development

You need Node.js and the
[Forge CLI](https://developer.atlassian.com/platform/forge/getting-started/).

```sh
npm install
npm test
```

To deploy your own copy, run `forge register` first so it gets its own app ID,
then `forge deploy` and `forge install`.
