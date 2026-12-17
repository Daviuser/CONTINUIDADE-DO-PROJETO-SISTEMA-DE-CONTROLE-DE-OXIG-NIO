# Cilindros por paciente

A ficha registra o saldo físico atual por tamanho. Aumentos geram entregas e reduções geram recolhimentos, com o estado de retorno selecionado. Para devolver cheios e vazios na mesma categoria, registre os recolhimentos separadamente em Domicílio. Para trocar um vazio por um cheio da mesma categoria, use Substituir. Para mudar de categoria, edite as duas quantidades na ficha e salve uma vez.

## Situação do banco remoto em 17/12/2026

A migração 20261217000000_patient_cylinders foi aplicada isoladamente e registrada no Prisma. Foram preservados 7 pacientes, 89 movimentações e os vínculos cadastrados. Os saldos vinculados e domiciliares coincidiram em 1 P, 0 M e 10 G. O histórico sugeria mais 2 P e 1 M, que precisam de conferência física.

Seis migrações anteriores continuam pendentes no histórico. A comparação de estrutura após a aplicação apontou apenas a tabela extra playing_with_neon, que deve ser preservada. **Não execute migrações em lote nesse estado.** A migração 20261023000000_fase3_estoque_quantitativo remove tabelas. Reconcilie o histórico separadamente.

## Publicação

1. Publique o código correspondente sem reaplicar a migração. Confira se a versão anterior registrou alterações de pacientes ou movimentações domiciliares após a migração e reconcilie eventuais diferenças antes de retomar as operações.
2. Compare os totais de Localização com o inventário físico antes de liberar movimentações. Se um total vinculado ultrapassar o saldo domiciliar, confira os dados e ajuste o inventário por categoria. Não repita entregas já contabilizadas.
3. Confira os cadastros sem categoria pela consulta abaixo. Atribua uma categoria somente após verificar o estoque físico. A ficha registra alterações como movimentações, portanto considere a origem física antes de corrigir o saldo.

```sql
SELECT id, "cylinderQty", "cylinderP", "cylinderM", "cylinderG"
FROM "Patient"
WHERE "cylinderSize" IS NULL AND "cylinderQty" > 0;
```

## Regra de migração

Os campos antigos permanecem como referência histórica. Por paciente e tamanho, a migração usa o maior valor entre zero, a quantidade cadastrada naquela categoria e o saldo de entregas menos recolhimentos confirmados. Ignora operações estornadas e lançamentos de estorno. Se a soma calculada para uma categoria ultrapassar o estoque domiciliar, a migração mantém somente as quantidades cadastradas para essa categoria e preserva o histórico para conferência. Essa regra evita somar duas vezes os mesmos cilindros. Se cadastro e histórico divergirem, o maior valor pode exceder a posse real e requer conferência. Nenhum saldo de estoque é alterado pela migração.

O saldo domiciliar pode incluir cilindros ainda sem identificação do paciente. A tela Localização mostra os dois totais separadamente. Pacientes inativos conservam os vínculos até a devolução. Reative o acompanhamento para registrar novas movimentações.
