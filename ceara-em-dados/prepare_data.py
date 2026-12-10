"""Lê os arquivos da pasta dados/ e gera data.js (os dados que a página usa).
Rode:  python prepare_data.py   e depois recarregue o index.html no navegador (Ctrl+F5)."""
import glob
import io
import json
import os
import re
import unicodedata

import pandas as pd

BASE = os.path.dirname(os.path.abspath(__file__))
PIB = "dados/pib_municipios_ce_per_capita.csv"
MAPA = "dados/ceara.json"
IDEB = "dados/br_inep_ideb_municipio.csv"   # pode ser .csv ou .csv.gz


def achar(padrao):
    """Procura um arquivo em dados/ pelo começo do nome (ignora sufixos como _1 ou (1))."""
    arqs = sorted(glob.glob(os.path.join(BASE, "dados", padrao)))
    if not arqs:
        raise SystemExit(f"Não achei nenhum arquivo {padrao} dentro da pasta dados/ do projeto.")
    return arqs[0]


def num(x, casas=2):
    return None if pd.isna(x) else round(float(x), casas)


pib = pd.read_csv(PIB)
meta = {str(r.ibge7): {"n": r.munic, "ri": r.reg_intermediaria, "rm": r.reg_imediata}
        for r in pib.itertuples()}
indicadores = []


def estatico(id, nome, grupo, desc, fmt, df, coluna, cod="ibge7", log=False, casas=2):
    """Indicador de um único ano: uma linha por município."""
    v = {str(int(r[cod]))[:7]: num(r[coluna], casas) for _, r in df.iterrows()}
    indicadores.append(dict(id=id, nome=nome, grupo=grupo, desc=desc, fmt=fmt,
                            log=log, anos=None, v=v))


def serie(id, nome, grupo, desc, fmt, df, coluna, cod, ano="ano", log=False):
    """Indicador com série histórica: uma linha por município e ano."""
    p = df.pivot_table(index=cod, columns=ano, values=coluna)
    v = {str(int(c))[:7]: [num(x) for x in linha] for c, linha in zip(p.index, p.values)}
    indicadores.append(dict(id=id, nome=nome, grupo=grupo, desc=desc, fmt=fmt, log=log,
                            anos=[int(a) for a in p.columns], v=v))


def serie_larga(id, nome, grupo, desc, fmt, df, prefixo, anos, log=False, casas=2):
    """Indicador com colunas por ano (prefixo_2010, prefixo_2022...)."""
    v = {r["cod"]: [num(r[f"{prefixo}_{a}"], casas) for a in anos] for _, r in df.iterrows()}
    indicadores.append(dict(id=id, nome=nome, grupo=grupo, desc=desc, fmt=fmt,
                            log=log, anos=anos, v=v))


# fmt aceitos: "brl" (R$), "int" (inteiro), "d1" (1 casa), "d2" (2 casas), "pct" (%), "auto" (até 3 casas)

# ============================== ECONOMIA ==============================
estatico("pib_pc", "PIB per capita (R$)", "Economia",
         "Riqueza produzida no município dividida pelo número de habitantes.",
         "brl", pib, "pib_per_capita", log=True)
estatico("pop", "População (habitantes)", "Economia",
         "Número de habitantes do município.", "int", pib, "populacao", log=True)
estatico("pib_total", "PIB (R$)", "Economia",
         "Riqueza total produzida no município.",
         "brl", pib, "pib", log=True)


# ---- Ajuda para casar nomes de município ----
def norm(x):
    x = unicodedata.normalize("NFD", str(x)).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]", "", x)


# grafias fora do padrão encontradas nos CSVs -> grafia oficial (IBGE)
ALIAS = {
    "vazeaalegre": "varzeaalegre",
    "juazdonort": "juazeirodonorte",     # unidades prisionais
    "jdonorte": "juazeirodonorte",       # unidades prisionais
}
por_nome = {norm(m["n"]): cod for cod, m in meta.items()}
# "Deputado Irapuan Pinheiro" (SEFAZ) x "Dep. Irapuan Pinheiro" (IDHM): aceita as duas grafias
for _k, _cod in list(por_nome.items()):
    if _k.startswith("deputado"):
        por_nome.setdefault("dep" + _k[8:], _cod)
    elif _k.startswith("dep"):
        por_nome.setdefault("deputado" + _k[3:], _cod)


def cod_do_municipio(nome):
    k = norm(nome)
    return por_nome.get(ALIAS.get(k, k))


def contar_por_cidade(csv_path, coluna, rotulo, filtro=None):
    """Conta linhas por município (0 para quem não aparece). 'filtro' recebe o DataFrame e devolve as linhas a contar."""
    df = pd.read_csv(csv_path, encoding="utf-8-sig")
    if filtro is not None:
        df = filtro(df)
    out = {cod: 0 for cod in meta}
    for nome in df[coluna]:
        cod = cod_do_municipio(nome)
        if cod is None:
            raise SystemExit(f"Município não reconhecido em {rotulo}: {nome!r}")
        out[cod] += 1
    return out


def tabela(d):
    return pd.DataFrame({"c": list(d), "v": list(d.values())})


# ============================== EDUCAÇÃO ==============================
if os.path.exists(IDEB) or os.path.exists(IDEB + ".gz"):
    d = pd.read_csv(IDEB if os.path.exists(IDEB) else IDEB + ".gz")
    d = d[(d.sigla_uf == "CE") & (d.rede == "municipal") & (d.ensino == "fundamental")]
    desc_ideb = "Nota de 0 a 10 que combina aprendizado e aprovação na rede municipal."
    serie("ideb_i", "IDEB, anos iniciais (1º ao 5º)", "Educação", desc_ideb, "d1",
          d[d.anos_escolares == "iniciais (1-5)"], "ideb", "id_municipio")
    serie("ideb_f", "IDEB, anos finais (6º ao 9º)", "Educação", desc_ideb, "d1",
          d[d.anos_escolares == "finais (6-9)"], "ideb", "id_municipio")
else:
    # Sem o CSV do IDEB na pasta: mantém os indicadores de IDEB que já estão no data.js.
    antigo = json.loads(open("data.js", encoding="utf-8").readline()[len("const D="):].strip().rstrip(";"))
    manter = [i for i in antigo["ind"] if i["id"].startswith("ideb")]
    indicadores.extend(manter)
    print("AVISO: IDEB csv não encontrado; reaproveitado do data.js:", [i["id"] for i in manter])

# ---- Escolas profissionais (EEEP) ----
escolas = contar_por_cidade("dados/escolas_profissionaisAS_WKT.csv", "municipio", "escolas profissionais")
estatico("escolas_prof", "Escolas profissionais (EEEP)", "Educação",
         "Número de Escolas Estaduais de Educação Profissional no município.",
         "int", tabela(escolas), "v", cod="c")

# ---- Escolas públicas (somente em atividade) ----
publicas = contar_por_cidade(achar("escolas_publicas*.csv"), "municipio", "escolas públicas",
                             filtro=lambda t: t[t["situacao"] == "Em atividade"])
estatico("escolas_pub", "Escolas públicas em atividade", "Educação",
         "Escolas municipais, estaduais e federais em atividade (exclui paralisadas e extintas).",
         "int", tabela(publicas), "v", cod="c")


# ============================== SAÚDE ==============================
def contagem(csv_path, col):
    """Soma uma coluna de quantidade por município. Quem não aparece no arquivo tem 0, não 'sem dado'."""
    df = pd.read_csv(csv_path, encoding="utf-8-sig")
    out = {cod: 0 for cod in meta}
    for r in df.itertuples():
        cod = cod_do_municipio(r.municipio)
        if cod is None:
            raise SystemExit(f"Município não reconhecido em {csv_path}: {r.municipio!r}")
        out[cod] += int(getattr(r, col))
    return out


delegacias = contagem("dados/delegacias_por_municipio.csv", "quantidade_delegacias")
hospitais = contagem("dados/hospitais_por_municipio.csv", "quantidade_hospitais")

# ---- UPAs / unidades de pronto atendimento ----
upas = contar_por_cidade(achar("upas*.csv"), "municipio", "UPAs")
estatico("upas", "UPAs e unidades de pronto atendimento", "Saúde",
         "Número de UPAs e outras unidades de pronto atendimento (inclui salas de estabilização) no município.",
         "int", tabela(upas), "v", cod="c")

# ---- Hospitais com coordenadas (WKT) -> pontos no mapa; também serve para conferir a contagem ----
pontos = []
for r in pd.read_csv("dados/hospital_regionalAS_WKT.csv", encoding="utf-8-sig").itertuples():
    lon, lat = map(float, re.findall(r"-?\d+\.\d+", r.WKT))
    cod = cod_do_municipio(r.municipio)
    pontos.append({"nome": r.name, "end": r.endereco, "cod": cod, "ano": int(r.ano),
                   "lon": round(lon, 5), "lat": round(lat, 5)})
conf = {}
for p in pontos:
    conf[p["cod"]] = conf.get(p["cod"], 0) + 1
assert all(hospitais[c] == conf.get(c, 0) for c in meta), \
    "hospitais_por_municipio.csv não bate com hospital_regionalAS_WKT.csv"

estatico("hospitais", "Hospitais estaduais de referência", "Saúde",
         "Hospitais regionais e de referência do Estado (7 unidades). Não inclui toda a rede hospitalar; municípios sem unidade aparecem com 0.",
         "int", tabela(hospitais), "v", cod="c")

# ============================== SEGURANÇA ==============================
pib_pop = {str(r.ibge7): r.populacao for r in pib.itertuples()}
estatico("delegacias", "Delegacias (quantidade)", "Segurança",
         "Número de delegacias no município. Municípios que não constam na base aparecem com 0.",
         "int", tabela(delegacias), "v", cod="c")
estatico("delegacias_100k", "Delegacias por 100 mil habitantes", "Segurança",
         "Delegacias divididas pela população, para comparar municípios de tamanhos diferentes.",
         "d1", tabela({c: delegacias[c] / pib_pop[c] * 1e5 for c in delegacias}), "v", cod="c")

# ---- Unidades prisionais em funcionamento ----
# Contam só as de situação "Ativado"/"Ativo". As 12 com situação em branco (provavelmente
# planejadas ou em construção) ficam de fora. Para incluí-las, troque o filtro por: lambda t: t
prisoes = contar_por_cidade(
    achar("unidades_prisionais*.csv"), "municipio", "unidades prisionais",
    filtro=lambda t: t[t["situacao"].isin(["Ativado", "Ativo"])])
estatico("prisoes", "Unidades prisionais em funcionamento", "Segurança",
         "Número de unidades prisionais ativas no município (exclui desativadas e as sem situação informada). Municípios sem unidade aparecem com 0.",
         "int", tabela(prisoes), "v", cod="c")

# ---- Policiamento rodoviário: PRF (federal) e PRE (estadual) ----
prf = contar_por_cidade(achar("prf*.csv"), "município", "PRF")
pre = contar_por_cidade(achar("pre*.csv"), "cidade", "PRE")
pol_rod = {c: prf[c] + pre[c] for c in meta}

estatico("prf", "Unidades da PRF (Polícia Rodoviária Federal)", "Segurança",
         "Número de unidades da Polícia Rodoviária Federal no município. Municípios sem unidade aparecem com 0.",
         "int", tabela(prf), "v", cod="c")
estatico("pre", "Postos da PRE (Polícia Rodoviária Estadual)", "Segurança",
         "Número de postos da Polícia Rodoviária Estadual no município. Municípios sem posto aparecem com 0.",
         "int", tabela(pre), "v", cod="c")
estatico("pol_rod", "Policiamento rodoviário (PRF + PRE)", "Segurança",
         "Soma das unidades da PRF e dos postos da PRE no município.",
         "int", tabela(pol_rod), "v", cod="c")

# ============== IDHM, SANEAMENTO E DEMOGRAFIA (arquivo idhmAS_WKT.csv) ==============
idh = pd.read_csv(achar("idhm*.csv"), encoding="utf-8-sig")

# Chave: aceita código com 7 ou 6 dígitos e devolve o ibge7 usado em meta
por6 = {c[:6]: c for c in meta}


def ibge7(x):
    s = str(int(x))
    return s if s in meta else por6.get(s[:6])


idh["cod"] = idh["codigo_ibge"].map(ibge7)
if idh["cod"].isna().any():
    print("AVISO: municípios sem correspondência no idhm:", idh.loc[idh.cod.isna(), "municipio"].tolist())
idh = idh.dropna(subset=["cod"])

# Colunas derivadas
for a in (2000, 2010, 2022):
    idh[f"pct_urbana_{a}"] = idh[f"populacao_urbana_{a}"] / idh[f"populacao_total_{a}"] * 100
idh["densidade_2022"] = idh["populacao_total_2022"] / idh["area_km2"]
idh["cresc_pop_10_22"] = (idh["populacao_total_2022"] / idh["populacao_total_2010"] - 1) * 100

# Desenvolvimento humano (3 casas: 0,454 não pode virar 0,45)
serie_larga("idhm", "IDHM", "Desenvolvimento humano",
            "Índice de Desenvolvimento Humano Municipal (0 a 1): longevidade, educação e renda.",
            "auto", idh, "idhm", [2000, 2010], casas=3)

# Saneamento
serie_larga("agua", "Domicílios com rede de água (%)", "Saneamento",
            "Percentual de domicílios ligados à rede geral de abastecimento de água.",
            "pct", idh, "%_domicilios_ligados_rede_geral_agua", [2010, 2022])
serie_larga("esgoto", "Domicílios com rede de esgoto (%)", "Saneamento",
            "Percentual de domicílios ligados à rede geral de esgoto.",
            "pct", idh, "%_domicilios_ligados_rede_geral_esgoto", [2010, 2022])
serie_larga("lixo", "Domicílios com coleta de lixo (%)", "Saneamento",
            "Percentual de domicílios atendidos por coleta de lixo.",
            "pct", idh, "%_domicilios_com_coleta_lixo", [2010, 2022])

# Demografia
serie_larga("pct_urb", "População urbana (%)", "Demografia",
            "Parcela da população que vive em área urbana.",
            "pct", idh, "pct_urbana", [2000, 2010, 2022])
serie_larga("pop_hist", "População total (Censo)", "Demografia",
            "População residente nos Censos de 2000, 2010 e 2022.",
            "int", idh, "populacao_total", [2000, 2010, 2022], log=True)
estatico("densidade", "Densidade demográfica (hab/km²)", "Demografia",
         "População de 2022 dividida pela área do município.",
         "d1", idh, "densidade_2022", cod="cod", log=True)
estatico("cresc_pop", "Crescimento populacional 2010–2022 (%)", "Demografia",
         "Variação da população entre os Censos de 2010 e 2022.",
         "pct", idh, "cresc_pop_10_22", cod="cod")

# ============== INDÚSTRIA (SEFAZ): empresas industriais por município, 2003-2025 ==============
# O arquivo é uma exportação em UTF-16, separada por tabulação, com 2 linhas de título antes do
# cabeçalho e ponto como separador de milhar (ex.: "6.456"). Células vazias viram "sem dado".
_arq_ind = achar("industria1*.csv")
_raw = open(_arq_ind, "rb").read()
_enc = "utf-16" if _raw[:2] in (b"\xff\xfe", b"\xfe\xff") else "utf-8-sig"
ind_df = pd.read_csv(_arq_ind, sep="\t", encoding=_enc, skiprows=2, dtype=str)
ANOS_IND = [int(c) for c in ind_df.columns if c.strip().isdigit()]
for a in ANOS_IND:
    ind_df[f"empresas_{a}"] = pd.to_numeric(
        ind_df[str(a)].str.replace(".", "", regex=False).str.strip(), errors="coerce")
ind_df["cod"] = ind_df["Unidade Geográfica"].map(cod_do_municipio)
if ind_df["cod"].isna().any():
    raise SystemExit("Município não reconhecido na indústria: "
                     + str(ind_df.loc[ind_df.cod.isna(), "Unidade Geográfica"].tolist()))

serie_larga("empresas_ind", "Empresas industriais", "Economia",
            "Número de empresas industriais no município, por ano (Secretaria da Fazenda do Ceará). Anos sem informação aparecem como 'sem dado'.",
            "int", ind_df, "empresas", ANOS_IND, log=True)

# Por 10 mil habitantes, em 2022 (mesmo ano do Censo, para a divisão ser coerente)
_pop22 = idh.set_index("cod")["populacao_total_2022"]
ind_df["empresas_10k_2022"] = ind_df.apply(
    lambda r: r["empresas_2022"] / _pop22[r["cod"]] * 1e4 if r["cod"] in _pop22.index else None, axis=1)
estatico("empresas_ind_10k", "Empresas industriais por 10 mil habitantes (2022)", "Economia",
         "Empresas industriais de 2022 divididas pela população do Censo 2022, para comparar municípios de tamanhos diferentes.",
         "d1", ind_df, "empresas_10k_2022", cod="cod")

# ============== AJUDAS PARA OS ARQUIVOS EM TABELA LARGA (comércio e saúde) ==============
# Esses arquivos vêm em UTF-16/tabulação, com 3 linhas de cabeçalho (grupo, indicador, ano), um
# município por linha (ou uma linha por fonte) e números no formato brasileiro ("1,00", "6.456,00").
def ler_exportacao(padrao):
    bruto = open(achar(padrao), "rb").read()
    enc = "utf-16" if bruto[:2] in (b"\xff\xfe", b"\xfe\xff") else "utf-8-sig"
    return pd.read_csv(io.StringIO(bruto.decode(enc)), sep="\t", header=None,
                       dtype=str, keep_default_na=False)


def num_br(s):
    s = s.strip()
    return pd.to_numeric(s.replace(".", "").replace(",", "."), errors="coerce") if s else float("nan")


def bloco_larga(raw, titulo, fonte=None):
    """Tabela município x ano do indicador 'titulo' (texto exato do cabeçalho). 'fonte' filtra a linha."""
    cols = [c for c in range(2, raw.shape[1]) if raw.iat[1, c].strip() == titulo]
    if not cols:
        raise SystemExit(f"Não achei o indicador: {titulo!r}")
    linhas = raw.iloc[3:]
    if fonte:
        linhas = linhas[linhas[1].str.contains(fonte)]
    m = linhas[cols].apply(lambda col: col.map(num_br))
    m.columns = [int(raw.iat[2, c]) for c in cols]
    codigos = [cod_do_municipio(n.strip()) for n in linhas[0]]
    if any(c is None for c in codigos):
        raise SystemExit("Município não reconhecido: "
                         + str([n for n, c in zip(linhas[0], codigos) if c is None]))
    m.index = codigos
    return m


def serie_tab(id, nome, grupo, desc, fmt, m, log=False, zero_se_vazio=False, ano_inicio=None):
    """Série anual por município. Com zero_se_vazio, ano sem registro conta como 0."""
    if ano_inicio is not None:
        m = m[[a for a in m.columns if a >= ano_inicio]]
    if zero_se_vazio:
        m = m.fillna(0)
    v = {cod: [num(x) for x in m.loc[cod]] for cod in m.index}
    indicadores.append(dict(id=id, nome=nome, grupo=grupo, desc=desc, fmt=fmt,
                            log=log, anos=list(m.columns), v=v))


# ============== COMÉRCIO (SEFAZ-CE e JUCEC): arquivo Indicador_1.csv ==============
#   SEFAZ-CE -> estabelecimentos existentes (estoque)
#   JUCEC    -> empresas abertas e fechadas no ano (fluxo)
com_raw = ler_exportacao("Indicador*.csv")
SEFAZ, JUCEC = "SEFAZ", "Junta"


def com_bloco(titulo, fonte):
    return bloco_larga(com_raw, titulo, fonte)


com_total = com_bloco("Total estabelecimentos comerciais", SEFAZ)
serie_tab("com_total", "Estabelecimentos comerciais (total)", "Comércio",
          "Varejistas, atacadistas e de reparação de veículos e objetos pessoais existentes no município (SEFAZ-CE).",
          "int", com_total, log=True)
serie_tab("com_varejo", "Estabelecimentos varejistas", "Comércio",
          "Estabelecimentos comerciais varejistas existentes no município (SEFAZ-CE).",
          "int", com_bloco("Total de estabelecimentos comerciais varejista", SEFAZ), log=True)
serie_tab("com_atacado", "Estabelecimentos atacadistas", "Comércio",
          "Estabelecimentos comerciais atacadistas existentes no município (SEFAZ-CE). Município sem atacadista aparece como sem dado.",
          "int", com_bloco("Total de estabelecimentos comerciais atacadista", SEFAZ), log=True)

# Por 10 mil habitantes em 2022 (mesmo ano do Censo)
_pop22 = idh.set_index("cod")["populacao_total_2022"]
_com10k = {c: com_total.loc[c, 2022] / _pop22[c] * 1e4 for c in com_total.index if c in _pop22.index}
estatico("com_10k", "Estabelecimentos comerciais por 10 mil habitantes (2022)", "Comércio",
         "Estabelecimentos comerciais de 2022 divididos pela população do Censo 2022, para comparar municípios de tamanhos diferentes.",
         "d1", tabela(_com10k), "v", cod="c")

# Abertura e fechamento de empresas (JUCEC). Ano sem registro conta como 0.
com_aber = com_bloco("Movimento de constituição de empresas", JUCEC)
com_fech = com_bloco("Movimento de extinção de empresas", JUCEC)
serie_tab("emp_abertas", "Empresas abertas no ano", "Comércio",
          "Empresas constituídas no município no ano, de todos os tipos (JUCEC). Ano sem registro conta como 0.",
          "int", com_aber, log=True, zero_se_vazio=True)
serie_tab("emp_fechadas", "Empresas fechadas no ano", "Comércio",
          "Empresas extintas no município no ano, de todos os tipos (JUCEC). Ano sem registro conta como 0.",
          "int", com_fech, log=True, zero_se_vazio=True)
serie_tab("emp_saldo", "Saldo de empresas no ano (abertas − fechadas)", "Comércio",
          "Empresas abertas menos empresas fechadas no ano. Valor negativo significa que fecharam mais do que abriram. Ano sem registro conta como 0.",
          "int", com_aber.fillna(0) - com_fech.fillna(0))
serie_tab("mei_abertos", "MEIs abertos no ano", "Comércio",
          "Microempreendedores individuais (MEI) constituídos no município no ano (JUCEC). Ano sem registro conta como 0.",
          "int", com_bloco("Movimento de constituição de empresas - Microempreendedor Individual - MEI", JUCEC),
          log=True, zero_se_vazio=True)

# ============== SAÚDE (SESA): arquivo saude.csv — unidades de saúde ligadas ao SUS ==============
# De 2003 para 2004 o total do Ceará cai de 3.935 para 2.365 (-40%) e depois volta a subir: é uma
# mudança na forma de contar, não perda real de unidades. Por isso a série começa em 2004.
# Para incluir 2001-2003, troque ANO_INICIO_SAUDE por 2001.
ANO_INICIO_SAUDE = 2004
saude_raw = ler_exportacao("saude*.csv")


def saude(titulo):
    return bloco_larga(saude_raw, titulo)


sus_total = saude("Unidades de saúde ligadas ao SUS")
sus_priv = saude("Unidades de saúde ligadas ao SUS - Privadas")
sus_pub = saude("Unidades de saúde ligadas ao SUS - Públicas")
# A coluna de públicas está vazia em 2017 no arquivo todo; reconstruída como total - privadas
sus_pub[2017] = sus_total[2017] - sus_priv[2017].fillna(0)
POR_TIPO = "Unidades de saúde ligadas ao SUS, por tipo - "

serie_tab("saude_sus", "Unidades de saúde ligadas ao SUS", "Saúde",
          "Todas as unidades de saúde (públicas e privadas) ligadas ao SUS no município (SESA). Série a partir de 2004.",
          "int", sus_total, log=True, ano_inicio=ANO_INICIO_SAUDE)
serie_tab("saude_pub", "Unidades de saúde públicas (SUS)", "Saúde",
          "Unidades de saúde públicas (municipais, estaduais e federais) ligadas ao SUS no município (SESA). O valor de 2017 foi reconstruído (total menos privadas), porque falta no arquivo original.",
          "int", sus_pub, ano_inicio=ANO_INICIO_SAUDE)
serie_tab("saude_priv", "Unidades de saúde privadas ligadas ao SUS", "Saúde",
          "Unidades de saúde privadas conveniadas ao SUS no município (SESA). Município sem unidade privada conta como 0.",
          "int", sus_priv, zero_se_vazio=True, ano_inicio=ANO_INICIO_SAUDE)
serie_tab("saude_mil", "Unidades de saúde por mil habitantes", "Saúde",
          "Unidades de saúde ligadas ao SUS para cada mil habitantes (SESA). Não há dado de 2023 no arquivo.",
          "d2", saude("Unidades de saúde por mil habitantes"), ano_inicio=ANO_INICIO_SAUDE)
serie_tab("saude_ubs", "Centros de saúde e UBS (SUS)", "Saúde",
          "Centros de saúde e unidades básicas de saúde ligados ao SUS (SESA). Município sem unidade conta como 0. Série a partir de 2008.",
          "int", saude(POR_TIPO + "Centro de saúde/Unidade básica de saúde"), zero_se_vazio=True)
serie_tab("saude_hosp", "Hospitais ligados ao SUS (geral e especializado)", "Saúde",
          "Hospitais gerais e especializados ligados ao SUS no município (SESA). Diferente do indicador de hospitais estaduais de referência. Município sem hospital conta como 0. Série a partir de 2008.",
          "int", saude(POR_TIPO + "Hospital geral").fillna(0) + saude(POR_TIPO + "Hospital especializado").fillna(0))
serie_tab("saude_caps", "Centros de atenção psicossocial - CAPS (SUS)", "Saúde",
          "Centros de atenção psicossocial ligados ao SUS no município (SESA). Município sem CAPS conta como 0. Série a partir de 2008.",
          "int", saude(POR_TIPO + "Centro de atenção psicossocial"), zero_se_vazio=True)

# ---- NOVOS INDICADORES: copie um bloco acima e troque os nomes. Exemplo:
# serie("saeb_mat", "Nota Saeb em matemática (anos iniciais)", "Educação",
#       "Média padronizada no Saeb.", "d1",
#       d[d.anos_escolares == "iniciais (1-5)"], "nota_saeb_matematica", "id_municipio")
# outro = pd.read_csv("dados/meu_arquivo.csv")
# estatico("meu_id", "Meu indicador", "Saúde", "Descrição.", "d2", outro, "coluna", cod="ibge7")
# ============== DESENVOLVIMENTO HUMANO — ÍNDICE DE PROGRESSO SOCIAL (IPS Brasil 2026) ==============
# Arquivo dados/ips_brasil_2026_ce.csv (só tem o nome do município, sem código IBGE; casamos pelo nome).
# Notas de 0 a 100 (quanto maior, melhor). O IPS é a média das 3 dimensões, e cada dimensão é a média
# dos seus 4 componentes. Entram aqui o índice geral, as dimensões e os componentes; as dezenas de
# indicadores brutos do arquivo (unidades diferentes) ficam de fora.
ips_raw = pd.read_csv(achar("ips_brasil*.csv"), encoding="utf-8-sig")
ips_raw.columns = [c.strip() for c in ips_raw.columns]
ips_raw["cod"] = ips_raw["Município"].map(cod_do_municipio)
if ips_raw["cod"].isna().any():
    raise SystemExit("Município não reconhecido no IPS: " + str(ips_raw.loc[ips_raw.cod.isna(), "Município"].tolist()))
ips_raw["cod"] = ips_raw["cod"].astype(int)

_IPS_NOTA = "Nota de 0 a 100 (quanto maior, melhor), edição 2026. "
IPS_INDICES = [
    ("ips", "Índice de Progresso Social (IPS)", "Índice de Progresso Social",
     _IPS_NOTA + "Mede a qualidade de vida que o município entrega à população com indicadores sociais e "
     "ambientais, sem usar a renda. É a média das três dimensões abaixo."),
    ("ips_nhb", "IPS · Necessidades Humanas Básicas", "Necessidades Humanas Básicas",
     _IPS_NOTA + "Dimensão do IPS: média de Nutrição e cuidados médicos básicos, Água e saneamento, Moradia e Segurança pessoal."),
    ("ips_fbe", "IPS · Fundamentos do Bem-estar", "Fundamentos do Bem-estar",
     _IPS_NOTA + "Dimensão do IPS: média de Acesso ao conhecimento básico, Acesso à informação e comunicação, "
     "Saúde e bem-estar e Qualidade do meio ambiente."),
    ("ips_opo", "IPS · Oportunidades", "Oportunidades",
     _IPS_NOTA + "Dimensão do IPS: média de Direitos individuais, Liberdades individuais e de escolha, "
     "Inclusão social e Acesso à educação superior."),
    ("ips_nutri", "IPS · Nutrição e Cuidados Médicos Básicos", "Nutrição e Cuidados Médicos Básicos",
     _IPS_NOTA + "Saúde básica: vacinação, mortalidade infantil, subnutrição e internações e mortes evitáveis."),
    ("ips_agua", "IPS · Água e Saneamento", "Água e Saneamento",
     _IPS_NOTA + "Abastecimento de água, esgotamento sanitário adequado, perdas na distribuição e coleta de resíduos."),
    ("ips_morad", "IPS · Moradia", "Moradia",
     _IPS_NOTA + "Qualidade das moradias: iluminação elétrica, paredes e pisos adequados."),
    ("ips_seg", "IPS · Segurança Pessoal", "Segurança Pessoal",
     _IPS_NOTA + "Homicídios, assassinatos de jovens e de mulheres e mortes por acidentes de transporte."),
    ("ips_conh", "IPS · Acesso ao Conhecimento Básico", "Acesso ao Conhecimento Básico",
     _IPS_NOTA + "Educação básica: abandono, reprovação, evasão, distorção idade-série e Ideb."),
    ("ips_info", "IPS · Acesso à Informação e Comunicação", "Acesso à Informação e Comunicação",
     _IPS_NOTA + "Cobertura e qualidade da internet móvel, banda larga fixa e telefonia móvel."),
    ("ips_saude", "IPS · Saúde e Bem-estar", "Saúde e Bem-estar",
     _IPS_NOTA + "Expectativa de vida, mortalidade entre 15 e 50 anos, doenças crônicas, obesidade, suicídios e ultraprocessados."),
    ("ips_amb", "IPS · Qualidade do Meio Ambiente", "Qualidade do Meio Ambiente",
     _IPS_NOTA + "Áreas verdes urbanas, emissões de CO₂e, focos de calor, vulnerabilidade climática e supressão de vegetação."),
    ("ips_dir", "IPS · Direitos Individuais", "Direitos Individuais",
     _IPS_NOTA + "Acesso a programas de direitos humanos, ações para minorias e funcionamento da justiça."),
    ("ips_lib", "IPS · Liberdades Individuais e de Escolha", "Liberdades Individuais e de Escolha",
     _IPS_NOTA + "Entram, por exemplo, acesso a cultura, lazer e esporte e gravidez na adolescência."),
    ("ips_incl", "IPS · Inclusão Social", "Inclusão Social",
     _IPS_NOTA + "Entram, por exemplo, paridade de gênero e de raça na Câmara Municipal e violência contra mulheres, negros e indígenas."),
    ("ips_sup", "IPS · Acesso à Educação Superior", "Acesso à Educação Superior",
     _IPS_NOTA + "Entram, por exemplo, empregados com ensino superior e nota mediana no Enem."),
]
for _id, _nome, _coluna, _desc in IPS_INDICES:
    estatico(_id, _nome, "Desenvolvimento humano", _desc, "d2", ips_raw, _coluna, cod="cod")

# ============== EDUCAÇÃO — INFANTIL, FUNDAMENTAL, MÉDIO E PROFISSIONAL (INEP e SEDUC-CE) ==============
# Quatro exportações em tabela larga (UTF-16, 3 linhas de cabeçalho, várias linhas por município, uma por fonte):
#   dados/educacao_infantil.csv, educacao_fundamental.csv, educacao_medio.csv, educacao_profissional.csv
# Os arquivos trazem centenas de colunas (desdobramentos por rede, série, grau de formação, localização...).
# Aqui entram só os indicadores com cobertura nos 184 municípios e leitura direta: matrícula, escolas,
# professores, taxas de rendimento, distorção idade-série, SPAECE e IDEB do médio. Para somar outro, copie um
# bloco abaixo e troque o título (texto exato do cabeçalho da 2ª linha do arquivo).
def _n(s):
    return re.sub(r"\s+", " ", str(s)).strip()


def bloco_edu(raw, titulo, prefixo=False):
    """Tabela município x ano do indicador cujo título (2ª linha do cabeçalho) é 'titulo'.
    Junta as linhas de fontes diferentes de cada município e descarta anos sem nenhum dado."""
    cols = [c for c in range(2, raw.shape[1])
            if (_n(raw.iat[1, c]).startswith(titulo) if prefixo else _n(raw.iat[1, c]) == titulo)]
    if not cols:
        raise SystemExit(f"Não achei o indicador de educação: {titulo!r}")
    linhas = raw.iloc[3:]
    m = linhas[cols].apply(lambda col: col.map(num_br))
    m.columns = [int(raw.iat[2, c]) for c in cols]
    codigos = [cod_do_municipio(_n(n)) for n in linhas[0]]
    if any(c is None for c in codigos):
        raise SystemExit("Município não reconhecido na educação: "
                         + str([n for n, c in zip(linhas[0], codigos) if c is None]))
    m.index = codigos
    if (m.groupby(level=0).count() > 1).any().any():
        raise SystemExit(f"Valores conflitantes entre fontes em: {titulo!r}")
    return m.groupby(level=0).first().reindex(list(meta)).dropna(axis=1, how="all")


def razao(a, b, k=1):
    """a / b (por município e ano) multiplicado por k; anos sem os dois valores saem."""
    r = (a / b * k).replace([float("inf"), float("-inf")], float("nan"))
    return r.dropna(axis=1, how="all")


def ate(m, ano):
    return m[[a for a in m.columns if a <= ano]]


edu_inf = ler_exportacao("educacao_infantil*.csv")
edu_fun = ler_exportacao("educacao_fundamental*.csv")
edu_med = ler_exportacao("educacao_medio*.csv")
edu_pro = ler_exportacao("educacao_profissional*.csv")
FONTE_EDU = "(INEP e SEDUC-CE)"
SEM_AVAL = " Não há dado de 2020 e 2021, então esses anos não aparecem."


# Só estes aparecem no painel (os principais). Os outros blocos abaixo ficam prontos: para trazer um de volta,
# acrescente o id dele nesta lista e rode o script de novo.
EDU_PRINCIPAIS = {
    "inf_mat", "fun_mat", "med_mat", "prof_mat",            # tamanho da rede (matrícula)
    "fun_aband", "fun_dist", "med_aband", "med_dist",       # abandono e atraso escolar
    "fun_lp5", "fun_mt5", "med_lp", "med_mt",               # aprendizado (SPAECE)
    "alfa_ant", "alfa_lp",                                  # alfabetização (SPAECE Alfa)
    "med_ideb",                                             # IDEB do ensino médio
}


def edu(id, nome, desc, fmt, m, log=False, zero_se_vazio=False):
    if id not in EDU_PRINCIPAIS:
        return
    serie_tab(id, nome, "Educação", desc, fmt, m, log=log, zero_se_vazio=zero_se_vazio)


# ---- Educação infantil ----
inf_mat = bloco_edu(edu_inf, "Matrícula inicial da educação infantil")
inf_doc = bloco_edu(edu_inf, "Docentes da educação infantil")
edu("inf_mat", "Infantil · Matrícula inicial",
    f"Alunos matriculados na educação infantil (creche e pré-escola) no município, em escolas públicas e privadas, por ano {FONTE_EDU}.",
    "int", inf_mat, log=True)
edu("inf_est", "Infantil · Estabelecimentos",
    f"Estabelecimentos que oferecem educação infantil no município, públicos e privados, por ano {FONTE_EDU}.",
    "int", bloco_edu(edu_inf, "Estabelecimentos com educação infantil"), log=True)
edu("inf_adoc", "Infantil · Alunos por docente",
    "Matrícula inicial da educação infantil dividida pelo número de docentes, no mesmo ano. Calculado a partir dos dados do INEP e da SEDUC-CE.",
    "d1", razao(inf_mat, inf_doc))
edu("inf_asala", "Infantil · Alunos por sala de aula",
    "Matrícula inicial da educação infantil dividida pelas salas de aula utilizadas, no mesmo ano. Calculado a partir dos dados do INEP e da SEDUC-CE.",
    "d1", razao(inf_mat, bloco_edu(edu_inf, "Salas de aula utilizadas no ensino infantil")))
edu("inf_sup", "Infantil · Docentes com ensino superior (%)",
    f"Percentual dos docentes da educação infantil com formação de nível superior {FONTE_EDU}. A série termina em 2023: em 2024 e 2025 os dados "
    "trazem zero em todos os municípios, o que parece dado não preenchido, e esses anos foram omitidos.",
    "pct", ate(bloco_edu(edu_inf, "Percentual de docentes na educação infantil com grau de formação superior (%)"), 2023))

# ---- Ensino fundamental ----
fun_mat = bloco_edu(edu_fun, "Matrícula inicial no ensino fundamental")
fun_doc = bloco_edu(edu_fun, "Docentes do ensino fundamental")
edu("fun_mat", "Fundamental · Matrícula inicial",
    f"Alunos matriculados no ensino fundamental no município, em escolas públicas e privadas, por ano {FONTE_EDU}.",
    "int", fun_mat, log=True)
edu("fun_est", "Fundamental · Estabelecimentos",
    f"Estabelecimentos com ensino fundamental no município, públicos e privados, por ano {FONTE_EDU}.",
    "int", bloco_edu(edu_fun, "Estabelecimentos com ensino fundamental"), log=True)
edu("fun_adoc", "Fundamental · Alunos por docente",
    "Matrícula inicial do ensino fundamental dividida pelo número de docentes, no mesmo ano. Calculado a partir dos dados do INEP e da SEDUC-CE.",
    "d1", razao(fun_mat, fun_doc))
edu("fun_asala", "Fundamental · Alunos por sala de aula",
    "Matrícula inicial do ensino fundamental dividida pelas salas de aula utilizadas, no mesmo ano. Calculado a partir dos dados do INEP e da SEDUC-CE.",
    "d1", razao(fun_mat, bloco_edu(edu_fun, "Salas de aula utilizadas no ensino fundamental")))
edu("fun_sup", "Fundamental · Docentes com ensino superior (%)",
    f"Percentual dos docentes do ensino fundamental com formação de nível superior {FONTE_EDU}.",
    "pct", bloco_edu(edu_fun, "Percentual de docentes no ensino fundamental com grau de formação superior (%)"))
edu("fun_aprov", "Fundamental · Taxa de aprovação (%)",
    f"Percentual de alunos aprovados no ensino fundamental no ano, todas as redes {FONTE_EDU}. Junto com abandono e reprovação soma 100%.",
    "pct", bloco_edu(edu_fun, "Taxa de aprovação no ensino fundamental (%)"))
edu("fun_aband", "Fundamental · Taxa de abandono (%)",
    f"Percentual de alunos que abandonaram o ensino fundamental no ano, todas as redes {FONTE_EDU}.",
    "pct", bloco_edu(edu_fun, "Taxa de abandono no ensino fundamental (%)"))
edu("fun_repr", "Fundamental · Taxa de reprovação (%)",
    f"Percentual de alunos reprovados no ensino fundamental no ano, todas as redes {FONTE_EDU}.",
    "pct", bloco_edu(edu_fun, "Taxa de reprovação no ensino fundamental (%)"))
edu("fun_dist", "Fundamental · Distorção idade-série (%)",
    f"Percentual de alunos do ensino fundamental com dois anos ou mais de atraso em relação à idade esperada para a série {FONTE_EDU}.",
    "pct", bloco_edu(edu_fun, "Taxa de distorção idade/série no ensino fundamental (%)"))
edu("fun_lp5", "Fundamental · SPAECE 5º ano, português (proficiência)",
    "Proficiência média em língua portuguesa dos alunos do 5º ano da rede municipal no SPAECE, em pontos da escala da avaliação (SEDUC-CE)." + SEM_AVAL,
    "d1", bloco_edu(edu_fun, "Proficiência média em língua portuguesa - SPAECE 5º ano - Rede municipal (%)"))
edu("fun_mt5", "Fundamental · SPAECE 5º ano, matemática (proficiência)",
    "Proficiência média em matemática dos alunos do 5º ano da rede municipal no SPAECE, em pontos da escala da avaliação (SEDUC-CE)." + SEM_AVAL,
    "d1", bloco_edu(edu_fun, "Proficiência média em matemática - SPAECE 5º ano - Rede municipal (%)"))
edu("fun_adeq_lp5", "Fundamental · SPAECE 5º ano, português (% adequado)",
    "Percentual de alunos do 5º ano da rede municipal no padrão de desempenho Adequado em língua portuguesa no SPAECE (SEDUC-CE)." + SEM_AVAL,
    "pct", bloco_edu(edu_fun, "Desempenho em língua portuguesa - SPAECE 5º ano - Rede municipal - Adequado (%)"))
edu("fun_adeq_mt5", "Fundamental · SPAECE 5º ano, matemática (% adequado)",
    "Percentual de alunos do 5º ano da rede municipal no padrão de desempenho Adequado em matemática no SPAECE (SEDUC-CE)." + SEM_AVAL,
    "pct", bloco_edu(edu_fun, "Desempenho em matemática - SPAECE 5º ano - Rede municipal - Adequado (%)"))
edu("fun_lp9", "Fundamental · SPAECE 9º ano, português (proficiência)",
    "Proficiência média em língua portuguesa dos alunos do 9º ano da rede municipal no SPAECE, em pontos da escala da avaliação (SEDUC-CE)." + SEM_AVAL,
    "d1", bloco_edu(edu_fun, "Proficiência média em língua portuguesa - SPAECE 9º ano - Rede municipal (%)"))
edu("fun_mt9", "Fundamental · SPAECE 9º ano, matemática (proficiência)",
    "Proficiência média em matemática dos alunos do 9º ano da rede municipal no SPAECE, em pontos da escala da avaliação (SEDUC-CE)." + SEM_AVAL,
    "d1", bloco_edu(edu_fun, "Proficiência média em matemática - SPAECE 9º ano - Rede municipal (%)"))
# SPAECE Alfa (2º ano): a avaliação mudou em 2024 (nova escala e novos níveis), então são séries separadas.
edu("alfa_ant", "Alfabetização · SPAECE Alfa, nível desejável (2014-2023)",
    "Percentual de alunos do 2º ano da rede municipal no nível Desejável em língua portuguesa no SPAECE Alfa (SEDUC-CE). "
    "A avaliação mudou em 2024 (nova escala e novos níveis); por isso a série nova é outro indicador." + SEM_AVAL,
    "pct", bloco_edu(edu_fun, "Desempenho em língua portuguesa do SPAECE Alfa 2º ano - Desejável - Municipal (%)"))
_alfa_lp = (bloco_edu(edu_fun, "Desempenho em língua portuguesa (escrita e leitura) do SPAECE Alfa 2º ano - Proficiente - Municipal (%)")
            + bloco_edu(edu_fun, "Desempenho em língua portuguesa (escrita e leitura) do SPAECE Alfa 2º ano - Avançado - Municipal (%)")).clip(upper=100)
edu("alfa_lp", "Alfabetização · SPAECE Alfa, português: proficiente ou avançado (2024-2025)",
    "Percentual de alunos do 2º ano da rede municipal nos níveis Proficiente ou Avançado em língua portuguesa (escrita e leitura) no SPAECE Alfa "
    "(soma dos dois níveis; SEDUC-CE). Escala nova a partir de 2024, não comparável com a série anterior.",
    "pct", _alfa_lp)
_alfa_mt = (bloco_edu(edu_fun, "Desempenho em matemática do SPAECE Alfa 2º ano - Proficiente - Municipal (%)")
            + bloco_edu(edu_fun, "Desempenho em matemática do SPAECE Alfa 2º ano - Avançado - Municipal (%)")).clip(upper=100)
edu("alfa_mt", "Alfabetização · SPAECE Alfa, matemática: proficiente ou avançado (2024-2025)",
    "Percentual de alunos do 2º ano da rede municipal nos níveis Proficiente ou Avançado em matemática no SPAECE Alfa "
    "(soma dos dois níveis; SEDUC-CE). Avaliação aplicada a partir de 2024.",
    "pct", _alfa_mt)

# ---- Ensino médio ----
med_mat = bloco_edu(edu_med, "Matrícula inicial no ensino médio")
med_doc = bloco_edu(edu_med, "Docentes do ensino médio")
edu("med_mat", "Médio · Matrícula inicial",
    f"Alunos matriculados no ensino médio no município, em escolas públicas e privadas, por ano {FONTE_EDU}.",
    "int", med_mat, log=True)
edu("med_est", "Médio · Estabelecimentos",
    f"Estabelecimentos com ensino médio no município, públicos e privados, por ano {FONTE_EDU}.",
    "int", bloco_edu(edu_med, "Estabelecimentos com ensino médio"), log=True)
edu("med_adoc", "Médio · Alunos por docente",
    "Matrícula inicial do ensino médio dividida pelo número de docentes, no mesmo ano. Calculado a partir dos dados do INEP e da SEDUC-CE.",
    "d1", razao(med_mat, med_doc))
edu("med_asala", "Médio · Alunos por sala de aula",
    f"Alunos do ensino médio para cada sala de aula utilizada no município {FONTE_EDU}.",
    "d1", bloco_edu(edu_med, "Alunos por salas de aula no ensino médio"))
edu("med_sup", "Médio · Docentes com ensino superior (%)",
    f"Percentual dos docentes do ensino médio com formação de nível superior {FONTE_EDU}.",
    "pct", bloco_edu(edu_med, "Percentual de docentes no ensino médio com grau de formação superior (%)"))
edu("med_aprov", "Médio · Taxa de aprovação (%)",
    f"Percentual de alunos aprovados no ensino médio no ano, todas as redes {FONTE_EDU}. Junto com abandono e reprovação soma 100%.",
    "pct", bloco_edu(edu_med, "Taxa de aprovação no ensino médio (%)"))
edu("med_aband", "Médio · Taxa de abandono (%)",
    f"Percentual de alunos que abandonaram o ensino médio no ano, todas as redes {FONTE_EDU}.",
    "pct", bloco_edu(edu_med, "Taxa de abandono no ensino médio (%)"))
edu("med_repr", "Médio · Taxa de reprovação (%)",
    f"Percentual de alunos reprovados no ensino médio no ano, todas as redes {FONTE_EDU}.",
    "pct", bloco_edu(edu_med, "Taxa de reprovação no ensino médio (%)"))
edu("med_dist", "Médio · Distorção idade-série (%)",
    f"Percentual de alunos do ensino médio com dois anos ou mais de atraso em relação à idade esperada para a série {FONTE_EDU}.",
    "pct", bloco_edu(edu_med, "Taxa de distorção idade/série no ensino médio (%)"))
edu("med_lp", "Médio · SPAECE 3ª série, português (proficiência)",
    "Proficiência média em língua portuguesa dos alunos da 3ª série do ensino médio no SPAECE, em pontos da escala da avaliação (SEDUC-CE)." + SEM_AVAL,
    "d1", bloco_edu(edu_med, "Proficiência média em língua portuguesa - SPAECE 3ª série (%)"))
edu("med_mt", "Médio · SPAECE 3ª série, matemática (proficiência)",
    "Proficiência média em matemática dos alunos da 3ª série do ensino médio no SPAECE, em pontos da escala da avaliação (SEDUC-CE)." + SEM_AVAL,
    "d1", bloco_edu(edu_med, "Proficiência média em matemática - SPAECE 3ª série (%)"))
edu("med_adeq_lp", "Médio · SPAECE 3ª série, português (% adequado)",
    "Percentual de alunos da 3ª série do ensino médio no padrão de desempenho Adequado em língua portuguesa no SPAECE (SEDUC-CE)." + SEM_AVAL,
    "pct", bloco_edu(edu_med, "Desempenho em língua portuguesa - SPAECE 3ª série - Adequado (%)"))
edu("med_adeq_mt", "Médio · SPAECE 3ª série, matemática (% adequado)",
    "Percentual de alunos da 3ª série do ensino médio no padrão de desempenho Adequado em matemática no SPAECE (SEDUC-CE)." + SEM_AVAL,
    "pct", bloco_edu(edu_med, "Desempenho em matemática - SPAECE 3ª série - Adequado (%)"))
edu("med_ideb", "Médio · IDEB da 3ª série (rede estadual)",
    "Nota de 0 a 10 do IDEB da 3ª série do ensino médio na rede estadual (INEP). Divulgado a cada dois anos, desde 2017. "
    "É um indicador diferente do IDEB dos anos iniciais e finais, que vem da rede municipal.",
    "d1", bloco_edu(edu_med, "Índice de Desenvolvimento da Educação Básica (IDEB) - 3ª série no ensino médio - Rede estadual"))

# ---- Educação profissional ----
edu("prof_mat", "Profissional · Matrícula inicial",
    f"Alunos matriculados na educação profissional no município, em todas as redes, por ano {FONTE_EDU}. Município sem registro no ano conta como 0.",
    "int", bloco_edu(edu_pro, "Matrícula inicial na educação profissional"), log=True, zero_se_vazio=True)
edu("prof_est", "Profissional · Estabelecimentos",
    f"Estabelecimentos com educação profissional no município, em todas as redes, por ano {FONTE_EDU}. Município sem registro no ano conta como 0.",
    "int", bloco_edu(edu_pro, "Estabelecimentos com educação profissional"), log=True, zero_se_vazio=True)

# IMPORTANTE: cole novos blocos ACIMA desta linha (antes do sort), para a aba não aparecer duas vezes.

# ============================== FECHAMENTO ==============================
# Agrupa as abas na ordem desejada (sort é estável: mantém a ordem dentro de cada grupo)
# ============== CULTURA (SECULT): arquivo cultura.csv — museus, teatros e bibliotecas ==============
# Museus e teatros: a soma do Ceará salta de 2003 para 2004 (museus 51 -> 94, teatros 38 -> 48), o que
# parece mudança na forma de levantar os dados, não surgimento real de equipamentos. Por isso começam em 2004.
# Não há dados entre 2017 e 2021 no arquivo. Para incluir 2001-2003, troque ANO_INICIO_CULTURA por 2001.
ANO_INICIO_CULTURA = 2004
cult_raw = ler_exportacao("*cultura*.csv")

serie_tab("museus", "Museus", "Cultura",
          "Museus registrados no município (SECULT). Município sem registro conta como 0. A série começa em 2004 "
          "porque antes disso o levantamento era menos completo; não há dados de 2017 a 2021.",
          "int", bloco_larga(cult_raw, "Museus"), log=True, zero_se_vazio=True, ano_inicio=ANO_INICIO_CULTURA)
serie_tab("teatros", "Teatros", "Cultura",
          "Teatros registrados no município (SECULT). Município sem registro conta como 0. A série começa em 2004; "
          "não há dados de 2017 a 2021.",
          "int", bloco_larga(cult_raw, "Teatros"), zero_se_vazio=True, ano_inicio=ANO_INICIO_CULTURA)
serie_tab("bibliotecas", "Bibliotecas públicas municipais", "Cultura",
          "Bibliotecas públicas municipais no município (SECULT). Quase todos os municípios têm uma. "
          "Município sem registro conta como 0; não há dados de 2017 a 2021.",
          "int", bloco_larga(cult_raw, "Bibliotecas públicas municipais"), zero_se_vazio=True)

# ============== SEGURANÇA — OCORRÊNCIAS (SSPDS-CE): furto, racismo, homofobia/transfobia ==============
# Arquivo gerado a partir das planilhas de ocorrências (uma linha por registro) e já somado por
# município e ano: dados/seguranca_ocorrencias_por_municipio_ano.csv (indicador, municipio, ano, ocorrencias).
# Município/ano sem registro conta como 0 (é contagem de ocorrências, não ausência de dado).
oc = pd.read_csv("dados/seguranca_ocorrencias_por_municipio_ano.csv", encoding="utf-8-sig")
oc["cod"] = oc["municipio"].map(cod_do_municipio)
if oc["cod"].isna().any():
    raise SystemExit("Município não reconhecido nas ocorrências: " + str(oc.loc[oc.cod.isna(), "municipio"].unique().tolist()))


def oc_matriz(nome):
    """Tabela município x ano (0 onde não há registro), com todos os 184 municípios."""
    t = oc[oc.indicador == nome].pivot_table(index="cod", columns="ano", values="ocorrencias", aggfunc="sum")
    return t.reindex(list(meta)).fillna(0)


furto = oc_matriz("furto")
serie_tab("furtos", "Furtos registrados no ano", "Segurança",
          "Ocorrências de furto registradas no município no ano (SSPDS-CE). Município sem registro conta como 0. "
          "Atenção: a base não tem nenhum registro de abril a junho de 2014, então esse ano está subcontado.",
          "int", furto, log=True)
# Taxa por 100 mil habitantes, só nos anos de Censo (2010 e 2022), para o denominador ser do mesmo ano
_taxa = pd.DataFrame({a: furto[a] / idh.set_index("cod")[f"populacao_total_{a}"].reindex(furto.index) * 1e5
                      for a in (2010, 2022)})
serie_tab("furtos_100k", "Furtos por 100 mil habitantes", "Segurança",
          "Furtos registrados no ano divididos pela população do Censo do mesmo ano (2010 e 2022), para comparar "
          "municípios de tamanhos diferentes. Em municípios pequenos poucos casos já mudam muito a taxa.",
          "d1", _taxa)
serie_tab("racismo", "Crimes de preconceito de raça ou de cor", "Segurança",
          "Registros de crime ou preconceito de raça ou de cor no município no ano (SSPDS-CE). "
          "Município sem registro conta como 0. Poucos casos por município: use com cautela.",
          "int", oc_matriz("racismo"))
serie_tab("homofobia", "Homofobia e transfobia (registros)", "Segurança",
          "Registros de preconceito com conduta homofóbica ou transfóbica no município no ano (SSPDS-CE). "
          "Município sem registro conta como 0. A série começa em junho de 2021, então 2021 é ano incompleto.",
          "int", oc_matriz("homofobia_transfobia"))

ORDEM = ["Economia", "Comércio", "Desenvolvimento humano", "Educação", "Saúde", "Cultura", "Segurança", "Saneamento", "Demografia"]
indicadores.sort(key=lambda i: ORDEM.index(i.get("grupo")) if i.get("grupo") in ORDEM else len(ORDEM))

CONTAGENS = {"hospitais", "delegacias", "upas", "escolas_prof", "escolas_pub",
             "prisoes", "prf", "pre", "pol_rod",
             "saude_priv", "saude_ubs", "saude_hosp", "saude_caps", "museus", "teatros", "bibliotecas",
             "furtos", "racismo", "homofobia", "prof_mat"}
for i in indicadores:
    if i["id"] in CONTAGENS:
        i["contagem"] = True   # o app não lista municípios com 0 no "Top 5"

dados = {"topo": json.load(open(MAPA)), "meta": meta, "ind": indicadores, "pontos": {"hospitais": pontos}}
with open("data.js", "w", encoding="utf-8") as f:
    f.write("const D=" + json.dumps(dados, ensure_ascii=False, separators=(",", ":")) + ";\n")
print("data.js gerado com", len(indicadores), "indicadores")