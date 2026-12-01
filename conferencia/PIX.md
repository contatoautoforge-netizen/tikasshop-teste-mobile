# Operação do Pix da Tikasshop

A vitrine encaminha `/api/pedidos` para `https://kaio-conferencia-pix.vercel.app/api/vendas`. O catálogo, frete e cupons são validados por `backend/vendas.mjs`. Os adaptadores recebem os itens e o total calculados no servidor. Ao adicionar um produto ao catálogo aceito pela API, ele utiliza automaticamente o gateway ativo.

## Configuração do backend

- `PIX_PROVIDER` seleciona `pagou` ou `kirvus` para novas intenções. O pedido grava essa escolha antes da emissão. Pedidos históricos sem o campo usam KirvusPay.
- `PAGOU_API_SECRET` é o token Bearer do ambiente. `PAGOU_WEBHOOK_TOKEN` é o Security Token do webhook de transações. Configure ambos como segredos na Vercel. Produção usa `api.pagou.ai`. Os outros ambientes usam `api.sandbox.pagou.ai` e exigem credenciais, webhook e armazenamento de teste separados.
- Preserve `KIRVUS_PUBLIC_KEY`, `KIRVUS_SECRET_KEY`, `BLOB_READ_WRITE_TOKEN` e `UTMIFY_API_TOKEN`. A chave Kirvus existente também participa do fingerprint de pedidos antigos.
- Na Pagou.ai, configure o webhook de transações em `https://kaio-conferencia-pix.vercel.app/api/pagou-webhook`. Os callbacks por transação usam o mesmo endpoint com o número comercial. O receptor verifica HMAC dos bytes originais e tolera cinco minutos de diferença. A confirmação exige consulta autenticada e correspondência entre referência, transação, total e moeda.
- A API usa o mesmo número comercial como `external_ref`. O ID Pagou fica no registro do Pix. Pedidos, marcadores financeiros e recibos de entrega à UTMify usam armazenamento privado. Em caso de timeout, a API procura a referência antes de repetir uma criação. Recuperações posteriores consultam o mesmo provedor.
- Para alternar as novas emissões, execute um dos comandos abaixo na raiz do repositório, usando Node.js 20+ e uma sessão com `VERCEL_TOKEN` autorizado para a equipe `kaio-c6d8`. O comando reutiliza os arquivos da versão vigente do serviço, altera o seletor de produção e confere o gateway pelo checkout público. Os dois adaptadores, as credenciais e os webhooks continuam disponíveis para atender aos pedidos já emitidos.

```sh
node conferencia/trocar-pix.mjs pagou
node conferencia/trocar-pix.mjs kirvus
```

## Verificação

Execute `node --test backend/*.test.mjs`. Prepare o serviço com `conferencia/preparar.ps1 -Destino <pasta>`. Para uma checagem autenticada sem emissão, execute no ambiente correto `node backend/verificar-pagou.mjs`. Com o receptor e o token já publicados, `--ativar` também verifica o seletor de produção e envia duas sondas de assinatura que não correspondem a uma venda. Em produção, `HEAD /api/pedidos` retorna o gateway configurado em `X-Pix-Provider`.

Ponto de recuperação anterior à mudança: vitrine `ebffbb9efde2fa2a5d5e7fd796748e1728e35d28`, deploy `dpl_BCiixaYxvAnPV4P8W55uhwRdYGdK`. Backend anterior `dpl_3SkEQL2xKKwb2rXbGHJLqVbNWnsL`.
