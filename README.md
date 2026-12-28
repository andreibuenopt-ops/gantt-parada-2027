# Gantt da parada anual 2027, MDF 02

Página editável com tarefas, subtarefas, equipes, prazos e predecessoras.

## Como abrir

https://andreibuenopt-ops.github.io/gantt-parada-2027/

Qualquer pessoa com o link vê o Gantt. A aba Semana, com o resumo para as reuniões, só aparece para quem entrou com login; o conteúdo dela fica no banco e não deve ser colocado neste repositório, que é público. A aba Sequência mostra todos os serviços em uma lista só, na ordem das áreas (pátio de madeiras até acabamento) e, em cada área, pela hora de início. Para alterar, clique em Entrar e use o código e a senha de editor: o que mudar aparece para todo mundo em até 20 segundos.

O banco fica no Supabase. `supabase/preparar_banco.sql` cria a tabela e as regras de acesso, e `banco.js` faz a ligação.

`Gantt_Parada_2027.html` é a mesma página em um arquivo só. Sem internet, mostra a versão base, só para consulta.

## Arquivos

- `Gantt_Parada_2027.html`: página completa em um arquivo só.
- `index.html`, `app.js`, `motor.js`: código da página e do cálculo de datas.
- `tarefas.json`, `base.json`: tarefas (com as etapas dos formulários da mecânica em 127 delas), equipes, prazos e modelos de subtarefas.
- `gerar_arquivo_unico.py`: rode depois de mudar o código ou os dados e antes de publicar. Marca a versão, para o celular não ficar com arquivo antigo, e gera de novo o arquivo único.
