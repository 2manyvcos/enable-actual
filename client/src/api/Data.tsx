import { FetchProvider, SSEReceiver } from '@civet/common';
import { ConfigProvider } from '@civet/core';
import { ConfigProvider as EventConfigProvider } from '@civet/events';
import { type ReactNode } from 'react';

const apiURL = new URL(
  'api/',
  window.enableActual.publicURL.replace(/\/*$/, '/'),
);

const dataProvider = new FetchProvider({
  baseURL: apiURL,
  handleError: async (_requestURL, _request, response) => {
    let message;
    try {
      message = await response.text();
    } catch {
      // ignore
    }
    throw new Error(message || response.statusText);
  },
});

let sourceController: AbortController | undefined;
let currentEventSource: EventSource | undefined;
const nextEventSource = () => {
  sourceController?.abort();
  // Aborting the controller only detaches the listeners: close the previous
  // stream explicitly, otherwise it keeps reconnecting in the background.
  currentEventSource?.close();
  sourceController = new AbortController();
  const eventSource = new EventSource(new URL('v1/events', apiURL));
  currentEventSource = eventSource;
  eventSource.addEventListener(
    'error',
    () => {
      console.warn('Error connecting to the event stream');
    },
    { signal: sourceController.signal },
  );
  window.addEventListener(
    'beforeunload',
    () => {
      eventSource.close();
    },
    { signal: sourceController.signal },
  );
  return eventSource;
};

const eventReceiver = new SSEReceiver(nextEventSource());
// A page loaded in a background tab does not need the stream until it is shown.
if (document.visibilityState === 'hidden') currentEventSource?.close();

const reconnect = () => {
  eventReceiver.setEventSource(nextEventSource());
  dataProvider.notify(undefined);
};

window.addEventListener('online', () => {
  // A hidden tab reconnects when it becomes visible again.
  if (document.visibilityState === 'visible') reconnect();
});

// Close the stream while the tab is hidden: an open request keeps scale-to-zero
// hosts (Cloud Run, other serverless platforms) running and billed. Reconnect
// and refresh the data when the tab is shown again.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    currentEventSource?.close();
  } else {
    reconnect();
  }
});

export default function Data({ children }: { children: ReactNode }) {
  return (
    <ConfigProvider dataProvider={dataProvider}>
      <EventConfigProvider eventReceiver={eventReceiver}>
        {children}
      </EventConfigProvider>
    </ConfigProvider>
  );
}
