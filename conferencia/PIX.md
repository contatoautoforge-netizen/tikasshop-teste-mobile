# Operação do Pix da Tikasshop

A vitrine encaminha `/api/pedidos` para `https://kaio-conferencia-pix.vercel.app/api/vendas`. O catálogo, frete e cupons são validados por `backend/vendas.mjs`. Os adaptadores recebem os itens e o total calculados no servidor. Ao adicionar um produto ao catálogo aceito pela API, ele utiliza automaticamente o gateway ativo.

## Configuração do backend

- `PIX_PROVIDER` seleciona `pagou` ou `kirvus` para novas intenções. O pedido grava essa escolha antes da emissão. Pedidos históricos sem o campo usam KirvusPay.
- `PAGOU_API_SECRET` é o token Bearer do ambiente. `PAGOU_WEBHOOK_TOKEN` é o Security Token do webhook de transações. Configure ambos como segredos na Vercel. Produção usa `api.pagou.ai`. Os outros ambientes usam `api.sandbox.pagou.ai` e exigem credenciais, webhook e armazenamento de teste separados.
- Preserve `KIRVUS_PUBLIC_KEY`, `KIRVUS_SECRET_KEY`, `BLOB_READ_WRITE_TOKEN` e `UTMIFY_API_TOKEN`. A chave Kirvus existente também participa do fingerprint de pedidos antigos.
- Na Pagou.ai, configure o webhook de transações em `https://kaio-conferencia-pix.vercel.app/api/pagou-webhook`. Os callbacks por transação usam o mesmo endpoint com o número comercial. O receptor verifica HMAC dos bytes originais e tolera cinco minutos de diferença. A confirmação exige consulta autenticada e correspondência entre referência, transação, total e moeda.
- A API usa o mesmo número comercial como `external_ref`. O ID Pagou fica no registro do Pix. Pedidos, marcadores financeiros e recibos de entrega à UTMify usam armazenamento privado. Em caso de timeout, a API procura a referência antes de repetir uma criação. Recuperações posteriores consultam o mesmo provedor.
- Para reverter novas emissões, configure `PIX_PROVIDER=kirvus` e publique novamente o backend com os dois adaptadores. Preserve o webhook e a chave Pagou para cobranças já emitidas. O deploy anterior à migração não entende cobranças Pagou.

## Verificação

Execute `node --test backend/*.test.mjs`. Prepare o serviço com `conferencia/preparar.ps1 -Destino <pasta>`. Para uma checagem autenticada sem emissão, execute no ambiente correto `node backend/verificar-pagou.mjs`. Com o receptor e o token já publicados, `--ativar` também verifica o seletor de produção e envia duas sondas de assinatura que não correspondem a uma venda. Em produção, `HEAD /api/pedidos` retorna o gateway configurado em `X-Pix-Provider`.

Ponto de recuperação anterior à mudança: vitrine `ebffbb9efde2fa2a5d5e7fd796748e1728e35d28`, deploy `dpl_BCiixaYxvAnPV4P8W55uhwRdYGdK`. Backend anterior `dpl_3SkEQL2xKKwb2rXbGHJLqVbNWnsL`.
