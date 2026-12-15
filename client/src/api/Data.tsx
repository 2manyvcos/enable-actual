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
const allocateEventSource = () => {
  sourceController?.abort();
  sourceController = new AbortController();
  const eventSource = new EventSource(new URL('v1/events', apiURL));
  eventSource.addEventListener(
    'error',
    () => {
      console.warn('Error connecting to the event stream');
    },
    { signal: sourceController.signal },
  );
  sourceController.signal.addEventListener('abort', () => {
    eventSource.close();
  });
  return eventSource;
};

const eventReceiver = new SSEReceiver(allocateEventSource());

function isWindowActive() {
  return (
    document.visibilityState !== 'hidden' && (window.navigator?.onLine ?? true)
  );
}
if (!isWindowActive()) sourceController?.abort();
function windowStateChanged() {
  if (!isWindowActive()) {
    sourceController?.abort();
    return;
  }
  eventReceiver.setEventSource(allocateEventSource());
  dataProvider.notify(undefined);
}
document.addEventListener('visibilitychange', windowStateChanged);
window.addEventListener('online', windowStateChanged);
window.addEventListener('offline', windowStateChanged);
window.addEventListener('beforeunload', () => {
  sourceController?.abort();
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
