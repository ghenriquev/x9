// Reprotel Daily Audit — service worker MV3.
// A extensão só captura após consentimento explícito e login RAI. Não há
// segredo compartilhado no pacote: o envio usa o JWT GoTrue do próprio usuário.

const SUPABASE_URL = 'https://sb.reprotel.com.br';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_BMULyjR5QZIz4H2Wt2Es2w_EcGJ9eXV';
const SESSION_KEY = 'raiDailySession';
const CONSENT_KEY = 'raiDailyConsentV1';

async function readSession() {
  const { [SESSION_KEY]: session } = await chrome.storage.local.get(SESSION_KEY);
  return session || null;
}

async function writeSession(session) {
  await chrome.storage.local.set({ [SESSION_KEY]: session });
}

async function clearSession() {
  await chrome.storage.local.remove(SESSION_KEY);
}

async function hasConsent() {
  const { [CONSENT_KEY]: accepted } = await chrome.storage.local.get(CONSENT_KEY);
  return accepted === true;
}

async function setBadge(tabId, recording) {
  try {
    await chrome.action.setBadgeText({ tabId, text: recording ? 'REC' : '' });
    if (recording) await chrome.action.setBadgeBackgroundColor({ tabId, color: '#b42318' });
  } catch { /* a aba pode ter sido fechada */ }
}

function notify(tabId, text, tone = 'info', autoHideMs = 0) {
  chrome.tabs.sendMessage(tabId, { type: 'BANNER', text, tone, autoHideMs }).catch(() => {});
}

async function openOnboarding() {
  await chrome.tabs.create({ url: chrome.runtime.getURL('onboarding.html') });
}

function parseOAuthCallback(callbackUrl) {
  const url = new URL(callbackUrl);
  const params = new URLSearchParams(url.hash.slice(1));
  const error = params.get('error_description') || params.get('error');
  if (error) throw new Error(error);
  const accessToken = params.get('access_token');
  const refreshToken = params.get('refresh_token');
  const expiresIn = Number(params.get('expires_in') || 0);
  if (!accessToken || !refreshToken || !expiresIn) throw new Error('A RAI não retornou uma sessão válida.');
  const encodedPayload = accessToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
  const paddedPayload = encodedPayload + '='.repeat((4 - (encodedPayload.length % 4)) % 4);
  const payload = JSON.parse(atob(paddedPayload));
  return {
    accessToken,
    refreshToken,
    expiresAt: Date.now() + Math.max(0, expiresIn - 60) * 1000,
    email: typeof payload.email === 'string' ? payload.email : '',
  };
}

async function signIn() {
  const redirectTo = chrome.identity.getRedirectURL('supabase-auth');
  const url = new URL(`${SUPABASE_URL}/auth/v1/authorize`);
  url.searchParams.set('provider', 'google');
  url.searchParams.set('redirect_to', redirectTo);
  url.searchParams.set('prompt', 'select_account');

  const callbackUrl = await chrome.identity.launchWebAuthFlow({ url: url.toString(), interactive: true });
  if (!callbackUrl) throw new Error('Login cancelado.');
  const session = parseOAuthCallback(callbackUrl);
  await writeSession(session);
  return session;
}

async function accessToken() {
  const session = await readSession();
  if (!session) throw new Error('Entre com sua conta RAI para enviar a Daily.');
  if (Date.now() < Number(session.expiresAt || 0)) return session.accessToken;

  const response = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_PUBLISHABLE_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ refresh_token: session.refreshToken }),
  });
  if (!response.ok) {
    await clearSession();
    throw new Error('Sua sessão RAI expirou. Entre novamente.');
  }
  const refreshed = await response.json();
  const next = {
    accessToken: refreshed.access_token,
    refreshToken: refreshed.refresh_token,
    expiresAt: Date.now() + Math.max(0, Number(refreshed.expires_in || 0) - 60) * 1000,
    email: session.email || '',
  };
  await writeSession(next);
  return next.accessToken;
}

async function startRecording(tab) {
  if (!tab?.id || !tab.url?.startsWith('https://meet.google.com/')) {
    if (tab?.id) await setBadge(tab.id, false);
    return;
  }
  if (!await hasConsent() || !await readSession()) {
    await openOnboarding();
    return;
  }
  const response = await chrome.tabs.sendMessage(tab.id, { type: 'START_TRANSCRIPTION' }).catch(() => null);
  if (!response?.ok) {
    notify(tab.id, 'Abra ou recarregue a aba do Google Meet antes de iniciar.', 'warning', 6000);
    return;
  }
  await chrome.storage.session.set({ recordingState: { tabId: tab.id, startTime: new Date().toISOString() } });
  await setBadge(tab.id, true);
}

async function sendToRai(payload) {
  const token = await accessToken();
  const response = await fetch(`${SUPABASE_URL}/functions/v1/daily-audit-ingest`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: SUPABASE_PUBLISHABLE_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  if (response.status === 401) {
    await clearSession();
    throw new Error('Sua sessão RAI expirou. Entre novamente.');
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || `Falha ao enviar (${response.status}).`);
  }
}

function brDate(date) {
  return date.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
}

async function stopRecording() {
  const { recordingState } = await chrome.storage.session.get('recordingState');
  if (!recordingState) return;
  await chrome.storage.session.remove('recordingState');
  const { tabId, startTime } = recordingState;
  const startedAt = new Date(startTime);
  const endedAt = new Date();
  notify(tabId, 'Finalizando a transcrição e enviando para a RAI…', 'info');

  const result = await chrome.tabs.sendMessage(tabId, { type: 'STOP_TRANSCRIPTION' }).catch(() => null);
  await setBadge(tabId, false);
  if (!result?.transcript) {
    notify(tabId, 'Nenhuma legenda foi capturada. Confira se as legendas do Meet estavam ativas.', 'warning', 7000);
    return;
  }

  const metadata = await chrome.tabs.sendMessage(tabId, { type: 'GET_METADATA' }).catch(() => ({}));
  const date = brDate(startedAt);
  const meetingId = metadata.meetingId || 'sem-id';
  try {
    await sendToRai({
      schemaVersion: '10.1',
      auditKey: `${meetingId}|${date}`,
      deliveryId: crypto.randomUUID(),
      sequenceNumber: 1,
      isFinal: true,
      ...metadata,
      date,
      startTime: startedAt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
      endTime: endedAt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
      duration: `${Math.max(1, Math.round((endedAt - startedAt) / 60000))}min`,
      lineCount: result.lineCount,
      hasTranscript: true,
      transcript: result.transcript,
    });
    notify(tabId, 'Daily enviada para avaliação na RAI.', 'success', 6000);
  } catch (error) {
    console.error('[Reprotel Daily Audit] envio falhou:', error);
    notify(tabId, error instanceof Error ? error.message : 'Falha ao enviar a Daily.', 'warning', 8000);
  }
}

chrome.action.onClicked.addListener(async (tab) => {
  const { recordingState } = await chrome.storage.session.get('recordingState');
  if (recordingState) await stopRecording();
  else await startRecording(tab);
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type === 'CONTENT_STOP') {
    stopRecording().then(() => sendResponse({ ok: true }));
    return true;
  }
  if (message.type === 'GET_STATUS') {
    Promise.all([hasConsent(), readSession()]).then(([consentAccepted, session]) => {
      sendResponse({ consentAccepted, signedIn: !!session, email: session?.email || '' });
    });
    return true;
  }
  if (message.type === 'ACCEPT_CONSENT') {
    chrome.storage.local.set({ [CONSENT_KEY]: true }).then(() => sendResponse({ ok: true }));
    return true;
  }
  if (message.type === 'REVOKE_CONSENT') {
    Promise.all([
      chrome.storage.local.remove(CONSENT_KEY),
      clearSession(),
    ]).then(() => sendResponse({ ok: true }));
    return true;
  }
  if (message.type === 'SIGN_IN') {
    signIn().then(
      (session) => sendResponse({ ok: true, email: session.email }),
      (error) => sendResponse({ ok: false, error: error instanceof Error ? error.message : 'Falha no login.' }),
    );
    return true;
  }
  if (message.type === 'SIGN_OUT') {
    clearSession().then(() => sendResponse({ ok: true }));
    return true;
  }
  return false;
});
