const consent = document.querySelector('#consent');
const status = document.querySelector('#status');
const feedback = document.querySelector('#feedback');
const signIn = document.querySelector('#sign-in');
const signOut = document.querySelector('#sign-out');

function message(payload) {
  return chrome.runtime.sendMessage(payload);
}

async function refresh() {
  const state = await message({ type: 'GET_STATUS' });
  consent.checked = state.consentAccepted;
  status.textContent = state.signedIn
    ? `Conectado como ${state.email || 'usuário RAI'}.`
    : 'Entre com uma conta que tenha acesso a Reuniões Avaliadas na RAI.';
  signIn.hidden = state.signedIn;
  signOut.hidden = !state.signedIn;
}

consent.addEventListener('change', async () => {
  if (!consent.checked) {
    await message({ type: 'REVOKE_CONSENT' });
    feedback.textContent = 'Consentimento e sessão removidos deste navegador. A extensão não poderá iniciar novas capturas.';
    await refresh();
    return;
  }
  await message({ type: 'ACCEPT_CONSENT' });
  feedback.textContent = 'Consentimento registrado.';
});

signIn.addEventListener('click', async () => {
  if (!consent.checked) {
    feedback.textContent = 'Confirme o consentimento antes de entrar.';
    return;
  }
  signIn.disabled = true;
  feedback.textContent = 'Abrindo login da RAI…';
  const result = await message({ type: 'SIGN_IN' });
  signIn.disabled = false;
  if (!result?.ok) {
    feedback.textContent = result?.error || 'Não foi possível entrar.';
    return;
  }
  feedback.textContent = 'Login concluído.';
  await refresh();
});

signOut.addEventListener('click', async () => {
  await message({ type: 'SIGN_OUT' });
  feedback.textContent = 'Sessão encerrada neste navegador.';
  await refresh();
});

refresh().catch(() => { status.textContent = 'Não foi possível carregar o status da extensão.'; });
