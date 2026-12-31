const ALLOWED_ORIGINS = new Set([
  'https://alongsidedigital.co.uk',
  'https://www.alongsidedigital.co.uk',
  'https://presenter.alongsidedigital.co.uk',
  'tauri://localhost',
  'http://tauri.localhost',
  'https://tauri.localhost',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:5178',
  'http://127.0.0.1:5178',
]);

function resolveCorsOrigin(event) {
  const reqHeaders = event.headers || {};
  const origin = (reqHeaders.origin || reqHeaders.Origin || '').trim();
  if (ALLOWED_ORIGINS.has(origin)) {
    return origin;
  }
  return 'https://presenter.alongsidedigital.co.uk';
}

export async function handler(event) {
  const corsOrigin = resolveCorsOrigin(event);
  const baseHeaders = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': corsOrigin,
    Vary: 'Origin',
  };

  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 204,
      headers: {
        ...baseHeaders,
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Accept, Content-Type',
      },
      body: '',
    };
  }

  if (event.httpMethod && event.httpMethod !== 'GET') {
    return {
      statusCode: 405,
      headers: baseHeaders,
      body: JSON.stringify({ error: 'Method Not Allowed' }),
    };
  }

  const apiKey = (process.env.YOUVERSION_API_KEY || '').trim();
  if (!apiKey) {
    return {
      statusCode: 500,
      headers: baseHeaders,
      body: JSON.stringify({ error: 'YOUVERSION_API_KEY is not configured on the server.' }),
    };
  }

  const { endpoint, ...otherQuery } = event.queryStringParameters || {};
  if (!endpoint || typeof endpoint !== 'string') {
    return {
      statusCode: 400,
      headers: baseHeaders,
      body: JSON.stringify({ error: 'Missing endpoint query parameter' }),
    };
  }

  let decodedEndpoint;
  try {
    decodedEndpoint = decodeURIComponent(endpoint);
  } catch {
    return {
      statusCode: 400,
      headers: baseHeaders,
      body: JSON.stringify({ error: 'Invalid endpoint encoding' }),
    };
  }

  const ALLOWED_PATH_RE = /^\/bibles(?:\/[a-zA-Z0-9._-]+)*$/;
  if (
    !ALLOWED_PATH_RE.test(decodedEndpoint) ||
    decodedEndpoint.includes('..') ||
    endpoint.includes('%')
  ) {
    return {
      statusCode: 403,
      headers: baseHeaders,
      body: JSON.stringify({ error: 'Forbidden endpoint path' }),
    };
  }

  const qs = new URLSearchParams(otherQuery).toString();
  const url = `https://api.youversion.com/v1${decodedEndpoint}${qs ? '?' + qs : ''}`;

  try {
    const res = await fetch(url, {
      headers: {
        'X-YVP-App-Key': apiKey,
        Accept: 'application/json',
      },
    });

    const data = await res.text();
    return {
      statusCode: res.status,
      headers: baseHeaders,
      body: data,
    };
  } catch {
    return {
      statusCode: 500,
      headers: baseHeaders,
      body: JSON.stringify({ error: 'Upstream request failed' }),
    };
  }
}
