
Abra `index.html` no navegador. Não precisa de servidor.

1. `pip install pandas`
2. Rode `python prepare_data.py` dentro desta pasta (gera `data.js`).
3. Recarregue o `index.html` (Ctrl+F5).

Sem `dados/br_inep_ideb_municipio.csv`, o script reaproveita o IDEB já presente no `data.js`. Não edite o `data.js` à mão.

IBGE (PIB, Censo, malha), INEP (IDEB, Censo Escolar), SEDUC-CE (SPAECE), SEFAZ-CE, JUCEC, SESA-CE, SECULT-CE, SSPDS-CE, IPS Brasil 2026 (arquivo `dados/ips_brasil_2026_ce.csv`).


Os quatro arquivos `dados/educacao_*.csv` têm centenas de colunas. Só os principais aparecem no painel: a lista está em `EDU_PRINCIPAIS`, no `prepare_data.py`. Para trazer outro de volta, acrescente o id dele nessa lista e rode o script de novo.

Clique num município (ou use a busca) para abrir o painel; `Esc` fecha.


OU PODE IR EM https://allysson19.github.io/Ceara-em-dados/#ind=pib_pc&x=pib_pc&y=ideb_i