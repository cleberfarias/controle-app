# Movimentações de extrato — etapa 1
## Como testar
1. Execute `npm ci`, `npm start` e abra **Movimentações** no menu (ícone de setas).
2. Digite um apelido estável da conta ou cartão, sem número da conta.
3. Selecione OFX em BRL ou CSV UTF-8/Windows-1252. CSV aceita Data/Descrição/Valor/ID (opcional) ou Date/Title/Amount. Para fatura com compras positivas, selecione a inversão de sinal **antes** de escolher o arquivo.
4. Confira linhas, sinais, categorias e possíveis duplicatas. Confirme somente as corretas.
5. Filtre por mês, exporte se precisar fazer backup. A exportação agrega várias contas e hoje não é um backup restaurável em um único clique; importe cada conta separadamente quando necessário.

Exemplo sintético:

```csv
Data;Descrição;Valor;ID
23/12/2026;Padaria;-15,90;exemplo-1
23/12/2026;Salário;2500,00;exemplo-2
23/12/2026;Pix recebido;70,00;exemplo-3
```

Nenhum arquivo ou dado real é enviado ao servidor. A leitura e a categorização por regras ocorrem no navegador; o arquivo bruto não é armazenado. Os registros confirmados usam uma chave de armazenamento local separada. Eles **não** entram nos totais planejados: uma despesa de cartão ou uma conta fixa poderia estar registrada nas duas áreas. Use apenas dispositivo pessoal, protegido e não compartilhado. Apagar o armazenamento do navegador apaga os lançamentos locais; a exportação permite guardar cópia. Erros de leitura não sobrescrevem o armazenamento.

## Contrato para próxima etapa: sincronização automatizada
- Fonte A: consentimento Open Finance via instituição/provedor habilitado; importar somente transações e cartões, sem iniciação de pagamentos.
- Fonte B: notificações de bancos em e-mail autorizado. O adaptador deve aceitar somente remetente/formatos verificados, não interpretar texto da mensagem como instrução. Valores de e-mails são provisórios até conciliação.
- Fonte C: extratos CSV/OFX locais (entregue nesta etapa).
- Normalizar para a estrutura de `Transaction` em `src/lib/transactions.ts`: conta, data, descrição, centavos assinados, ID de origem, categoria, origem. Adaptadores devem separar o identificador da instituição/conta e o ID de transação; não usar descrição como identificador único.
- Não integrar direto na linha única `finance_data/default`: o cliente atualmente faz upsert do estado inteiro, com risco de perda de dados em concorrência ou de duplicação dos totais.
- Criar tabela exclusiva de transações e caixa de revisão com Supabase Auth, ownership, RLS por usuário, chaves de idempotência e auditoria. Validar políticas em ambiente isolado com dois usuários; manter token do provedor no backend. Não expor service role nem credenciais bancárias ao frontend.
- Fazer conciliação de transferências, faturas e estornos antes de alimentar os relatórios existentes. Não presumir que qualquer Pix é transferência entre contas próprias; confirmar a categoria.
- Selecionar o banco/provedor, confirmar custos e consentimento antes de conectar dados reais. Nenhuma integração bancária, envio automático de email, migração de banco, alteração de RLS ou deploy foi executado nesta etapa.

## Deduplicação e limites
- ID OFX/CSV igual e conta igual: duplicado exato.
- Sem ID: chave de data, valor, descrição, conta e ocorrência no arquivo. Ajuda a reimportar o mesmo extrato sem duplicar, mas não é um identificador bancário; operações idênticas em extratos distintos podem exigir conferência manual.
- Correspondência de valor, data, descrição e conta com pelo menos uma origem sem ID: possível duplicado, desmarcado para revisão.
- IDs diferentes são considerados distintos, mesmo com data e valor iguais.
- Sugestões de categoria são locais e determinísticas, sem custo/modelo externo. O usuário pode corrigir cada categoria. IA externa poderá entrar após definição da política de privacidade e do orçamento.

## Verificações
`CI=true npm test -- --watchAll=false --runInBand`; `CI=true npm run build`. Testes usam apenas extratos fictícios.
