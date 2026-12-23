# Auditoria técnica e roadmap — Controle Financeiro

**Data:** 23/12/2026. Revisão estática do código da versão 6ce0433, sem consultar transações pessoais, executar alterações no banco ou testar a integração real. As prioridades descrevem riscos encontrados e melhorias propostas, não incidentes confirmados.

## O que já funciona

- Autenticação, controle de acesso ao proprietário e sincronização de planejamento na nuvem.
- Importação Open Finance de contas, cartões, transações e faturas; atualização diária.
- Separação entre compromissos planejados e dados bancários para evitar dupla contagem.
- Parcelas de compras identificadas quando o provedor fornece metadados válidos.
- Controle manual do pagamento de cada mês; financiamento separado como simulação.
- Importação OFX/CSV com revisão de duplicidade no aparelho.

## Prioridade 0 — integridade antes de automatizar

| Achado no código | Impacto | Iniciativa e critério de aceite |
|---|---|---|
| `src/hooks/useFinanceData.ts` (flush e carregamento), `src/lib/supabase.ts`: upsert de todo o estado, baseado em relógio local | Edições simultâneas Mac/iPhone ou offline podem se sobrescrever silenciosamente | Revisão controlada no servidor (CAS/controle de versão), detectar conflito, preservar pendências e permitir recuperação. Testar dois aparelhos concorrentes. |
| `getMonthReport` em `useFinanceData.ts`: flags mensais e valores atuais | Alterar uma conta, excluí-la ou perder uma fatura antiga altera relatórios anteriores | Lançamento mensal persistido com valor, competência, fonte, estado, ID e trilha de auditoria; arquivar cadastro sem apagar histórico. Migrar sem inventar valores históricos. |
| `Financiamento.tsx`: projeção simplificada PRICE, sem tratamento completo de SAC/TR/IPCA; simulação de amortização não representa saldo contratual real | Resultado pode divergir do contrato, sobretudo com correção monetária e amortizações anteriores | Manter aviso e separar simulação de realidade; implementar motores PRICE/SAC testados contra cronogramas sintéticos, correção monetária explicitamente modelada e reconciliação com extrato. |

Antes de qualquer migração: backup privado versionado (incluindo importações locais), restauração testada com dados fictícios, comparação de totais antes/depois e plano de reversão. Nenhuma mudança financeira deve inferir pagamentos retroativos a partir de descrições.

## Prioridade 1 — bancos confiáveis

- **Sincronização por conexão** (`server/pluggy-sync.mjs`): atualmente um item com erro interrompe o conjunto, e substituir um item pode remover seus registros dos snapshots recentes. Isolar a falha, conservar último resultado conhecido e mostrar banco desconectado/desatualizado, sem contar seus saldos como atuais.
- **Faturas persistentes** (`server/pluggy-sync.mjs`, `src/lib/bankBills.ts`): salvar faturas por cartão, ID e vencimento, em vez de depender só das três últimas. Uma fatura ausente deve permanecer desconhecida, nunca virar zero nem substituir histórico registrado.
- **Atualização real**: distinguir horário de coleta da aplicação e data de atualização reportada pelo provedor. Mostrar saúde da conexão, consentimento expirado, erro e último sucesso; emitir alerta útil, sem mensagens repetidas.
- **Compras vs faturas recorrentes**: fatura inteira não deve expirar porque a última parcela cadastrada ficou quitada. Separar tipo de compromisso, vínculo, vigência e compras individuais.
- **Desempenho**: `useBankBills.ts` carrega snapshots com extratos a cada 15 minutos, e `BankMovements.tsx` consulta de novo. Resumo leve no dashboard, transações paginadas, cache compartilhado e dimensionamento de volume/limites.

## Prioridade 2 — automatizar com confirmação

| Automação | Comportamento |
|---|---|
| Conciliação bancária | Sugerir correspondência entre PIX, débito, pagamento de fatura e conta cadastrada por identificador, conta, valor e data. Classificar confiança e pedir revisão; nunca confirmar só por descrição. |
| Despesas recorrentes | Identificar assinaturas e recorrências, mostrar variações de preço, propor conta fixa ou atualização mensal, confirmar antes de gravar regra. |
| Faturas e vencimentos | Alertar quando surge uma fatura nova, quando vence em 7/3/1 dias e quando o banco falha. Considerar pagamento já registrado e evitar duplicações. |
| Importações de extrato | OFX/CSV privados e sincronizados entre dispositivos; deduplicar com fontes automáticas mediante revisão. Útil para instituição não conectada. |
| Previsões futuras | Fluxo de caixa e próximos compromissos por competência, com confirmado, estimado e desconhecido separados. Não prever valor bancário futuro como fato. |
| Recebimentos | Sugerir entrada correspondente a cliente/recebível, confirmar valor e mês, preservar recebimentos parciais e histórico. |

## Prioridade 3 — experiência e manutenção

- **Implementado após revisão:** mês de trabalho unificado entre dashboard, compromissos, orçamento, investimento e relatório. A seleção permanece na interface sem gravar estado financeiro. Extratos mantêm filtro independente.
- Validar vencimento 1–31, entradas monetárias, divisores e contagem de parcelas antes de salvar. Tratar data inválida e valores desconhecidos explicitamente.
- `AuthGate.tsx` e armazenamento local: opção segura para limpar dados deste dispositivo somente após sincronização ou exportação confirmada; preservar alterações pendentes.
- Acompanhar saúde de publicação, tarefas de banco e cobertura de testes (estado concorrente, histórico, calendário e erros de integração), evitando logs financeiros ou credenciais.

## Proposta de sequência

1. Backup, histórico mensal e controle de versão da sincronização.
2. Persistência de faturas + coleta independente por banco com monitoramento.
3. Fila de conciliação e regras recorrentes, aceitação humana e histórico das decisões.
4. Alertas configuráveis, filtros, previsão e importação consolidada.

Não realizar pagamentos, cancelar conexões ou contratar planos automaticamente. As melhorias de interface são independentes dessas migrações. Os itens de sistema e dados acima exigem testes e rollout gradual.
