# Reprotel Daily Audit

Extensão interna para capturar, mediante consentimento, as **legendas em texto** de uma Daily no Google Meet e enviar a avaliação à RAI.

## Segurança e acesso

- O usuário entra com a mesma conta Google usada na RAI.
- A RAI valida a sessão e exige a permissão `gestor-projetos.reunioes` antes de aceitar uma captura.
- Não existe webhook secreto nem token de serviço no pacote.
- A captura só começa ao clicar no ícone da extensão; ela nunca inicia automaticamente.
- O conteúdo enviado é: transcrição de legendas, nomes exibidos, título/ID da reunião, equipe e horários. Não há captura de áudio, vídeo, arquivos, calendário ou outras abas.

## Desenvolvimento local

1. Abra `chrome://extensions` e ative o modo de desenvolvedor.
2. Clique em **Carregar sem compactação** e selecione esta pasta.
3. Abra a tela da extensão, aceite o tratamento de dados e entre com sua conta RAI.
4. Abra uma Daily no Google Meet e clique no ícone da extensão para iniciar/parar.

## Publicação

Antes de publicar, é obrigatório:

1. Configurar no Supabase Auth a Redirect URL exibida por `chrome.identity.getRedirectURL('supabase-auth')` (`https://<ID_DA_EXTENSAO>.chromiumapp.org/*`).
2. Confirmar que a política em `https://rai.reprotel.com.br/privacidade#extensao-daily` está publicada junto com a RAI.
3. Revisar no Chrome Web Store as declarações de privacidade para refletir exatamente esta política.
4. Gerar o ZIP com `npm run package`; o arquivo gerado é o que vai para a Chrome Web Store.

O endpoint da RAI ainda aceita o webhook n8n legado durante a transição, mas esta versão não o chama.
