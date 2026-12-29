import { t, tText } from '../i18n/language';
import { API_PATH, READING, type ApiCalls, type ApiPath } from '../net/accounts';
import { SERVER_PATH } from '../net/protocol';

/** Has a message that players can understand, in their language. */
export class ApiError extends Error {
  constructor(
    /** Status of the answer; 0 if there was none. */
    readonly status: number,
    message: string,
  ) {
    super(tText(message));
  }
}

const NO_SERVER = t('The game server cannot be reached. Is it running?');
const OFFLINE = t('You are offline. You can still play alone.');

/** Asks the server something about accounts. The browser adds the session cookie by itself. */
export async function callApi<P extends ApiPath>(path: P, body: ApiCalls[P][0]): Promise<ApiCalls[P][1]> {
  let response: Response;
  let data: unknown;
  try {
    response = await fetch(SERVER_PATH + API_PATH + path, {
      ...(READING.includes(path)
        ? {}
        : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
      // A match is often finished just before the page is closed.
      keepalive: true,
    });
    data = await response.json();
  } catch {
    // Also when something else than the game server has answered.
    throw new ApiError(0, navigator.onLine === false ? OFFLINE : NO_SERVER);
  }
  if (response.ok) return data as ApiCalls[P][1];
  const message = typeof data === 'object' && data !== null && 'error' in data ? String(data.error) : NO_SERVER;
  throw new ApiError(response.status, message);
}
