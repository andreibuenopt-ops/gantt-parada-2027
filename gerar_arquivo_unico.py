"""Rode antes de cada publicação.

1. Marca a versão em index.html e versao.json, para o navegador não misturar arquivos antigos e novos.
2. Junta a página e os dados em Gantt_Parada_2027.html, que abre com dois cliques.
"""
import hashlib
import json
import re
from pathlib import Path

pasta = Path(__file__).parent
ler = lambda nome: (pasta / nome).read_text(encoding="utf-8")
gravar = lambda nome, texto: (pasta / nome).write_text(texto, encoding="utf-8")
SCRIPTS = ("motor.js", "banco.js", "semana.js", "app.js")

base = re.sub(r'\.js\?v=\w+"', '.js"', ler("index.html"))
base = re.sub(r'GANTT_VERSAO = "\w*"', 'GANTT_VERSAO = ""', base)
conteudo = base + "".join(ler(n) for n in (*SCRIPTS, "tarefas.json", "base.json"))
versao = hashlib.sha256(conteudo.encode()).hexdigest()[:10]
assert base.count('GANTT_VERSAO = ""') == 1
html = base.replace('GANTT_VERSAO = ""', f'GANTT_VERSAO = "{versao}"')
pagina = html
for n in SCRIPTS:
    assert pagina.count(f'<script src="{n}"></script>') == 1, n
    pagina = pagina.replace(f'<script src="{n}"></script>', f'<script src="{n}?v={versao}"></script>')
gravar("index.html", pagina)
gravar("versao.json", json.dumps({"versao": versao}) + "\n")

dados = "".join(
    f'<script type="application/json" id="dados-{n}">{ler(n + ".json").replace("<", chr(92) + "u003c")}</script>\n'
    for n in ("tarefas", "base")
)
for n in SCRIPTS:
    html = html.replace(f'<script src="{n}"></script>', (dados if n == "motor.js" else "") + "<script>\n" + ler(n) + "</script>")
gravar("Gantt_Parada_2027.html", html)
print("versão", versao)
