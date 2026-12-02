# Prévia Pixnerva

Referência de produção em 2 de dezembro de 2026: commit `083bf20c7f228a78863a308a6cd3d7a7e31fb981`, vitrine `dpl_8KPqdhKcpq8o9A49BScaYX6xZEMp` e serviço `dpl_HEQx9VHQ9gaCpJ2FCwNjqZuwgsJM`. A produção usa KirvusPay em `/api/pedidos` via `kaio-conferencia-pix.vercel.app/api/vendas`. As integrações antigas continuam usando as variáveis de produção documentadas em PIX.md.

A branch `preview/pixnerva-20261202` usa funções no próprio deployment da vitrine. O navegador envia a compra para `/api/pedidos` da mesma origem. A função exige Preview, PIX_PROVIDER=pixnerva e o ID do Blob privado exclusivo. O domínio público `tikasshop-pixnerva-hook.vercel.app` recebe as notificações em `/api/pixnerva-webhook`. Sua API de pedidos recusa emissões. A exceção de proteção é exclusiva desse alias. Ao republicar, aponte o alias do webhook para o novo deployment depois do teste.

A Pixnerva recebe reais em POST /sales. Cada intenção tem externalId e idempotency-key próprios do preview. O registro privado guarda o ID da venda e o transactionId da adquirente. O identificador estável e a consulta autenticada protegem a recuperação após timeout. O webhook cadastrado no painel valida HMAC-SHA256 e timestamp do corpo original e só processa referências deste preview. Uma consulta GET /sales/:id valida cada confirmação. A conta é determinada pela chave exclusiva do seller usada na consulta. O QR usa o pixCode do provedor. A expiração solicitada é de 30 minutos.

PIXNERVA_API_KEY, PIXNERVA_WEBHOOK_SECRET, PIXNERVA_PREVIEW_SECRET e PIX_PROVIDER pertencem à branch. PIXNERVA_PREVIEW_STORE_ID e PIXNERVA_PREVIEW_READ_WRITE_TOKEN pertencem à conexão de armazenamento de Preview. O endpoint de marketing é substituído por recibos privados de teste. Os eventos locais do pixel ficam em sessionStorage na chave preview:pixel. As UTMs e o formato do pedido seguem os contratos da loja. As simulações executam offline com node --test backend/*.test.mjs.

A API financeira é real. Abra a oferta do triciclo no deployment da branch, escolha uma variante e confira o valor de R$ 107,90. Use dados legítimos. Fazer pedido emite o Pix. O cliente pode consultar o mesmo pedido após recarregar ou clicar em Atualizar situação do pedido. Somente o titular deve efetuar o pagamento se quiser validar a liquidação.

## Ativação futura

Esta branch bloqueia build de produção. Uma aprovação futura deve portar o adaptador e o tratamento de webhooks e estados para o serviço de produção a partir da main vigente, parametrizar a referência externa por ambiente, preparar segredo, endpoint e armazenamento de produção e verificar um webhook correspondente. O transporte de atribuição em produção continua sendo UTMify. Depois de validar a implantação compatível com os três provedores, incluir pixnerva no seletor operacional. Para reversão, voltar o seletor a kirvus e manter o receptor, as credenciais e o adaptador Pixnerva atendendo às cobranças existentes. Não promover integralmente este deployment de teste.

