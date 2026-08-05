// Reprotel Daily Audit — coleta local das legendas do Google Meet.
// A captura só começa por um clique explícito no ícone da extensão. Nenhum
// áudio, vídeo, arquivo ou conteúdo fora do Meet é acessado.

const TEAMS = [
  { keywords: ['cs', 'onboard'], all: true, team: 'CS Onboard', listId: '901326577901' },
  { keywords: ['atendimento'], team: 'Atendimento', listId: '901319425135' },
  { keywords: ['email'], team: 'Email MKT', listId: '901314467929' },
  { keywords: ['web'], team: 'Web', listId: '901315139843' },
  { keywords: ['design'], team: 'Design', listId: '901314310844' },
  { keywords: ['copy'], team: 'Copy', listId: '901314436724' },
  { keywords: ['conteúdo', 'conteudo', 'content'], team: 'Conteúdo', listId: '901326679617' },
  { keywords: ['ads'], team: 'Ads', listId: '901315117592' },
  { keywords: ['cs'], team: 'CS', listId: '901315445687' },
];

let recording = false;
let banner;
let observer;
let poll;
let leavePoll;
let activeBlocks = new Map();
let lines = [];
let seenLines = new Set();
let participants = new Set();

function meetingTitle() {
  return document.querySelector('[data-meeting-title]')?.textContent?.trim()
    || document.title.replace(/^Meet[:\s-]+/i, '').replace(/\s*-\s*Google Meet\s*$/i, '').trim();
}

function meetingId() {
  return location.pathname.match(/\/([a-z]+-[a-z]+-[a-z]+)/)?.[1] || location.pathname.split('/').pop() || '';
}

function teamFor(title) {
  const lower = title.toLowerCase();
  return TEAMS.find((candidate) => candidate.all
    ? candidate.keywords.every((keyword) => lower.includes(keyword))
    : candidate.keywords.some((keyword) => lower.includes(keyword))) || null;
}

function currentUser() {
  for (const selector of ['[data-self-name]', '.awLEm']) {
    const value = document.querySelector(selector)?.textContent?.trim();
    if (value && !/^voc[eê]$/i.test(value)) return value;
  }
  for (const button of document.querySelectorAll('button[aria-label]')) {
    const match = (button.getAttribute('aria-label') || '').match(/(?:mais op[çc][õo]es para|more options for)\s+(.+)$/i);
    if (match?.[1]) return match[1].trim();
  }
  return '';
}

function snapshotParticipants() {
  for (const tile of document.querySelectorAll('[data-participant-id]')) {
    const labelled = [...tile.querySelectorAll('[aria-label]')]
      .map((node) => node.getAttribute('aria-label') || '')
      .find((label) => /(?:mais op[çc][õo]es para|more options for)\s+/i.test(label));
    const name = labelled?.match(/(?:mais op[çc][õo]es para|more options for)\s+(.+)$/i)?.[1]?.trim();
    if (name && !/^voc[eê]$/i.test(name)) participants.add(name);
  }
}

function metadata() {
  snapshotParticipants();
  const title = meetingTitle();
  const team = teamFor(title);
  return {
    meetTitle: title,
    meetingId: meetingId(),
    currentUser: currentUser(),
    participants: [...participants],
    team: team?.team || '',
    listId: team?.listId || '',
    meetingType: /treinamento/i.test(title) ? 'treinamento' : 'daily',
  };
}

function showBanner(text, tone = 'info') {
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'reprotel-daily-audit-banner';
    Object.assign(banner.style, {
      position: 'fixed', top: '16px', left: '50%', transform: 'translateX(-50%)', zIndex: '2147483647',
      padding: '10px 18px', borderRadius: '999px', color: '#fff', font: '600 13px Arial, sans-serif',
      boxShadow: '0 4px 24px rgba(0, 0, 0, .35)', pointerEvents: 'none',
    });
    document.body.appendChild(banner);
  }
  banner.style.background = tone === 'success' ? '#15803d' : tone === 'warning' ? '#b45309' : '#b42318';
  banner.textContent = text;
  banner.style.display = 'block';
}

function hideBanner() {
  if (banner) banner.style.display = 'none';
}

function captionsButton() {
  return document.querySelector('button[jsname="RrG0hf"]')
    || [...document.querySelectorAll('button[aria-label], [role="button"][aria-label]')]
      .find((button) => /legenda|caption|subtitle/i.test(button.getAttribute('aria-label') || ''));
}

function enableCaptionsOnce() {
  const button = captionsButton();
  const label = button?.getAttribute('aria-label') || '';
  if (button && /ativar|turn on|enable|mostrar/i.test(label)) button.click();
}

function captionContainer() {
  return document.querySelector('.a4cQT, div[jsname="dsyhDe"], [role="region"][aria-label*="legenda" i], [role="region"][aria-label*="caption" i]');
}

function captionBlocks() {
  const container = captionContainer();
  if (!container) return [];
  return [...container.querySelectorAll('.nMcdL')].map((block) => {
    const speaker = block.querySelector('.NWpY1d, .zs7s8d, .KcIKyf')?.innerText?.trim() || '';
    let text = block.querySelector('.bh44bd, .iTTPOb, .VbkSUe, [jsname="tgaKEf"]')?.innerText?.trim() || '';
    if (!text) {
      const full = block.innerText?.trim() || '';
      text = speaker && full.startsWith(speaker) ? full.slice(speaker.length).trim() : full;
    }
    return { block, speaker, text };
  }).filter(({ text }) => !!text);
}

function commit(line) {
  if (!line?.text) return;
  const key = `${line.speaker}|${line.text}`.toLowerCase();
  if (seenLines.has(key)) return;
  seenLines.add(key);
  lines.push({ speaker: line.speaker, text: line.text });
  if (line.speaker && !/^voc[eê]$/i.test(line.speaker)) participants.add(line.speaker);
}

function syncCaptions() {
  snapshotParticipants();
  const live = new Set();
  for (const { block, speaker, text } of captionBlocks()) {
    live.add(block);
    activeBlocks.set(block, { speaker, text });
  }
  for (const [block, line] of activeBlocks) {
    if (!live.has(block) && !document.contains(block)) {
      commit(line);
      activeBlocks.delete(block);
    }
  }
}

function inCall() {
  return !!(document.querySelector('button[jsname="CQylAd"]')
    || [...document.querySelectorAll('button[aria-label]')]
      .find((button) => /sair da chamada|leave call|encerrar chamada/i.test(button.getAttribute('aria-label') || '')));
}

function begin() {
  if (recording) return { ok: true };
  recording = true;
  lines = [];
  seenLines.clear();
  activeBlocks.clear();
  participants.clear();
  enableCaptionsOnce();
  syncCaptions();
  poll = setInterval(syncCaptions, 700);
  observer = new MutationObserver(syncCaptions);
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  leavePoll = setInterval(() => { if (recording && !inCall()) requestStop(); }, 1500);
  showBanner('Reprotel: transcrevendo as legendas desta Daily.', 'info');
  return { ok: true };
}

function end() {
  if (!recording) return { transcript: '', lineCount: 0 };
  recording = false;
  clearInterval(poll);
  clearInterval(leavePoll);
  observer?.disconnect();
  for (const line of activeBlocks.values()) commit(line);
  activeBlocks.clear();
  hideBanner();
  const self = currentUser();
  return {
    transcript: lines.map(({ speaker, text }) => {
      const normalized = /^(voc[eê]|you)$/i.test(speaker) && self ? self : speaker;
      return normalized ? `${normalized}: ${text}` : text;
    }).join('\n'),
    lineCount: lines.length,
  };
}

function requestStop() {
  if (!recording) return;
  chrome.runtime.sendMessage({ type: 'CONTENT_STOP' }).catch(() => {});
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type === 'GET_METADATA') {
    sendResponse(metadata());
    return true;
  }
  if (message.type === 'START_TRANSCRIPTION') {
    sendResponse(begin());
    return true;
  }
  if (message.type === 'STOP_TRANSCRIPTION') {
    sendResponse(end());
    return true;
  }
  if (message.type === 'BANNER') {
    showBanner(message.text, message.tone);
    if (message.autoHideMs) setTimeout(hideBanner, message.autoHideMs);
  }
  return false;
});
