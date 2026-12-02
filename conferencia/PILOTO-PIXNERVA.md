# Piloto Pixnerva da Tikasshop

O limite de uma emissão descrito abaixo é histórico. Em 02/12/2026, a loja autorizou Pixnerva como padrão para todos os novos pedidos. A configuração vigente está em [PIX.md](PIX.md).

Preparação local a partir de `main` em `083bf20`. O backend de referência é `kaio-conferencia-pix`, deployment `dpl_HEQx9VHQ9gaCpJ2FCwNjqZuwgsJM`. O checkout continua usando `/api/pedidos`, encaminhado a `/api/vendas`. O código de vendas, os adaptadores anteriores e o emissor UTMify foram comparados com o manifesto desse deployment.

## Alcance

A primeira intenção nova de uma unidade do catálogo `drift-v1`, com preço unitário e total final de 10.790 centavos, pode reservar a única vaga. A decisão usa o orçamento validado no servidor. A janela dura 24 horas a partir da abertura. O padrão continua KirvusPay. Tanto a reserva quanto a escolha do provedor precedem a emissão. Abandono, recusa ou expiração consomem a vaga. A mesma chave recupera o pedido e tentativas inconclusivas são reconciliadas no provedor original.

## Evidência disponível antes do piloto

Em 2 de dezembro de 2026, a venda de prévia `f49b4c7f-97bd-4719-8b8b-05ab0d821dc6` recebeu uma retentativa real de `sale.pending` às 11h18min01s de Brasília. O backend verificou a assinatura, vinculou o pedido e 10.790 centavos, registrou o estado local expirado e respondeu HTTP 200. A tentativa corresponde a `58cbee68-68dd-4013-aa6d-b46bd661fea0`. O painel da Pixnerva passou de 503 para 200. A documentação descreve retentativas automáticas em 1, 5 e 30 minutos. O painel de entregas não ofereceu reenvio manual.

O cadastro empresarial na Pixnerva mostra FCS NEGOCIOS ONLINE LTDA. O campo de nome do Pix da prévia mostra “IFOOD PAGO INSTITUICAO DE”. O documento da cobrança dinâmica retornou valor e validade, sem razão social do beneficiário. A documentação indica que os dados bancários do recebedor podem aparecer em `GET /sales/:id` após pagamento para contas habilitadas. Confirmar o vínculo do beneficiário bancário com a conta comercial antes da abertura. Meta, TikTok, Google e UTMify estavam sem configuração no painel da Pixnerva.

## Publicação e abertura depois da autorização

1. Conferir o alias de produção e o manifesto vigente. Aplicar sobre ele somente `api/vendas.mjs` (fonte em `conferencia/vendas.mjs`), `api/pixnerva-webhook.mjs` e os módulos de backend `vendas.mjs`, `piloto-pixnerva.mjs` e `pixnerva.mjs`. Preservar os outros arquivos vigentes do serviço, inclusive o catálogo e a configuração da Vercel. A vitrine dispensa publicação.
2. Configurar no backend de produção as referências seguras `PIXNERVA_API_KEY` e `PIXNERVA_WEBHOOK_SECRET` da conta aprovada. Manter `PIX_PROVIDER=kirvus`, o armazenamento privado vigente e as credenciais anteriores. A cobrança especifica `https://kaio-conferencia-pix.vercel.app/api/pixnerva-webhook` como `postbackUrl`. Confirmar com o provedor o segredo aplicado ao callback por transação e a política de distribuição. Pagamentos de clientes precisam chegar ao destino comercial. Preservar a separação da prévia.
3. Publicar primeiro o backend com a vaga fechada. Conferir a conta por leitura, a autenticação do endpoint por sonda sem pedido, o caminho da expedição e o cabeçalho Kirvus do checkout. Os pedidos usam os mesmos dados de entrega, marcadores financeiros e recibos UTMify do fluxo anterior.
4. Operar `node conferencia/operar-piloto-pixnerva.mjs status|abrir|fechar|conferir` em ambiente privado com as dependências de `conferencia` e credenciais do backend. Os comandos conferem o projeto e o ambiente. `abrir` cria uma única vez `pilotos/pixnerva/drift-1.json` no armazenamento de produção. O backend usa a versão do registro para reservar a vaga mesmo sob concorrência. Manter o registro após o encerramento.

## Reversão e conferência

A loja confirmou que a expedição acompanha o backend da Tikasshop ou a UTMify. O endereço completo, a variante, a quantidade e o frete ficam no pedido do backend. O envio existente à UTMify leva o mesmo número de pedido, os itens, a atribuição e o estado financeiro. A equipe pode localizar o endereço no backend pelo número do pedido. A primeira venda real permitirá conferir também a entrada no acompanhamento operacional.

Fechar se houver recebedor, valor ou ID divergente, recusa inesperada, confirmação inconclusiva, entrega de webhook com falhas persistentes ou duplicidade no acompanhamento. O comando `fechar` só encerra a seleção. Preservar adaptador, credenciais e callback até concluir o ciclo financeiro da venda, inclusive eventuais estornos. Uma reversão ao binário anterior impediria o acompanhamento da cobrança Pixnerva.

Após o primeiro pagamento comunicado, usar `conferir` para ler a cobrança na conta Pixnerva, o marcador persistido de pagamento, as entregas assinadas e os recibos do envio à UTMify. O comando usa apenas leituras. Correlacionar o mesmo número no checkout reaberto, no painel da UTMify e na expedição. A ausência do evento real `sale.paid` permanece pendente mesmo quando a consulta à API já mostra `paid`. O checkout pode ficar fechado durante a entrega do webhook. O envio dos eventos segue as regras existentes da loja.
